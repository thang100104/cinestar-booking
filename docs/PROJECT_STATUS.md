# Trạng thái CineStar

## AI đề xuất lịch chiếu — 17/12/2026

Đã bổ sung luồng **OpenAI phân tích nhu cầu → đề xuất lưu MySQL → Admin duyệt/từ chối → công bố suất và tạo kho ghế trong transaction**. AI không tự công bố lịch và không tác động xác nhận thanh toán hoặc phát hành vé. Trang Admin: `/admin/showtime-automation`; hướng dẫn tại [AI_SHOWTIMES](AI_SHOWTIMES.md).

- Cấu hình phòng/phim, khung giờ, giá nguyên VNĐ, lead time và horizon 1–30 ngày lưu DB, API chỉ Admin. Hai migration cộng thêm đã áp dụng trên DB chính/test; không reset/seed lại DB chính.
- Tác vụ nền tạo đề xuất khi bật, thành công chờ 24 giờ, lỗi thử lại sau 1 giờ, pending ngăn gọi lặp; lease MySQL chống chạy đồng thời. Server Node phải tiếp tục hoạt động. Mặc định tắt.
- Duyệt kiểm tra lại quyền, revision, phim/phòng, ngày phát hành, lead time và lịch kể cả suất bị tắt; cả nhóm rollback khi xung đột, duyệt lặp không tạo trùng. Đề xuất chờ luôn được ưu tiên trước lịch sử gần nhất.
- **100/100 Vitest đạt (45 Unit + 55 Integration MySQL), 15/15 E2E đạt (0 retry/skip/flaky, 8,1 phút)**; lint, typecheck, production build, production smoke và QR cá nhân đều đạt. Đã sửa lỗi khóa duyệt đồng thời và tràn nút trên mobile qua kiểm thử.
- Website **http://localhost:2006** đang chạy bản production cuối, MySQL thật connected; QR cá nhân STATIC/nguyên byte/MIME, API Admin được bảo vệ. DB chính có 45 bảng gồm lịch sử migration, 4 migration đã áp dụng, 0 PAID thiếu vé, 0 BOOKED thiếu bookingId; AI tắt và chưa tạo đề xuất/suất nào trên DB chính.
- **Chưa nghiệm thu OpenAI thật:** máy chưa cấu hình `OPENAI_API_KEY`/`OPENAI_SCHEDULE_MODEL`. Test adapter giả lập phản hồi provider; Integration dùng MySQL test, E2E dùng đề xuất tổng hợp để kiểm tra duyệt và inventory thật. Không coi fixture là phân tích AI thật hoặc dữ liệu dự báo đã nghiệm thu.

Bằng chứng máy đọc được: [ai-showtime-tests.json](evidence/ai-showtime-tests.json); chi tiết vòng lỗi và sửa trong [TEST_REPORT](TEST_REPORT.md). FR bắt buộc vẫn **22/23**, FR14 còn nghiệm thu merchant bên ngoài; AI là chức năng mở rộng. Chưa nghiệm thu native Windows, tiền thật, SMTP hoặc camera vật lý.

## Đối chiếu FR01–FR23 ngày 03–17/12/2026

**22/23 FR Hoàn thành; FR14 Chưa hoàn thiện ở mức nghiệm thu merchant bên ngoài.** Đã đối chiếu source/UI/API/MySQL/Prisma; bổ sung bù lỗi phát hành vé, đồng bộ payment khi nhả/đổi/hủy ghế, timeline, countdown và phân trang/lọc server lịch sử đặt vé. Vòng cuối: lint không warning, typecheck, **75/75 Vitest (31 Unit + 44 Integration MySQL thật), 14/14 E2E (0 retry/skip/flaky), production build và smoke đều đạt**. Các vòng E2E lỗi/gián đoạn được ghi trung thực trong TEST_REPORT.

- Bổ sung FR19: lỗi tạo vé rollback transaction bán ghế/điểm/promo, sau đó ghi nhận xác nhận tiền vào REFUND_PENDING và đúng một Refund dưới khóa suất. Không phát hành vé sau khi đã nhả ghế. Trigger lỗi MySQL chỉ nằm trong DB test, tự dọn, không có hook lỗi production.
- FR20: UI phân trang 10 đơn, lọc trạng thái tại server, không giới hạn lịch sử ở 100 đơn trên UI; Integration và E2E kiểm chứng 11 đơn trên hai trang, ownership và mobile 390px.
- FR12/FR13/FR23: account/bookings cũng đồng bộ hết hạn, nhả/đổi/hủy hold đóng payment cũ ở mọi provider; log trạng thái bền vững trong transaction; chủ đơn xem được timeline đã lọc metadata.
- Khóa phòng khi sửa/tắt để tránh cạnh tranh với tạo suất; bảo vệ rạp đã xóa và phim archived khi đặt/lập lịch. Không đổi Schema hoặc SQL migration đã áp dụng.
- DB chính giữ nguyên dữ liệu; đã khởi động lại MySQL và website cổng 2006. Kiểm tra chỉ đọc: 42 bảng nghiệp vụ + lịch sử migration, checksum hai migration đúng, 0 PAID thiếu vé, 0 BOOKED thiếu bookingId. QR cá nhân vẫn STATIC/nguyên byte/MIME và guard Admin 401.
- Chưa có merchant VNPay/MoMo; VietQR vẫn duyệt tay, mock chỉ development, SePay/payOS chưa có webhook tự động. Chưa nghiệm thu tiền thật, SMTP, camera vật lý, native Windows hoặc tải lớn.

Tài liệu: [FUNCTIONAL_REQUIREMENTS](FUNCTIONAL_REQUIREMENTS.md), [TEST_REPORT](TEST_REPORT.md), [REQUIREMENTS_TRACEABILITY_MATRIX](REQUIREMENTS_TRACEABILITY_MATRIX.md). Mẫu số bắt buộc giữ **23**, phần mở rộng không cộng vào số FR.

## Lịch sử kiểm chứng trước đợt FR

Cập nhật **01/12/2026** (Asia/Ho_Chi_Minh).

Ngày 01/12: đã bật QR ngân hàng cá nhân từ `public/images/payment-qr.png` trong Database chính, chế độ STATIC. Lint/typecheck, 46 test, 7 E2E và build production đã đạt lại sau khi sửa điều hướng mock và polling chồng yêu cầu. Production smoke đạt với VietQR đã bật. Đã khởi động lại website tại **http://localhost:2006**, xác nhận HTTP 200, MySQL connected, ảnh QR nguyên byte/MIME JPEG và API cấu hình yêu cầu Admin; kiểm tra giao diện Admin xác nhận cấu hình còn lưu và ảnh tải thành công.

Đã xây dựng và kiểm thử bản phát triển full stack tại **http://localhost:2006** với MySQL thật. Các luồng cốt lõi từ đăng ký đến đặt vé, thanh toán giả lập, chuyển khoản VietQR xác nhận thủ công và xác thực QR đã vượt qua kiểm thử. Không tuyên bố đã nghiệm thu merchant thanh toán, SMTP, camera vật lý hoặc triển khai Docker/Internet.

## Kết quả kiểm tra thực tế

| Kiểm tra            | Kết quả                                                                                                                                                                                    |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run lint`      | Đạt, không lỗi/cảnh báo source                                                                                                                                                             |
| `npm run typecheck` | Đạt                                                                                                                                                                                        |
| `npm test`          | **46/46 Unit + Integration Test đạt**, MySQL `cinestar_test` riêng                                                                                                                         |
| `npm run test:e2e`  | **7/7 Playwright E2E đạt ngày 01/12** trên source chuẩn bị GitHub trong cùng vòng cuối, khoảng 11,4 phút, dùng QR tổng hợp.                                                                |
| `npm run build`     | Đạt ngày 01/12: compile, TypeScript và tạo trang production thành công.                                                                                                                    |
| `npm audit`         | **0 lỗ hổng** ở lần kiểm tra 29/11; không đổi dependency trong đợt VietQR                                                                                                                  |
| Local QR smoke      | Đạt sau khởi động lại ngày 01/12: HTTP 200/DB thật, VietQR bật STATIC, ảnh gốc và ảnh phục vụ giống byte/MIME JPEG, guard Admin 401; giao diện Admin đọc đúng cấu hình DB và tải được ảnh. |
| Production smoke    | Đạt ngày 01/12 trên build mới: HTTP 200/DB thật, mock tắt, VietQR bật, CSP và guard Admin đúng; đã dừng cổng tạm 2008.                                                                     |
| QR cá nhân          | Apple Vision giải mã được QR trên ảnh chụp desktop 1440/mobile 390 và payload khớp QR gốc; không chuyển tiền thật.                                                                         |
| Migration           | Đã áp dụng `202611280001_init` và `202611300001_vietqr` trên DB chính/test                                                                                                                 |
| Seed lặp lại        | Đã chạy lại thành công, **0 nhóm suất hoạt động trùng giờ bắt đầu**                                                                                                                        |
| MySQL               | Kết nối thật tại 127.0.0.1:3308, database `cinestar`                                                                                                                                       |
| Responsive          | Playwright kiểm tra trang chủ desktop/tablet/mobile; VietQR ở rộng 1440/768/390, không tràn ngang                                                                                          |
| Vé điện tử          | E2E thanh toán thành công, hiển thị QR và tải file SVG                                                                                                                                     |
| Quyền truy cập      | E2E kiểm tra 401/403, CSRF Origin, IDOR và giới hạn rạp Staff                                                                                                                              |

46 bài Vitest gồm thuật toán VietQR/CRC, cấu hình ngân hàng, snapshot, khai báo/biên lai không cấp vé, quyền Admin/ownership, xác nhận đồng thời, mã ngân hàng dùng lại, hủy/thử lại/tiền muộn và các bài cũ: tính giá/khuyến mãi, validation, mật khẩu Unicode theo giới hạn byte bcrypt, chữ ký, mock bị tắt trong production, cạnh tranh ghế, hết giữ ghế, sở hữu hold, promo đồng thời, callback lặp, số tiền sai, thất bại/thử lại, tiền đến muộn, hủy vé, QR/check-in đồng thời, rạp được phân công, lịch trùng/dọn phòng, CRUD/audit/dashboard, bảo toàn thời lượng phim và rate limit đồng thời khi reset cửa sổ.

7 kịch bản E2E gồm VietQR (cấu hình Admin, QR động/cố định, clipboard, receipt private, đối soát/IDOR, phát hành vé, từ chối và hết hạn/hoàn tiền); trang chủ/tìm kiếm/lịch chiếu/mobile menu; đăng ký/đăng nhập/RBAC/CSRF/IDOR; chọn ghế/combo/ưu đãi/thanh toán/QR/download; Admin dashboard/CRUD/CSV; Staff/phân công/QR sai; website cổng 2006 ở desktop/tablet/mobile. Vòng QR cá nhân đầu ngày 01/12 dùng ảnh riêng cho luồng upload. Vòng chuẩn bị GitHub cuối dùng JPEG tổng hợp có tên `.png`, kiểm tra ảnh phục vụ nguyên byte, MIME JPEG, mã đơn/liên kết mở ảnh và bố cục 1440/390. Các trường ngân hàng và giao dịch E2E là fixture trong DB test, không chuyển tiền thật; bản clone không cần QR cá nhân.

Các vòng QA đầu ngày 01/12 có timeout và một phản hồi 500 tạm thời. Đã sửa refresh cạnh tranh với điều hướng vé, polling chồng request và điều chỉnh thời gian tối đa của bài VietQR nhiều đơn/ảnh chụp; log lỗi bổ sung mã Prisma, không ghi truy vấn/metadata. Vòng cuối đạt 7/7, không ghi nhận lỗi API nội bộ. Chưa xác định được mã lỗi của phản hồi 500 ở vòng trước và chưa có benchmark tải lớn.

## VietQR (30/11–01/12/2026)

Đã triển khai frontend, API và migration: cấu hình ngân hàng cá nhân trong Admin, QR động tạo local, QR ảnh cố định tùy chọn, sao chép thông tin, countdown theo hold gốc, biên lai private và duyệt tay. Khách báo đã chuyển không làm tăng thời gian giữ ghế, không đổi trạng thái thành đã thanh toán và không tạo vé. Xác nhận đúng tiền/mã ngân hàng dùng chung transaction giữ ghế; tiền muộn hoặc đơn đã hủy chỉ tạo yêu cầu hoàn tiền. Hướng dẫn tại [VIETQR](VIETQR.md).

Bổ sung ngày 01/12: đã đọc QR cá nhân tại `public/images/payment-qr.png` ngay trên máy, kiểm tra CRC và đối chiếu thông tin người nhận trên ảnh; lưu cấu hình ngân hàng thật vào Database qua service kiểm tra quyền Admin. File thực là JPEG dù tên `.png`, được nhập nguyên byte qua luồng upload hiện có, phục vụ với đuôi/MIME đúng và giữ nguyên file gốc. Mỗi giao dịch giữ snapshot riêng. Trang thanh toán có dòng mã đơn và nút mở ảnh đầy đủ; số tiền/nội dung vẫn do server cung cấp và khách cần tự nhập khi quét QR cố định. Đồng thời bỏ refresh cạnh tranh với chuyển trang vé ở mock và chuyển polling sang chờ phản hồi xong mới hẹn lần tiếp theo để tránh dồn request khi chậm.

SePay/payOS mới có hợp đồng adapter/sự kiện đã xác thực để tích hợp tiếp; chưa mở webhook tự động, chưa thực hiện chuyển khoản tiền thật hoặc xác minh tiền vào qua ứng dụng ngân hàng. Kiểm thử dùng dữ liệu giả riêng trong cinestar_test; ảnh QR tĩnh lấy từ file người dùng cung cấp, không thực hiện thanh toán ngoài hệ thống.

## Tiến độ các giai đoạn

| Giai đoạn                    | Trạng thái và kết quả                                                                                                                                                                                                                               |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Khảo sát và khởi tạo      | Hoàn thành. Thư mục ban đầu trống; tạo dự án, dependency lock, cấu hình, scripts.                                                                                                                                                                   |
| 2. Database và kiến trúc     | Hoàn thành. 42 model gồm các bảng nghiệp vụ/RBAC và rate limit, migration SQL, ERD, FK/index/unique.                                                                                                                                                |
| 3. Giao diện khách hàng      | Đã triển khai và kiểm tra. Banner, đặt nhanh, danh mục, chi tiết/trailer/lịch/đánh giá, rạp, ưu đãi, tin tức, tài khoản, responsive và trạng thái UI.                                                                                               |
| 4. Xác thực và phân quyền    | Đã triển khai và kiểm thử. Bcrypt, session opaque hash, cookie HttpOnly, Secure production, Origin, RBAC và ownership.                                                                                                                              |
| 5. Quản lý dữ liệu           | Đã triển khai; CRUD phim và lịch đã được kiểm thử. Module form chung có search/filter/pagination/detail; dữ liệu tài chính chỉ đọc và có workflow đối soát.                                                                                         |
| 6. Đặt vé và giữ ghế         | Đã triển khai và kiểm thử MySQL. Giữ 10 phút, polling 3 giây, transaction/khóa showtime, unique inventory, ngăn đặt trùng.                                                                                                                          |
| 7. Combo, ưu đãi, thanh toán | Đã bổ sung VietQR động/QR cá nhân, cấu hình DB, biên lai private, Admin đối soát và hoàn tiền khi muộn. Integration MySQL và E2E VietQR đạt. Mock đã kiểm thử E2E. Adapter VNPay/MoMo Sandbox có cấu hình/chữ ký, chưa kiểm thử merchant bên ngoài. |
| 8. Vé điện tử                | QR HMAC, tạo một vé/đơn, check-in một lần, tải SVG và in đã triển khai. SMTP có code nhưng chưa kiểm thử dịch vụ.                                                                                                                                   |
| 9. Admin và Staff            | Đã triển khai. Dashboard dữ liệu DB, biểu đồ, CSV, CRUD, phân công Staff, tra cứu và hỗ trợ qua notification, check-in. E2E Admin/Staff đạt.                                                                                                        |
| 10. Kiểm thử, bảo mật        | Lint/typecheck/build + 46 Vitest + 7 E2E đạt. Rate limit dùng khóa MySQL; dependency được khóa và vá. Chưa có load test/pentest độc lập.                                                                                                            |
| 11. Tài liệu                 | Hoàn thành bộ tài liệu tiếng Việt, sơ đồ Mermaid, hướng dẫn cài đặt/kiểm thử/triển khai, cấu hình mẫu và nguồn ảnh.                                                                                                                                 |

## Dữ liệu và môi trường hiện tại

- 20 phim nguyên bản minh họa, 10 thể loại, diễn viên/đạo diễn, 5 rạp, 15 phòng, 960 ghế.
- 630 suất cho một cửa sổ 14 ngày; seed chạy ở hai ngày khác nhau đã được sửa tái sử dụng lịch. Các suất seed trùng chưa có giao dịch trước đây đã được **tắt**, không xóa lịch sử. Vì vậy tổng số hàng showtimes có thể lớn hơn 630; không có nhóm suất hoạt động trùng thời điểm bắt đầu.
- 10 combo, 5 mã ưu đãi, 20 khách hàng + Admin + Staff, 45 đơn/doanh thu/vé đã sử dụng mẫu.
- Admin `admin@cinestar.local`, Staff `staff@cinestar.local`, Customer `customer@cinestar.local`. Mật khẩu chỉ lấy từ SEED_PASSWORD trong `.env`; không ghi vào tài liệu hay source.
- MySQL native riêng tại `.runtime/mysql`, socket `/private/tmp/cinestar-mysql.sock`, cổng 3308. Docker daemon chưa hoạt động khi bắt đầu nên không sử dụng DB hệ thống có sẵn.
- Chạy lại DB: `npm run db:local` ở terminal riêng; chạy website: `npm run dev`. Không chạy Docker DB cùng cổng với native DB.
- Ảnh VietQR: `.runtime/vietqr-1440.png`, `vietqr-768.png`, `vietqr-390.png`, `vietqr-settings.png`.
- Ảnh QR cá nhân: `.runtime/personal-qr-1440.png`, `.runtime/personal-qr-390.png` từ DB test; cấu hình thật sau khởi động lại tại `.runtime/personal-payment-settings.png`. Ảnh QR gốc không bị sửa.
- Ảnh QA: `.runtime/website-desktop.png`, `website-tablet.png`, `website-mobile.png`, `ticket-desktop.png`, `admin-desktop.png`. Báo cáo E2E tại `playwright-report/index.html`.

## Chưa được xác minh ngoài môi trường phát triển

| Hạng mục               | Lý do / cách hoàn thiện                                                                                                                             |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| VNPay Sandbox          | Chưa có merchant/TMN code/hash secret. Cấu hình biến môi trường, đăng ký APP_URL HTTPS/IPN và kiểm thử ngân hàng sandbox thực tế.                   |
| MoMo Sandbox           | Chưa có partner/access/secret hợp lệ. Cấu hình và xác minh create/IPN, chữ ký, số tiền, giao dịch lặp với merchant thật.                            |
| Email SMTP             | Chưa có SMTP. Cấu hình SMTP_* rồi gửi thử vé thật; hiện vé luôn có trong tài khoản.                                                                 |
| Camera vật lý          | Công cụ preview tương tác không khả dụng và chưa cấp camera thực. Mã QR được kiểm thử qua payload/backend; cần kiểm tra quét trên thiết bị tại rạp. |
| Docker image/hosting   | Dockerfile/Compose đã tạo; Docker daemon chưa chạy nên chưa build/run container. Làm theo DEPLOYMENT và kiểm tra trên hạ tầng đích.                 |
| Hoàn tiền qua cổng     | Đã có quy trình đối soát thủ công và audit; không có gọi API hoàn tiền tự động. Chỉ xác nhận hoàn tất sau khi xử lý ngoài cổng.                     |
| Tải lớn và email retry | Chưa benchmark/pentest độc lập, chưa worker outbox SMTP. Bổ sung trước khi triển khai kinh doanh quy mô lớn.                                        |

Không dùng dữ liệu thẻ thật cho mock/Sandbox. Phim, địa chỉ, nội dung bài viết và doanh thu seed là dữ liệu minh họa, không phải thông tin phát hành/kinh doanh thực tế.

## Chuẩn bị repository GitHub (01/12/2026)

Đã khởi tạo Git nhánh `main`, đặt origin là `https://github.com/thang100104/cinestar-booking.git`. Trước khi chuẩn bị commit ban đầu, repository từ xa đã được kiểm tra và chưa có nhánh/tag/commit. Kết quả commit/push được xác minh trực tiếp bằng Git và GitHub sau kiểm thử.

- Source, Schema/Migration/Seed Prisma, package.json, package-lock.json và `.env.example` được giữ đầy đủ. Hai migration đã áp dụng được giữ nguyên từng byte.
- Git loại trừ `.env`, `.env.test`, node_modules, `.next`, `.next-test`, `.runtime`, Database/dumps, storage/uploads/receipts, QR ngân hàng cá nhân, log và file khóa bí mật. Các file trên máy vẫn giữ nguyên; không xóa dữ liệu MySQL hiện tại.
- Đã thêm `.gitattributes`, Node.js 24/npm 11 và [hướng dẫn PowerShell trên Windows](WINDOWS.md). Lockfile vẫn có các gói native Windows; các path source đã kiểm tra không trùng tên theo hoa/thường hoặc chứa tên không hợp lệ trên Windows. Chưa chạy trên máy Windows thực.
- `next-env.d.ts` là file Next.js tự sinh nên không commit. Typecheck tự chạy `next typegen` trước `tsc`. Bản xuất source không kèm `.env`/QR cá nhân đã typecheck thành công bằng dependency đang cài trên máy.
- E2E QR cố định tự sinh fixture JPEG có tên `.png`, giữ kiểm tra MIME/nguyên byte và các kịch bản duyệt tiền; không cần QR cá nhân khi clone.
- Gitleaks 8.30.1 đã kiểm tra nội dung staged và không phát hiện bí mật; đối chiếu riêng với các giá trị nhạy cảm của môi trường cục bộ và hash ảnh QR cũng không phát hiện dữ liệu riêng bị stage. Quét lại source và lịch sử commit trước push.

Vòng E2E Git trước đạt 5/7, hai bài dừng tại chuyển trang thanh toán/vé sau API thành công. Đã chuyển riêng hai chặng sau khi tạo payment và mock thành công sang điều hướng document để tránh transition bị treo; cơ chế duyệt VietQR/phát hành vé không đổi. Vòng cuối **7/7 E2E đạt**, khoảng 11,4 phút, gồm cả QR tổng hợp, Admin duyệt và hết hạn/hoàn tiền. **Lint, typecheck có Next typegen, 46/46 unit/integration và production build đều đạt lại trên source cuối** trước commit. Không dùng force push.
