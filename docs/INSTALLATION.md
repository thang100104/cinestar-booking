# Cài đặt và sử dụng

## Yêu cầu

Node.js 24 LTS, npm 11, MySQL 8.0+ hoặc Docker Compose. Website dùng cổng 2006; MySQL riêng dùng cổng 3308. Không ghi đè database có sẵn.

## Thiết lập mới

```sh
cp .env.example .env
npm ci
```

Sửa `.env`: đặt DB_PASSWORD và DB_ROOT_PASSWORD khác nhau; cập nhật DATABASE_URL tương ứng. Mật khẩu URL có ký tự đặc biệt cần URL encode. Sinh AUTH_SECRET và TICKET_SECRET bằng `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`. SEED_PASSWORD tối thiểu 10 ký tự, chỉ dùng cho tài khoản phát triển. Không commit `.env`.

```sh
docker compose up -d db
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

Mở http://localhost:2006. `GET /api/health` trả database connected khi MySQL đã sẵn sàng. Đợi healthcheck DB trước khi migration.

## MySQL trên máy hiện tại

Dữ liệu đã được khởi tạo trong `.runtime/mysql`, không phải database MySQL hệ thống. Chạy trong terminal riêng:

```sh
npm run db:local
```

MySQL lắng nghe 127.0.0.1:3308, socket `/private/tmp/cinestar-mysql.sock`. Chỉ chạy một instance dùng datadir này. Không chạy Docker DB trên cùng cổng. Nếu muốn dùng Docker từ dữ liệu hiện tại, xuất/nhập SQL có kiểm soát; không xóa datadir.

Để tự khởi tạo kiểu local trên macOS có `/usr/local/mysql/bin/mysqld`: tạo `.runtime/mysql`, chạy `mysqld --no-defaults --initialize-insecure --datadir="$PWD/.runtime/mysql" --log-error="$PWD/.runtime/mysql-init.log"`, khởi động bằng `npm run db:local`, rồi `node scripts/bootstrap-db.mjs`. Bootstrap đặt mật khẩu root và tài khoản ứng dụng từ `.env`, không in bí mật. Cách chuẩn portable vẫn là Docker Compose.

## Tài khoản phát triển

| Vai trò  | Email                   | Nơi sử dụng          |
| -------- | ----------------------- | -------------------- |
| ADMIN    | admin@cinestar.local    | /admin               |
| STAFF    | staff@cinestar.local    | /staff, rạp Landmark |
| CUSTOMER | customer@cinestar.local | /account, đặt vé     |

Mật khẩu cả ba lấy từ SEED_PASSWORD. Seed chỉ tạo người dùng mới; chạy lại không thay mật khẩu của tài khoản đã tồn tại. Seed thêm lịch 14 ngày từ ngày chạy và tái sử dụng suất đã có để tránh trùng; không đổi giá/đơn đã bán. Dữ liệu ban đầu gồm 20 phim, 10 thể loại, 5 rạp, 15 phòng, 960 ghế, 630 suất cho 14 ngày, 10 combo, 5 ưu đãi, 20 khách + Admin/Staff và 45 đơn đã dùng.

## Luồng dùng thử

1. Đăng nhập Customer, chọn phim và suất chiếu trong tương lai.
2. Chọn ghế, bấm giữ ghế để bắt đầu đồng hồ 10 phút.
3. Chọn combo, nhập CINE20 (đơn từ 100.000đ) hoặc xem điều kiện tại /promotions.
4. Xác minh đơn, chọn giả lập thanh toán, bấm giả lập thành công.
5. Xem/tải/in vé. Trang tài khoản lưu lịch sử, điểm và thông báo.
6. Đăng nhập Staff, dán nội dung QR hoặc quét camera. Chỉ check-in trong cửa sổ 2 giờ trước đến 30 phút sau suất chiếu và đúng rạp được phân công.
7. Đăng nhập Admin để thêm phim, tạo phòng/ghế/suất chiếu, quản lý nhân viên và báo cáo.

## Cấu hình dịch vụ ngoài

VNPay: VNPAY_TMN_CODE, VNPAY_HASH_SECRET. IPN `/api/payments/vnpay/ipn` (GET). MoMo: MOMO_PARTNER_CODE, MOMO_ACCESS_KEY, MOMO_SECRET_KEY; IPN `/api/payments/momo/ipn` (POST). Đăng ký APP_URL HTTPS công khai với merchant; localhost không nhận được IPN từ Internet. Adapter chỉ trỏ đến Sandbox. Khi thiếu cấu hình, phương thức tương ứng bị vô hiệu hóa rõ ràng.

SMTP_HOST/PORT/SECURE/USER/PASSWORD/FROM bật gửi email vé. Không có SMTP thì vé vẫn xuất hiện trong tài khoản, không báo giả đã gửi email.

## Ngân hàng cá nhân / VietQR

Không cần sửa source hoặc điền số tài khoản vào .env. Sau migrate, đăng nhập Admin và mở Cài đặt thanh toán để điền ngân hàng, BIN, chủ tài khoản, tài khoản; bật VietQR và chọn QR động hoặc tải ảnh QR cố định. Duyệt tiền tại Duyệt chuyển khoản sau khi kiểm tra sao kê. Không có tài khoản nhận tiền mặc định. `RECEIPT_DIR=storage/receipts` phải nằm ngoài public và UPLOAD_DIR, được lưu bền vững/backup và chỉ app có quyền đọc. Xem [VIETQR](VIETQR.md).
