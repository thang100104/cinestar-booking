# Kiểm thử

Kết quả đối chiếu FR01–FR23 đợt 03–17/12/2026 nằm tại [TEST_REPORT](TEST_REPORT.md) và [ma trận truy vết](REQUIREMENTS_TRACEABILITY_MATRIX.md). Các số lượng test trong phần lịch sử bên dưới thuộc từng vòng cũ.

## Môi trường tách biệt

Website phát triển dùng database `cinestar`. Unit/Integration/E2E dùng **cinestar_test**. Tệp `.env.test` bị gitignore và được tạo bởi:

```sh
npm run db:test:prepare
```

Script tạo schema và grant bằng root của MySQL riêng; chạy migration và seed trên DB test. Không chạy script trong production. Không xóa hay reset dữ liệu tài chính của website để làm test. Test tạo các bản ghi có tên/mã ngẫu nhiên trong DB test; dữ liệu còn lại hỗ trợ truy vết.

## Các lệnh

```sh
npm run lint
npm run typecheck
npm test
npm run test:e2e
npm run build
npm audit
```

Unit tests dùng Vitest: validation, giá ghế, khuyến mãi, giới hạn số lượng, chữ ký QR/VNPay/MoMo. Integration tests dùng MySQL InnoDB thật: khóa cạnh tranh ghế, hết hạn giữ, sở hữu hold, giá/combo/promo server, giới hạn promo đồng thời, callback lặp, sai số tiền, thanh toán thất bại, tiền đến muộn, hủy vé, check-in đồng thời, đúng rạp, lịch trùng và CRUD/audit/dashboard.

Playwright ưu tiên Chromium được cài bằng `npx playwright install chromium`; chỉ dùng Chrome cục bộ khi chưa có Chromium và máy có `/Applications/Google Chrome.app`. Máy chủ test cổng 2007 dùng `.next-test`, APP_URL test và DB test. Máy chủ website cổng 2006 không được dùng để thực hiện các test mutation. E2E kiểm tra trang chủ, tìm kiếm, mobile overflow/menu, đăng ký/đăng nhập, RBAC/CSRF/IDOR, luồng đặt vé-combo-mã-thanh toán-QR-download, Admin CRUD/CSV và giới hạn Staff.

Vòng FR ưu tiên Chromium khớp phiên bản Playwright (`npx playwright install chromium`); chỉ dùng Chrome hệ thống khi chưa cài bundled Chromium. Test server phải được tạo mới (`reuseExistingServer: false`) và cấu hình kiểm tra URL DB đúng `/cinestar_test`; không tái sử dụng server có thể trỏ nhầm DB.

`tests/helpers/ticket-failure.ts` tạo/dọn trigger MySQL giới hạn theo booking fixture để kiểm chứng lỗi INSERT vé thật. MySQL bật binary log cần quyền quản trị tạo trigger: helper dùng root từ `DB_ROOT_PASSWORD` cục bộ hoặc môi trường container Compose, không đổi quyền user ứng dụng hoặc biến MySQL toàn cục. Cần mysql CLI trên PATH hoặc Docker Compose; macOS hiện tại dùng MySQL native. SQL luôn chỉ tới `cinestar_test`; không có nhánh tạo lỗi trong mã ứng dụng.

Xuất bằng chứng chia sẻ sau khi đủ check: `npm test -- --reporter=default --reporter=json --outputFile=.runtime/fr-vitest.json`, chạy E2E để tạo `test-results/e2e-results.json`, lưu exit code lint/typecheck/build tại `.runtime/fr-checks.json`, rồi `node scripts/export-test-evidence.mjs`. JSON đã lọc nằm trong `docs/evidence/functional-tests.json`; raw trace/body/log chứa thông tin phiên phải giữ cục bộ.

Ảnh kiểm thử: `.runtime/home-desktop.png`, `home-mobile.png`, `ticket-desktop.png`, `admin-desktop.png`. Báo cáo HTML: `playwright-report/index.html`. Trace và ảnh lỗi: `test-results/`. Các thư mục này không commit.

## Giới hạn kiểm tra

Không có thông tin merchant VNPay/MoMo/SMTP thì không kiểm thử kết nối ngoài. Unit test chỉ kiểm tra thuật toán chữ ký. Camera cần phần cứng/quyền browser và HTTPS hoặc localhost; E2E dùng nội dung QR thay cho truy cập camera vật lý. Chưa benchmark tải lớn hoặc kiểm thử nhiều vùng dữ liệu/replica.

Kết quả cuối cùng và số test thực chạy được ghi tại [PROJECT_STATUS](PROJECT_STATUS.md).

## Xác nhận cuối ngày 29/11/2026

32/32 Vitest và 6/6 Playwright đạt trên mã cuối. Vòng E2E cuối mất khoảng 3,4 phút. Hai điều hướng sang trang thanh toán/vé dùng timeout 60 giây để chờ Next.js biên dịch route lần đầu ở development; lỗi điều hướng trước đó đã được xác định từ trace (API payment trả 201 trong khi route còn biên dịch). Không dùng retry để bỏ qua lỗi nghiệp vụ. Production build và smoke HTTP cũng đạt; server production tạm cổng 2008 đã dừng, website development cổng 2006 được giữ để sử dụng.

## Bổ sung VietQR ngày 30/11/2026

`tests/vietqr.test.ts` kiểm tra vector CRC16/CCITT, TLV/VNĐ/BIN/tài khoản/nội dung, cấu hình QR tĩnh, yêu cầu xác minh sao kê và giới hạn upload ngay cả khi không có Content-Length. Integration MySQL bổ sung snapshot cấu hình, hạn giữ ghế không thay đổi, ownership/Admin, khai báo/biên lai không cấp vé, xác nhận đồng thời/idempotency, số tiền sai, mã ngân hàng bị dùng lại, tiền muộn/đơn hủy, thất bại/thử lại và tắt phương thức.

`tests/e2e/vietqr.spec.ts` dùng cinestar_test, ngân hàng/tài khoản giả chỉ cho kiểm thử. Kiểm tra cấu hình Admin qua giao diện, chọn VietQR từ đặt ghế, sao chép tài khoản/nội dung, QR và countdown, gửi ảnh, API ảnh riêng tư, chặn khách tự xác nhận, Admin đối chiếu/duyệt qua giao diện, vé/check-in QR chỉ xuất hiện sau xác nhận. Kiểm tra thêm QR cố định tải lên, từ chối, mã giao dịch trùng, hết hạn/tiền muộn và không phát hành vé. Không thực hiện chuyển khoản ngân hàng thật. Cấu hình test được khôi phục/tắt sau test; không thay cấu hình Database chính.

Ảnh giao diện VietQR tại `.runtime/vietqr-1440.png`, `vietqr-768.png`, `vietqr-390.png`, `vietqr-settings.png`. Không chia sẻ trace/ảnh lỗi đăng nhập vì có thể chứa dữ liệu phiên/tài khoản kiểm thử. Kết quả lần chạy cuối được ghi trong PROJECT_STATUS.

Vòng xác nhận VietQR cuối: **7/7 E2E đạt trong cùng lần chạy**, khoảng 8 phút. Server test được giữ ổn định, chạy tách khỏi production build. Route ảnh có kiểm tra naturalWidth/complete và timeout 60 giây cho lần biên dịch development đầu; không dùng retry. Ảnh test được sinh PNG hợp lệ bằng qrcode. Unit/integration: **46/46 đạt** trên MySQL thật.

Artifact production cuối cũng build thành công và vượt smoke cổng tạm 2008: HTTP 200, MySQL connected, mock tắt, VietQR chưa cấu hình ở DB chính, API cấu hình Admin trả 401 khi chưa đăng nhập, CSP production đúng. Server tạm đã tự dừng; giữ website development cổng 2006 và MySQL cho người dùng.

## Chuẩn bị source GitHub

Ảnh QR ngân hàng cá nhân không được commit. E2E QR cố định tự sinh ảnh JPEG tổng hợp (đặt tên `.png` để kiểm tra nhận dạng MIME theo bytes) và so sánh nguyên vẹn dữ liệu upload/phục vụ. Không cần `public/images/payment-qr.png` khi clone. Các kiểm thử nghiệp vụ/Admin/biên lai/hết hạn vẫn được giữ nguyên.

Windows dùng Node.js 24/npm 11, Docker Compose và Chromium của Playwright; xem [WINDOWS.md](WINDOWS.md). Chưa chạy Windows thực trong môi trường làm việc macOS này.

`npm run typecheck` chạy `next typegen` trước TypeScript để sinh `next-env.d.ts` và kiểu route trên checkout mới. File do Next.js sinh không được commit, theo hướng dẫn của phiên bản Next.js đang dùng. Bài E2E trang chi tiết phim chờ URL và tiêu đề tối đa 60 giây cho lần biên dịch route development đầu tiên.
