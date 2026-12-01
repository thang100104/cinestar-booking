# REST API CineStar

Base URL: `http://localhost:2006/api`. JSON UTF-8, thời gian ISO 8601 UTC, tiền số nguyên VNĐ. Giao diện đổi sang Asia/Ho_Chi_Minh. Cookie `cinestar_session` là HttpOnly; token không trả trong JSON. Các API cá nhân không cache.

## Quy ước

Mutation POST/PATCH/DELETE cần `Content-Type: application/json` và `Origin` trùng APP_URL. Trình duyệt tự gửi Origin. Ngoại lệ: IPN cổng thanh toán cần chữ ký thay Origin. Upload dùng multipart/form-data.

Thành công: 200 hoặc 201 khi tạo. Validation: 422; JSON quá lớn: 413; chưa đăng nhập: 401; không có quyền/Origin sai: 403; không tìm thấy hoặc không sở hữu: 404; xung đột ghế/lịch/dữ liệu unique: 409; giới hạn tần suất: 429; dịch vụ chưa cấu hình: 503. Lỗi có dạng `{ "error": "Thông báo tiếng Việt", "code": "..." }`; code có thể vắng với lỗi ràng buộc DB.

Danh sách phim và Admin: `page` từ 1, `limit` 1–100, `q` tối đa 100 ký tự, `sort=newest|oldest|title`. Kết quả `{items,total,page,limit}`. Admin sắp xếp theo thời gian tạo; danh mục phim hỗ trợ tên A–Z. API suất chiếu giới hạn 200 kết quả, nên lọc ngày/phim/rạp khi dùng.

## Công khai

| Method | Đường dẫn            | Chức năng                                     |
| ------ | -------------------- | --------------------------------------------- |
| GET    | /health              | Kiểm tra DB                                   |
| GET    | /home                | Phim, banner, rạp, ưu đãi, thể loại từ DB     |
| GET    | /movies              | Tìm kiếm, phân trang; status, genre           |
| GET    | /movies/:idOrSlug    | Chi tiết, đoàn phim, đánh giá hiển thị        |
| GET    | /genres              | Thể loại                                      |
| GET    | /cinemas             | Rạp, phòng, số ghế                            |
| GET    | /showtimes           | movieId, cinemaId, date=YYYY-MM-DD            |
| GET    | /showtimes/:id/seats | Sơ đồ động, giá, status, owned                |
| GET    | /combos              | Combo đang bán                                |
| GET    | /promotions          | Ưu đãi đang hiệu lực                          |
| GET    | /settings            | Chỉ cấu hình nội dung công khai được cho phép |
| GET    | /payment-methods     | Các phương thức được cấu hình, không lộ khóa  |

Trạng thái ghế: AVAILABLE, HELD, BOOKED, DISABLED. Đang chọn là trạng thái cục bộ UI; owned cho biết hold của tài khoản hiện tại. Đọc sơ đồ có transaction giải phóng hold hết hạn.

## Xác thực

| Method | Đường dẫn      | Body / kết quả                      |
| ------ | -------------- | ----------------------------------- |
| POST   | /auth/register | name, email, password (10–72 ký tự) |
| POST   | /auth/login    | email, password                     |
| GET    | /auth/me       | Người dùng an toàn hoặc null        |
| POST   | /auth/logout   | Hủy phiên hiện tại                  |

Đăng ký tạo CUSTOMER. Mật khẩu bcrypt cost 12. Rate limit đăng nhập theo email, đăng ký theo nguồn và giới hạn chung theo nguồn. TRUST_PROXY chỉ bật khi reverse proxy xóa và đặt lại x-forwarded-for; khi false, các truy cập trực tiếp dùng chung bucket nguồn. Các API cá nhân có thêm bucket user 240 yêu cầu/phút; tạo hold 20/phút; check-in 40/phút.

## Cá nhân và đặt vé

| Method      | Đường dẫn                    | Body / điều kiện                              |
| ----------- | ---------------------------- | --------------------------------------------- |
| GET/PATCH   | /account                     | Đọc tài khoản; sửa name, phone, avatar        |
| POST        | /account/password            | currentPassword, password; kết thúc mọi phiên |
| POST        | /notifications/read          | Đánh dấu thông báo của mình đã đọc            |
| GET         | /favorites                   | Danh sách movieId đã lưu                      |
| POST/DELETE | /favorites/:movieId          | Thêm/bỏ yêu thích                             |
| POST        | /movies/:id/reviews          | rating 1–5, content; phải có vé phim đã chiếu |
| POST        | /seat-holds                  | showtimeId, seatIds (1–8, không trùng)        |
| DELETE      | /seat-holds/:id              | Chỉ chủ sở hữu                                |
| POST        | /bookings                    | holdId, combos[], promotionCode tùy chọn      |
| GET         | /bookings                    | Đơn của mình, phân trang                      |
| GET         | /bookings/:id                | Chỉ chủ sở hữu                                |
| POST        | /bookings/:id/cancel         | Trước giờ chiếu ít nhất 2 giờ, chưa dùng      |
| POST        | /payments                    | bookingId, provider=mock/vnpay/momo           |
| GET         | /payments/:id                | Chỉ chủ sở hữu                                |
| POST        | /payments/:id/simulate       | outcome=success/failure; mock development     |
| GET         | /tickets/:bookingId          | Chi tiết vé, QR data URL và payload có chữ ký |
| GET         | /tickets/:bookingId/download | SVG vé chứa chi tiết và QR                    |
| POST        | /uploads                     | file ảnh PNG/JPEG/WebP, tối đa 3 MB           |

Ví dụ tạo đơn (không gửi giá):

```json
{
  "holdId": "id-do-backend-tra-ve",
  "combos": [{ "comboId": "combo-0", "quantity": 1 }],
  "promotionCode": "CINE20"
}
```

Tạo đơn lặp lại trong cùng hold trả đơn PENDING hiện có. Muốn đổi ghế/combo/mã sau khi đã xác nhận đơn, hủy hold và tạo lại; UI có nút chỉnh sửa lựa chọn. Số tiền được tính từ DB, không sử dụng tổng tiền của frontend.

## Cổng thanh toán

- GET `/payments/vnpay/ipn`: xác thực HMAC SHA-512, merchant, số tiền và trạng thái giao dịch. Trả RspCode=00 khi đã tiếp nhận thành công. Query giữ đúng encoding và dấu cộng theo đặc tả VNPay.
- POST `/payments/momo/ipn`: xác thực HMAC SHA-256 và partnerCode, số tiền; trả resultCode=0 sau commit.
- Redirect `/payment/return?bookingId=...` chỉ hiển thị/truy vấn trạng thái; không xác nhận thanh toán dựa vào query của trình duyệt.
- Callback lặp trả kết quả hiện tại, không tạo vé hoặc điểm lần hai. Tiền đến sau hết hạn tạo REFUND_PENDING.
- Adapter hiện chỉ trỏ đến Sandbox, chưa kiểm thử thực tế nếu chưa có merchant hợp lệ.

Tham khảo chính thức: [VNPay 2.1.0](https://sandbox.vnpayment.vn/apis/docs/thanh-toan-pay/pay.html), [MoMo tạo giao dịch](https://developers.momo.vn/v3/docs/payment/api/payment-api/init/), [MoMo notification](https://developers.momo.vn/v3/docs/payment/api/result-handling/notification/). Không coi unit test chữ ký là xác nhận đã tích hợp merchant end-to-end.

## Staff / Admin

| Method           | Đường dẫn                    | Quyền                                               |
| ---------------- | ---------------------------- | --------------------------------------------------- |
| GET              | /staff/cinemas               | Rạp được phân công; Admin xem tất cả                |
| GET              | /staff/bookings              | Tìm mã đơn/mã vé/email; giới hạn rạp                |
| POST             | /staff/check-in              | payload QR; STAFF/ADMIN, đúng rạp và thời gian      |
| POST             | /staff/support               | bookingId, message; thông báo đến khách của rạp     |
| GET              | /admin/meta                  | Mô tả module và biểu mẫu                            |
| GET              | /admin/dashboard             | Doanh thu, số vé, khách, lấp đầy, top, biểu đồ      |
| GET              | /admin/reports               | CSV, from/to ngày Việt Nam, tối đa 10.000 giao dịch |
| GET/POST         | /admin/:module               | Danh sách hoặc tạo mới                              |
| GET/PATCH/DELETE | /admin/:module/:id           | Chi tiết, sửa hoặc xóa phù hợp                      |
| POST             | /admin/refunds/:id/reconcile | reference; xác nhận đã đối soát ngoài cổng          |

Module: movies, genres, actors, directors, cinemas, rooms, seat-types, seats, showtimes, prices, bookings, payments, refunds, users, staff, promotions, combos, banners, reviews, logs, settings.

bookings/payments/refunds/staff/logs là danh sách đọc; staff được quản lý qua users với role STAFF và cinemaId; refunds có thao tác đối soát riêng. reviews chỉ ẩn/hiện, không tạo đánh giá giả từ Admin. Giao dịch tài chính và nhật ký không có xóa tùy tiện. Movies/cinemas soft delete; rooms/seats/showtimes/combos/promotions/banners ngừng hoạt động. Suất đã có lịch sử đặt không sửa. Tạo/cập nhật phòng và ghế kiểm tra lịch, hold và dữ liệu giao dịch liên quan.

Mọi API `/admin/*` kiểm tra ADMIN tại backend, kể cả CSV, metadata và chi tiết. Không dựa vào việc ẩn menu để bảo vệ dữ liệu.

## Chuyển khoản VietQR

`POST /payments` nhận thêm provider=`vietqr`. `GET /payment-methods` thêm boolean `vietqr`; không công bố tài khoản nhận tiền tại endpoint này. `GET /payments/:id` của chủ đơn thêm bankTransfer snapshot, qrImage, danh sách receipt (không chứa filename) và serverTime, đồng thời xử lý hết hạn giữ ghế.

| Method    | Endpoint                         | Quyền / tác dụng                                                                               |
| --------- | -------------------------------- | ---------------------------------------------------------------------------------------------- |
| POST      | /payments/:id/declare            | Chủ đơn; chỉ ghi submittedAt, không xác nhận tiền                                              |
| POST      | /payments/:id/receipts           | Chủ đơn; multipart field file PNG/JPEG/WebP, tối đa 3 MB/ảnh và 5 ảnh/giao dịch                |
| GET       | /payment-receipts/:id            | Chủ đơn hoặc Admin; ảnh private/no-store                                                       |
| GET/PATCH | /admin/payment-settings          | Chỉ Admin; cấu hình DB, audit, không chứa khóa gateway                                         |
| POST      | /admin/payment-settings/qr       | Chỉ Admin; multipart file, trả URL ảnh QR công khai                                            |
| GET       | /admin/bank-transfers            | Chỉ Admin; q, page, limit, status=PENDING/SUCCEEDED/FAILED/EXPIRED/REFUND_PENDING/REFUNDED/ALL |
| POST      | /admin/bank-transfers/:id/review | Chỉ Admin; transaction, số tiền chính xác, mã ngân hàng unique, audit                          |

PATCH cấu hình nhận `{enabled, bankBin, bankName, accountNumber, accountName, qrMode:"DYNAMIC"|"STATIC", staticQrUrl:null|"/uploads/uuid.png", instructions}`. QR STATIC yêu cầu ảnh đã tải lên tồn tại.

Review xác nhận: `{outcome:"confirm", amount:<số nguyên VNĐ thực nhận>, bankReference:<mã giao dịch ngân hàng>, note:<ít nhất 5 ký tự>, verified:true}`. Từ chối: `{outcome:"reject", note:<lý do>}`. Amount sai trả 400; chưa verified trả 422; mã giao dịch dùng ở đơn khác trả 409; không có quyền 401/403, không sở hữu 404. Tiền đến muộn trả REFUND_PENDING, không có vé. Không có endpoint SePay/payOS tự xác nhận khi chưa cấu hình adapter. Xem [VIETQR](VIETQR.md).
