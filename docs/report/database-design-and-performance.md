# Chương Thiết kế Cơ sở dữ liệu & Hiệu năng DB

> Tài liệu bàn giao phần Thiết kế CSDL & Phân tích Hiệu năng (`Scrum 50`) để ghép vào Báo cáo cuối kỳ.

---

## 1. Kiến trúc dữ liệu tổng thể (Database-per-Service)

Hệ thống áp dụng mô hình **Database-per-Service** trên PostgreSQL 17 ([01-create-databases.sql](file:///D:/HCMUS/SemesterVII/Web/Project/cinema-ticket-booking/docker/postgres/init/01-create-databases.sql)):

1. **`cinema_core`**: CSDL chính của `services/api`, quản lý danh mục rạp/phim/giá vé, lịch chiếu, sơ đồ ghế, giữ ghế (`seat_holds`), đặt vé (`bookings`, `tickets`), xác thực (`users`, `refresh_tokens`, `account_tokens`), webhook log (`payment_events`), idempotency (`idempotency_keys`), và hàng đợi gửi email (`email_deliveries`).
2. **`cinema_payment`**: CSDL tách biệt của `services/payment`, cô lập dữ liệu giao dịch thanh toán, hoàn tiền và khóa idempotency thanh toán (`payments`, `refunds`, `payment_idempotency`).
   - *Lưu ý triển khai hiện tại:* Trong [payment.repository.js](file:///D:/HCMUS/SemesterVII/Web/Project/cinema-ticket-booking/services/payment/src/repositories/payment.repository.js), adapter của `services/payment` đang sử dụng in-memory `Map` mô phỏng 3 thực thể (`payments`, `refunds`, `idempotency`) trong khi database `cinema_payment` đã được khởi tạo sẵn trong PostgreSQL init script để sẵn sàng chuyển đổi sang Knex.

---

## 2. Sơ đồ quan hệ thực thể (ERD) cập nhật mới nhất

### 2.1. Database `cinema_core` (18 bảng)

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
  bookings ||--o| email_deliveries : "queues confirmation"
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
    text client_ip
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
    text payment_method "mock_card | mock_wallet"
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

  email_deliveries {
    uuid booking_id PK,FK
    text status "pending | processing | accepted | failed"
    int attempts "0..4"
    timestamptz next_attempt_at
    timestamptz lease_expires_at
    text last_error
    text message_id
    timestamptz accepted_at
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

### 2.2. Database `cinema_payment` (Dịch vụ thanh toán tách biệt)

```mermaid
erDiagram
  payments ||--o{ refunds : "triggers"
  payments {
    uuid id PK
    uuid booking_id "Logical ref to cinema_core.bookings"
    text method "mock_card | mock_wallet"
    int amount
    text status "pending | succeeded | failed | expired"
    timestamptz created_at
    timestamptz updated_at
  }

  refunds {
    uuid id PK
    uuid payment_id FK
    uuid booking_id
    int amount
    text status "pending | succeeded | failed"
    timestamptz created_at
    timestamptz updated_at
  }

  payment_idempotency {
    text scope PK
    text key PK
    char(64) request_hash
    int response_status
    jsonb response_body
    timestamptz created_at
  }
```

---

## 3. Mô tả chi tiết các bảng

### 3.1. Nhóm Danh mục & Rạp (`cinema_core`)
| Bảng | Mục đích | Khóa chính / Cột trọng yếu |
|---|---|---|
| `cinemas` | Thông tin rạp chiếu phim | `id (uuid)`, `name`, `address`, `city`, `is_active` |
| `auditoriums` | Phòng chiếu thuộc rạp | `id (uuid)`, `cinema_id -> cinemas.id`, `name`, `is_active` |
| `seats` | Sơ đồ ghế vật lý trong phòng | `id (uuid)`, `auditorium_id`, `row_label`, `seat_number`, `row_position`, `column_position`, `seat_type`, `capacity (1\|2)` |
| `genres` | Thể loại phim | `id (uuid)`, `name (UNIQUE)` |
| `movies` | Danh mục phim | `id (uuid)`, `title`, `duration_minutes`, `age_classification`, `status` |
| `movie_genres` | Bảng nối N-N phim và thể loại | `(movie_id, genre_id)` |
| `ticket_prices` | Bảng giá vé theo định dạng và loại ghế | `id (uuid)`, `format (2D\|3D\|IMAX)`, `seat_type`, `amount`, `is_active` |
| `combos` | Combo bắp nước bán kèm | `id (uuid)`, `name`, `price`, `is_active` |

### 3.2. Nhóm Suất chiếu & Ghế theo suất (`cinema_core`)
| Bảng | Mục đích | Khóa chính / Cột trọng yếu |
|---|---|---|
| `showtimes` | Lịch chiếu phim tại phòng chiếu | `id (uuid)`, `movie_id`, `auditorium_id`, `format`, `starts_at`, `ends_at`, `status` |
| `showtime_seats` | Trạng thái ghế của từng suất chiếu | `id (uuid)`, `showtime_id`, `seat_id`, `status (available\|held\|booked)`, `current_hold_id`, `current_booking_id` |

### 3.3. Nhóm Xác thực & Phân quyền (`cinema_core`)
| Bảng | Mục đích | Khóa chính / Cột trọng yếu |
|---|---|---|
| `users` | Tài khoản khách hàng, nhân viên, quản lý, admin | `id (uuid)`, `email`, `password_hash`, `role`, `cinema_id`, `status`, `email_verified_at` |
| `refresh_tokens` | Quản lý phiên đăng nhập và rotation token | `id (uuid)`, `user_id`, `family_id`, `token_hash`, `replaced_by_id`, `revoked_at` |
| `account_tokens` | Token xác minh email và đặt lại mật khẩu | `id (uuid)`, `user_id`, `purpose`, `token_hash`, `expires_at`, `used_at` |

### 3.4. Nhóm Giữ ghế, Đặt vé, Thanh toán & Email (`cinema_core`)
| Bảng | Mục đích | Khóa chính / Cột trọng yếu |
|---|---|---|
| `seat_holds` | Phiên giữ ghế tạm thời (chống giữ ghế ảo theo IP & token) | `id (uuid)`, `showtime_id`, `user_id`, `hold_token_hash`, `client_ip`, `status`, `expires_at` |
| `bookings` | Đơn đặt vé (hỗ trợ cả guest và customer) | `id (uuid)`, `seat_hold_id`, `booking_code`, `status`, `payment_method`, `seats_amount`, `combos_amount`, `total_amount`, `refund_status` |
| `booking_seats` | Snapshot giá vé từng ghế trong đơn | `id (uuid)`, `booking_id`, `showtime_seat_id`, `unit_price` |
| `booking_combos` | Snapshot số lượng & giá combo trong đơn | `id (uuid)`, `booking_id`, `combo_id`, `quantity`, `unit_price` |
| `tickets` | Vé điện tử QR và trạng thái check-in tại rạp | `id (uuid)`, `booking_seat_id`, `qr_token`, `status`, `checked_in_at`, `checked_in_by` |
| `payment_events` | Lưu webhook từ `cinema_payment` để chống xử lý trùng | `event_id (uuid)`, `booking_id`, `payment_id`, `refund_id`, `event_type`, `amount` |
| `email_deliveries` | Hàng đợi gửi email xác nhận kèm retry + lease | `booking_id (PK, FK)`, `status`, `attempts (0..4)`, `next_attempt_at`, `lease_expires_at` |
| `idempotency_keys` | Bảo đảm idempotency cho API tạo đơn / thanh toán | `id (uuid)`, `owner`, `endpoint`, `key`, `request_hash`, `response_status`, `response_body` |

---

## 4. Ràng buộc toàn vẹn dữ liệu (Integrity Constraints)

### 4.1. Ràng buộc `EXCLUDE USING gist`
- **`showtimes_no_overlap`** (bảng `showtimes`, dùng extension `btree_gist`):
  - Biểu thức: `EXCLUDE USING gist (auditorium_id WITH =, tstzrange(starts_at, ends_at) WITH &&)`
  - Mục đích: Ngăn chặn tuyệt đối 2 suất chiếu bị chồng lấn thời gian trong cùng một phòng chiếu ở tầng CSDL, bất kể race condition từ nhiều request đồng thời.

### 4.2. Ràng buộc `CHECK` tiêu biểu
| Bảng | Ràng buộc `CHECK` | Ý nghĩa nghiệp vụ |
|---|---|---|
| `seats` | `seat_type IN ('standard', 'vip', 'couple')` và `capacity` (`2` cho `couple`, `1` cho loại khác) | Đồng bộ loại ghế và sức chứa khi tính giới hạn tối đa 8 chỗ/hold |
| `showtimes` | `ends_at > starts_at` và `status IN ('scheduled', 'on_sale', 'closed', 'started', 'completed')` | Đảm bảo khoảng thời gian suất chiếu hợp lệ |
| `showtime_seats` | `showtime_seats_state_chk` | `available` ⇔ cả 2 FK `NULL`; `held` ⇔ chỉ có `current_hold_id`; `booked` ⇔ chỉ có `current_booking_id` |
| `users` | Role `staff` / `manager` bắt buộc `cinema_id IS NOT NULL` | Đảm bảo phân quyền rạp (cinema-scoped RBAC) |
| `bookings` | `total_amount = seats_amount + combos_amount` và `bookings_payment_method_chk` (`payment_method IS NULL OR payment_method IN ('mock_card', 'mock_wallet')`) | Đảm bảo nhất quán tổng tiền và phương thức thanh toán hợp lệ |
| `email_deliveries` | `status IN ('pending', 'processing', 'accepted', 'failed')` và `attempts BETWEEN 0 AND 4` | Giới hạn tối đa 4 lần thử gửi email theo chiến lược backoff |

### 4.3. Ràng buộc `UNIQUE` & Partial Unique Index
- `users_email_lower_uq`: `UNIQUE (lower(email))` — email duy nhất không phân biệt hoa thường.
- `seat_holds_one_active_per_token_uq`: Partial unique index trên `hold_token_hash WHERE status = 'active'` — mỗi phiên chỉ có tối đa 1 hold `active`.
- `auditoriums`: `UNIQUE (cinema_id, name)` — tên phòng không trùng trong cùng rạp.
- `seats`: `UNIQUE (auditorium_id, row_label, seat_number)` và `UNIQUE (auditorium_id, row_position, column_position)` — chống trùng nhãn ghế và tọa độ lưới.
- `ticket_prices`: `UNIQUE (format, seat_type)` — mỗi cặp định dạng × loại ghế chỉ có 1 mức giá.
- `bookings`: `UNIQUE (seat_hold_id)` và `UNIQUE (booking_code)` — 1 hold chỉ chuyển đổi thành tối đa 1 booking.
- `tickets`: `UNIQUE (booking_seat_id)` và `UNIQUE (qr_token)` — mỗi ghế trong đơn chỉ phát hành 1 QR vé duy nhất.
- `idempotency_keys`: `UNIQUE (owner, endpoint, key)`.

---

## 5. Danh sách Chỉ mục (Indexes)

| Bảng | Tên Index | Kiểu / Định nghĩa | Mục đích tối ưu |
|---|---|---|---|
| `movies` | `movies_title_trgm_idx` | `GIN (title gin_trgm_ops)` (`pg_trgm`) | Tìm kiếm chuỗi con `ILIKE '%q%'` trên tiêu đề phim |
| `movies` | `movies_title_lower_idx`, `movies_active_idx` | B-tree | Sắp xếp/tìm kiếm không phân biệt hoa thường và lọc phim `active` |
| `showtimes` | `showtimes_status_movie_start_idx` | Composite `(status, movie_id, starts_at)` | Lọc suất chiếu theo `status = 'on_sale'` + `movie_id` sắp xếp theo `starts_at` |
| `showtimes` | `showtimes_movie_start_idx`, `showtimes_status_start_idx`, `showtimes_auditorium_idx` | B-tree | Các truy vấn lọc suất chiếu theo phim, trạng thái, phòng chiếu |
| `showtime_seats` | `showtime_seats_status_idx`, `showtime_seats_hold_idx`, `showtime_seats_booking_idx` | B-tree | Render sơ đồ ghế nhanh và giải phóng ghế khi hold/booking hết hạn |
| `seat_holds` | `seat_holds_active_client_ip_idx` | Partial `(client_ip, expires_at) WHERE status = 'active' AND client_ip IS NOT NULL` | Giới hạn số hold active theo IP chống spam ghost-hold |
| `seat_holds` | `seat_holds_active_expiry_idx`, `seat_holds_showtime_idx` | B-tree / Partial | Job dọn hold hết hạn định kỳ |
| `bookings` | `bookings_user_created_idx` | Partial `(user_id, created_at DESC, id DESC) WHERE user_id IS NOT NULL` | Phân trang lịch sử đặt vé của khách hàng không cần sort thêm khi dữ liệu lớn |
| `bookings` | `bookings_showtime_idx`, `bookings_user_idx`, `bookings_pending_due_idx`, `bookings_contact_email_lower_idx` | B-tree | Tra cứu đơn theo suất chiếu, email khách, và job hủy đơn quá hạn thanh toán |
| `email_deliveries` | `email_deliveries_status_next_attempt_at_index`, `email_deliveries_status_lease_expires_at_index` | Composite `(status, next_attempt_at)`, `(status, lease_expires_at)` | Worker lấy job gửi email đến hạn và thu hồi lease bị treo |

---

## 6. Phân tích Hiệu năng qua `EXPLAIN (ANALYZE, BUFFERS)`

Dữ liệu đo thực tế trên PostgreSQL 17 (`cinema_core`), thiết lập `statement_timeout = 5s` trong `knexfile.js` (chi tiết raw plan xem tại [explain-analyze-scrum49.md](file:///D:/HCMUS/SemesterVII/Web/Project/cinema-ticket-booking/docs/database/explain-analyze-scrum49.md)):

| Truy vấn trọng tâm | Thời gian thực thi | Mục tiêu | Kế hoạch thực thi (Plan) & Đánh giá |
|---|---|---|---|
| **1. Tìm kiếm phim (`ILIKE '%q%'`)** (`CatalogRepository.listMovies`) | `0.242 ms` | `< 200 ms` | Dùng `Index Scan` trên `showtimes_status_start_idx` cho SubPlan kiểm tra suất chiếu; `pg_trgm` GIN (`movies_title_trgm_idx`) sẵn sàng tăng tốc khi bảng `movies` lớn. |
| **2. Lọc suất chiếu đa điều kiện** (`ShowtimesRepository.listShowtimes`) | `0.204 ms` | `< 200 ms` | Dùng `Index Scan` trên `showtimes_status_start_idx`, `Bitmap Index Scan` trên `auditoriums_cinema_id_name_unique`, `Index Scan` trên `cinemas_pkey` và `Incremental Sort`. |
| **3. Render sơ đồ ghế suất chiếu** (`HoldsRepository.listShowtimeSeatRows`) | `0.454 ms` | `< 100 ms` | Dùng `Bitmap Index Scan` + `Bitmap Heap Scan` trên `showtime_seats_status_idx` (chỉ đọc 1 heap block), `Hash Join` với `seats` và `seat_holds`. |
| **4. Lịch sử đặt vé khách hàng** (`BookingHistoryRepository.listForCustomer`) | `0.315 ms` | `< 200 ms` | Dùng `Nested Loop` kết hợp `Index Scan` trên `movies_pkey`, `auditoriums_pkey`, `cinemas_pkey`. Index `bookings_user_created_idx` loại bỏ bước `Sort` tốn kém khi bảng `bookings` tăng lên hàng trăm nghìn dòng. |

**Nhận xét kỹ thuật:**
- Trên tập dữ liệu seed phát triển (`movies`: ~12 dòng, `bookings`: ~7 dòng, `seat_holds`: ~9 dòng), bộ tối ưu hóa chi phí (cost-based planner) của PostgreSQL chủ động chọn `Seq Scan` cho các bảng nhỏ vì toàn bộ dữ liệu nằm gọn trong 1–2 heap pages (đọc tuần tự nhanh hơn I/O ngẫu nhiên qua index).
- Khi hệ thống vận hành thực tế với dữ liệu lớn, các chỉ mục đã bổ sung (`movies_title_trgm_idx`, `bookings_user_created_idx`, `showtimes_status_movie_start_idx`, `seat_holds_active_client_ip_idx`) đảm bảo độ trễ truy vấn duy trì ở mức mili-giây và tránh full-table scan.
- Cấu hình `statement_timeout = 5s` tại `pool.afterCreate` giúp bảo vệ connection pool khỏi các truy vấn treo hoặc quá tải bất thường.
