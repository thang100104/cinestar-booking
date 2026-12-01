# Chạy CineStar trên Windows

## Chuẩn bị

Cài Git for Windows, Node.js 24 (kèm npm 11) và Docker Desktop dùng Linux containers/WSL 2. Mở PowerShell. Website chạy tại http://localhost:2006; MySQL Docker dùng 127.0.0.1:3308.

Các lệnh `npm.cmd` và `npx.cmd` chạy trực tiếp trên Windows, kể cả khi PowerShell chặn script `npm.ps1`. Không cần thay ExecutionPolicy hệ thống. Các file text trong Git được chuẩn hóa LF bằng `.gitattributes`; source không phụ thuộc đường dẫn workspace trên macOS.

## Clone và cấu hình máy mới

```powershell
git clone https://github.com/thang100104/cinestar-booking.git
Set-Location cinestar-booking
Copy-Item .env.example .env
notepad .env
```

Điền `.env` trước khi chạy:

- Thay các giá trị mẫu `DB_PASSWORD`, `DB_ROOT_PASSWORD`, `AUTH_SECRET`, `TICKET_SECRET`, `SEED_PASSWORD`. Hai mật khẩu Database phải khác nhau.
- `DATABASE_URL` dùng tài khoản ứng dụng `cinestar`, host `127.0.0.1`, port `3308`, database `cinestar`; mật khẩu phải trùng `DB_PASSWORD` và URL encode nếu có ký tự đặc biệt.
- Giữ `APP_URL=http://localhost:2006`. `MOCK_PAYMENT_ENABLED=true` chỉ phục vụ thử nghiệm development.

Chạy lệnh sau hai lần để tự sinh hai secret riêng, rồi dán vào `AUTH_SECRET` và `TICKET_SECRET`. Không gửi các giá trị này lên GitHub:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

## Cài đặt và chạy

Khởi động Docker Desktop rồi chạy:

```powershell
npm.cmd ci
docker compose up -d --wait db
npm.cmd run db:generate
npm.cmd run db:migrate
npm.cmd run db:seed
npm.cmd run dev
```

Mở http://localhost:2006. Kiểm tra Database tại http://localhost:2006/api/health. Admin phát triển là `admin@cinestar.local`, mật khẩu lấy từ `SEED_PASSWORD` vừa cấu hình. Seed là dữ liệu minh họa dành cho Database phát triển mới; không seed vào môi trường production.

Nếu đã có MySQL 8 trên Windows, có thể dùng trực tiếp: cập nhật `DATABASE_URL` theo instance đã được cấp tài khoản/database, bỏ lệnh Docker. Các tiện ích `db:local` và `scripts/bootstrap-db.mjs` chỉ dành cho MySQL native trên macOS; không cần chạy trên Windows.

## Dữ liệu cá nhân và thanh toán

Repository giữ source, Schema/Migration/Seed Prisma và lockfile. `.env`, `.env.test`, `.runtime`, Database, thư mục `storage`, ảnh QR cá nhân và biên lai được giữ riêng trên máy, không có trong bản clone. Không xóa MySQL hiện có hoặc Docker volume để lấy source mới.

Sau khi đăng nhập Admin, vào **Cài đặt thanh toán** để nhập tài khoản ngân hàng của chính bạn và tải ảnh QR nếu dùng QR cố định. Admin vẫn phải đối soát tiền và duyệt trước khi phát hành vé. Sao lưu/khôi phục dữ liệu ngân hàng, uploads và biên lai bằng kênh riêng khi chuyển môi trường; Git chỉ chuyển source.

## Kiểm thử trên máy mới

Giữ terminal chạy website cổng 2006, mở terminal PowerShell khác trong repository:

```powershell
npx.cmd playwright install chromium
npm.cmd run db:test:prepare
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run test:e2e
```

Test chỉ ghi dữ liệu vào `cinestar_test`, tạo `.env.test` cục bộ và dùng cổng 2007. Ảnh QR kiểm thử được tạo tổng hợp trong test, không cần ảnh QR ngân hàng cá nhân. Báo cáo/trace/ảnh kiểm thử bị Git loại trừ.

Dừng dev bằng Ctrl+C trước khi build; sau đó có thể chạy bản production:

```powershell
npm.cmd run build
npm.cmd start
```

Các lệnh trên được chuẩn bị cho PowerShell và Docker Compose. Kết quả chạy thực tế trên macOS và phạm vi chưa xác minh trên Windows được ghi tại [PROJECT_STATUS.md](PROJECT_STATUS.md).
