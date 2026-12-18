# Báo cáo kiểm thử CineStar

## Bổ sung AI đề xuất lịch chiếu — 17/12/2026

| Kiểm tra                 | Kết quả cuối                                                                                           |
| ------------------------ | ------------------------------------------------------------------------------------------------------ |
| `npm run lint`           | Đạt, không warning source                                                                              |
| `npm run typecheck`      | Đạt                                                                                                    |
| `npm test`               | **100/100**: 45 Unit và 55 Integration trên MySQL `cinestar_test`                                      |
| `npm run test:e2e`       | **15/15**, 0 retry/skip/flaky; 8,1 phút; gồm website chính cổng 2006                                   |
| `npm run build`          | Đạt; artifact có module AI và CSS sửa responsive                                                       |
| Production smoke         | HTTP 200, DB connected, mock tắt, CSP đúng, API Admin 401                                              |
| VietQR cá nhân cổng 2006 | Bật STATIC, ảnh nguyên byte/MIME JPEG, API cấu hình 401                                                |
| Database chính           | 45 bảng, 4 migration, 0 PAID thiếu vé, 0 BOOKED thiếu bookingId; AI mặc định tắt, không tạo lịch chính |
| Quét source              | Không phát hiện bí mật; env, QR cá nhân, receipts và runtime vẫn bị Git ignore                         |
| OpenAI thực tế           | **Chưa kiểm thử**: chưa cấu hình key/model; không có lời gọi provider thật trong các bài test          |

14 Unit mới kiểm tra múi giờ/lead time/giá nguyên, ngày phát hành, xung đột vệ sinh phòng, đề xuất tự trùng, Responses strict schema/store:false, dữ liệu tổng hợp, thiếu key, refusal/incomplete, phạm vi phim/giờ, phản hồi lặp và HTTP 429. 11 Integration mới kiểm tra quyền Admin, proposal không tự tạo lịch, duyệt đồng thời/idempotency, rollback cả nhóm, revision, từ chối, nhả lease khi lỗi AI, lịch nền 24 giờ, hai generator tranh lease, đổi cấu hình khi AI đang chạy và pending không bị che bởi hơn 100 lịch sử mới hơn.

E2E AI dùng **fixture rõ nhãn** trong database test: chưa duyệt không có showtime; duyệt tạo đúng giá và kho ghế; gửi lại không trùng; từ chối lưu lý do và không tạo lịch; kiểm tra 401/403 và mobile 390px. Không có hook giả lập AI trong production. Lịch nền với provider thật, chất lượng dự báo, native Windows và dịch vụ ngoài chưa được nghiệm thu.

Các vòng trước không tính là đạt: focused E2E đầu lỗi chia sẻ cookie trong test; vòng tiếp theo phát hiện tràn nút mobile và đã sửa CSS; vòng full trước đạt 14/15 nhưng smoke cổng 2006 lỗi vì server tạm dừng khi build. Sau phiên gián đoạn MySQL đã dừng, smoke ban đầu chưa kết nối được; khởi động lại bằng dữ liệu hiện có rồi kiểm tra lại đạt. Vòng full cuối **15/15** không retry. Log/trace riêng tư nằm trong `.runtime`/`test-results`, không đưa lên Git.

Bằng chứng: [ai-showtime-tests.json](evidence/ai-showtime-tests.json), [hướng dẫn AI](AI_SHOWTIMES.md), [ma trận mở rộng](REQUIREMENTS_TRACEABILITY_MATRIX.md). Không đổi kết luận **22/23 FR** hoặc coi AI là FR24.

## Đợt FR01–FR23 trước khi bổ sung AI

Đợt kiểm tra **03–17/12/2026** (Asia/Ho_Chi_Minh). Phạm vi bắt buộc: FR01–FR23, giữ nguyên mã/tên yêu cầu. Chức năng mở rộng không cộng vào mẫu số 23.

**Kết quả: 22/23 FR Hoàn thành; FR14 Chưa hoàn thiện ở mức nghiệm thu merchant bên ngoài.** 75/75 Unit/Integration và 14/14 E2E đạt trên source cuối; không dùng retry, không skip. Các giới hạn bên ngoài được giữ rõ trong báo cáo.

## Môi trường và dữ liệu

- macOS, Node.js 24/npm 11, Next.js/React/Prisma theo lockfile; MySQL thật tại cổng 3308.
- Website chính: `http://localhost:2006`, Database `cinestar`. Test mutation chỉ dùng `cinestar_test`, E2E cổng 2007 và build riêng `.next-test`.
- Không reset/xóa DB chính. Không thay MySQL bằng dữ liệu cố định trong giao diện. Fixture có ID ngẫu nhiên, giữ lại trong DB test để truy vết.
- DB chính có **42 bảng nghiệp vụ + `_prisma_migrations`**. Hai migration `202611280001_init` và `202611300001_vietqr` đã áp dụng và checksum khớp file SQL. Có một bản ghi migration VietQR cũ đã rollback; không coi bản ghi lịch sử đó là migration đang lỗi. Không cần migration mới vì dùng các bảng/trạng thái hiện có.
- Truy vấn chỉ đọc ngày 03/12, 09/12 và 17/12: **0 đơn PAID thiếu vé**, **0 inventory BOOKED thiếu bookingId**. Các unique index thực có trong MySQL: `(showtimeId,seatId)`, `(roomId,row,number)`, `tickets.bookingId/code`, `payments.transactionId/providerReference`.
- QR cá nhân được giữ nguyên byte/MIME JPEG, cấu hình STATIC còn lưu; health HTTP 200/MySQL connected, API cấu hình Admin trả 401 khi chưa đăng nhập. Không đưa ảnh QR, tài khoản ngân hàng, biên lai hoặc .env vào báo cáo/source Git.

## Kết quả chạy lệnh

Lint, typecheck, production build và smoke đạt ngày 09/12 sau bản sửa mobile FR20. Unit/Integration và E2E chạy lại ngày 17/12 trên cùng source không đổi; lịch chiếu fixture được làm mới chỉ trong cinestar_test. Thời gian check và hash source được giữ trong bằng chứng máy đọc. Không thay source trong vòng E2E cuối.

| Kiểm tra                                                 | Kết quả hiện tại                                                                 | Bằng chứng cục bộ                                              |
| -------------------------------------------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `npm run lint`                                           | Đạt, không warning ở vòng đã chạy                                                | `.runtime/fr-lint.log`                                         |
| `npm run typecheck`                                      | Đạt, có `next typegen`                                                           | `.runtime/fr-typecheck.log`                                    |
| `npm test`                                               | **75/75 đạt: 31 Unit + 44 Integration**                                          | `.runtime/fr-vitest.json`, `.runtime/fr-tests.log`             |
| `npm run test:e2e`                                       | **14/14 đạt cùng vòng, 0 retry/skip/flaky**, khoảng 9,8 phút                     | `test-results/e2e-results.json`; log `.runtime/fr-e2e-*.log`   |
| `npm run build`                                          | **Đạt trên source cuối**: compiler, TypeScript, tạo trang production             | `.runtime/fr-build.log`                                        |
| Production smoke                                         | **Đạt** HTTP 200/MySQL, mock tắt, VietQR bật, guard Admin/CSP; cổng 2008 đã dừng | Website tạm 2008, dừng sau smoke                               |
| Native Windows                                           | **Chưa kiểm thử** trên máy Windows thực                                          | Rà cấu hình/path/lockfile, hướng dẫn PowerShell tại WINDOWS.md |
| Merchant VNPay/MoMo, ngân hàng thật, webhook SePay/payOS | **Chưa kiểm thử / chưa tích hợp đầy đủ**                                         | Không có credential merchant hiện tại; không suy ra từ mock    |

Bằng chứng đã lọc để chia sẻ được xuất bằng [export-test-evidence.mjs](../scripts/export-test-evidence.mjs) thành [functional-tests.json](evidence/functional-tests.json), gồm tên test/kết quả/thời lượng và SHA-256 source. Script chỉ xuất khi Unit/Integration/E2E và lint/typecheck/build đều thành công; không sao chép lỗi thô, body HTTP, trace, cookie hay biến môi trường.

## Các tình huống nghiệp vụ trọng yếu

| Tình huống                                        | Kết quả mong đợi và đã kiểm tra trong Integration                                                                                                                                 | E2E vòng cuối                                        |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Hai khách cùng một ghế                            | Khóa suất MySQL; một hold thành công, một bị từ chối; chỉ một inventory HELD/BOOKED và một vé cuối cùng                                                                           | Đạt E2E; đối chiếu E3–E8 trong ma trận               |
| Hold đủ 10 phút / hết hạn                         | Hạn 600 giây không gia hạn khi tạo đơn/payment/biên lai; request/polling đồng bộ EXPIRED, nhả ghế                                                                                 | Đạt E2E; đối chiếu E3–E8 trong ma trận               |
| Thanh toán sau hết hạn, ghế đã được khách mới giữ | REFUND_PENDING + đúng một Refund; không tạo vé hoặc giành lại ghế/hold của khách mới                                                                                              | Đạt E2E; đối chiếu E3–E8 trong ma trận               |
| Callback đồng thời/lặp                            | Chỉ một vé, một lượt promo, một lần cộng điểm; duplicate không lặp side effect                                                                                                    | Đạt E2E; đối chiếu E3–E8 trong ma trận               |
| Sai số tiền / sai quyền                           | Không xác nhận đơn; owner/Admin kiểm tra tại API và service tài chính                                                                                                             | Đạt E2E; đối chiếu E3–E8 trong ma trận               |
| “Tôi đã chuyển khoản” / gửi ảnh                   | Payment vẫn PENDING, không BOOKED, không vé/check-in QR; receipt chỉ owner/Admin                                                                                                  | Đạt E2E; đối chiếu E3–E8 trong ma trận               |
| Admin đối chiếu đúng tiền VietQR                  | Cùng transaction cập nhật paid/hold/ghế/vé/điểm/audit; không dùng một mã ngân hàng cho hai giao dịch                                                                              | Đạt E2E; đối chiếu E3–E8 trong ma trận               |
| Ngân hàng đã xác nhận, INSERT vé thất bại         | MySQL trigger test gây lỗi INSERT thật; rollback bán ghế/vé/promo/điểm, transaction bù ghi paidAt/reference + REFUND_PENDING, nhả ghế, thông báo, audit; duplicate chỉ một Refund | Đạt E2E; đối chiếu E3–E8 trong ma trận               |
| Cấu hình ký QR sai                                | Không commit vé không dùng được; chuyển đối soát hoàn tiền                                                                                                                        | Đã có Integration, không có E2E cấu hình secret hỏng |
| Hủy đơn trước thanh toán / tiền đến sau hủy       | Đóng payment chờ; tiền đến sau chỉ đối soát hoàn                                                                                                                                  | Đạt E2E; đối chiếu E3–E8 trong ma trận               |
| Hủy vé đã trả tiền                                | Vé CANCELLED, ghế AVAILABLE, thu hồi điểm đúng một lần, Refund PENDING; Admin chỉ ghi REFUNDED sau khi đã hoàn ngoài hệ thống                                                     | Đạt E2E; đối chiếu E3–E8 trong ma trận               |
| Lỗi tạo booking                                   | Không lưu đơn/chi tiết dở dang; giữ hold hợp lệ để thử lại                                                                                                                        | Integration đạt                                      |
| Lookup/history                                    | Không đọc đơn/payment người khác; timeline bền vững có thời gian, không lộ actor/metadata riêng tư                                                                                | Đạt E2E; đối chiếu E3–E8 trong ma trận               |

Không chờ 10 phút thực cho từng kịch bản: Unit kiểm tra biên 600 giây; Integration/E2E chỉ dịch hạn của fixture test về quá khứ rồi kiểm chứng cùng logic hết hạn thật. Không sửa đồng hồ hoặc hạn của DB chính.

Trigger tạo lỗi chỉ dành cho `cinestar_test`, kiểm tra cả URL DB và `SELECT DATABASE()`, cố định tên bảng/schema, kiểm tra ID fixture và dọn trong `finally`. MySQL bật binlog yêu cầu quyền quản trị để tạo trigger; helper dùng root từ môi trường/.env cục bộ hoặc Docker Compose, không cấp thêm quyền ứng dụng, không thay biến MySQL toàn cục, không log mật khẩu. Máy chạy test cần mysql CLI hoặc Docker Compose như hướng dẫn TESTING.md.

## Chức năng mở rộng (ghi riêng)

Các nhóm E2/E9/E10/E11 đã đạt trong vòng cuối; phần camera vật lý, SMTP và native Windows vẫn chưa kiểm thử.

| Nhóm                            | Backend/DB và bằng chứng                                                                             | Giới hạn                                                                                |
| ------------------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Đăng ký / đăng nhập / đăng xuất | E2E API/UI, cookie HttpOnly, bcrypt, session DB; không passwordHash trong JSON                       | Không nghiệm thu OAuth/khôi phục mật khẩu vì không thuộc chức năng hiện có được yêu cầu |
| Phân quyền / ownership / CSRF   | E2E 401/403/404, nguồn Origin, Staff chỉ rạp được phân công; Integration race rate limit             | Chưa pentest độc lập                                                                    |
| Quản lý rạp                     | API tạo + bảng UI/DB xác nhận; danh mục rạp thật                                                     | Không cộng vào FR02 phòng chiếu                                                         |
| Người dùng / nhân viên          | Admin tạo Staff, phân công rạp, login thực, Staff bị chặn Admin; UI users/staff và CinemaStaff DB    | Chưa kiểm thử mọi tổ hợp thay đổi quyền đồng thời                                       |
| Khuyến mãi                      | Unit giá/trần/hạn; Integration lượt dùng toàn cục/cá nhân đồng thời; E2E áp mã và CRUD bảng quản trị | Giá tính server; không dùng giá từ client                                               |
| Combo                           | Unit validation; Integration tiền/quantity; E2E thêm combo vào đơn và CRUD API/UI                    | Dữ liệu test tổng hợp                                                                   |
| Thống kê doanh thu / CSV        | Integration dashboard; E2E so sánh revenue với aggregate Payment SUCCEEDED MySQL và tải CSV          | Chưa benchmark dữ liệu lớn                                                              |
| Quét QR vé điện tử              | Unit chữ ký, Integration check-in đồng thời/khác rạp, E2E dán QR thật từ vé để check-in UI một lần   | **Camera vật lý chưa kiểm thử**                                                         |
| SMTP                            | Có nhánh gửi email sau commit; lỗi gửi không rollback giao dịch tài chính                            | **Dịch vụ gửi SMTP chưa kiểm thử**, không coi lỗi email là đã mất vé trong DB           |

## Phân biệt các loại thanh toán

| Loại                        | Hành vi hiện tại                                                                                 | Mức kiểm chứng                                                                       |
| --------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| VietQR thủ công             | QR động hoặc ảnh tĩnh; khách chuyển bằng ứng dụng ngân hàng; Admin đối chiếu sao kê rồi xác nhận | Unit/Integration và E2E local với tài khoản/biên lai tổng hợp; chưa chuyển tiền thật |
| Mock                        | Khách mô phỏng thành công/thất bại; chỉ development, production luôn tắt                         | Đã kiểm thử server/UI và guard production                                            |
| VNPay/MoMo Sandbox          | Adapter tạo yêu cầu/kiểm chữ ký IPN, return URL không tự xác nhận                                | Unit chữ ký; **chưa nghiệm thu merchant Sandbox qua cổng thật**                      |
| SePay/payOS tự động thực tế | Mới có hợp đồng adapter/event; chưa mở HTTP webhook thanh toán tự động                           | **Chưa có** luồng tự động thực tế; không báo hoàn thành                              |
| Hoàn tiền                   | Ghi nhận Refund, Admin xác nhận sau khi hoàn ngoài hệ thống                                      | Workflow DB/UI kiểm thử bằng fixture; không tự chuyển tiền hoàn                      |

## Các vòng lỗi và cách xử lý

- Vòng đầu bổ sung Integration phát hiện CREATE TRIGGER không chạy qua prepared statement MySQL; dùng CLI và quyền root giới hạn ở test schema, không đổi cấu hình MySQL toàn cục. Sau sửa: 74/74 đạt; bổ sung FR20 đạt 75/75.
- Vòng E2E ngày 01/12 bị gián đoạn trước khi có báo cáo đầy đủ; một luồng đặt vé hết timeout tổng 150 giây ở development. Không tính vòng đó là đạt toàn bộ.
- Vòng ngày 03/12 gặp Chrome hệ thống timeout khởi động và bài test đọc response body sau khi document đã chuyển trang. Dùng Chromium khớp Playwright; xác minh trạng thái bền vững bằng API sau điều hướng, vẫn kiểm tra settlement HTTP và vé thật. Vòng cuối 14/14 đạt bằng Chromium khớp Playwright, không retry/skip. Vòng dùng Chrome hệ thống trước đó dừng với 5 đạt/2 lỗi harness/6 chưa hoàn thành; một vòng đã dừng để bổ sung phân trang FR20. Không tính các vòng gián đoạn là đạt toàn bộ.
- Hai vòng tiếp theo dừng sau 6/14 và 3/14 bài đạt khi phiên làm việc bị ngắt, không có JSON tổng kết; đã kiểm tra tiến trình, khởi động lại MySQL hiện có và chạy lại đầy đủ. Không tính vòng bị ngắt là kết quả hoàn thành.
- Vòng đầu ngày 09/12 đạt 12/14. FR20 đã qua phân trang/lọc/ownership nhưng tràn ngang ở mobile: grid bị menu tài khoản đẩy rộng tới 779 px trên viewport 390 px. Đã thêm `min-width: 0` cho phần tử con của account grid; chạy riêng FR20 đạt 1/1, không bỏ kiểm tra overflow. Bài VietQR chờ trạng thái quá 20 giây trong vòng có reload CSS, dù ảnh cuối đã hiển thị FAILED; không sửa polling hoặc nới assertion chỉ từ kết quả đó, chạy lại toàn bộ trên source cố định. Log/trace vòng lỗi được giữ riêng trong `.runtime`.

- Vòng nguồn cố định ngày 09/12 gặp ERR_NETWORK_IO_SUSPENDED ngay page.goto đầu tiên rồi bị ngắt sau 7 bài khác đạt, chưa có JSON tổng kết. Ngày 17/12 chạy lại với fixture lịch mới và caffeinate tạm thời trong thời gian test; không kết luận lỗi mạng đó là lỗi nghiệp vụ, không tính vòng gián đoạn là đạt.

## Kết luận

**22/23 FR Hoàn thành**, có source/API/MySQL và bằng chứng truy vết. FR14 vẫn **Chưa hoàn thiện** ở mức nghiệm thu merchant bên ngoài; không đổi tên/phạm vi yêu cầu để tính mock thành thanh toán thực tế. Báo cáo Windows/camera/SMTP/merchant/tải lớn giữ đúng giới hạn kiểm chứng.
