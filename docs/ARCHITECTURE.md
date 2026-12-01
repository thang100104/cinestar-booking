# Kiến trúc CineStar

## Phân lớp

Next.js App Router phục vụ UI và REST API trên cùng origin. Server Components tải trang chủ/chi tiết; Client Components thực hiện biểu mẫu, sơ đồ ghế, biểu đồ và cập nhật định kỳ. Dữ liệu UI đến từ MySQL thông qua Prisma, không có danh mục giả cố định trong frontend.

- `src/app`: trang, layout, route handlers, bảo vệ trang Admin/Staff.
- `src/features`: các màn hình nghiệp vụ, React Hook Form + Zod ở đăng nhập/đăng ký; validation backend là nguồn kiểm tra cuối.
- `src/components/ui`: Button theo cấu trúc shadcn/CVA, Dialog Radix, skeleton, empty/error state.
- `src/hooks`: tải/refetch tài nguyên, đồng bộ ghế mỗi 3 giây.
- `src/validators`: Zod schema dùng tại ranh giới API.
- `src/services`: đặt vé, transaction, thanh toán, QR/email, quản trị, lịch chiếu và danh mục.
- `src/repositories`: cấu hình truy vấn và truy cập danh mục đọc; nghiệp vụ transaction giữ toàn bộ truy vấn trong cùng transaction client.
- `src/lib`: Prisma singleton, phiên đăng nhập, lỗi tập trung, rate limit và định dạng.
- `prisma`: schema, migration SQL được version hóa, seed development.

```mermaid
flowchart LR
    Web[Next.js UI] --> API[REST Route Handlers]
    API --> Guard[Origin / Session / RBAC / Zod / Rate limit]
    Guard --> Service[Services nghiệp vụ]
    Service --> Repo[Repositories và Prisma transaction client]
    Repo --> DB[(MySQL InnoDB)]
    Service --> Gateway[VNPay / MoMo Sandbox]
    Gateway --> SignedIPN[Callback có chữ ký]
    SignedIPN --> Service
    Service --> SMTP[SMTP tùy cấu hình]
```

## Bất biến đặt vé

`showtime_seats` có unique `(showtimeId, seatId)`. Mọi thay đổi giữ ghế, tạo đơn, thanh toán, hủy và check-in khóa hàng `showtimes` tương ứng bằng SELECT FOR UPDATE. Giá là số nguyên VNĐ, cộng basePrice và surcharge từ DB, combo từ DB; frontend không quyết định tổng tiền. Transaction dùng ReadCommitted với khóa tường minh, retry deadlock P2034 tối đa 4 lần.

Giữ ghế có expiresAt tuyệt đối 10 phút. Khi đọc sơ đồ hoặc thực hiện nghiệp vụ, transaction giải phóng hold quá hạn và đánh dấu đơn PENDING thành EXPIRED. Không phụ thuộc đồng hồ trình duyệt hay cron để đảm bảo tính đúng. Khi website không có yêu cầu, hàng hết hạn có thể chưa được cập nhật vật lý; yêu cầu kế tiếp luôn xử lý trước khi bán lại.

Tạo suất chiếu khóa `rooms` trước khi kiểm tra giao nhau. Khoảng chiếm phòng gồm thời lượng phim và cleaningMinutes. Cùng phòng không có hai transaction tạo lịch trùng thành công.

## Thanh toán và đối soát

Một payment có transactionId duy nhất và providerReference duy nhất. Xử lý callback khóa suất chiếu, kiểm tra provider, chữ ký tại adapter, số tiền, trạng thái payment, hold và số lượng inventory. Thành công tạo đúng một ticket/booking (unique bookingId), cộng điểm và gửi thông báo trong cùng transaction. SMTP chạy sau commit; lỗi email không hủy giao dịch đã thành công.

Nếu tiền đến khi hết giữ ghế, payment và booking chuyển REFUND_PENDING, tạo Refund PENDING, không phát hành vé và không giành lại ghế đã bán cho người khác. Hủy đơn PAID trước 2 giờ tạo yêu cầu hoàn tiền và thu hồi điểm. Admin chỉ xác nhận hoàn tất sau khi đã đối soát ngoài cổng; ghi mã tham chiếu và audit. Chưa có tự động hoàn tiền qua API cổng.

## Xác thực và bảo mật

Mật khẩu bcrypt cost 12. Session là 32 byte ngẫu nhiên, DB chỉ lưu SHA-256 token; cookie HttpOnly, SameSite=Lax và Secure trong production. RBAC kiểm tra ở API và server layout. Staff bị giới hạn rạp qua cinema_staff. Truy vấn đơn và vé kiểm tra chủ sở hữu. QR dùng HMAC SHA-256 với TICKET_SECRET và trạng thái single-use trong DB; không chứa thông tin cá nhân.

API mutation kiểm tra Origin; webhook bỏ kiểm tra Origin nhưng bắt buộc chữ ký. Rate limit lưu MySQL để dùng chung giữa process. Truy vấn Prisma và raw SQL tagged template chống SQL injection. React escape nội dung đánh giá, không render HTML nhập từ người dùng. Upload chỉ chấp nhận magic bytes PNG/JPEG/WebP, 3MB, tên UUID; không cho SVG từ người dùng.

Giao dịch tài chính không có API xóa. Các danh mục có ràng buộc sẽ bị từ chối xóa hoặc dùng cờ ngừng hoạt động. Nhật ký không lưu mật khẩu hoặc khóa cổng thanh toán.

## Class diagram

```mermaid
classDiagram
    class BookingService {
      +createHold(userId, showtime, seats)
      +createBooking(userId, hold, combos, promo)
      +cancelBooking(userId, bookingId)
    }
    class PaymentService {
      +startPayment(userId, bookingId, provider)
      +settlePayment(signedResult)
      +checkIn(staff, payload)
    }
    class ScheduleService {
      +saveShowtime(input, id)
    }
    class TransactionService {
      +transaction(callback)
      +lockShowtime(tx, id)
      +expireHolds(tx, id)
    }
    class PrismaClient {
      +query()
      +transaction()
    }
    BookingService --> TransactionService
    PaymentService --> TransactionService
    ScheduleService --> TransactionService
    TransactionService --> PrismaClient
```

## VietQR và xác nhận thủ công

PaymentSettings lưu thông tin ngân hàng trong MySQL, chỉ Admin cập nhật. startPayment(vietqr) chụp snapshot BankTransfer trong transaction giữ ghế. lib/vietqr sinh TLV NAPAS + CRC16 rồi qrcode tạo ảnh local. Khách gửi khai báo/PaymentReceipt chỉ cập nhật evidence, không gọi settlement. Biên lai được stream giới hạn 4MB request, kiểm tra kích thước 3MB/file, magic bytes và lưu riêng; GET kiểm tra ownership hoặc ADMIN. Admin review kiểm tra tiền/sao kê, gọi settlement cùng transaction hiện hữu và ghi actor vào audit; nhánh hết hạn tạo Refund, không Ticket. BankReconciliationAdapter/VerifiedBankEvent định nghĩa ranh giới adapter SePay/payOS tương lai, chưa mở webhook tự động. Chi tiết tại [VIETQR](VIETQR.md).
