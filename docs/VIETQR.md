# Chuyển khoản ngân hàng bằng VietQR

## Cấu hình và sử dụng

1. Áp dụng `npm run db:generate` và `npm run db:migrate`. Migration `202611300001_vietqr` chỉ thêm ba bảng, không sửa/xóa dữ liệu thanh toán cũ.
2. Đăng nhập Admin, mở `/admin/payment-settings`. Nhập tên ngân hàng, mã BIN NAPAS 6 chữ số, số tài khoản cá nhân (1–19 chữ/số), tên chủ tài khoản và hướng dẫn. Kiểm tra tài khoản với ngân hàng, bật chuyển khoản rồi lưu.
3. Chọn **VietQR động** để server tạo QR chứa BIN, tài khoản, số tiền nguyên VNĐ do server tính và tham chiếu riêng gồm mã đơn + mã lần thanh toán. Tạo ảnh bằng thư viện qrcode ngay trong ứng dụng, không gửi thông tin tài khoản/đơn tới dịch vụ tạo ảnh bên ngoài. Tên chủ tài khoản là thông tin hiển thị; ứng dụng ngân hàng tra cứu tên người nhận.
4. Có thể tải ảnh QR ngân hàng cá nhân PNG/JPEG/WebP, tối đa 3 MB, chọn **QR cố định**. Kiểm tra ảnh thuộc đúng tài khoản cấu hình. Khách phải tự nhập số tiền và nội dung của đơn; ảnh cố định không được sửa thành QR động.
5. Khách chọn Chuyển khoản VietQR tại bước thanh toán. Trang hiển thị QR, tài khoản, ngân hàng, chủ tài khoản, số tiền, nội dung, nút sao chép và đồng hồ. Đồng hồ dùng hạn giữ ghế gốc 10 phút và thời gian server. Tạo giao dịch, tải lại trang, gửi yêu cầu hoặc biên lai đều không gia hạn ghế.
6. Khách có thể bấm **Tôi đã chuyển khoản** và/hoặc gửi tối đa 5 ảnh biên lai. Các thao tác này chỉ lưu yêu cầu đối soát, trạng thái tài chính vẫn PENDING. Không cấp vé/check-in QR dựa trên ảnh hoặc khai báo của khách.
7. Admin mở `/admin/bank-transfers`, lọc/tìm mã đơn, kiểm tra tài khoản, nội dung và **tiền thực nhận trên sao kê ngân hàng**. Nhập số tiền thực nhận, mã giao dịch duy nhất từ ngân hàng, ghi chú và đánh dấu đã kiểm tra trước khi xác nhận. Không dùng riêng ảnh khách gửi làm bằng chứng tiền đã vào.

Không điền tài khoản thử nghiệm vào hệ thống kinh doanh. Bản cài đặt mới cần Admin cấu hình và bật VietQR.

Ngày 01/12/2026, Database chính trên máy phát triển này đã bật **QR cố định** từ ảnh người dùng cung cấp tại `public/images/payment-qr.png`. Đã đọc QR ngay trên máy, kiểm tra CRC và đối chiếu ngân hàng/tài khoản với thông tin in trên ảnh. File mang đuôi `.png` nhưng dữ liệu thực là JPEG; luồng upload nhận dạng theo nội dung và lưu một bản sao nguyên byte với đuôi/MIME JPEG đúng. File gốc được giữ nguyên. Đường dẫn upload được lưu trong Database và snapshot từng lần thanh toán, nên thay ảnh/cấu hình sau này không đổi thông tin của giao dịch cũ.

Trang thanh toán hiển thị rõ mã đơn, số tiền do server tính, nội dung chuyển khoản và nút mở ảnh QR đầy đủ. Ảnh cố định chỉ chứa tài khoản nhận; khách phải nhập số tiền/nội dung đang hiển thị cho đơn đó. Thay ảnh qua **Admin → Cài đặt thanh toán**, không cần sửa source. Chưa thực hiện giao dịch tiền thật để xác minh ngân hàng nhận tiền.

## Trạng thái và tính nhất quán

- PENDING: đang chờ tiền hoặc đang chờ Admin kiểm tra, có `submittedAt` khi khách gửi yêu cầu.
- SUCCEEDED: Admin đã đối soát đúng tiền; booking PAID, ghế BOOKED, tạo đúng một vé/đơn, cộng điểm/thông báo qua cùng transaction.
- FAILED: Admin từ chối, có ghi chú. Khách có thể tạo lần thanh toán mới khi đơn còn hạn; tham chiếu mới ngăn dùng nhầm biên lai lần cũ.
- EXPIRED: hết hạn giữ ghế. Polling trang thanh toán, trang ghế và danh sách đối soát cập nhật trạng thái và giải phóng inventory qua transaction. Không tiếp tục hiển thị QR để chuyển tiền.
- REFUND_PENDING: tiền được xác nhận sau khi hết hạn/đơn hủy hoặc ghế không còn hợp lệ. Ghi nhận tiền và tạo Refund, không lấy lại ghế và không phát hành vé. Admin xử lý hoàn tiền bên ngoài rồi dùng workflow hoàn tiền hiện có.
- REFUNDED: đã đối soát hoàn tiền.

Bổ sung FR19 ngày 03/12/2026: nếu đã nhận xác nhận tiền nhưng INSERT vé hoặc cấu hình ký vé thất bại, transaction bán ghế/điểm/promo rollback; transaction bù ghi nhận tiền, chuyển REFUND_PENDING, nhả ghế, tạo đúng một yêu cầu hoàn và audit/thông báo. Không tự phát hành lại vé cho ghế đã nhả. Admin xử lý hoàn tiền bằng quy trình đối soát hiện có. Timeline trong trang payment giúp khách theo dõi; nút khai báo vẫn không cấp vé.

Xác nhận dùng chung transaction khóa suất chiếu với VNPay/MoMo/mock. Kiểm tra quyền Admin còn hoạt động, số tiền bằng số tiền Payment, trạng thái đơn, hold và số lượng ghế. `providerReference=bank:<BIN>:<mã giao dịch>` unique, ngăn một giao dịch ngân hàng cấp vé cho hai lần thanh toán. Gọi lặp không tạo thêm vé/điểm. Thay đổi cấu hình ngân hàng chỉ áp dụng cho lần thanh toán mới, mỗi BankTransfer giữ snapshot bất biến.

Biên lai lưu tại `RECEIPT_DIR` (mặc định `storage/receipts`), ngoài public và thư mục upload công khai. Chỉ chủ đơn và Admin truy cập qua API kiểm tra session/ownership; Staff không có quyền xem biên lai của khách. API trả no-store, nosniff; không đưa đường dẫn file ra JSON. Ảnh QR cố định là thông tin công khai. Không ghi số tài khoản, biên lai hay khóa vào audit log. Backup/khôi phục cả MySQL, thư mục receipts và uploads, đặt quyền filesystem phù hợp; giới hạn thời gian lưu biên lai theo chính sách của đơn vị vận hành.

## Điểm mở rộng SePay / payOS

`BankReconciliationAdapter` và `VerifiedBankEvent` trong `src/services/bank-transfer.ts` định nghĩa dữ liệu sự kiện đã xác thực: nguồn, ID ngoài, tài khoản/BIN, hướng IN, tiền và nội dung. Hiện chỉ chạy MANUAL; **chưa có endpoint webhook SePay/payOS nhận tiền tự động** và không có nút bật tự động khi chưa có khóa hợp lệ.

Khi tích hợp:

1. Cài adapter phía server và cấu hình khóa qua secret môi trường, không qua API cấu hình công khai. Với SePay, xác thực webhook theo cơ chế được đăng ký; với payOS kiểm tra HMAC-SHA256 bằng Checksum Key theo dữ liệu được ký.
2. Sau xác thực, khớp tài khoản/BIN, hướng tiền vào, số tiền nguyên VNĐ và tham chiếu chính xác với snapshot; không tin status/query/ảnh từ trình duyệt. Kiểm tra trạng thái thành công của nguồn.
3. Mở rộng ngữ cảnh settlement hiện tại cho actor hệ thống đã xác thực; không giả danh Admin. Ghi nguồn đối soát vào `reconciliationSource`, ID sự kiện và mã giao dịch ngân hàng vào sổ idempotency. Dùng lại transaction/kiểm tra giữ ghế/nhánh hoàn tiền của `settlePayment`, không tạo vé trực tiếp từ webhook.
4. Bổ sung kiểm thử chữ ký sai, giả mạo, replay, giao dịch trùng giữa các nguồn, sai tài khoản/tiền/nội dung, tiền ra, sự kiện đến muộn; kiểm thử sandbox và một giao dịch thực có kiểm soát trước khi bật.

Các adapter Sandbox VNPay/MoMo và mock cũ tiếp tục hoạt động. Tích hợp tài khoản thật/ứng dụng ngân hàng, giao dịch thật và tự động đối soát ngoài hệ thống chưa được xác minh trong kiểm thử local.

## Nguồn kỹ thuật

- [VietQR – tham số QR động](https://www.vietqr.io/qr-dong): BIN, giới hạn tài khoản/nội dung, tên tài khoản chỉ hiển thị trên ảnh.
- [VietQR – danh sách ngân hàng/BIN](https://www.vietqr.io/api-bank).
- [NAPAS QR Switching v1.5.2](https://www.kiemtrabank.com/documents/QR_Format_T%26C_v1.5.2_EN_102022.pdf): TLV A000000727, QRIBFTTA, currency 704, tag 62/08 và CRC16 polynomial 1021, initial FFFF.
- [SePay Webhooks](https://docs.sepay.vn/tich-hop-webhooks.html).
- [payOS kiểm tra signature](https://payos.vn/docs/tich-hop-webhook/kiem-tra-du-lieu-voi-signature/).
