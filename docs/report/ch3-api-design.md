# Chương 3. Thiết kế API

Chương này trình bày thiết kế giao diện lập trình (API) của hệ thống Cinema Ticket Booking. Mục 3.1 mô tả bộ quy ước REST đã được đóng băng ở phiên bản 1.0 ("Frozen Conventions v1.0"), làm hợp đồng chung giữa front-end và ba dịch vụ back-end. Mục 3.2 tổng hợp danh mục endpoint của đặc tả OpenAPI 3.1.0. Mục 3.3 giải thích quy tắc chuyển trạng thái và hệ thống mã lỗi nghiệp vụ. Mục 3.4 trích đoạn đặc tả OpenAPI và mô tả cách đặc tả được phục vụ như một tài liệu sống.

Các dịch vụ được nhắc tới trong chương gồm: dịch vụ lõi **Core** (`services/api`, cổng `3001`), dịch vụ thanh toán giả lập **Payment** (`services/payment`, cổng `3002`) và dịch vụ thông báo **Notification** (`services/notification`, cổng `3003`). Kiến trúc tổng thể và lý do chọn SOA đã được trình bày ở Chương 2.

---

## 3.1. Quy ước REST ("Frozen Conventions v1.0")

Bộ quy ước được chốt ở cuối Sprint 1 để front-end và back-end phát triển song song, front-end dùng dữ liệu mô phỏng theo đặc tả trong khi back-end hiện thực. Quy ước được ghi trong tài liệu `docs/api/api-conventions.md` và phần mô tả `info.description` của tệp OpenAPI. Hai nơi phải khớp nhau: khi có sai lệch, cả hai được sửa trong cùng một Pull Request trước khi hợp nhất.

### 3.1.1. Base URL và quản lý phiên bản

**Bảng 3.1. Base URL của từng dịch vụ**

| Dịch vụ | Base URL | Ghi chú |
|---|---|---|
| Core (`:3001`) | `{apiUrl}/api/v1` | Toàn bộ API nghiệp vụ: danh mục, lịch chiếu, giữ ghế, đặt vé, vận hành, quản trị. |
| Payment (`:3002`) | `{paymentApiUrl}/api/v1/internal` | Chỉ phục vụ lời gọi server-to-server từ Core. |
| Notification (`:3003`) | `{notificationApiUrl}/api/v1/internal` | Chỉ phục vụ lời gọi server-to-server từ Core. |

Một số đường dẫn của Core **không** mang tiền tố `/api/v1`:

- `GET /health`: không phiên bản hóa vì là điểm kiểm tra sống (liveness) cho hạ tầng; Payment và Notification có `GET /health` riêng, cùng dạng phản hồi.
- `/auth/*` và `/me`: các endpoint phiên đăng nhập và hồ sơ. Cookie refresh token được giới hạn `Path=/auth`, nên đường dẫn `/auth/*` phải giữ nguyên để trình duyệt gửi cookie. SPA trên Vercel chuyển tiếp (rewrite) các đường dẫn `/api`, `/auth`, `/me`, `/share`, `/docs` về API trên Render, nhờ đó trình duyệt luôn gọi cùng nguồn (same-origin) và cookie `SameSite=Strict` hoạt động.
- `/docs` (Swagger UI) và `/share/*` (trang HTML dựng phía server): là tài nguyên cho người đọc và trình thu thập liên kết, không phải API dữ liệu JSON.

Về phiên bản, `v1` là phiên bản chính (major) của API. Trường `info.version` của đặc tả theo quy tắc phiên bản ngữ nghĩa: phiên bản phụ (minor) tăng khi bổ sung tương thích ngược, phiên bản chính tăng khi có thay đổi phá vỡ và khi đó API chuyển sang `/api/v2`. Đặc tả hiện hành có `info.version: 1.2.0`.

### 3.1.2. Định dạng dữ liệu

**Bảng 3.2. Quy ước định dạng dữ liệu**

| Chủ đề | Quy ước |
|---|---|
| Định dạng truyền | JSON, UTF-8, `Content-Type: application/json`. |
| Tên trường JSON | `camelCase` bằng tiếng Anh (`showtimeId`, `totalAmount`). Cột CSDL dùng `snake_case`; tầng repository/DTO chuyển đổi hai chiều. |
| Tên endpoint | Danh từ số nhiều, chữ thường, `kebab-case` (`/showtimes`, `/ticket-prices`). Thao tác không thuộc CRUD được mô hình hóa thành tài nguyên con (`POST /bookings/{bookingId}/payments`, `POST /bookings/lookup`, `POST /bookings/cancellation`). |
| Giá trị enum | `snake_case` chữ thường (`on_sale`, `pending_payment`). Ngoại lệ: định dạng phim `2D`, `3D`, `IMAX`. |
| Định danh | Chuỗi UUID v4; front-end không được suy diễn thứ tự hay ý nghĩa từ ID. |
| Tiền tệ | Số nguyên VND, không có phần thập phân, tên trường kết thúc bằng `Amount` (`priceAmount: 95000`). Không dùng chuỗi hay số thực. Front-end định dạng bằng `Intl` thành `95.000 ₫`. |
| Thời điểm | ISO 8601 theo UTC có hậu tố `Z` (`2026-11-30T07:00:00.000Z`). Server không gửi chuỗi đã định dạng; front-end chuyển sang múi giờ `Asia/Ho_Chi_Minh` khi hiển thị. |
| Ngày (không giờ) | `YYYY-MM-DD`, hiểu là ngày lịch theo múi giờ `Asia/Ho_Chi_Minh` (bộ lọc `date` của danh sách suất chiếu, `fromDate`/`toDate` của báo cáo doanh thu). |
| Giá trị rỗng | Trường không có giá trị là `null` (không bỏ trường, không dùng chuỗi rỗng); tập rỗng là `[]`. |

Việc tách "lưu trữ UTC, hiển thị giờ Việt Nam" giữ cho dữ liệu trao đổi giữa các dịch vụ không phụ thuộc múi giờ, còn bộ lọc ngày và khung giờ (`timeSlot`: `morning` trước 12:00, `afternoon` 12:00–16:59, `evening` 17:00–21:59, `night` từ 22:00) được hiểu theo giờ địa phương của rạp để khớp với cách người dùng tìm suất chiếu.

### 3.1.3. Cấu trúc phản hồi

Mọi phản hồi thành công bọc dữ liệu trong khóa `data`. Danh sách luôn có thêm `meta` phân trang, kể cả danh sách nhỏ:

```json
{ "data": { "id": "…" } }
```

```json
{
  "data": [ { "id": "…" }, { "id": "…" } ],
  "meta": { "page": 1, "pageSize": 20, "totalItems": 134, "totalPages": 7 }
}
```

**Bảng 3.3. Mã trạng thái HTTP của phản hồi thành công**

| Mã | Dùng khi |
|---|---|
| `200` | Đọc, cập nhật, hủy thành công. |
| `201` | Tạo mới; kèm header `Location` trỏ tới tài nguyên vừa tạo. |
| `202` | Chấp nhận và xử lý bất đồng bộ (khởi tạo thanh toán, hoàn tiền, gửi email). |
| `204` | Không có nội dung trả về (hủy giữ ghế, đăng xuất, xác thực email). |

Mọi lỗi, kể cả `404` cho đường dẫn không tồn tại, dùng đúng một cấu trúc (error envelope):

```json
{
  "error": {
    "code": "SEAT_ALREADY_HELD",
    "message": "One or more seats are already held by another session",
    "details": [ { "field": "seatIds[1]", "code": "seat_held", "message": "Seat A04 is held" } ],
    "requestId": "b6f1c7e2-3f4a-4c0e-9a55-1f2d5d0c9a11"
  }
}
```

- `code`: mã lỗi tiếng Anh, `SNAKE_CASE` chữ hoa. Front-end **chỉ rẽ nhánh theo `code`** và dùng bảng ánh xạ `code` → thông báo tiếng Việt.
- `message`: câu tiếng Anh dành cho nhà phát triển (nhật ký, gỡ lỗi); front-end không hiển thị trực tiếp cho người dùng.
- `details`: mảng tùy chọn gồm các phần tử `{ field, code, message }`, chủ yếu cho lỗi kiểm chứng, xung đột theo từng ghế và chi tiết thay đổi giá; `field` là đường dẫn vào thân yêu cầu (`contact.email`, `seatIds[1]`).
- `requestId`: trùng giá trị header `X-Request-Id`, được lan truyền qua các dịch vụ để truy vết nhật ký.

Server không bao giờ trả stack trace, câu lệnh SQL hay thông điệp lỗi CSDL; mọi lỗi không lường trước đều là `500 INTERNAL_ERROR` chung. Các mã lỗi chung gồm: `400 VALIDATION_ERROR` và `INVALID_QUERY`; `401 UNAUTHENTICATED`, `TOKEN_EXPIRED`, `TOKEN_INVALID`, `REFRESH_TOKEN_REUSED`, `INVALID_CREDENTIALS`; `403 FORBIDDEN`, `EMAIL_NOT_VERIFIED`, `ACCOUNT_INACTIVE`, `INVALID_ORIGIN`; `404 NOT_FOUND`; `409 EMAIL_ALREADY_EXISTS`; `413 PAYLOAD_TOO_LARGE`; `429 RATE_LIMITED`; `502/504 UPSTREAM_UNAVAILABLE`/`UPSTREAM_TIMEOUT`. Riêng `404 NOT_FOUND` được dùng chung cho cả tài nguyên không tồn tại lẫn tài nguyên thuộc người khác, để người gọi không phân biệt được hai trường hợp (chống IDOR). Các mã nghiệp vụ được phân tích ở mục 3.3.

### 3.1.4. Header đặc thù và cơ chế bảo mật

**Bảng 3.4. Header và cookie đặc thù**

| Header / cookie | Hướng | Mô tả |
|---|---|---|
| `Authorization: Bearer <accessToken>` | FE → Core | Bắt buộc với endpoint cần đăng nhập. Access token sống 15 phút, front-end chỉ giữ trong bộ nhớ. |
| Cookie `cinema_refresh` | Trình duyệt ↔ Core | Chứa refresh token; `HttpOnly`, `SameSite=Strict`, `Path=/auth`, thời hạn 7 ngày, `Secure` ở môi trường production. Front-end gọi `POST /auth/refresh` với `credentials: 'include'` và không đọc được cookie này. Các endpoint dùng cookie kiểm tra `Origin`, sai nguồn trả `403 INVALID_ORIGIN`. Refresh token được xoay vòng; dùng lại token cũ trả `401 REFRESH_TOKEN_REUSED` và thu hồi cả họ token. |
| `X-Booking-Token` | FE → Core | Dành cho khách vãng lai: token mờ (opaque) do `POST /showtimes/{showtimeId}/holds` trả về, chứng minh quyền sở hữu hold và booking tạo từ hold đó. Server chỉ lưu giá trị băm SHA-256 (`seat_holds.hold_token_hash`); front-end giữ trong `sessionStorage` để khôi phục khi tải lại trang. Khách hàng đã đăng nhập dùng `Authorization` thay thế. |
| `Idempotency-Key: <uuid>` | FE → Core, Core → Payment | Bắt buộc với `POST /bookings`, `POST /bookings/{bookingId}/payments`, các endpoint hủy đặt vé và lời gọi nội bộ tạo thanh toán/hoàn tiền. Phạm vi `(owner, endpoint, key)`, lưu **24 giờ**. Gửi lại cùng khóa và cùng nội dung trả đúng kết quả cũ; cùng khóa khác nội dung trả `422 IDEMPOTENCY_KEY_CONFLICT`. |
| `Authorization: Bearer <serviceToken>` | Core → Payment | JWT ký Ed25519 (`EdDSA`), `iss=cinema-core`, `aud=payment-service`, `scope=payments:write`, thời hạn tối đa 60 giây. Core giữ khóa riêng, Payment chỉ giữ khóa công khai. |
| `X-Api-Key` | Core → Payment/Notification | Khóa dùng chung, so sánh an toàn về thời gian. Với Payment chỉ dùng ở môi trường phát triển và kiểm thử; Notification xác thực bằng khóa này. |
| `X-Webhook-Timestamp`, `X-Webhook-Signature` | Payment → Core | Thời điểm ký (giây Unix, lệch tối đa 5 phút) và chữ ký hex `HMAC-SHA256(WEBHOOK_SECRET, "<timestamp>.<rawBody>")`. |
| `X-Request-Id` | Hai chiều | Mã yêu cầu; được tái sử dụng nếu có, nếu không thì sinh mới, trả trong phản hồi và truyền sang dịch vụ kế tiếp. |
| `Cache-Control: no-store` | Core → FE | Áp dụng cho dữ liệu cá nhân hoặc dữ liệu đặt vé: `GET /bookings/{bookingId}`, `POST /bookings/lookup`, `POST /bookings/cancellation`, `GET /me/bookings`, `GET /users`, các endpoint quản trị. |
| `Retry-After` | Core → FE | Kèm `429`, đơn vị giây. |

**Vòng đời của `X-Booking-Token`.** Khi hold còn `active` hoặc booking còn `pending_payment`, token cho phép các thao tác ghi tương ứng với giai đoạn đó. Khi booking vào trạng thái cuối (`confirmed`, `cancelled`, `expired`), token không còn được dùng để thay đổi trạng thái; nó chỉ còn quyền đọc `GET /bookings/{bookingId}` trong cửa sổ tối đa 30 phút tính từ lúc tạo hold, đủ để lượt thăm dò (polling) cuối cùng nhận được kết quả và `qrToken` của vé. Sau đó, khách tra cứu hoặc hủy vé bằng `bookingCode` kết hợp `email`. Token thiếu hoặc không khớp trả `404 NOT_FOUND`, không tiết lộ tài nguyên có tồn tại hay không.

**Giới hạn tần suất và kích thước.** Bộ giới hạn toàn cục áp dụng cho mọi endpoint của Core trừ `/health`; vượt ngưỡng trả `429 RATE_LIMITED` kèm `Retry-After`, và các phản hồi `5xx` không bị tính vào hạn mức.

**Bảng 3.5. Giới hạn tần suất của Core (cấu hình được bằng biến môi trường)**

| Phạm vi | Ngưỡng mặc định |
|---|---|
| Toàn cục (trừ `/health`) | 100 yêu cầu / 15 phút |
| `POST /auth/register`, `/auth/login` | 10 lần / 15 phút (chung bộ giới hạn xác thực; `verify-email` cũng dùng bộ này) |
| `POST /showtimes/{showtimeId}/holds` | 10 yêu cầu / phút theo (IP + chủ sở hữu) |
| `POST /bookings/lookup` | 5 yêu cầu / 15 phút theo IP |
| `POST /tickets/check-in` | Bộ giới hạn riêng (`checkInRateLimit`) |

Thân yêu cầu JSON bị giới hạn **100 KB**; vượt quá trả `413 PAYLOAD_TOO_LARGE`.

### 3.1.5. Quy tắc nghiệp vụ cốt lõi ở tầng API

**Bảng 3.6. Quy tắc nghiệp vụ cốt lõi**

| Quy tắc | Nội dung |
|---|---|
| Thời gian giữ ghế | `HOLD_TTL_SECONDS=420` (7 phút); `expiresAt = min(createdAt + 420 s, startTime)`. Đếm ngược bắt đầu khi giữ ghế và chạy xuyên suốt các bước chọn combo, nhập thông tin, thanh toán. |
| Không gia hạn | Tạo booking đặt `paymentDueAt = hold.expiresAt`; đổi ghế bằng `PUT /holds/{holdId}` giữ nguyên `expiresAt`. |
| Không có thời gian ân hạn | Thanh toán thành công đến sau `paymentDueAt` vẫn bị coi là quá hạn (mục 3.3.3). |
| Sức chứa mỗi hold | Tổng `capacity` tối đa **8** (`standard`, `vip` = 1; `couple` = 2); mỗi combo tối đa 10. |
| Ghế lẻ (orphan seat) | Lựa chọn không được để lại đúng một ghế `available` bị kẹp giữa hai ghế đã chọn, đang giữ hoặc đã bán trong cùng một hàng khi không có lối đi xen giữa; đầu hàng và lối đi không tính. Vi phạm trả `422 ORPHAN_SEAT_NOT_ALLOWED`. |
| Giữ ghế nguyên tử | Tất cả hoặc không ghế nào: khi lỗi, không ghế nào được giữ và hold hiện có không bị thay đổi. |
| Phân trang | `page` mặc định 1; `pageSize` mặc định 20, trong khoảng 1–100. Vượt 100 trả `400 VALIDATION_ERROR`, không âm thầm cắt xuống. |
| Sắp xếp | `sort=<field>` tăng dần, `sort=-<field>` giảm dần, nhiều trường cách nhau bằng dấu phẩy. Mỗi endpoint công bố **danh sách cho phép (allow-list)**; trường lạ trả `400 INVALID_QUERY`. Giá trị `sort` không bao giờ được ghép vào SQL. Với `GET /showtimes`: `startTime`, `priceFromAmount`. |
| Tìm kiếm, lọc | Mỗi trường một tham số riêng, nhiều giá trị cách nhau bằng dấu phẩy (`format=2D,IMAX`); tìm kiếm gợi ý dùng `GET /movies?q=<chuỗi>` với `q` tối thiểu 2 ký tự; không có cú pháp lọc tự do. Bộ lọc của `GET /showtimes`: `movieId`, `cinemaId`, `date`, `format`, `timeSlot`, `status`. |
| Thời hạn hủy vé | Chỉ hủy được đơn `confirmed`, suất `on_sale`, chưa có vé `used` và còn ít nhất 120 phút trước `startTime`. |

### 3.1.6. Tách bước thanh toán khỏi bước tạo đơn

Đề xuất ban đầu trong tài liệu use case UC05 (Bước 6) gộp `holdId`, thông tin liên hệ, phương thức thanh toán và khóa idempotency vào **một** yêu cầu tạo booking. API v1 tách thành hai thao tác: `POST /bookings` tạo đơn ở trạng thái `pending_payment` (không mang `method`), và `POST /bookings/{bookingId}/payments` khởi tạo giao dịch thanh toán. Lý do:

1. **Thử lại và đổi phương thức không phải tạo đơn mới.** Khi giao dịch `failed` hoặc người dùng muốn đổi phương thức (UC05, mục 3.4 và 3.6) trong lúc hold còn hạn, front-end chỉ cần gọi lại `POST …/payments` với `Idempotency-Key` mới. Booking, giá đã khóa và hold được giữ nguyên.
2. **Idempotency độc lập theo từng bước.** Khóa của `POST /bookings` bảo đảm chỉ có một đơn cho mỗi lần gửi (UC05-AC04); khóa của mỗi lần thanh toán bảo đảm một lần bấm chỉ sinh một giao dịch, còn lần thử mới dùng khóa mới. Hai phạm vi không lẫn vào nhau.
3. **Chỉ một giao dịch `pending` tại một thời điểm.** Điều này được thực thi ở nhiều tầng: Core trả `409 PAYMENT_IN_PROGRESS`, còn Payment có chỉ mục duy nhất bán phần `payments_one_pending_per_booking_uq`. Đây là cách giải quyết câu hỏi mở UC05-Q03 (tránh hai giao dịch cùng có thể thanh toán).
4. **Cô lập lỗi giữa hai dịch vụ.** Tạo đơn và khóa giá chỉ thuộc Core; nếu Payment tạm thời không phản hồi, lỗi (`502`/`504`) chỉ ảnh hưởng bước thanh toán, đơn vẫn còn và có thể thử lại trong thời hạn của hold.

---

## 3.2. Danh mục endpoint

Đặc tả OpenAPI 3.1.0 (`info.version: 1.2.0`) mô tả **43 đường dẫn (path)**, tương ứng 66 thao tác (operation) khi tính theo từng phương thức HTTP. Danh mục dưới đây gom các path theo sáu nhóm chức năng và được đối chiếu với 15 tệp `*.routes.js` của ba dịch vụ (13 tệp của Core, 1 của Payment, 1 của Notification), nên chỉ liệt kê những route thực sự được khai báo trong mã nguồn.

Quy ước đọc bảng: path không ghi gì thêm nằm dưới `/api/v1` của Core; path không tiền tố được ghi rõ; "Công khai" nghĩa là không cần đăng nhập; `optionalAuth` nghĩa là đăng nhập không bắt buộc nhưng nếu có thì được xử lý; `scopeToCinema` giới hạn manager và staff vào cụm rạp được gán, admin truy cập mọi cụm, và tài nguyên ngoài phạm vi trả `404`.

**Bảng 3.7. Nhóm 1 – Hệ thống, tài liệu và trang SSR (2 path trong OpenAPI)**

| Phương thức | Path | Xác thực / vai trò | Ghi chú |
|---|---|---|---|
| GET | `/health` (không tiền tố) | Công khai | Không giới hạn tần suất; trả `{ status, service, uptime }`. |
| GET | `/share/movies/{movieId}` (không tiền tố) | Công khai | Trả `text/html` (OpenGraph, Twitter Card); tối đa 5 suất `on_sale`; lỗi `400`/`404` cũng là trang HTML `noindex`. |
| GET | `/docs/`, `/docs/openapi.json` (không tiền tố) | Công khai | Swagger UI và bản JSON của đặc tả; không nằm trong 43 path của OpenAPI. |

**Bảng 3.8. Nhóm 2 – Xác thực và hồ sơ (7 path, 8 thao tác)**

| Phương thức | Path | Xác thực / vai trò | Ghi chú |
|---|---|---|---|
| POST | `/auth/register` (không tiền tố) | Công khai; giới hạn xác thực | `202`, `status = VERIFICATION_PENDING`; chỉ nhận `fullName`, `email`, `password`, vai trò không do client gán. |
| POST | `/auth/verify-email` (không tiền tố) | Công khai; giới hạn xác thực | Nhận `{ token }`, trả `204`; liên kết hết hạn sau 30 phút; token sai/hết hạn/đã dùng trả `400 INVALID_VERIFICATION_TOKEN`. |
| POST | `/auth/login` (không tiền tố) | Công khai; giới hạn xác thực | `200` kèm access token và thông tin người dùng công khai; đặt cookie `cinema_refresh`. Cần tài khoản `active` và đã xác thực email. |
| POST | `/auth/refresh` (không tiền tố) | Cookie `cinema_refresh`; kiểm tra `Origin` | Xoay vòng nguyên tử refresh token; dùng lại token cũ thu hồi cả họ token. |
| POST | `/auth/logout` (không tiền tố) | Cookie `cinema_refresh`; kiểm tra `Origin` | `204`; thu hồi phiên và xóa cookie; thành công cả khi không có cookie. |
| GET, PATCH | `/me` (không tiền tố) | `Bearer` | `GET` trả hồ sơ đã lọc (không lộ băm mật khẩu, refresh token); `PATCH` chỉ nhận `fullName`, `phone`. |
| GET | `/me/bookings` | `Bearer`, vai trò `customer` | Lịch sử đặt vé phân trang (`page`, `pageSize`); `Cache-Control: no-store`. |

**Bảng 3.9. Nhóm 3 – Danh mục, lịch chiếu và bảng giá (15 path, 34 thao tác)**

| Phương thức | Path | Xác thực / vai trò | Ghi chú |
|---|---|---|---|
| GET, POST | `/cinemas` | `GET`: `optionalAuth`; `POST`: admin | Danh sách cụm rạp (hỗ trợ `includeInactive`). |
| GET, PATCH, DELETE | `/cinemas/{cinemaId}` | `GET`: `optionalAuth`; `PATCH`, `DELETE`: admin | Chỉ xóa được cụm rạp chưa gắn phòng chiếu. |
| GET, POST | `/movies` | `GET`: `optionalAuth`; `POST`: admin | Tham số `q`, `releaseStatus`, `sort`, `page`, `pageSize`; gợi ý tự động dùng `q` ≥ 2 ký tự. |
| GET, PATCH, DELETE | `/movies/{movieId}` | `GET`: `optionalAuth`; `PATCH`, `DELETE`: admin | Chỉ xóa được phim chưa có suất chiếu. |
| GET, POST | `/genres` | `GET`: công khai; `POST`: admin | Thể loại phim. |
| GET, PATCH, DELETE | `/genres/{genreId}` | `GET`: công khai; `PATCH`, `DELETE`: admin | |
| GET, POST | `/screens` | `GET`: `optionalAuth`; `POST`: admin, manager | Lọc theo `cinemaId`; `POST` nhận kèm sơ đồ ghế ban đầu (tùy chọn). |
| GET, PATCH, DELETE | `/screens/{screenId}` | `GET`: `optionalAuth`; `PATCH`, `DELETE`: admin, manager + `scopeToCinema` | Chỉ xóa được phòng chưa có suất chiếu. |
| PUT | `/screens/{screenId}/seats` | admin, manager + `scopeToCinema` | Cập nhật hàng loạt sơ đồ ghế vật lý của phòng. |
| GET, POST | `/showtimes` | `GET`: công khai; `POST`: admin, manager | `GET` lọc theo `movieId`, `cinemaId`, `date`, `format`, `timeSlot`, `status`, sắp xếp theo allow-list; `POST` tạo suất và sinh `showtime_seats`. |
| GET, PATCH, DELETE | `/showtimes/{showtimeId}` | `GET`: công khai; `PATCH`, `DELETE`: admin, manager + `scopeToCinema` | `GET` trả chi tiết, số ghế và bảng giá vé; `PATCH` cập nhật lịch hoặc chuyển trạng thái; `DELETE` chỉ khi chưa có hold hay booking. |
| GET, POST | `/combos` | `GET`: `optionalAuth`; `POST`: admin | Combo bắp nước dùng chung toàn chuỗi. |
| GET, PATCH, DELETE | `/combos/{comboId}` | `GET`: `optionalAuth`; `PATCH`, `DELETE`: admin | Chỉ xóa combo chưa được dùng. |
| GET, PUT | `/ticket-prices` | `GET`: công khai; `PUT`: admin | `PUT` ghi hàng loạt (upsert) theo cặp `format` + `seatType`. |
| PATCH | `/ticket-prices/{priceId}` | admin | Cập nhật một quy tắc giá vé. |

**Bảng 3.10. Nhóm 4 – Giữ ghế và đặt vé (9 path, 12 thao tác)**

| Phương thức | Path | Xác thực / vai trò | Header đặc biệt, ghi chú |
|---|---|---|---|
| GET | `/showtimes/{showtimeId}/seats` | Công khai | `X-Booking-Token` hoặc `Bearer` (tùy chọn) để tính `heldByMe`; hold hết hạn được coi là `available` ngay (lazy expiry); front-end thăm dò 5 giây một lần. |
| POST | `/showtimes/{showtimeId}/holds` | Công khai; giới hạn giữ ghế | `201` kèm `bookingToken`, `Location`, `Date`; nếu gửi token của hold ở suất khác, hold cũ chỉ bị nhả khi hold mới thành công. |
| GET, PUT, DELETE | `/holds/{holdId}` | `X-Booking-Token` hoặc `Bearer` | `PUT` thay ghế nguyên tử và giữ nguyên `expiresAt`; `DELETE` trả `204`. |
| POST, GET | `/bookings` | `POST`: `X-Booking-Token` hoặc `Bearer`; `GET`: admin, manager + `scopeToCinema` | `POST` bắt buộc `Idempotency-Key`, trả `201` trạng thái `pending_payment`. `GET` là danh sách back-office (staff không được gọi): lọc `cinemaId`, `showtimeId`, `status`, `q`; phạm vi cụm rạp suy ra từ `cinemaId`, nếu không thì từ `showtimeId`, nếu không thì từ cụm rạp được gán. |
| POST | `/bookings/lookup` | Công khai; giới hạn tra cứu | Body `{ bookingCode, email }`; che thông tin cá nhân; không trả `qrToken`; `no-store`. |
| POST | `/bookings/cancellation` | Công khai | Hủy vé của khách vãng lai (body `bookingCode` + `email`); bắt buộc `Idempotency-Key`. |
| GET | `/bookings/{bookingId}` | `X-Booking-Token` hoặc `Bearer` | Thăm dò trạng thái và lấy vé điện tử; `no-store`. |
| POST | `/bookings/{bookingId}/payments` | `X-Booking-Token` hoặc `Bearer` | Bắt buộc `Idempotency-Key`; trả `202`; `method` ∈ `mock_card`, `mock_wallet`; header `X-Demo-Scenario` chỉ có tác dụng khi Payment bật chế độ demo. |
| POST | `/bookings/{bookingId}/cancellation` | `Bearer` | Hủy vé của khách hàng đã đăng nhập; bắt buộc `Idempotency-Key`. |

Các route `/bookings/lookup` và `/bookings/cancellation` được khai báo **trước** `/bookings/{bookingId}` trong router để Express không hiểu nhầm `lookup`, `cancellation` là giá trị của `bookingId`.

**Bảng 3.11. Nhóm 5 – Vận hành và quản trị (5 path, 5 thao tác)**

| Phương thức | Path | Xác thực / vai trò | Ghi chú |
|---|---|---|---|
| POST | `/tickets/check-in` | staff, manager; giới hạn soát vé; `scopeToCinema` theo cụm rạp của vé | Body `{ qrToken }`. Lỗi không ghi mã QR vào nhật ký. Vé đã dùng hoặc đã hủy trả `422 TICKET_ALREADY_USED`. |
| GET | `/users` | admin | Danh sách người dùng phân trang; `no-store`. |
| PATCH | `/users/{userId}` | admin | Body chặt chẽ (`strictObject`) gồm `role`, `cinemaId`, `status` (`active` hoặc `locked`), ít nhất một trường. |
| GET | `/showtimes/{showtimeId}/audience` | staff, manager, admin + `scopeToCinema` | Danh sách khán giả của suất chiếu; suất không tồn tại hoặc ngoài phạm vi trả `404`. |
| GET | `/reports/revenue` | admin, manager + `scopeToCinema` | Lọc `fromDate`, `toDate` (ngày lịch giờ Việt Nam), `cinemaId`, `movieId`; manager mặc định xem cụm rạp của mình; `fromDate` sau `toDate` trả `400`. |

**Bảng 3.12. Nhóm 6 – Nội bộ liên dịch vụ (5 path, 5 thao tác)**

| Dịch vụ nhận | Phương thức | Path | Xác thực | Ghi chú |
|---|---|---|---|---|
| Core | POST | `/api/v1/internal/webhooks/payments` | Chữ ký HMAC (`X-Webhook-Timestamp`, `X-Webhook-Signature`) | Payment → Core; `200` kèm `duplicate`; không dùng `Authorization`. |
| Payment | POST | `/api/v1/internal/payments` | Service token Ed25519, scope `payments:write` (`X-Api-Key` chỉ ở dev/test) | Core → Payment; bắt buộc `Idempotency-Key` (UUID); trả `202`, trạng thái `pending`. |
| Payment | POST | `/api/v1/internal/refunds` | Như trên | Hoàn 100% giao dịch đã `succeeded`; bắt buộc `Idempotency-Key`; trả `202`. |
| Notification | POST | `/api/v1/internal/notifications/booking-confirmation` | `X-Api-Key` | Gửi email xác nhận, tùy chọn đính kèm mã QR cho từng ghế (`tickets`); trả `202` sau khi SMTP chấp nhận. |
| Notification | POST | `/api/v1/internal/notifications/email-verification` | `X-Api-Key` | Gửi email xác thực tài khoản. |

Ở Payment, middleware xác thực dịch vụ được gắn cho toàn bộ router nội bộ; token sai trả `401 INVALID_API_KEY`, token hợp lệ nhưng thiếu scope trả `403 FORBIDDEN`. Trong môi trường production, Payment chỉ chấp nhận service token và bỏ qua `X-Api-Key`. So sánh ba cơ chế xác thực server-to-server (service token, HMAC webhook, API key) được trình bày ở Bảng 2.5, Chương 2.

---

## 3.3. Quy tắc chuyển trạng thái API và mã lỗi nghiệp vụ

### 3.3.1. Nguyên tắc chọn `409` và `422`

Hai mã trạng thái cùng báo "yêu cầu đúng cú pháp nhưng không thực hiện được", nên hệ thống phân biệt theo nguyên nhân:

- **`409 Conflict`**: *trạng thái hiện tại* của tài nguyên xung đột với yêu cầu. Nguyên nhân thường do một phiên khác hoặc do thời gian làm trạng thái thay đổi (ghế vừa bị người khác giữ, hold đã hết hạn, giá vừa đổi). Sau khi tải lại trạng thái, cùng một thao tác có thể thành công hoặc người dùng có thể xác nhận dữ liệu mới.
- **`422 Unprocessable Content`**: yêu cầu hợp lệ về cú pháp nhưng **vi phạm một quy tắc nghiệp vụ**, độc lập với việc có ai khác đang tranh chấp (quá 8 ghế, ghế lẻ, combo ngừng bán, ngoài chính sách hủy vé, dùng lại khóa idempotency với nội dung khác). Gửi lại y nguyên yêu cầu sẽ lại thất bại; người gọi phải thay đổi yêu cầu.

Ranh giới này nhằm giúp front-end chọn cách xử lý đúng: `409` dẫn tới tải lại và hiển thị trạng thái mới, `422` dẫn tới thông báo quy tắc để người dùng sửa lựa chọn. Còn `400` dành cho dữ liệu sai cú pháp hoặc sai lược đồ zod, và `404` dành cho tài nguyên không tồn tại hoặc không thuộc về người gọi.

### 3.3.2. Bảng mã lỗi nghiệp vụ trọng yếu

**Bảng 3.13. Mã lỗi nghiệp vụ trọng yếu**

| Nhóm | HTTP | `error.code` | Điều kiện | Xử lý phía front-end |
|---|---|---|---|---|
| Giữ ghế | 409 | `SEAT_ALREADY_HELD` | Có ghế đang bị phiên khác giữ; `details` liệt kê ghế xung đột. | Tải lại sơ đồ ghế, báo ghế đã mất, cho chọn lại. |
| Giữ ghế | 409 | `SEAT_ALREADY_BOOKED` | Ghế đã bán. | Như trên. |
| Giữ ghế | 409 | `HOLD_EXPIRED` | Hold hết hạn, đã nhả, hoặc không còn; cũng dùng khi tạo thanh toán cho đơn đã quá hạn. | Xóa `sessionStorage`, quay lại chọn ghế, đặt lại trạng thái đặt vé. |
| Giữ ghế | 409 | `HOLD_ALREADY_USED` | Hold đã gắn với một booking (tạo booking thứ hai bằng khóa khác, hoặc đổi/hủy hold sau khi đã có đơn). | Chuyển tới booking hiện có. |
| Giữ ghế | 422 | `SHOWTIME_NOT_ON_SALE` | Suất không ở `on_sale` hoặc đã tới giờ chiếu. | Vô hiệu hóa đặt vé, về danh sách suất chiếu. |
| Giữ ghế | 422 | `SEAT_NOT_SELECTABLE` | Ghế không thuộc phòng chiếu của suất. | Tải lại sơ đồ ghế. |
| Giữ ghế | 422 | `ORPHAN_SEAT_NOT_ALLOWED` | Lựa chọn để lại một ghế lẻ. | Báo lỗi, cho chọn lại. |
| Giữ ghế | 422 | `SEAT_LIMIT_EXCEEDED` | Tổng `capacity` vượt 8. | Báo lỗi. |
| Giá, combo | 409 | `PRICE_CHANGED` | Tổng tiền server tính khác `expectedTotalAmount`; `details` mang số tiền mới. | Hiển thị giá mới, yêu cầu xác nhận trước khi gửi lại. |
| Giá, combo | 422 | `COMBO_NOT_AVAILABLE` | Combo không tồn tại hoặc `is_active = false`. | Làm mới danh mục combo. |
| Giá, combo | 422 | `COMBO_QUANTITY_EXCEEDED` | Số lượng một combo vượt 10. | Báo lỗi. |
| Giá, combo | 422 | `INVALID_PROMO` | Mã khuyến mãi không tồn tại, hết hạn hoặc không đủ điều kiện (theo đặc tả OpenAPI 1.2.0). | Cho chọn mã khác hoặc tiếp tục không dùng mã. |
| Idempotency, thanh toán | 422 | `IDEMPOTENCY_KEY_CONFLICT` | Cùng `Idempotency-Key` nhưng nội dung (hoặc phương thức thanh toán) khác. | Sinh khóa UUID mới trước khi thử lại. |
| Idempotency, thanh toán | 409 | `PAYMENT_IN_PROGRESS` | Đơn đã có giao dịch `pending`. | Chờ kết quả thăm dò, không khởi tạo giao dịch thứ hai. |
| Idempotency, thanh toán | 409 | `BOOKING_ALREADY_PAID` | Đơn đã `confirmed` mà vẫn gửi thanh toán. | Chuyển tới trang vé. |
| Idempotency, thanh toán | 409 | `REFUND_ALREADY_COMPLETED` | Giao dịch đã được hoàn đủ 100% (API hoàn tiền nội bộ). | Coi như đã hoàn tiền. |
| Webhook, liên dịch vụ | 401 | `WEBHOOK_SIGNATURE_INVALID` | Chữ ký HMAC không khớp với thân yêu cầu thô. | Không áp dụng cho front-end; Payment ghi nhật ký. |
| Webhook, liên dịch vụ | 401 | `WEBHOOK_TIMESTAMP_EXPIRED` | `X-Webhook-Timestamp` lệch quá 5 phút. | Như trên. |
| Webhook, liên dịch vụ | 401 | `INVALID_API_KEY` | Service token hoặc `X-Api-Key` sai ở endpoint nội bộ (thiếu scope trả `403 FORBIDDEN`). | Core ghi nhật ký, không thử lại mù quáng. |
| Hủy vé | 422 | `CANCELLATION_NOT_ALLOWED` | Đơn không `confirmed`, suất không `on_sale`, đã có vé `used`, hoặc còn dưới 120 phút trước giờ chiếu. | Hiển thị lý do, ẩn nút hủy. |
| Soát vé | 422 | `TICKET_ALREADY_USED` | Vé đã check-in hoặc đã hủy. | Hiển thị cảnh báo đỏ cho nhân viên. |
| Soát vé | 404 | `NOT_FOUND` | Mã QR không tồn tại hoặc thuộc cụm rạp khác (do `scopeToCinema`). | Báo vé không hợp lệ tại rạp này. |

Một số mã được xếp vào `409` dù do thời gian gây ra (`HOLD_EXPIRED`) vì bản chất là xung đột với vòng đời của hold; ngược lại `CANCELLATION_NOT_ALLOWED` và `SHOWTIME_NOT_ON_SALE` là `422` vì kết quả do chính sách quy định chứ không do tranh chấp giữa các phiên. Khi mô-đun mới đưa vào mã lỗi mới, mã đó được thêm đồng thời vào bảng quy ước, vào enum `ErrorCode` của OpenAPI và vào enum zod trong cùng một Pull Request.

### 3.3.3. Webhook thanh toán đến muộn

Kết quả thanh toán được báo bất đồng bộ qua webhook, nên có khả năng `payment.succeeded` đến sau hạn thanh toán `paymentDueAt` (bằng thời điểm hết hạn của hold). Hệ thống **không có thời gian ân hạn**: ngay cả khi tác vụ dọn dẹp định kỳ chưa kịp chạy, Core so sánh thời điểm nhận với `paymentDueAt` và xử lý như sau trong **một giao dịch CSDL** đã khóa các dòng `bookings` và `seat_holds` (`FOR UPDATE`):

1. Booking chuyển `expired`, `payment_id = NULL`, `paid_at = NULL`, `refund_status = pending`; hold chuyển `expired`; ghế của hold quay về `available` (chỉ nhả ghế có `current_hold_id` khớp, không đụng tới hold mới của người khác).
2. **Không phát hành vé** (`tickets: []`) và không gửi email xác nhận.
3. Core gọi `POST /internal/refunds` với `reason = payment_expired`, hoàn 100%, rồi gửi email `booking_payment_expired`.

Trường hợp đến đúng hạn (`now ≤ paymentDueAt`, hold còn `active`), booking chuyển `confirmed`, hold chuyển `consumed`, ghế chuyển `booked` và mỗi ghế vật lý (kể cả ghế đôi) được phát hành một vé với một `qrToken`. Giao dịch thất bại (`payment.failed`) không làm đổi booking: đơn vẫn `pending_payment` và người dùng được thử lại bằng khóa idempotency mới khi hold còn hạn.

**Hình 3.1. Luồng tạo đơn, thanh toán và webhook (nhánh đúng hạn và nhánh đến muộn)**

```mermaid
sequenceDiagram
    autonumber
    participant FE as SPA
    participant Core as Core API (:3001)
    participant Pay as Payment (:3002)
    FE->>Core: POST /bookings (Idempotency-Key, X-Booking-Token)
    Core-->>FE: 201 pending_payment, paymentDueAt
    FE->>Core: POST /bookings/{bookingId}/payments (Idempotency-Key, method)
    Core->>Pay: POST /internal/payments (service token, Idempotency-Key)
    Pay-->>Core: 202 pending
    Core-->>FE: 202 pending
    Pay--)Core: POST /internal/webhooks/payments (HMAC, eventId)
    alt now ≤ paymentDueAt
        Core->>Core: booking confirmed, hold consumed, tickets issued
    else now > paymentDueAt (đến muộn)
        Core->>Core: booking expired, no tickets
        Core->>Pay: POST /internal/refunds (payment_expired, new Idempotency-Key)
        Pay--)Core: webhook refund.succeeded hoặc refund.failed
    end
    FE->>Core: GET /bookings/{bookingId} (thăm dò kết quả)
```

Để một sự kiện không được xử lý hai lần, handler webhook tuân theo thứ tự: (1) kiểm tra chữ ký trên thân yêu cầu thô và độ lệch thời gian, lỗi trả `401`; (2) kiểm chứng thân JSON, lỗi trả `400`; (3) khóa dòng booking và hold trước, rồi mới tra `payment_events.event_id`; `eventId` đã biết trả `200` với `duplicate: true` và không thực thi lại tác dụng phụ; (4) áp dụng chuyển trạng thái và xác nhận giao dịch. Việc khóa trước khi tra cứu tuần tự hóa các lần gửi đồng thời cùng một `eventId`. Thứ tự "xác thực trước, kiểm chứng sau" bảo đảm yêu cầu giả mạo luôn nhận `401` chứ không `400`, không giúp kẻ tấn công dò cấu trúc thân yêu cầu. Khi giao webhook thất bại (lỗi mạng, `5xx`, `429`), Payment thử tối đa 3 lần với cùng `eventId`, mỗi lần ký lại bằng timestamp mới.

### 3.3.4. Thử lại hoàn tiền khi `refund.failed`

Hoàn tiền (do hủy vé hoặc do thanh toán muộn) cũng là thao tác bất đồng bộ. Khi nhận `refund.failed`, Core đặt `refund_status = failed` và tự động thử lại bằng cách gọi lại `POST /internal/refunds` với **`Idempotency-Key` mới**; Payment tạo một bản ghi hoàn tiền mới thay vì sửa bản ghi cũ. Cách này khả thi vì chỉ mục duy nhất bán phần `refunds_one_active_per_payment_uq` chỉ ràng buộc các bản ghi `pending` hoặc `succeeded`, nên bản ghi `failed` không chặn lần thử mới, còn việc một giao dịch chỉ được hoàn đúng một lần vẫn được bảo đảm (`REFUND_ALREADY_COMPLETED` nếu đã hoàn đủ). Dùng lại khóa cũ sẽ trả đúng kết quả thất bại ban đầu theo quy tắc idempotency, nên khóa mới là điều kiện bắt buộc. Lỗi hoàn tiền không khôi phục vé đã hủy. Một giới hạn cần ghi nhận: kết quả giả lập của Payment được hẹn giờ trong bộ nhớ tiến trình, nên giao dịch hoặc hoàn tiền còn `pending` khi dịch vụ khởi động lại sẽ không tự được chốt kết quả; phía Core, tác vụ hết hạn hold vẫn nhả ghế và đóng đơn quá hạn.

---

## 3.4. Trích đoạn đặc tả OpenAPI 3.1.0 và tài liệu sống

### 3.4.1. Trích đoạn đặc tả

Phần này trích nguyên văn ba đoạn của tệp `docs/api/openapi-guest-booking-v1.yaml`, rút gọn các phần lặp lại (được đánh dấu bằng chú thích `#`) và giữ đúng cú pháp YAML. Các thành phần được tham chiếu bằng `$ref` (chẳng hạn `IdempotencyKey`, `BookingTokenAuth`, `ErrorResponse`) được định nghĩa trong mục `components` của tệp đầy đủ.

**Đoạn (a). `POST /bookings`: tạo đơn từ hold, có `Idempotency-Key` và `X-Booking-Token`**

```yaml
  /bookings:
    # get: listBookings (Admin Operations) is omitted from this excerpt.
    post:
      tags: [Bookings & Payments]
      operationId: createBooking
      summary: Create a booking from an active seat hold (UC05)
      description: |
        Creates a `pending_payment` booking from an active hold, recalculates and snapshots authoritative seat/combo prices,
        and sets `paymentDueAt = hold.expiresAt` (does **not** extend the countdown).
        - Does **not** carry payment `method`; payment is initiated in `POST /bookings/{bookingId}/payments`.
        - **Idempotent:** repeating the same `Idempotency-Key` with the same body returns the original booking; same key with a different body returns `422 IDEMPOTENCY_KEY_CONFLICT`.
        - **One booking per hold:** attempting to create a second booking for the same hold with a different key returns `409 HOLD_ALREADY_USED`.
        - **Price change detection:** if `expectedTotalAmount` is sent and differs from the authoritative server total, returns `409 PRICE_CHANGED` with refreshed amounts in `details`.
      security:
        - BookingTokenAuth: []
        - BearerAuth: []
      parameters:
        - $ref: "#/components/parameters/IdempotencyKey"
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/CreateBookingRequest"
            example:
              holdId: "9d2f7a40-1c3e-4b8a-a6d5-7e0b3f1c2a55"
              contact:
                fullName: "Nguyễn Văn An"
                email: "guest08@example.test"
                phone: "0901000008"
              combos:
                - comboId: "f7b30000-0000-4000-8000-000000000001"
                  quantity: 1
              expectedTotalAmount: 245000
      responses:
        "201":
          description: Booking created in `pending_payment` status
          headers:
            Location:
              description: URI of the created booking
              schema:
                type: string
                examples: ["/api/v1/bookings/0a8e5d71-92bc-4c13-b0f4-6d1e7a3c8b22"]
            X-Request-Id:
              $ref: "#/components/headers/XRequestId"
          content:
            application/json:
              schema:
                type: object
                required: [data]
                properties:
                  data:
                    $ref: "#/components/schemas/BookingDetail"
              # example omitted (see the worked example in section 3.1)
        "409":
          description: State conflict (`HOLD_EXPIRED`, `HOLD_ALREADY_USED`, `PRICE_CHANGED`)
          headers:
            X-Request-Id:
              $ref: "#/components/headers/XRequestId"
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/ErrorResponse"
              examples:
                priceChanged:
                  summary: Authoritative total differs from expectedTotalAmount
                  value:
                    error:
                      code: PRICE_CHANGED
                      message: Ticket or combo prices changed since seat selection; review updated total
                      details:
                        - field: expectedTotalAmount
                          code: price_changed
                          message: "Updated totalAmount is 255000"
                      requestId: b6f1c7e2-3f4a-4c0e-9a55-1f2d5d0c9a11
        "422":
          description: Business rule violation (`SHOWTIME_NOT_ON_SALE`, `COMBO_NOT_AVAILABLE`, `COMBO_QUANTITY_EXCEEDED`, `INVALID_PROMO`, `IDEMPOTENCY_KEY_CONFLICT`)
          headers:
            X-Request-Id:
              $ref: "#/components/headers/XRequestId"
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/ErrorResponse"
              examples:
                idempotencyConflict:
                  summary: Idempotency-Key reused with different payload
                  value:
                    error:
                      code: IDEMPOTENCY_KEY_CONFLICT
                      message: Idempotency-Key was already used with a different request payload
                      details: []
                      requestId: b6f1c7e2-3f4a-4c0e-9a55-1f2d5d0c9a11
        # "400", "401", "404", "500": $ref to shared responses (omitted)
```

Điểm nhấn của đoạn (a): `security` liệt kê hai phương án thay thế nhau (token đặt vé của khách vãng lai hoặc `Bearer` của khách hàng); `Idempotency-Key` được khai báo một lần ở `components/parameters` rồi tái sử dụng bằng `$ref`; hai ví dụ lỗi minh họa ranh giới `409` (`PRICE_CHANGED`) và `422` (`IDEMPOTENCY_KEY_CONFLICT`) ở mục 3.3.1; thao tác không mang `method` thanh toán, phù hợp lý do tách bước ở mục 3.1.6.

**Đoạn (b). `POST /internal/webhooks/payments`: webhook ký HMAC có `eventId`**

```yaml
  /internal/webhooks/payments:
    post:
      tags: [Payment Service & Webhook (Internal)]
      operationId: handlePaymentWebhook
      security: []
      summary: Receive HMAC-signed payment/refund outcome webhook (Payment → Core – UC23)
      description: |
        Called server-to-server by Payment Service to report asynchronous payment or refund outcomes.
        - **Security (Brief §3.1):** Core verifies `X-Webhook-Signature = hex(HMAC-SHA256(WEBHOOK_SECRET, "${X-Webhook-Timestamp}.${rawBody}"))` using timing-safe comparison, and rejects requests whose `X-Webhook-Timestamp` deviates by more than **5 minutes** (`401 WEBHOOK_TIMESTAMP_EXPIRED`).
        - **Order of checks:** the signature and timestamp are verified against the raw body first (`401`). The JSON body is validated only afterwards (`400`). Duplicate `eventId` checks run after the booking row is locked, so concurrent retries are serialized.
        - **Idempotency & Replay Protection:** `eventId` is stored as Primary Key in `payment_events`. Re-delivering an already processed `eventId` returns `200 OK` with `duplicate: true` without re-issuing tickets or re-triggering refunds.
        - **State transitions on Core:**
          - `payment.succeeded` (**late**, after `expiresAt`): `booking → expired` (`payment_id = NULL`, `paid_at = NULL`), no tickets or confirmation email issued, triggers `POST /internal/refunds` (`reason = payment_expired`).
      parameters:
        - name: X-Webhook-Timestamp
          in: header
          required: true
          description: Unix epoch seconds (UTC) when the webhook was signed. Rejected if older/newer than 300 seconds (5 minutes).
          schema:
            type: string
            pattern: "^[0-9]{10}$"
            examples: ["1796007821"]
        - name: X-Webhook-Signature
          in: header
          required: true
          description: Hex-encoded `HMAC-SHA256(WEBHOOK_SECRET, "<timestamp>.<rawRequestBody>")`.
          schema:
            type: string
            pattern: "^[a-f0-9]{64}$"
            examples: ["a3f1c9e8d2b40765f12a98c3e4d5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3"]
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: "#/components/schemas/PaymentWebhookPayload"
            examples:
              paymentSucceeded:
                summary: Payment succeeded
                value:
                  eventId: "ee010000-0000-4000-8000-000000000001"
                  eventType: payment.succeeded
                  bookingId: "0a8e5d71-92bc-4c13-b0f4-6d1e7a3c8b22"
                  paymentId: "d3c1b8f0-5a27-4e69-9b04-1f8e2a6c7d90"
                  refundId: null
                  totalAmount: 245000
                  failureCode: null
                  occurredAt: "2026-11-30T03:03:40.000Z"
              # paymentFailed, refundSucceeded examples omitted
      responses:
        "200":
          description: Webhook verified and processed (or safely ignored if duplicate `eventId`)
          headers:
            X-Request-Id:
              $ref: "#/components/headers/XRequestId"
          content:
            application/json:
              schema:
                type: object
                required: [data]
                properties:
                  data:
                    $ref: "#/components/schemas/WebhookAckResponse"
              examples:
                duplicateIgnored:
                  summary: Duplicate eventId ignored idempotently
                  value:
                    data:
                      eventId: "ee010000-0000-4000-8000-000000000001"
                      received: true
                      duplicate: true
                      action: ignored_duplicate
                      processedAt: "2026-11-30T03:03:41.000Z"
                latePaymentRefunded:
                  summary: Late payment.succeeded after hold deadline; auto-refund triggered
                  value:
                    data:
                      eventId: "ee130000-0000-4000-8000-000000000013"
                      received: true
                      duplicate: false
                      action: expired_and_refund_triggered
                      processedAt: "2026-11-30T03:07:10.000Z"
        # "400" (body failed validation after a valid signature), "404", "500" omitted
        "401":
          description: Invalid HMAC signature or stale timestamp (`WEBHOOK_SIGNATURE_INVALID`, `WEBHOOK_TIMESTAMP_EXPIRED`)
          headers:
            X-Request-Id:
              $ref: "#/components/headers/XRequestId"
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/ErrorResponse"
              examples:
                invalidSignature:
                  summary: HMAC signature verification failed
                  value:
                    error:
                      code: WEBHOOK_SIGNATURE_INVALID
                      message: Webhook HMAC signature does not match payload
                      details: []
                      requestId: b6f1c7e2-3f4a-4c0e-9a55-1f2d5d0c9a11
```

Điểm nhấn của đoạn (b): `security: []` vì endpoint không dùng `Authorization`, tính xác thực nằm ở hai header `X-Webhook-Timestamp` và `X-Webhook-Signature`; mẫu `pattern` ràng buộc định dạng hai header ngay trong đặc tả; `eventId` làm khóa chống phát lại, thể hiện qua phản hồi `duplicate: true`; và ví dụ `latePaymentRefunded` ghi lại nhánh thanh toán đến muộn ở mục 3.3.3.

**Đoạn (c). `GET /share/movies/{movieId}`: phản hồi `text/html`**

```yaml
  /share/movies/{movieId}:
    servers:
      - url: "{apiUrl}"
        description: Unversioned root endpoint
        variables:
          apiUrl:
            default: http://localhost:3001
    get:
      tags: [Catalog]
      operationId: getMovieSharePage
      security: []
      summary: Server-rendered movie share page (OpenGraph / Twitter Card)
      description: |
        Returns a server-rendered HTML page for social crawlers and link previews; the interactive application stays a client-side SPA.
        The page contains OpenGraph and Twitter Card metadata, the movie details and up to 5 upcoming `on_sale` showtimes,
        and a link to the web app movie page. Inactive or unknown movies return `404`. Error pages are also HTML and carry `noindex`.
      parameters:
        - name: movieId
          in: path
          required: true
          schema:
            type: string
            format: uuid
          example: "11111111-1111-4111-8111-111111111101"
      responses:
        "200":
          description: HTML share page
          headers:
            X-Request-Id:
              $ref: "#/components/headers/XRequestId"
          content:
            text/html:
              schema:
                type: string
              example: "<!doctype html><html lang=\"vi\"><head><title>Hành trình giữa các vì sao | Cinema Ticket Booking</title></head><body>…</body></html>"
        "400":
          description: The `movieId` is not a valid UUID (HTML error page)
          headers:
            X-Request-Id:
              $ref: "#/components/headers/XRequestId"
          content:
            text/html:
              schema:
                type: string
        "404":
          description: The movie does not exist or is no longer shown (HTML error page)
          headers:
            X-Request-Id:
              $ref: "#/components/headers/XRequestId"
          content:
            text/html:
              schema:
                type: string
        # "500": $ref to the shared InternalError response (omitted)
```

Điểm nhấn của đoạn (c): đặc tả không chỉ mô tả JSON mà còn mô tả được phản hồi HTML (`text/html`), kể cả trang lỗi; khối `servers` ở cấp path ghi đè máy chủ gốc để endpoint không mang tiền tố `/api/v1`, nhất quán với quy ước ở mục 3.1.1.

### 3.4.2. Swagger UI tại `/docs`

Đặc tả được phục vụ trực tiếp từ Core qua router tạo bởi hàm `createDocsRouter` trong `services/api/src/routes/docs.routes.js`:

- Khi khởi động, router đọc tệp `docs/api/openapi-guest-booking-v1.yaml` bằng `fs.readFileSync` và phân tích bằng thư viện `yaml`. Đường dẫn được tính tương đối từ vị trí tệp mã nguồn lên thư mục gốc; Dockerfile sao chép `docs/api` vào `/app/docs/api` nên cùng đường dẫn tương đối hoạt động trong ảnh Docker.
- `GET /docs/openapi.json` trả đặc tả dưới dạng JSON; đường dẫn gốc `/docs/` được `swagger-ui-express` phục vụ giao diện Swagger UI, với tiêu đề tùy biến "Cinema Ticket Booking API".
- Router đặt `validatorUrl: null` để giao diện không gọi dịch vụ kiểm tra bên ngoài, và `persistAuthorization: false` để token nhập vào ô "Authorize" không bị lưu lại giữa các lần tải trang.
- Chính sách bảo mật nội dung (CSP) của `helmet` mặc định có chỉ thị `upgrade-insecure-requests`, làm hỏng tài nguyên của Swagger UI khi chạy qua HTTP thường (Docker cục bộ, trình duyệt Safari). Vì vậy router này cấu hình lại CSP với `'upgrade-insecure-requests': null`. Việc nới chỉ có hiệu lực trong phạm vi router `/docs`, các endpoint còn lại giữ cấu hình `helmet` toàn cục; trang chia sẻ `/share/*` áp dụng cùng nguyên tắc nới tối thiểu (xem Chương 2).

Vì SPA trên Vercel chuyển tiếp `/docs` về API, Swagger UI của bản triển khai truy cập được cùng nguồn với giao diện chính.

### 3.4.3. Kiểm tra đặc tả tự động bằng Redocly CLI

Đặc tả là một tệp trong kho mã nguồn, được phiên bản hóa cùng mã và được rà soát qua Pull Request giống mã. Để đặc tả luôn hợp lệ, pipeline CI chạy `@redocly/cli` phiên bản **2.83.0** (ghim phiên bản để kết quả kiểm tra lặp lại được) trên tệp OpenAPI. Cấu hình `redocly.yaml` ở thư mục gốc kế thừa bộ luật khuyến nghị và tắt một luật:

```yaml
extends:
  - recommended
rules:
  info-license: off
```

Bộ luật `recommended` bắt các lỗi như tham chiếu `$ref` không tồn tại, `operationId` trùng, thiếu mô tả phản hồi hay sai cấu trúc OpenAPI 3.1; luật `info-license` được tắt vì đây là đồ án học phần, đặc tả không khai báo giấy phép. Một Pull Request làm hỏng cú pháp hoặc tham chiếu của đặc tả sẽ không qua CI.

Ba lớp bảo đảm giúp đặc tả giữ vai trò "tài liệu sống": (1) đặc tả nằm trong kho và được phục vụ từ chính dịch vụ, nên bản chạy và bản tài liệu cùng một nguồn; (2) Redocly kiểm tra tự động mỗi Pull Request; (3) quy ước quy định mọi thay đổi hợp đồng (mã lỗi mới, endpoint mới) cập nhật đặc tả, tài liệu quy ước và lược đồ zod trong cùng một Pull Request. Các phần mô tả hành vi trong đặc tả (ví dụ thứ tự kiểm tra webhook) được duy trì khớp với `docs/api/api-conventions.md` và `docs/api/booking-state-machine.md`.

---

## Tiểu kết

Chương này đã trình bày bộ quy ước REST đóng băng ở v1.0, danh mục 43 path của đặc tả OpenAPI 3.1.0 chia theo sáu nhóm chức năng, quy tắc chọn `409`/`422` cùng các mã lỗi nghiệp vụ, và cách đặc tả được phục vụ, kiểm tra như một tài liệu sống. Các quyết định thiết kế nổi bật gồm: tách bước tạo đơn và bước thanh toán, idempotency theo từng thao tác, không có thời gian ân hạn đối với webhook đến muộn, và tách rõ phần xác thực người dùng (JWT, `X-Booking-Token`) khỏi xác thực liên dịch vụ (service token, HMAC, API key). Thiết kế cơ sở dữ liệu và các chỉ mục hỗ trợ những quy tắc trên được trình bày ở chương tiếp theo.
