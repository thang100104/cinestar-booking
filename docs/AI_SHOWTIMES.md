# AI phân tích và đề xuất lịch chiếu

Đây là chức năng mở rộng, không thay đổi phạm vi FR01–FR23. AI phân tích nhu cầu để tạo **đề xuất**, Admin duyệt mới tạo suất chiếu và kho ghế thật trong MySQL. Không tự xác nhận thanh toán hay phát hành vé.

## Cấu hình

Áp dụng migration cộng thêm bằng `npm run db:migrate`, sau đó `npm run db:generate`. Không reset hoặc seed lại database chính. Hai migration ngày 17/12/2026 thêm `showtime_automation` và `showtime_proposals`.

Tự điền `OPENAI_API_KEY` và `OPENAI_SCHEDULE_MODEL` trong `.env`, dùng model tài khoản có quyền truy cập và hỗ trợ Structured Outputs. Không gửi khóa vào chat, không đưa `.env` lên Git. Khởi động lại `npm run dev` hoặc production server sau khi đổi biến môi trường. Cách cấu hình giống nhau trên Windows/macOS, không cần lệnh shell riêng của Unix.

Vào **Admin → AI đề xuất lịch chiếu** (`/admin/showtime-automation`): chọn phòng/phim, số ngày 1–30, thời gian báo trước và tối đa 6 khung giờ với giá nguyên VNĐ. Bỏ trống danh sách phòng/phim nghĩa là chọn tất cả tài nguyên đang hoạt động (tối đa 100 mỗi loại). Lưu trước khi tạo đề xuất. Mặc định tự động tắt.

Bấm tạo đề xuất để phân tích ngay, hoặc bật tự tạo để server kiểm tra định kỳ. Khi bật, vòng kiểm tra chạy mỗi phút, lượt phân tích thành công tiếp theo sau 24 giờ; lỗi thử lại sau 1 giờ. Có đề xuất chờ duyệt thì không gọi AI tiếp. Node server phải chạy liên tục; đây không phải cron của hệ điều hành hoặc bảo đảm thực thi trên serverless. `SHOWTIME_WORKER_DISABLED=true` tắt vòng nền, không tắt chức năng tạo thủ công.

## Duyệt và kiểm soát

AI chỉ nhận thông tin phim và số liệu tổng hợp tối đa 2.000 suất trong 60 ngày: thứ, giờ, sức chứa, số ghế đã thanh toán và số mẫu. Không gửi tên khách, email, số tài khoản, biên lai hoặc lịch sử cá nhân. Dữ liệu mẫu ít phải được nêu rõ; đề xuất không phải cam kết doanh thu. API dùng Responses với `store:false`; cờ này không đồng nghĩa với bảo đảm không lưu dữ liệu theo mọi chính sách nhà cung cấp.

Server xác thực JSON, giới hạn phim/giờ, ngày phát hành, lead time, thời lượng phim và thời gian vệ sinh phòng. AI không quyết định giá, không có công cụ gọi API quản trị và không trực tiếp ghi suất chiếu.

Mỗi nhóm đề xuất tối đa 60 suất. Admin mở chi tiết, kiểm tra phim/phòng/giờ/giá và xác nhận duyệt hoặc nhập lý do từ chối. Khi duyệt, server kiểm tra lại quyền, phiên bản cấu hình, trạng thái phim/phòng và xung đột lịch trong transaction. Một nhóm lỗi sẽ rollback toàn bộ nhóm; nhóm đã duyệt có thể gửi lại mà không tạo trùng. Duyệt nhiều nhóm chạy tuần tự; nếu một nhóm lỗi, các nhóm trước đó đã duyệt vẫn được giữ.

Lưu cấu hình mới làm các nhóm chờ cũ hết hiệu lực. Lịch đã công bố vẫn được giữ. Tắt một suất bằng nghiệp vụ quản trị không khiến AI tự lấp lại đúng khung đó. Mọi thay đổi quan trọng có audit log; đề xuất được giữ để đối soát.

## API Admin

| Phương thức | Đường dẫn                                   | Mục đích                                                |
| ----------- | ------------------------------------------- | ------------------------------------------------------- |
| GET/PATCH   | `/api/admin/showtime-automation`            | Đọc/lưu cấu hình và danh sách đề xuất                   |
| POST        | `/api/admin/showtime-automation/generate`   | Tạo đề xuất; body `{revision}`; tối đa 3 lượt/giờ/Admin |
| POST        | `/api/admin/showtime-proposals/:id/approve` | Duyệt transaction và tạo kho ghế                        |
| POST        | `/api/admin/showtime-proposals/:id/reject`  | Từ chối; body `{note}` 5–500 ký tự                      |

Các API yêu cầu phiên Admin; mutation kiểm tra Origin. Không có endpoint công khai nhận API key.

## Kiểm thử và giới hạn nghiệm thu

`tests/showtime-ai.test.ts` kiểm tra thuật toán và adapter OpenAI bằng phản hồi giả lập; `tests/showtime-automation.test.ts` kiểm tra transaction trên MySQL test. `tests/e2e/showtime-ai.spec.ts` dùng đề xuất giả lập lưu trong **cinestar_test** để kiểm tra Admin duyệt/từ chối và kho ghế thật qua UI. Không có chế độ giả lập AI trong production.

Chưa cấu hình key/model thì trả lỗi rõ ràng, không giả kết quả AI và không tạo suất chiếu thay thế. Kết quả gọi OpenAI thực tế phải được nghiệm thu riêng sau khi cấu hình, không suy ra từ kiểm thử giả lập. Database chính không được tự bổ sung lịch khi Admin chưa duyệt.

Tài liệu API chính thức: [Structured Outputs với Responses](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses), [Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create).
