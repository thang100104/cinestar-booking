# Triển khai

## Chuẩn bị

Dùng MySQL 8.0+ InnoDB, backup được kiểm chứng và TLS khi DB qua mạng. DATABASE_URL dùng tài khoản chỉ có quyền trên schema ứng dụng. Đặt APP_URL thành origin HTTPS đúng, TICKET_SECRET ngẫu nhiên ít nhất 32 ký tự. Cookie Secure chỉ hoạt động qua HTTPS khi NODE_ENV=production.

Không chạy seed development trên production. Tạo role và admin đầu tiên bằng `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_PASSWORD` (ít nhất 14 ký tự) rồi `npm run admin:create`. Xóa biến ADMIN_PASSWORD sau khi tạo, không in hoặc lưu trong source.

## Node.js

```sh
npm ci
npm run db:generate
npm run db:migrate
npm run build
npm start
```

Process quản lý bằng service manager tùy hạ tầng. `npm start` bind loopback 127.0.0.1:2006; đặt reverse proxy HTTPS phía trước. Proxy phải giới hạn request body 4MB, timeout phù hợp và kiểm soát x-forwarded-for. Chỉ đặt TRUST_PROXY=true khi proxy xóa header từ client và tự thiết lập IP chính xác.

Mock bị tắt tự động trong NODE_ENV=production. Để thanh toán thực tế phải mở rộng adapter Sandbox sang endpoint production sau khi merchant/cổng chấp thuận, kiểm tra quy trình đối soát và test live có giới hạn. Bản hiện tại không được tuyên bố đã nhận tiền thật.

## Docker Compose

```sh
docker compose up -d db
npm run db:migrate
npm run admin:create
docker compose --profile app up -d --build
```

Dockerfile build Node 24 Debian, chạy app bằng user node, bind 0.0.0.0 bên trong container. Compose chỉ publish loopback host:2006 và host:3308. Volume MySQL và uploads được bảo toàn. Container dùng DATABASE_URL trỏ service db; không copy `.env`, `.runtime`, dữ liệu local hay test vào image. Có thể dùng `docker compose --profile app run --rm app npm run db:migrate` khi không có Node trên host. Tạo admin trong container bằng các biến môi trường cần thiết, không đưa mật khẩu lên command line.

Docker daemon trên máy phát triển chưa hoạt động ở lúc khởi tạo; kiểm thử thực tế đã dùng MySQL native riêng. Không coi Dockerfile/Compose là đã kiểm thử build image nếu PROJECT_STATUS chưa xác nhận.

## Vận hành

- Đăng ký URL IPN HTTPS với VNPay/MoMo và xác nhận callback từ Internet đến được app.
- SMTP dùng thông tin hợp lệ, TLS phù hợp; vé vẫn có trong tài khoản nếu email lỗi.
- Sao lưu DB và uploads định kỳ; thử phục hồi trên môi trường riêng.
- Giữ ghế hết hạn được dọn trong transaction khi truy vấn; không cần cron để ngăn bán trùng. Với lưu lượng lớn có thể thêm worker dọn dữ liệu cũ và giới hạn lưu session/rate-limit.
- Payment/refund/audit là dữ liệu cần lưu vết, không xóa để làm sạch giao diện.
- Báo cáo CSV giới hạn 10.000 giao dịch/lần; chia khoảng ngày hoặc bổ sung job xuất bất đồng bộ khi dữ liệu lớn hơn.
- Chưa có worker outbox/retry SMTP bền vững; theo dõi lỗi gửi và dùng vé trong tài khoản. Chưa có refund tự động qua cổng; Admin xác nhận đối soát thủ công.
- Kiểm tra lint/typecheck/test/E2E/build và npm audit trong CI trước mỗi triển khai.

## Vận hành chuyển khoản VietQR

Migration VietQR chỉ thêm bảng, áp dụng cả khi chưa bật nhận chuyển khoản. Cấu hình ngân hàng cá nhân trong Admin, kiểm tra QR bằng ứng dụng ngân hàng và thông tin người thụ hưởng trước khi bật kinh doanh. Backend chưa xác thực sự tồn tại tài khoản với ngân hàng; cấu hình phải được chủ tài khoản kiểm tra. Tổ chức nhân sự đối soát trong hạn giữ ghế, xử lý hoàn tiền khi đến muộn. Không coi biên lai là xác nhận tiền vào.

Lưu bền vững cả `storage/uploads` (QR cố định) và `storage/receipts` (biên lai private), hoặc đường dẫn tương ứng UPLOAD_DIR/RECEIPT_DIR. Không phục vụ receipts như static files ở reverse proxy. Kiểm thử local không phải giao dịch ngân hàng thật. SePay/payOS mới có hợp đồng adapter, cần khóa và kiểm thử xác thực/đối soát trước khi mở webhook. Xem [VIETQR](VIETQR.md).
