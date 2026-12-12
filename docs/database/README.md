# Database Schema & ERD (`cinema_core`)

Tài liệu mô tả cấu trúc cơ sở dữ liệu PostgreSQL `cinema_core` (tổng hợp từ 6 file migration trong `services/api/db/migrations/`).

## 1. Sơ đồ quan hệ thực thể (ERD)

```mermaid
erDiagram
  cinemas ||--o{ auditoriums : "has"
  cinemas ||--o{ users : "assigns staff/manager"
  auditoriums ||--o{ seats : "contains"
  auditoriums ||--o{ showtimes : "hosts"
  movies ||--o{ movie_genres : "tagged"
  genres ||--o{ movie_genres : "categorizes"
  movies ||--o{ showtimes : "screened in"
  showtimes ||--o{ showtime_seats : "allocates"
  seats ||--o{ showtime_seats : "instantiated as"
  showtimes ||--o{ seat_holds : "receives"
  users ||--o{ seat_holds : "holds (optional)"
  showtimes ||--o{ bookings : "booked for"
  users ||--o{ bookings : "places (optional)"
  seat_holds ||--|| bookings : "converts to"
  bookings ||--o{ booking_seats : "includes"
  showtime_seats ||--o{ booking_seats : "reserved by"
  bookings ||--o{ booking_combos : "includes"
  combos ||--o{ booking_combos : "ordered in"
  booking_seats ||--|| tickets : "issues"
  users ||--o{ tickets : "checks in"
  bookings ||--o{ payment_events : "records"
  users ||--o{ refresh_tokens : "owns"
  refresh_tokens ||--o| refresh_tokens : "rotates to"
  users ||--o{ account_tokens : "requests"
  seat_holds ||--o{ showtime_seats : "current_hold_id"
  bookings ||--o{ showtime_seats : "current_booking_id"

  cinemas {
    uuid id PK
    text name
    text address
    text city
    boolean is_active
    timestamptz created_at
    timestamptz updated_at
  }

  auditoriums {
    uuid id PK
    uuid cinema_id FK
    text name
    boolean is_active
    timestamptz created_at
    timestamptz updated_at
  }

  seats {
    uuid id PK
    uuid auditorium_id FK
    varchar(3) row_label
    varchar(3) seat_number
    int row_position
    int column_position
    text seat_type "standard | vip | couple"
    smallint capacity "1 | 2"
    boolean is_active
    timestamptz created_at
    timestamptz updated_at
  }

  genres {
    uuid id PK
    text name UK
    timestamptz created_at
    timestamptz updated_at
  }

  movies {
    uuid id PK
    text title
    text synopsis
    int duration_minutes
    text poster_url
    text age_classification
    text trailer_url
    text status "active | inactive"
    timestamptz created_at
    timestamptz updated_at
  }

  movie_genres {
    uuid movie_id PK,FK
    uuid genre_id PK,FK
  }

  ticket_prices {
    uuid id PK
    text format "2D | 3D | IMAX"
    text seat_type "standard | vip | couple"
    int amount
    boolean is_active
    timestamptz created_at
    timestamptz updated_at
  }

  combos {
    uuid id PK
    text name
    text description
    int price
    boolean is_active
    timestamptz created_at
    timestamptz updated_at
  }

  showtimes {
    uuid id PK
    uuid movie_id FK
    uuid auditorium_id FK
    text format "2D | 3D | IMAX"
    timestamptz starts_at
    timestamptz ends_at
    text status "scheduled | on_sale | closed | started | completed"
    timestamptz created_at
    timestamptz updated_at
  }

  showtime_seats {
    uuid id PK
    uuid showtime_id FK
    uuid seat_id FK
    text status "available | held | booked"
    uuid current_hold_id FK
    uuid current_booking_id FK
    timestamptz updated_at
  }

  users {
    uuid id PK
    text email
    text password_hash
    text full_name
    text phone
    text role "customer | staff | manager | admin"
    uuid cinema_id FK
    text status "active | locked | disabled"
    timestamptz email_verified_at
    timestamptz created_at
    timestamptz updated_at
  }

  refresh_tokens {
    uuid id PK
    uuid user_id FK
    uuid family_id
    text token_hash UK
    timestamptz expires_at
    timestamptz revoked_at
    text revoked_reason
    uuid replaced_by_id FK
    timestamptz created_at
  }

  account_tokens {
    uuid id PK
    uuid user_id FK
    text purpose "verify_email | reset_password"
    text token_hash UK
    timestamptz expires_at
    timestamptz used_at
    timestamptz created_at
  }

  seat_holds {
    uuid id PK
    uuid showtime_id FK
    uuid user_id FK
    char(64) hold_token_hash
    text status "active | consumed | expired | released"
    timestamptz created_at
    timestamptz expires_at
    timestamptz updated_at
  }

  bookings {
    uuid id PK
    uuid seat_hold_id UK,FK
    char(8) booking_code UK
    uuid user_id FK
    uuid showtime_id FK
    text contact_name
    text contact_email
    text contact_phone
    text status "pending_payment | confirmed | cancelled | expired"
    timestamptz created_at
    timestamptz payment_due_at
    uuid payment_id
    timestamptz paid_at
    timestamptz cancelled_at
    int seats_amount
    int combos_amount
    int total_amount
    text refund_status "none | pending | succeeded | failed"
    int refunded_amount
    timestamptz updated_at
  }

  booking_seats {
    uuid id PK
    uuid booking_id FK
    uuid showtime_seat_id FK
    int unit_price
  }

  booking_combos {
    uuid id PK
    uuid booking_id FK
    uuid combo_id FK
    int quantity
    int unit_price
  }

  tickets {
    uuid id PK
    uuid booking_seat_id UK,FK
    text qr_token UK
    text status "issued | used | cancelled"
    timestamptz issued_at
    timestamptz checked_in_at
    uuid checked_in_by FK
  }

  payment_events {
    uuid event_id PK
    uuid booking_id FK
    uuid payment_id
    uuid refund_id
    text event_type
    int amount
    timestamptz occurred_at
    timestamptz processed_at
  }

  idempotency_keys {
    uuid id PK
    text owner
    text endpoint
    text key
    char(64) request_hash
    int response_status
    jsonb response_body
    timestamptz created_at
    timestamptz expires_at
  }
```

## 2. Nhóm bảng & ràng buộc chính

### 2.1. Catalog & Rạp (`20261201000001_catalog_and_cinema.js`, `20261205000001_add_cinema_city.js`)
- `cinemas`: Rạp chiếu phim (`city` được backfill từ `address`).
- `auditoriums`: Phòng chiếu thuộc rạp (`UNIQUE(cinema_id, name)`).
- `seats`: Sơ đồ ghế vật lý trong phòng (`UNIQUE(auditorium_id, row_label, seat_number)`, `UNIQUE(auditorium_id, row_position, column_position)`). Ghế `couple` có `capacity = 2`, các loại khác `capacity = 1`.
- `genres`, `movies`, `movie_genres`: Danh mục phim và thể loại (N-N).
- `ticket_prices`: Bảng giá vé theo chuỗi cho từng cặp `(format, seat_type)` (`UNIQUE(format, seat_type)`).
- `combos`: Combo bắp nước bán kèm (`price >= 0`).

### 2.2. Suất chiếu & Trạng thái ghế (`20261201000002_showtimes.js`)
- `showtimes`:
  - Exclusion constraint `showtimes_no_overlap` (dùng extension `btree_gist`) ngăn trùng lịch chiếu trong cùng một `auditorium_id` (`tstzrange(starts_at, ends_at) WITH &&`).
  - Ràng buộc `ends_at > starts_at` và `status IN ('scheduled', 'on_sale', 'closed', 'started', 'completed')`.
- `showtime_seats`:
  - Trạng thái từng ghế theo suất chiếu (`UNIQUE(showtime_id, seat_id)`).
  - Ràng buộc `showtime_seats_state_chk` đảm bảo nhất quán giữa `status` với `current_hold_id` và `current_booking_id`:
    - `available`: cả 2 FK đều `NULL`
    - `held`: chỉ có `current_hold_id`
    - `booked`: chỉ có `current_booking_id`

### 2.3. Xác thực & Tài khoản (`20261201000003_authentication.js`)
- `users`: Tài khoản người dùng (`customer`, `staff`, `manager`, `admin`). Nhân viên/quản lý (`staff`, `manager`) bắt buộc phải gắn `cinema_id`. Unique index không phân biệt hoa thường trên `lower(email)`.
- `refresh_tokens`: Quản lý refresh token theo `family_id` và chuỗi rotation (`replaced_by_id`) để phát hiện tái sử dụng token.
- `account_tokens`: Token xác thực email (`verify_email`) và đặt lại mật khẩu (`reset_password`).

### 2.4. Đặt vé, Thanh toán & Idempotency (`20261201000004_booking.js`)
- `seat_holds`: Phiên giữ ghế tạm thời (`hold_token_hash` SHA-256 hex 64 ký tự, `expires_at > created_at`).
- `bookings`: Đơn đặt vé (`booking_code` 8 ký tự không gây nhầm lẫn `ABCDEFGHJKMNPQRSTUVWXYZ23456789`, `total_amount = seats_amount + combos_amount`). Khách vãng lai có `user_id = NULL`.
- `booking_seats` & `booking_combos`: Chi tiết ghế và combo tại thời điểm đặt (snapshot `unit_price`).
- `tickets`: Mỗi ghế trong đơn sinh ra 1 vé có `qr_token` duy nhất và hỗ trợ check-in (`checked_in_at`, `checked_in_by`).
- `payment_events`: Lưu `event_id` từ Payment webhook để chống xử lý trùng (replay protection).
- `idempotency_keys`: Lưu kết quả theo `(owner, endpoint, key)` cho các API cần idempotency.

## 3. Indexes tối ưu truy vấn (`20261201000005_indexes.js`)

| Bảng | Index | Mục đích |
|---|---|---|
| `movies` | `movies_title_lower_idx`, `movies_active_idx` | Tìm kiếm phim theo tên (case-insensitive) & lọc phim `active` |
| `showtimes` | `showtimes_movie_start_idx`, `showtimes_status_start_idx`, `showtimes_auditorium_idx` | Lọc suất chiếu theo phim, trạng thái + thời gian bắt đầu, và phòng chiếu |
| `showtime_seats` | `showtime_seats_status_idx`, `showtime_seats_hold_idx`, `showtime_seats_booking_idx` | Render sơ đồ ghế và giải phóng ghế khi hold/booking hết hạn |
| `seat_holds` | `seat_holds_active_expiry_idx`, `seat_holds_showtime_idx`, `seat_holds_one_active_per_token_uq` | Job dọn hold hết hạn (UC22) và giới hạn 1 hold `active` cho mỗi token |
| `bookings` | `bookings_showtime_idx`, `bookings_user_idx`, `bookings_pending_due_idx`, `bookings_contact_email_lower_idx` | Tra cứu đơn theo user/email, suất chiếu và job hết hạn thanh toán |
| `users` | `users_email_lower_uq` | Đảm bảo email duy nhất không phân biệt hoa thường |
