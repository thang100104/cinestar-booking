# Ca sử dụng và luồng xử lý

## Use Case

```mermaid
flowchart LR
    G([Khách truy cập]) --> Browse[Xem / tìm phim, rạp và lịch chiếu]
    G --> Trailer[Xem trailer]
    G --> Auth[Đăng ký / đăng nhập]
    C([Khách hàng]) --> Browse
    C --> Book[Chọn suất, giữ ghế, combo và ưu đãi]
    C --> Pay[Thanh toán và nhận vé QR]
    C --> Account[Tài khoản, lịch sử, yêu thích và điểm]
    C --> Cancel[Hủy vé theo chính sách]
    C --> Review[Đánh giá phim đã mua]
    S([Nhân viên]) --> Checkin[Quét QR / check-in một lần]
    S --> Lookup[Tra cứu đơn thuộc rạp]
    S --> Support[Gửi thông báo hỗ trợ]
    A([Admin]) --> CRUD[Quản lý danh mục và nhân sự]
    A --> Schedule[Tạo lịch không trùng phòng]
    A --> Report[Dashboard và báo cáo CSV]
    A --> Refund[Đối soát hoàn tiền]
    A --> Audit[Xem nhật ký và cấu hình]
```

## Activity Diagram: đặt vé

```mermaid
flowchart TD
    Start([Bắt đầu]) --> Movie[Chọn phim]
    Movie --> Show[Chọn rạp, ngày, suất]
    Show --> Seats[Chọn ghế]
    Seats --> Auth{Đã đăng nhập?}
    Auth -- Chưa --> Login[Đăng nhập] --> Seats
    Auth -- Rồi --> Lock[Transaction khóa suất chiếu]
    Lock --> Available{Ghế còn trống?}
    Available -- Không --> Seats
    Available -- Có --> Hold[Giữ ghế 10 phút]
    Hold --> Combo[Chọn combo]
    Combo --> Price[Tính giá, khuyến mãi tại server]
    Price --> Payment[Khởi tạo payment]
    Payment --> Result{Callback có chữ ký / mock server}
    Result -- Thất bại --> Retry[Thử lại trong hạn giữ]
    Retry --> Payment
    Result -- Thành công --> Valid{Ghế còn trong hạn giữ?}
    Valid -- Có --> Ticket[Commit thanh toán, vé, điểm]
    Valid -- Không --> Refund[Chờ đối soát hoàn tiền]
    Ticket --> QR[Hiển thị QR, tải và in]
    QR --> End([Kết thúc])
    Refund --> End
```

## Sequence Diagram: chống bán trùng và callback lặp

```mermaid
sequenceDiagram
    participant A as Khách A
    participant B as Khách B
    participant API as Next.js API
    participant DB as MySQL
    participant Pay as Cổng Sandbox
    A->>API: POST seat-holds
    API->>DB: BEGIN, SELECT showtime FOR UPDATE
    API->>DB: Dọn hold hết hạn, kiểm tra inventory
    B->>API: POST seat-holds cùng ghế
    API->>DB: Chờ khóa suất chiếu
    API->>DB: Tạo hold, đổi inventory HELD, COMMIT
    API-->>A: 201, expiresAt
    API->>DB: Đọc inventory sau khi có khóa
    API-->>B: 409 ghế đang được giữ
    A->>API: POST bookings, payments
    API->>DB: Tính giá và lưu đơn/payment
    API-->>A: URL thanh toán
    Pay->>API: IPN có chữ ký
    API->>API: Kiểm tra chữ ký và số tiền
    API->>DB: Khóa showtime, kiểm tra hold
    API->>DB: Payment SUCCEEDED, inventory BOOKED, ticket unique
    API->>DB: COMMIT
    Pay->>API: Gửi lại IPN
    API->>DB: Đọc payment đã thành công
    API-->>Pay: OK, không cộng điểm hoặc phát vé lần nữa
```

## Điều kiện nghiệp vụ chính

Khách tối đa 8 ghế/đơn. Ghế đôi tính theo một đơn vị cấu hình. Đóng đặt trực tuyến trước giờ chiếu 5 phút. Hủy trước ít nhất 2 giờ, vé chưa check-in. Check-in đúng rạp và cửa sổ từ -2 giờ đến +30 phút. Đánh giá yêu cầu vé đã thanh toán của phim đã bắt đầu. Không chỉnh suất đã có lịch sử đặt để giữ dữ liệu giao dịch.
