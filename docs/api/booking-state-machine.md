# Booking State Machine & Transaction Rules (v1.0)

Tài liệu này quy định vòng đời trạng thái và nguyên tắc đồng bộ dữ liệu cho luồng đặt vé xem phim (giữ ghế, tạo đơn, thanh toán, hủy vé/hoàn tiền và check-in). Nội dung tập trung vào các trạng thái hợp lệ của từng đối tượng, cách cập nhật đồng bộ nhiều bảng trong cùng một giao dịch, xử lý các tình huống ngoại lệ như thanh toán trễ hạn hay gửi yêu cầu trùng lặp, mã lỗi khi thao tác sai luồng và cách quản lý phiên cho khách vãng lai.

> **Trạng thái:** v1.0 (khớp [openapi-guest-booking-v1.yaml](openapi-guest-booking-v1.yaml) và ERD trong `Authentication_Du_lieu_mau_v3.xlsx`).
> **Mục đích:** Quy định chặt chẽ vòng đời trạng thái và tính nguyên tử (atomicity) giữa 5 thực thể `seat_holds`, `showtime_seats`, `bookings`, `payments`/`refunds` và `tickets` trong luồng đặt vé (UC03–UC08, UC22, UC23), bao gồm nhánh **webhook đến muộn** và **hủy vé hoàn tiền**.

---

## 1. Tập trạng thái của các thực thể

| Thực thể (Bảng DB)                    | Cột trạng thái  | Các giá trị hợp lệ                                     | Trạng thái cuối (Terminal)                            | Ghi chú bất biến (Invariants)                                                                                                                                          |
| ------------------------------------- | --------------- | ------------------------------------------------------ | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Seat Hold** (`seat_holds`)          | `status`        | `active`, `consumed`, `expired`, `released`            | `consumed`, `expired`, `released`                     | `expires_at = min(created_at + 420s, showtime.starts_at)`. Giữ `active` kể cả khi đã tạo `booking` ở `pending_payment`.                                                |
| **Showtime Seat** (`showtime_seats`)  | `status`        | `available`, `held`, `booked`                          | _(không có – có thể quay lại `available` khi hủy vé)_ | `available`: cả `current_hold_id` và `current_booking_id` đều `NULL`.<br>`held`: chỉ `current_hold_id` khác `NULL`.<br>`booked`: chỉ `current_booking_id` khác `NULL`. |
| **Booking** (`bookings`)              | `status`        | `pending_payment`, `confirmed`, `cancelled`, `expired` | `cancelled`, `expired`                                | `payment_id` và `paid_at` chỉ ghi nhận giao dịch thanh toán thành công được chấp nhận xác nhận đơn.                                                                    |
| **Booking Refund** (`bookings`)       | `refund_status` | `none`, `pending`, `succeeded`, `failed`               | `succeeded`                                           | `refunded_amount` ≤ `total_amount` (hoàn tối đa 100%).                                                                                                                 |
| **Payment** (`payments` – Payment DB) | `status`        | `pending`, `succeeded`, `failed`, `expired`            | `succeeded`, `failed`, `expired`                      | 1 booking có thể có nhiều lần thử thanh toán, nhưng tại một thời điểm chỉ tối đa **1** giao dịch ở `pending`.                                                          |
| **Refund** (`refunds` – Payment DB)   | `status`        | `pending`, `succeeded`, `failed`                       | `succeeded`, `failed`                                 | `reason` ∈ `booking_cancelled \| payment_expired`. Chỉ tự động thử lại (bản ghi mới, key mới) sau khi bản ghi trước đã ở `failed`.                                     |
| **Ticket** (`tickets`)                | `status`        | `issued`, `used`, `cancelled`                          | `used`, `cancelled`                                   | Chỉ sinh sau khi `bookings.status` chuyển `confirmed`. 1 ghế vật lý (kể cả ghế đôi `couple`) = 1 bản ghi `tickets` = 1 `qr_token`.                                     |

---

## 2. Sơ đồ chuyển trạng thái

### 2.1. Vòng đời Booking (`bookings.status`)

```mermaid
stateDiagram-v2
    [*] --> pending_payment: POST /bookings (từ hold active)

    pending_payment --> confirmed: Webhook payment.succeeded đúng hạn (now <= paymentDueAt)
    pending_payment --> expired: Hết hạn 7 phút (UC22) / Webhook payment.expired
    pending_payment --> expired: Webhook payment.succeeded đến muộn (kích hoạt auto-refund)

    confirmed --> cancelled: POST /bookings/cancellation hợp lệ (>= 120 phút, chưa check-in)

    expired --> [*]
    cancelled --> [*]
```

### 2.2. Vòng đời Seat Hold (`seat_holds.status`)

```mermaid
stateDiagram-v2
    [*] --> active: POST /showtimes/{id}/holds
    active --> active: PUT /holds/{id} (đổi ghế atomic, giữ nguyên expiresAt)
    active --> released: DELETE /holds/{id} hoặc tạo hold ở suất khác
    active --> expired: Quá expiresAt (lazy expiry + job UC22)
    active --> consumed: Webhook payment.succeeded đúng hạn

    released --> [*]
    expired --> [*]
    consumed --> [*]
```

### 2.3. Vòng đời Payment (`payments.status`) & Ticket (`tickets.status`)

```mermaid
stateDiagram-v2
    [*] --> pending: POST /bookings/{id}/payments
    pending --> succeeded: Webhook payment.succeeded
    pending --> failed: Webhook payment.failed (cho retry nếu hold còn hạn)
    pending --> expired: Quá hạn expiresAt (Webhook payment.expired)

    succeeded --> [*]
    failed --> [*]
    expired --> [*]
```

```mermaid
stateDiagram-v2
    [*] --> issued: Booking chuyển confirmed
    issued --> used: Staff check-in QR (UC18)
    issued --> cancelled: Booking chuyển cancelled (UC08)

    used --> [*]
    cancelled --> [*]
```

---

## 3. Ma trận đồng bộ sự kiện xuyên bảng (Atomic Transitions)

Mọi thay đổi trong cùng một hàng thuộc Core DB phải thực thi trong **một database transaction** (dùng khóa hàng `SELECT ... FOR UPDATE` hoặc `UPDATE ... WHERE status = ...` có điều kiện).

| Sự kiện / Trigger                                                                           | Điều kiện tiên quyết                                                                                                                        | `seat_holds`                                                                                               | `showtime_seats`                                                                         | `bookings`                                                                                                                              | `payments` / `refunds`                                                             | `tickets`                                          | Email (Notification)                |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------- | ----------------------------------- |
| **1. Tạo hold mới**<br>`POST /showtimes/{id}/holds`                                         | Suất `on_sale` & chưa chiếu; ghế `available` (hoặc hold cũ hết hạn); tổng `capacity ≤ 8`; không ghế lẻ                                      | Tạo mới `active` (`expires_at = min(now+420s, starts_at)`). Nếu có hold cũ ở suất khác → chuyển `released` | Ghế mới → `held` (`current_hold_id = new`). Ghế hold cũ (nếu đổi suất) → `available`     | _(chưa tạo)_                                                                                                                            | –                                                                                  | –                                                  | –                                   |
| **2. Đổi ghế trong hold**<br>`PUT /holds/{id}`                                              | Hold `active`, `now <= expires_at`, chưa gắn `booking`; ghế mới hợp lệ                                                                      | Giữ `active`, **giữ nguyên `expires_at`**                                                                  | Ghế bỏ → `available`; ghế thêm → `held` (atomic; lỗi thì giữ nguyên bộ cũ)               | _(chưa tạo)_                                                                                                                            | –                                                                                  | –                                                  | –                                   |
| **3. Hủy hold chủ động**<br>`DELETE /holds/{id}`                                            | Hold `active`, chưa gắn `booking`                                                                                                           | `active → released`                                                                                        | `held → available` (`current_hold_id = NULL`)                                            | _(chưa tạo)_                                                                                                                            | –                                                                                  | –                                                  | –                                   |
| **4. Hết hạn hold chưa tạo đơn**<br>Lazy expiry / Job UC22                                  | Hold `active`, `now > expires_at`, chưa có `booking`                                                                                        | `active → expired`                                                                                         | `held → available` (chỉ nhả ghế có `current_hold_id = hold.id`)                          | –                                                                                                                                       | –                                                                                  | –                                                  | –                                   |
| **5. Tạo đơn đặt vé**<br>`POST /bookings`                                                   | Hold `active`, `now <= expires_at`, suất `on_sale`, hold chưa tạo booking khác, combo `is_active`, giá khớp `expectedTotalAmount` (nếu gửi) | Giữ `active` _(không gia hạn `expires_at`)_                                                                | Giữ `held`                                                                               | Tạo mới `pending_payment` (`paymentDueAt = hold.expires_at`, `refund_status = none`, snapshot giá vào `booking_seats`/`booking_combos`) | –                                                                                  | `[]`                                               | –                                   |
| **6. Khởi tạo thanh toán**<br>`POST /bookings/{id}/payments`                                | Booking `pending_payment`, `now <= paymentDueAt`, không có payment `pending`                                                                | Giữ `active`                                                                                               | Giữ `held`                                                                               | Giữ `pending_payment`                                                                                                                   | Payment Service tạo `payments` với `status = pending`, `expires_at = paymentDueAt` | `[]`                                               | –                                   |
| **7. Thanh toán thất bại**<br>Webhook `payment.failed`                                      | Chưa xử lý `event_id`; booking đang `pending_payment`                                                                                       | Giữ `active` _(nếu còn hạn)_                                                                               | Giữ `held`                                                                               | Giữ `pending_payment` _(cho phép thử lại bằng key mới)_                                                                                 | `payments.status → failed`                                                         | `[]`                                               | –                                   |
| **8. Thanh toán đúng hạn**<br>Webhook `payment.succeeded`                                   | Chưa xử lý `event_id`; booking `pending_payment`; hold `active`; **`now <= paymentDueAt`**                                                  | `active → consumed`                                                                                        | `held → booked` (`current_hold_id = NULL`, `current_booking_id = bk.id`)                 | `pending_payment → confirmed` (`payment_id = pay.id`, `paid_at = now`)                                                                  | `payments.status = succeeded`                                                      | Tạo 1 bản ghi `issued` / ghế (`booking_seats`)     | Gửi `booking_confirmation` (kèm QR) |
| **9. Hết hạn đơn (không có thanh toán thành công)**<br>Job UC22 / Webhook `payment.expired` | Booking `pending_payment`, `now > paymentDueAt`                                                                                             | `active → expired`                                                                                         | `held → available` (scoped theo `current_hold_id`)                                       | `pending_payment → expired` (`refund_status = none`)                                                                                    | `payments.status → expired` (nếu có)                                               | `[]`                                               | _(không gửi – không mất tiền)_      |
| **10. Webhook thành công đến muộn**<br>Webhook `payment.succeeded` (`now > paymentDueAt`)   | Chưa xử lý `event_id`; booking `pending_payment` hoặc đã `expired` (chưa `confirmed`)                                                       | `active → expired` (nếu chưa)                                                                              | `held → available` (nếu chưa; không động tới hold mới của người khác)                    | `status = expired`, **`payment_id = NULL`**, **`paid_at = NULL`**, `refund_status = pending`                                            | Gọi `POST /internal/refunds` (`reason = payment_expired`, 100%)                    | **Không phát hành vé (`[]`)**                      | Gửi `booking_payment_expired`       |
| **11. Hủy vé theo chính sách**<br>`POST /bookings/cancellation`                             | Booking `confirmed`; suất `on_sale`; không có vé `used`; `now <= starts_at - 120 phút`                                                      | Giữ `consumed`                                                                                             | `booked → available` (`current_booking_id = NULL`, chỉ với `current_booking_id = bk.id`) | `confirmed → cancelled` (`cancelled_at = now`, `refund_status = pending`)                                                               | Gọi `POST /internal/refunds` (`reason = booking_cancelled`, 100%)                  | Tất cả vé `issued → cancelled`                     | Gửi `booking_cancellation`          |
| **12. Hoàn tiền thành công**<br>Webhook `refund.succeeded`                                  | Chưa xử lý `event_id`                                                                                                                       | –                                                                                                          | –                                                                                        | `refund_status → succeeded`, `refunded_amount = total_amount`                                                                           | `refunds.status = succeeded`                                                       | –                                                  | Gửi `refund_confirmation`           |
| **13. Hoàn tiền thất bại**<br>Webhook `refund.failed`                                       | Chưa xử lý `event_id`                                                                                                                       | –                                                                                                          | –                                                                                        | `refund_status → failed` _(kích hoạt auto-retry với `Idempotency-Key` mới)_                                                             | `refunds.status = failed`                                                          | –                                                  | _(không khôi phục vé đã hủy)_       |
| **14. Soát vé check-in**<br>Staff UC18                                                      | Booking `confirmed`; `ticket.status = issued`                                                                                               | –                                                                                                          | Giữ `booked`                                                                             | Giữ `confirmed`                                                                                                                         | –                                                                                  | `issued → used` (`checked_in_at`, `checked_in_by`) | –                                   |

---

## 4. Quy tắc chống tranh chấp & Idempotency

1. **Một kết quả duy nhất cho mỗi hold (UC22-BR06):**
   - Job hết hạn (UC22) và handler `POST /internal/webhooks/payments` đều phải khóa bản ghi `bookings` / `seat_holds` (`FOR UPDATE`) trước khi đổi trạng thái.
   - **Không có grace period:** nếu `now > paymentDueAt` (dù job dọn dẹp chưa kịp chạy), Core vẫn xử lý theo **Sự kiện 10 (Webhook đến muộn)** — tuyệt đối không phát vé, không gắn `payment_id` vào `bookings`, và kích hoạt hoàn tiền 100%.
2. **Nhả ghế theo phạm vi (Scoped Release – UC22-BR04):**
   - Câu lệnh nhả ghế luôn lọc chặt `WHERE showtime_id = ? AND current_hold_id = ?` (khi hết hạn/hủy hold) hoặc `WHERE current_booking_id = ?` (khi hủy vé), đảm bảo không bao giờ nhả nhầm ghế đang thuộc hold/booking mới của khách khác.
3. **Lazy expiry + Cleanup job:**
   - Mọi truy vấn đọc sơ đồ ghế (`GET /showtimes/{id}/seats`) và tạo hold (`POST /holds`) đều coi `status = 'held'` nhưng `seat_holds.expires_at < now()` là **`available`** ngay lập tức, không phải chờ background job (chạy định kỳ 10s, dung sai tối đa 60s).
4. **Chống phát lại Webhook & Trùng lặp Idempotency:**
   - `payment_events.event_id` là Primary Key: webhook trùng `event_id` trả `200 OK { duplicate: true }` và không thực thi lại side effect.
   - Quy tắc thứ tự: handler webhook phải khóa các bản ghi `bookings`/`seat_holds` (`FOR UPDATE`) **trước khi** đọc `payment_events`. Việc này tuần tự hóa các lần gửi đồng thời của cùng một `event_id`, nên lần gửi thứ hai sẽ đọc được bản ghi đã commit và trả về `duplicate: true` thay vì bị lỗi vi phạm khóa chính.
   - `Idempotency-Key` (TTL 24 giờ, phạm vi `(owner, endpoint, key)`): gửi lại cùng payload trả đúng kết quả cũ; đổi payload trả `422 IDEMPOTENCY_KEY_CONFLICT`.
5. **Kế toán doanh thu khi hoàn tiền muộn (theo ERD `Webhook muon`):**
   - Đơn `expired` có `refund_status = succeeded` (do thanh toán muộn) chưa từng được tính vào doanh thu đơn `confirmed`, nên báo cáo doanh thu phải **loại khoản hoàn `reason = payment_expired`** khỏi phép trừ doanh thu của các đơn đã xác nhận.
6. **Email độc lập với trạng thái đơn (UC06-BR03):**
   - Lỗi gửi email (`email_deliveries.status = failed` sau 3 lần retry, tổng 4 lần) **không bao giờ** đảo ngược trạng thái `confirmed` hay `cancelled` của đơn.

---

## 5. Các chuyển đổi bị cấm & mã lỗi API tương ứng

| Hành động không hợp lệ                                                                | Trạng thái hiện tại                                               | HTTP  | `error.code`                                |
| ------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ----- | ------------------------------------------- |
| Tạo / đổi hold trên suất không mở bán                                                 | `showtimes.status != on_sale` hoặc `now >= starts_at`             | `422` | `SHOWTIME_NOT_ON_SALE`                      |
| Giữ ghế đang bị phiên khác giữ / đã bán                                               | `showtime_seats.status = held \| booked`                          | `409` | `SEAT_ALREADY_HELD` / `SEAT_ALREADY_BOOKED` |
| Đọc / đổi / tạo booking từ hold đã hết hạn hoặc đã hủy                                | `seat_holds.status = expired \| released` hoặc `now > expires_at` | `409` | `HOLD_EXPIRED`                              |
| Đổi / hủy hold hoặc tạo booking thứ 2 (khác key) từ hold đã tạo đơn                   | Hold đã gắn với 1 `booking`                                       | `409` | `HOLD_ALREADY_USED`                         |
| Tạo thanh toán khi đã có giao dịch đang chờ                                           | Có `payments.status = pending` cho booking                        | `409` | `PAYMENT_IN_PROGRESS`                       |
| Tạo thanh toán cho đơn đã xác nhận                                                    | `bookings.status = confirmed`                                     | `409` | `BOOKING_ALREADY_PAID`                      |
| Tạo thanh toán cho đơn đã quá hạn                                                     | `bookings.status = expired` hoặc `now > paymentDueAt`             | `409` | `HOLD_EXPIRED`                              |
| Hủy đơn không phải `confirmed`, suất không `on_sale`, có vé `used`, hoặc `< 120 phút` | Vi phạm chính sách hủy                                            | `422` | `CANCELLATION_NOT_ALLOWED`                  |
| Hoàn tiền vượt 100% giá trị thanh toán                                                | Đã có `refunds.status = succeeded` đủ 100%                        | `409` | `REFUND_ALREADY_COMPLETED`                  |
| Soát vé đã check-in hoặc đã hủy                                                       | `tickets.status = used \| cancelled`                              | `422` | `TICKET_ALREADY_USED`                       |

---

## 6. Vòng đời `X-Booking-Token` (Khách vãng lai)

| Giai đoạn                                                             | Thao tác ghi (`PUT/DELETE /holds`, `POST /bookings`, `POST /payments`) | Thao tác đọc (`GET /holds/{id}`, `GET /bookings/{id}`)                                                                                     | Hành động phía FE                                                                                                 |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| **Hold `active` (trước khi tạo booking)**                             | ✅ Cho phép                                                            | ✅ Cho phép (`GET /holds/{id}`)                                                                                                            | Lưu `holdId` + `bookingToken` trong `sessionStorage` để khôi phục khi F5.                                         |
| **Booking `pending_payment` (`now <= paymentDueAt`)**                 | ✅ Chỉ `POST /bookings/{id}/payments` _(chặn `PUT/DELETE /holds`)_     | ✅ Cho phép (`GET /bookings/{id}`)                                                                                                         | Polling 2s trong 30s đầu, sau đó 5s cho tới `paymentDueAt`.                                                       |
| **Booking vào trạng thái cuối (`confirmed`, `cancelled`, `expired`)** | ❌ Từ chối (`409` / `404`)                                             | ✅ Chỉ cho đọc **`GET /bookings/{id}`** trong cửa sổ tối đa **30 phút** từ lúc tạo hold (để lượt polling cuối nhận đủ kết quả & `qrToken`) | Sau khi hiển thị kết quả cuối, FE xóa `holdId` và `bookingToken` khỏi `sessionStorage`.                           |
| **Hold `released` / quá cửa sổ 30 phút**                              | ❌ `404 NOT_FOUND`                                                     | ❌ `404 NOT_FOUND`                                                                                                                         | Khách tra cứu/hủy về sau dùng `POST /bookings/lookup` và `POST /bookings/cancellation` (`bookingCode` + `email`). |
