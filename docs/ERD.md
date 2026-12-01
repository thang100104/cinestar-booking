# Sơ đồ quan hệ dữ liệu (ERD)

Nguồn sự thật: `prisma/schema.prisma`. MySQL InnoDB, thời gian UTC, tiền số nguyên VNĐ. Tất cả bảng có createdAt/updatedAt; các bảng tài chính được bảo toàn.

```mermaid
erDiagram
    Role {
        RoleCode code PK
        String name
        DateTime createdAt
        DateTime updatedAt
    }
    Permission {
        String id PK
        String code UK
        String name
        DateTime createdAt
        DateTime updatedAt
    }
    RolePermission {
        RoleCode roleCode
        String permissionId
        DateTime createdAt
        DateTime updatedAt
    }
    User {
        String id PK
        String email UK
        String name
        String passwordHash
        String phone
        String avatar
        RoleCode role
        Int points
        Boolean active
        DateTime deletedAt
        DateTime createdAt
        DateTime updatedAt
    }
    Account {
        String id PK
        String userId
        String provider
        String providerAccountId
        DateTime createdAt
        DateTime updatedAt
    }
    Session {
        String id PK
        String tokenHash UK
        String userId
        DateTime expiresAt
        DateTime createdAt
        DateTime updatedAt
    }
    Movie {
        String id PK
        String slug UK
        String title
        String englishTitle
        String description
        String poster
        String backdrop
        String trailer
        Int duration
        String ageRating
        String country
        DateTime releaseDate
        MovieStatus status
        Boolean featured
        DateTime deletedAt
        DateTime createdAt
        DateTime updatedAt
    }
    Genre {
        String id PK
        String name UK
        DateTime createdAt
        DateTime updatedAt
    }
    MovieGenre {
        String movieId
        String genreId
        DateTime createdAt
        DateTime updatedAt
    }
    Actor {
        String id PK
        String name
        String bio
        DateTime createdAt
        DateTime updatedAt
    }
    Director {
        String id PK
        String name
        String bio
        DateTime createdAt
        DateTime updatedAt
    }
    MovieActor {
        String movieId
        String actorId
        DateTime createdAt
        DateTime updatedAt
    }
    MovieDirector {
        String movieId
        String directorId
        DateTime createdAt
        DateTime updatedAt
    }
    Cinema {
        String id PK
        String name
        String city
        String address
        String image
        Boolean active
        DateTime deletedAt
        DateTime createdAt
        DateTime updatedAt
    }
    CinemaStaff {
        String cinemaId
        String userId
        DateTime createdAt
        DateTime updatedAt
    }
    Room {
        String id PK
        String cinemaId
        String name
        String format
        Int cleaningMinutes
        Boolean active
        DateTime createdAt
        DateTime updatedAt
    }
    SeatType {
        String id PK
        String name UK
        Int surcharge
        DateTime createdAt
        DateTime updatedAt
    }
    Seat {
        String id PK
        String roomId
        String seatTypeId
        String row
        Int number
        Boolean active
        DateTime createdAt
        DateTime updatedAt
    }
    Showtime {
        String id PK
        String movieId
        String roomId
        DateTime startsAt
        DateTime endsAt
        Int basePrice
        Boolean active
        DateTime createdAt
        DateTime updatedAt
    }
    ShowtimeSeat {
        String id PK
        String showtimeId
        String seatId
        SeatStatus status
        String holdId
        String bookingId
        DateTime expiresAt
        DateTime createdAt
        DateTime updatedAt
    }
    TicketPrice {
        String id PK
        String name
        Int amount
        Int dayOfWeek
        Boolean active
        DateTime createdAt
        DateTime updatedAt
    }
    SeatHold {
        String id PK
        String userId
        String showtimeId
        DateTime expiresAt
        HoldStatus status
        DateTime createdAt
        DateTime updatedAt
    }
    Booking {
        String id PK
        String code UK
        String userId
        String showtimeId
        String holdId
        BookingStatus status
        Int subtotal
        Int discount
        Int total
        String promotionId
        DateTime expiresAt
        DateTime createdAt
        DateTime updatedAt
    }
    BookingItem {
        String id PK
        String bookingId
        String seatId
        Int price
        DateTime createdAt
        DateTime updatedAt
    }
    Ticket {
        String id PK
        String code UK
        String bookingId UK
        TicketStatus status
        DateTime checkedInAt
        String checkedInBy
        DateTime createdAt
        DateTime updatedAt
    }
    Payment {
        String id PK
        String transactionId UK
        String bookingId
        String provider
        Int amount
        PaymentStatus status
        String providerReference UK
        DateTime paidAt
        DateTime createdAt
        DateTime updatedAt
    }
    Refund {
        String id PK
        String paymentId
        Int amount
        String status
        String reason
        DateTime createdAt
        DateTime updatedAt
    }
    Combo {
        String id PK
        String name
        String description
        String image
        Int price
        Boolean active
        DateTime createdAt
        DateTime updatedAt
    }
    BookingCombo {
        String bookingId
        String comboId
        Int quantity
        Int price
        DateTime createdAt
        DateTime updatedAt
    }
    Promotion {
        String id PK
        String code UK
        String name
        PromotionType type
        Int value
        Int minSpend
        Int maxDiscount
        Int usageLimit
        Int perUserLimit
        DateTime startsAt
        DateTime endsAt
        Boolean active
        DateTime createdAt
        DateTime updatedAt
    }
    PromotionUsage {
        String id PK
        String promotionId
        String userId
        String bookingId UK
        DateTime createdAt
        DateTime updatedAt
    }
    Review {
        String id PK
        String movieId
        String userId
        Int rating
        String content
        Boolean visible
        DateTime createdAt
        DateTime updatedAt
    }
    Favorite {
        String userId
        String movieId
        DateTime createdAt
        DateTime updatedAt
    }
    Notification {
        String id PK
        String userId
        String title
        String content
        DateTime readAt
        DateTime createdAt
        DateTime updatedAt
    }
    LoyaltyTransaction {
        String id PK
        String userId
        String bookingId
        Int points
        String reason
        DateTime createdAt
        DateTime updatedAt
    }
    Banner {
        String id PK
        String movieId
        String title
        String subtitle
        String image
        Boolean active
        Int sortOrder
        DateTime createdAt
        DateTime updatedAt
    }
    AuditLog {
        String id PK
        String userId
        String action
        String entity
        String entityId
        String detail
        DateTime createdAt
        DateTime updatedAt
    }
    Setting {
        String id PK
        String key UK
        String value
        DateTime createdAt
        DateTime updatedAt
    }
    RateLimit {
        String key PK
        Int count
        DateTime resetAt
        DateTime createdAt
        DateTime updatedAt
    }
    Role ||--o{ RolePermission : role
    Permission ||--o{ RolePermission : permission
    Role ||--o{ User : roleRecord
    User ||--o{ Account : user
    User ||--o{ Session : user
    Movie ||--o{ MovieGenre : movie
    Genre ||--o{ MovieGenre : genre
    Movie ||--o{ MovieActor : movie
    Actor ||--o{ MovieActor : actor
    Movie ||--o{ MovieDirector : movie
    Director ||--o{ MovieDirector : director
    Cinema ||--o{ CinemaStaff : cinema
    User ||--o{ CinemaStaff : user
    Cinema ||--o{ Room : cinema
    Room ||--o{ Seat : room
    SeatType ||--o{ Seat : seatType
    Movie ||--o{ Showtime : movie
    Room ||--o{ Showtime : room
    Showtime ||--o{ ShowtimeSeat : showtime
    Seat ||--o{ ShowtimeSeat : seat
    SeatHold o|--o{ ShowtimeSeat : hold
    Booking o|--o{ ShowtimeSeat : booking
    User ||--o{ SeatHold : user
    Showtime ||--o{ SeatHold : showtime
    User ||--o{ Booking : user
    Showtime ||--o{ Booking : showtime
    SeatHold ||--o{ Booking : hold
    Promotion o|--o{ Booking : promotion
    Booking ||--o{ BookingItem : booking
    Seat ||--o{ BookingItem : seat
    Booking ||--o| Ticket : booking
    Booking ||--o{ Payment : booking
    Payment ||--o{ Refund : payment
    Booking ||--o{ BookingCombo : booking
    Combo ||--o{ BookingCombo : combo
    Promotion ||--o{ PromotionUsage : promotion
    User ||--o{ PromotionUsage : user
    Booking ||--o| PromotionUsage : booking
    Movie ||--o{ Review : movie
    User ||--o{ Review : user
    User ||--o{ Favorite : user
    Movie ||--o{ Favorite : movie
    User ||--o{ Notification : user
    User ||--o{ LoyaltyTransaction : user
    Booking o|--o{ LoyaltyTransaction : booking
    Movie o|--o{ Banner : movie
    User o|--o{ AuditLog : user
```

## Khóa và chỉ mục quan trọng

- users.email, accounts(provider, providerAccountId), sessions.tokenHash là unique.
- seats(roomId,row,number) và showtime_seats(showtimeId,seatId) là unique.
- booking.code, payment.transactionId/providerReference, ticket.code/bookingId là unique.
- favorite(userId,movieId), review(movieId,userId), booking_combo(bookingId,comboId) và các bảng nối dùng unique/composite key.
- Index theo movie/status/releaseDate, room/start/end, user/booking/status và hold/status/expiresAt hỗ trợ truy vấn chính.
- Khóa showtime bảo vệ cập nhật inventory; khóa room bảo vệ lịch giao nhau. Unique inventory là lớp bảo vệ cuối cho một ghế trong một suất.
- Quan hệ cha/con dùng foreign key. Các quan hệ tài chính không cascade delete tùy tiện.
- RoleCode, MovieStatus, SeatStatus, HoldStatus, BookingStatus, PaymentStatus, TicketStatus và PromotionType là enum. Refund giữ trạng thái PENDING/COMPLETED theo workflow đối soát.

## Bổ sung VietQR (migration 202611300001_vietqr)

Ba model mới: PaymentSettings (cấu hình singleton bank_transfer), BankTransfer (snapshot một-một với Payment, nội dung chuyển khoản unique, thông tin gửi/duyệt và nguồn đối soát), PaymentReceipt (nhiều ảnh riêng tư cho Payment, filename unique). Tổng 42 model. Khóa ngoại mới không thay đổi dữ liệu gateway cũ.

```mermaid
erDiagram
  Payment ||--o| BankTransfer : snapshot
  Payment ||--o{ PaymentReceipt : evidence
  PaymentSettings {
    String id PK
    Boolean enabled
    String bankBin
    String accountNumber
    String qrMode
    String staticQrUrl
  }
  BankTransfer {
    String paymentId PK,FK
    String transferContent UK
    String bankBin
    String accountNumber
    String qrPayload
    DateTime submittedAt
    String reviewedBy
    String reconciliationSource
  }
  PaymentReceipt {
    String id PK
    String paymentId FK
    String filename UK
    String mimeType
    Int size
  }
```
