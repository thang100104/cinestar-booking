# CineStar – Hệ thống đặt vé xem phim trực tuyến

Ứng dụng full stack Next.js App Router, React, TypeScript, Tailwind CSS, Prisma và MySQL. Giao diện tiếng Việt, VNĐ, múi giờ Asia/Ho_Chi_Minh.

Chạy tại **http://localhost:2006**. Dữ liệu được lưu trong MySQL; chế độ mock chỉ mô phỏng kết quả thanh toán trong development, không thu tiền.

## Khởi động

1. `cp .env.example .env`, điền mật khẩu và bí mật ngẫu nhiên theo [cài đặt](docs/INSTALLATION.md).
2. `npm ci`
3. `docker compose up -d db`
4. `npm run db:generate && npm run db:migrate && npm run db:seed`
5. `npm run dev`

Máy hiện tại đang dùng MySQL riêng trong `.runtime/mysql`, cổng 3308. Nếu đã dừng, chạy `npm run db:local` trong một terminal riêng. Không chạy đồng thời Docker DB và local DB cùng cổng.

Repository: [thang100104/cinestar-booking](https://github.com/thang100104/cinestar-booking). Dùng Node.js 24/npm 11 và Docker Compose trên macOS hoặc Windows. Hướng dẫn clone và chạy bằng PowerShell tại [WINDOWS.md](docs/WINDOWS.md). `.env.example` là mẫu cấu hình; `.env`, dữ liệu MySQL, QR ngân hàng cá nhân và biên lai không được đưa lên Git. Bản clone mới cần tự cấu hình tài khoản nhận tiền trong Admin.

## Tài khoản phát triển

- Admin: `admin@cinestar.local`
- Staff: `staff@cinestar.local` (phân công CineStar Landmark)
- Customer: `customer@cinestar.local`

Mật khẩu lấy từ **SEED_PASSWORD** trong `.env`. Không hiển thị hoặc ghi mật khẩu vào source. Seed không tạo tài khoản thử nghiệm khi NODE_ENV=production.

## Chức năng

- Danh mục, tìm kiếm, trailer, chi tiết, lịch chiếu theo ngày/rạp.
- Đăng ký, đăng nhập, cookie HttpOnly, phân quyền CUSTOMER/STAFF/ADMIN.
- Sơ đồ ghế động, giữ 10 phút, đồng bộ định kỳ, khóa MySQL chống đặt trùng.
- Combo, ưu đãi, giá server, chuyển khoản VietQR động/QR cá nhân, biên lai riêng tư và Admin đối soát; mock và adapter VNPay/MoMo Sandbox.
- QR có chữ ký, check-in một lần, tải/in vé, SMTP tùy chọn.
- Tài khoản, lịch sử vé, hủy/đối soát hoàn tiền, yêu thích, đánh giá, điểm và thông báo.
- Dashboard, CRUD các danh mục, phân công nhân viên, CSV, nhật ký và cấu hình.

## AI đề xuất lịch chiếu

Admin có thể yêu cầu AI phân tích số liệu ghế bán và đề xuất lịch; chỉ công bố sau khi Admin duyệt. Cấu hình OpenAI trong `.env` và xem [hướng dẫn AI lịch chiếu](docs/AI_SHOWTIMES.md). Mặc định tự động tắt; không seed lại DB chính để gia hạn lịch.

## Kiểm thử

VietQR: vào **Admin → Cài đặt thanh toán**, điền ngân hàng/BIN, chủ tài khoản, số tài khoản và bật chuyển khoản. Chọn QR động hoặc tải ảnh QR cá nhân. Duyệt tại **Admin → Duyệt chuyển khoản** sau khi kiểm tra tiền thực nhận trên sao kê. Bấm “Tôi đã chuyển khoản” không cấp vé. Xem [hướng dẫn VietQR](docs/VIETQR.md).

Ngày 01/12/2026, Database chính trên máy này đã bật QR cá nhân từ `public/images/payment-qr.png`. Ảnh được nhập nguyên vẹn vào kho upload và chọn **QR cố định** trong cấu hình Admin. Trang thanh toán hiển thị mã đơn, số tiền và nội dung riêng của đơn; khách cần nhập đúng số tiền và nội dung chuyển khoản trong ứng dụng ngân hàng khi quét ảnh cố định. Có thể thay ảnh hoặc tài khoản tại **Admin → Cài đặt thanh toán**.

`npm run db:test:prepare` chuẩn bị **cinestar_test** riêng. Sau đó chạy:

```sh
npm run lint
npm run typecheck
npm test
npm run test:e2e
npm run build
```

Xem kết quả thực tế và giới hạn hiện tại trong [PROJECT_STATUS](docs/PROJECT_STATUS.md), không coi danh sách chức năng là xác nhận đã nghiệm thu.

Đợt đối chiếu bắt buộc FR01–FR23: [bảng chức năng](docs/FUNCTIONAL_REQUIREMENTS.md), [báo cáo kiểm thử](docs/TEST_REPORT.md), [ma trận truy vết](docs/REQUIREMENTS_TRACEABILITY_MATRIX.md). Các chức năng mở rộng và phần chưa nghiệm thu merchant được ghi riêng.

## Tài liệu

[Kiến trúc](docs/ARCHITECTURE.md) · [Database/ERD](docs/ERD.md) · [REST API](docs/API.md) · [Use Case](docs/USE_CASE.md) · [Cài đặt](docs/INSTALLATION.md) · [Kiểm thử](docs/TESTING.md) · [Triển khai](docs/DEPLOYMENT.md) · [Nguồn ảnh](docs/ASSETS.md)

Tên phim, người, rạp, địa chỉ và doanh thu seed là dữ liệu minh họa nguyên bản; không đại diện lịch chiếu kinh doanh thực tế.
