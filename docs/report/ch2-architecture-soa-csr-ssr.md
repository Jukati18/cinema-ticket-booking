# Chương 2. Kiến trúc hệ thống (SOA và CSR/SSR)

Chương này trình bày kiến trúc tổng thể của hệ thống Cinema Ticket Booking System, gồm ba phần. Mục 2.1 mô tả sơ đồ kiến trúc hướng dịch vụ (SOA) và cách tổ chức mã nguồn bên trong từng dịch vụ. Mục 2.2 phân tích lý do lựa chọn SOA tinh gọn gồm ba dịch vụ, so sánh các cơ chế xác thực liên dịch vụ và giải trình các quyết định thiết kế đã chốt. Mục 2.3 trình bày chiến lược kết xuất giao diện lai (hybrid) giữa CSR và SSR cùng số liệu đo thực tế.

---

## 2.1. Sơ đồ kiến trúc SOA tổng thể

### 2.1.1. Các thành phần và ranh giới dịch vụ

Hệ thống gồm một ứng dụng trang đơn (SPA) và ba dịch vụ Express, giao tiếp với nhau qua REST API dạng JSON. Mỗi dịch vụ chạy trong một container riêng khi triển khai bằng `docker compose up` (Bảng 2.1).

**Bảng 2.1. Các thành phần của hệ thống**

| Thành phần | Thư mục | Cổng | Trách nhiệm chính | CSDL |
|---|---|:---:|---|---|
| SPA (CSR) | `apps/web` | 5173 (Docker), Vercel (cloud) | Giao diện khách hàng và quản trị; React 19, Vite, React Router, TanStack Query | Không có |
| Core API | `services/api` | 3001 | Danh mục phim/rạp, suất chiếu, giữ ghế, đặt vé, xác thực, phân quyền, soát vé, báo cáo; trang SSR chia sẻ; tài liệu OpenAPI | `cinema_core` |
| Payment | `services/payment` | 3002 | Thanh toán và hoàn tiền giả lập; phát webhook kết quả | `cinema_payment` |
| Notification | `services/notification` | 3003 | Dựng email, sinh mã QR, gửi qua SMTP | Không có |
| PostgreSQL 17 | Docker image `postgres:17-alpine` | 5432 | Một máy chủ chứa hai CSDL logic tách biệt | `cinema_core`, `cinema_payment` |
| Mailpit | Docker image `axllent/mailpit` | 1025 (SMTP), 8025 (giao diện) | Hộp thư giả lập cho môi trường phát triển và demo | Không có |

Ba nguyên tắc ranh giới được áp dụng xuyên suốt:

1. **Chỉ Core API được SPA gọi trực tiếp.** Tệp `vercel.json` chỉ khai báo rewrite cho các đường dẫn `/api`, `/auth`, `/me`, `/share` và `/docs` về Core API. Payment và Notification không có rewrite nào, nên không thể truy cập từ trình duyệt qua miền công khai của SPA.
2. **Mỗi dịch vụ chỉ đọc, ghi CSDL của chính nó.** Payment không truy cập `cinema_core` và ngược lại; hai dịch vụ chỉ trao đổi dữ liệu qua API và webhook.
3. **Dịch vụ Notification không có trạng thái (stateless).** Gói phụ thuộc của dịch vụ này (`express`, `nodemailer`, `qrcode`, `pino`, `zod`) không chứa `knex` hay `pg`; hàng đợi gửi email được quản lý ở Core (bảng `email_deliveries`).

### 2.1.2. Sơ đồ kiến trúc tổng thể

Hình 2.1 thể hiện luồng giao tiếp giữa các thành phần, kèm cơ chế xác thực trên từng mũi tên liên dịch vụ. Nét đứt là luồng gọi ngược (webhook) từ Payment về Core.

**Hình 2.1. Sơ đồ kiến trúc SOA tổng thể**

```mermaid
flowchart LR
  U["Trình duyệt người dùng"]
  B["Crawler / bot mạng xã hội"]

  subgraph VERCEL["Vercel"]
    SPA["SPA React 19 + Vite<br/>(tệp tĩnh apps/web/dist)"]
    RW["Rewrite proxy cùng origin<br/>(vercel.json)"]
  end

  subgraph SERVICES["Các dịch vụ Express"]
    API["Core API :3001<br/>(API nghiệp vụ + SSR /share + /docs)"]
    PAY["Payment :3002<br/>(thanh toán, hoàn tiền giả lập)"]
    NOTI["Notification :3003<br/>(email vé + mã QR)"]
  end

  subgraph PG["PostgreSQL 17 (5432)"]
    DBC[("cinema_core")]
    DBP[("cinema_payment")]
  end

  MAIL["Mailpit / SMTP<br/>1025 (SMTP), 8025 (UI)"]

  U -->|"HTTPS: tải HTML, JS, CSS"| SPA
  U -->|"HTTPS: /api, /auth, /me, /docs, /share"| RW
  B -->|"HTTPS: GET /share/movies/:movieId"| RW
  RW -->|"proxy tới Core API<br/>JWT Bearer 15 phút + cookie refresh HttpOnly"| API

  API ==>|"Ed25519 service token<br/>Authorization Bearer, TTL 60 giây, scope payments:write<br/>+ Idempotency-Key"| PAY
  PAY -.->|"Webhook HMAC-SHA256<br/>X-Webhook-Signature + X-Webhook-Timestamp<br/>chống phát lại bằng eventId"| API
  API ==>|"X-Api-Key<br/>(băm SHA-256 + timingSafeEqual)"| NOTI

  API -->|"SQL qua Knex"| DBC
  PAY -->|"SQL qua Knex"| DBP
  NOTI -->|"SMTP"| MAIL
```

Trong môi trường phát triển, Payment chấp nhận cả `X-Api-Key` lẫn service token Ed25519; ở môi trường production (`NODE_ENV=production`), Payment bỏ qua hoàn toàn `X-Api-Key` và chỉ chấp nhận service token (xem Mục 2.2.3).

### 2.1.3. Luồng liên dịch vụ: thanh toán, webhook và gửi vé

Hình 2.2 minh họa luồng end-to-end giữa Core, Payment và Notification, bám sát đặc tả UC05 (thanh toán đặt vé) và UC23 (xử lý webhook kết quả thanh toán), kèm các nhánh ngoại lệ chính.

**Hình 2.2. Sơ đồ tuần tự luồng Core → Payment → Webhook → Core → Notification**

```mermaid
sequenceDiagram
  autonumber
  actor KH as Khách hàng / Guest
  participant SPA as SPA (trình duyệt)
  participant CORE as Core API
  participant PAY as Payment
  participant NOTI as Notification

  KH->>SPA: Xác nhận tóm tắt đơn, chọn phương thức thanh toán
  SPA->>CORE: POST /bookings/{id}/payments (method, Idempotency-Key)
  CORE->>CORE: Kiểm tra hold còn hiệu lực, đơn ở trạng thái pending_payment
  CORE->>CORE: Tính số tiền phía server (VND nguyên), không tin số tiền từ client
  CORE->>PAY: POST /api/v1/internal/payments<br/>Bearer Ed25519 (aud=payment-service, scope=payments:write, TTL 60s)<br/>+ Idempotency-Key
  PAY->>PAY: Xác minh token, khóa idempotency (pg_advisory_xact_lock)
  PAY->>PAY: Tạo payment trạng thái pending (một pending cho mỗi đơn)
  PAY-->>CORE: Mã payment, trạng thái pending
  CORE-->>SPA: 202 Accepted
  loop Polling trạng thái đơn (2 giây trong 30 giây đầu, sau đó 5 giây)
    SPA->>CORE: GET trạng thái đơn
    CORE-->>SPA: pending_payment
  end

  Note over PAY: Mô phỏng xử lý, độ trễ cấu hình bằng PAYMENT_SIMULATION_DELAY_MS
  PAY->>PAY: Chốt payment pending thành succeeded (compare-and-set)
  PAY->>CORE: POST /api/v1/internal/webhooks/payments<br/>X-Webhook-Timestamp + X-Webhook-Signature<br/>HMAC-SHA256(timestamp + "." + rawBody)
  CORE->>CORE: Xác minh chữ ký trên raw body, kiểm tra lệch thời gian tối đa 5 phút
  CORE->>CORE: Ghi eventId vào payment_events (khóa chính chống trùng)

  alt Đơn còn pending_payment (UC23 luồng chính)
    CORE->>CORE: Xác nhận đơn, chuyển ghế held thành booked, phát vé + qrToken
    CORE-->>PAY: 200 OK
    CORE->>NOTI: POST /api/v1/internal/notifications/booking-confirmation<br/>X-Api-Key (qua hàng đợi email_deliveries)
    NOTI->>NOTI: Dựng email, sinh mã QR cho từng vé
    NOTI-->>CORE: 202 accepted + messageId
  else Đơn đã hết hạn (UC23 luồng 6b, thanh toán thành công đến muộn)
    CORE->>CORE: Không xác nhận đơn, không phát vé
    CORE->>PAY: POST /api/v1/internal/refunds (hoàn 100%, reason payment_expired)
    CORE-->>PAY: 200 OK
  else Webhook trùng eventId
    CORE-->>PAY: 200 {duplicate: true}, không xử lý lại
  else Chữ ký sai hoặc timestamp quá 5 phút
    CORE-->>PAY: 401, không thay đổi trạng thái nào
  else Lỗi xử lý nội bộ (5xx)
    CORE-->>PAY: 5xx, Payment gửi lại tối đa 3 lần, ký lại mỗi lần
  end
```

### 2.1.4. Kiến trúc phân lớp bên trong mỗi dịch vụ

Bên trong mỗi dịch vụ, mã nguồn được tổ chức theo mô hình phân lớp (layered architecture), trong đó yêu cầu đi một chiều từ ngoài vào trong:

```
routes → middlewares → controllers → services → repositories → DB
```

**Bảng 2.2. Trách nhiệm của từng lớp**

| Lớp | Trách nhiệm | Ví dụ trong mã nguồn |
|---|---|---|
| `routes` | Khai báo đường dẫn, gắn middleware và bộ xử lý cho từng nhóm endpoint | `createShareRouter`, `createBookingsRouter`, `createInternalRouter` |
| `middlewares` | Xử lý cắt ngang: xác thực, giới hạn tốc độ, ghi log, CSP | `createServiceAuth` (Payment), `requireApiKey` (Notification), `globalRateLimit`, `helmet` |
| `controllers` | Chuyển đổi giữa HTTP và nghiệp vụ: kiểm chứng đầu vào bằng zod, gọi service, định dạng phản hồi | Phân tích tham số bằng `parseUuidParam`, `parseListShowtimesQuery` |
| `services` | Chứa quy tắc nghiệp vụ, điều phối nhiều repository và dịch vụ ngoài | `BookingsService`, `PaymentService`, `HoldsService` |
| `repositories` | Truy cập dữ liệu bằng Knex; che giấu SQL khỏi lớp nghiệp vụ | `BookingsRepository`, `KnexPaymentRepository` |
| DB | PostgreSQL 17, ràng buộc toàn vẹn và chỉ mục | `cinema_core`, `cinema_payment` |

Các lớp được lắp ghép tại một điểm duy nhất (composition root) là hàm `createApp(options)` trong `app.js` của mỗi dịch vụ, theo kiểu tiêm phụ thuộc (dependency injection). Mỗi thành phần chỉ được khởi tạo mặc định khi `options` không cung cấp bản thay thế:

```js
const catalogService = options.catalogService ?? new CatalogService(new CatalogRepository(database));
```

Cách tổ chức này mang lại hai lợi ích thực tế. Thứ nhất, kiểm thử tích hợp có thể truyền vào service giả lập (mock) mà không cần CSDL, như `share.routes.test.js` truyền `catalogService` và `showtimesService` giả vào `createApp`. Thứ hai, Payment có thể hoán đổi repository: lớp `KnexPaymentRepository` (PostgreSQL) dùng ở runtime, còn `InMemoryPaymentRepository` chỉ phục vụ kiểm thử đơn vị, vì cả hai cùng cài đặt một giao diện bất đồng bộ.

Ngoài phân lớp, cả ba dịch vụ dùng chung một khuôn mẫu hạ tầng: log JSON có cấu trúc bằng `pino-http`, mã `X-Request-Id` được nhận từ request hoặc sinh mới rồi truyền xuyên dịch vụ, giới hạn body 100 KB, endpoint `/health` cho health check của Docker, và bộ xử lý lỗi tập trung trả về `{ error: { code, message } }` mà không lộ stack trace.

### 2.1.5. Nguyên tắc Database-per-Service

Hệ thống áp dụng nguyên tắc **Database-per-Service**: mỗi dịch vụ sở hữu CSDL riêng và không được truy cập CSDL của dịch vụ khác. Trên thực tế, một máy chủ PostgreSQL 17 chứa hai CSDL logic. Script khởi tạo `docker/postgres/init/01-create-databases.sql` tạo `cinema_payment`, còn `cinema_core` được tạo bởi biến `POSTGRES_DB`. Mỗi dịch vụ nhận chuỗi `DATABASE_URL` trỏ đến đúng CSDL của mình trong `docker-compose.yml`.

Hệ quả thiết kế quan trọng là **không có phép nối (join) hay khóa ngoại giữa hai CSDL**. Bảng `payments` của Payment tham chiếu đơn đặt vé bằng cột `booking_id` dưới dạng tham chiếu logic. Tính nhất quán giữa hai phía được bảo đảm bằng giao thức ứng dụng gồm `Idempotency-Key`, webhook có chữ ký và bảng `payment_events` ở phía Core, thay vì bằng giao dịch phân tán.

**Bảng 2.3. Phân bổ dữ liệu theo dịch vụ**

| Dịch vụ | CSDL | Dữ liệu sở hữu |
|---|---|---|
| Core API | `cinema_core` | Rạp, phòng, ghế, phim, suất chiếu, bảng giá, combo; người dùng và token; `seat_holds`, `bookings`, `tickets`; `payment_events`; `idempotency_keys`; `email_deliveries` |
| Payment | `cinema_payment` | `payments`, `refunds`, `payment_idempotency` |
| Notification | Không có | Không lưu dữ liệu bền vững |

Việc chia sẻ chung một máy chủ PostgreSQL là một đánh đổi có chủ đích để đơn giản hóa vận hành trong phạm vi đồ án. Ranh giới được giữ ở mức CSDL logic và tài khoản truy cập qua `DATABASE_URL`, nên có thể tách sang máy chủ riêng mà không cần sửa mã nguồn.

---

## 2.2. Phân tích lựa chọn kiến trúc SOA, xác thực liên dịch vụ và quyết định thiết kế

### 2.2.1. Vì sao chọn SOA tinh gọn gồm ba dịch vụ

Đề bài yêu cầu kiến trúc hướng dịch vụ với một SPA và ba dịch vụ Express. Bên cạnh yêu cầu đó, nhóm xem xét ba phương án để chọn mức độ phân tách phù hợp với nguồn lực 5 thành viên và 160 giờ làm việc (Bảng 2.4).

**Bảng 2.4. So sánh ba phương án kiến trúc**

| Tiêu chí | Monolith thuần | SOA tinh gọn 3 dịch vụ (được chọn) | Microservices phân mảnh |
|---|---|---|---|
| Cô lập thanh toán | Kém: mã thanh toán nằm cùng tiến trình và CSDL với nghiệp vụ | Tốt: Payment có tiến trình, CSDL và thông tin xác thực riêng | Tốt |
| Cô lập I/O email | Kém: gửi email chậm hoặc lỗi có thể kéo theo request đặt vé | Tốt: gửi email qua Notification, thử lại độc lập bằng `email_deliveries` | Tốt |
| Chi phí vận hành | Thấp nhất | Vừa phải: 3 container, 1 máy chủ PostgreSQL, một lệnh `docker compose up` | Cao: nhiều dịch vụ, service discovery, tracing phân tán |
| Nhất quán dữ liệu | Giao dịch ACID đơn giản | Giao dịch ACID trong từng dịch vụ; liên dịch vụ dùng webhook và idempotency | Phải xử lý giao dịch phân tán (saga) cho nhiều nghiệp vụ |
| Phù hợp nhóm 5 người, 160 giờ | Phù hợp, nhưng không đáp ứng yêu cầu SOA | Phù hợp | Vượt quá khả năng của nhóm |
| Triển khai cloud miễn phí | Một dịch vụ | Một số dịch vụ | Chi phí và độ phức tạp cao |

Ba lý do chính dẫn đến lựa chọn SOA tinh gọn:

1. **Cô lập thanh toán.** Thanh toán là miền có rủi ro cao nhất: sai sót có thể gây thu tiền trùng hoặc xác nhận vé sai. Tách riêng thành Payment, với CSDL riêng, khóa bí mật riêng và xác thực liên dịch vụ có kiểm soát, giúp giới hạn phạm vi ảnh hưởng và cho phép kiểm thử trạng thái thanh toán độc lập với nghiệp vụ đặt vé.
2. **Cô lập I/O email có retry độc lập.** Gửi email phụ thuộc máy chủ SMTP bên ngoài, có độ trễ và có thể lỗi tạm thời. Core ghi yêu cầu gửi vào bảng `email_deliveries` (trạng thái `pending`, `processing`, `accepted`, `failed`; số lần thử `attempts` từ 0 đến 4; `next_attempt_at`; `lease_expires_at` để thu hồi tác vụ treo). Nhờ đó, lỗi email không làm hỏng giao dịch đặt vé đã hoàn tất, và có thể thử lại mà không gửi trùng. Khi gọi Notification, Core phân loại kết quả thành `accepted`, `retry` (lỗi mạng, 5xx, 408, 429) hoặc `rejected` (lỗi 4xx khác).
3. **Tách CSDL, không join chéo.** Ranh giới dữ liệu rõ ràng buộc hai phía giao tiếp qua hợp đồng API được đặc tả, thay vì qua truy vấn trực tiếp. Điều này ngăn việc dịch vụ này phụ thuộc ngầm vào lược đồ của dịch vụ kia.

Nhóm không chọn microservices phân mảnh (ví dụ tách riêng dịch vụ phim, ghế, đặt vé, người dùng) vì các miền này liên kết chặt qua giao dịch giữ ghế và đặt vé trong cùng CSDL. Tách ra sẽ buộc phải xử lý giao dịch phân tán, một chi phí không tương xứng với quy mô đồ án.

### 2.2.2. So sánh ba cơ chế xác thực liên dịch vụ

Mỗi hướng gọi giữa các dịch vụ dùng một cơ chế xác thực khác nhau, chọn theo mức rủi ro và đặc điểm của hướng gọi đó (Bảng 2.5).

**Bảng 2.5. So sánh các cơ chế xác thực liên dịch vụ**

| Tiêu chí | Ed25519 Service Token | HMAC-SHA256 Webhook | `X-Api-Key` |
|---|---|---|---|
| Hướng gọi | Core → Payment | Payment → Core | Core → Notification |
| Vật mang | Header `Authorization: Bearer <JWT>` | Header `X-Webhook-Signature` và `X-Webhook-Timestamp` | Header `X-Api-Key` |
| Bí mật | Cặp khóa bất đối xứng: khóa riêng chỉ ở Core, khóa công khai ở Payment | Bí mật dùng chung `WEBHOOK_SECRET` ở cả hai phía | Bí mật dùng chung `INTERNAL_API_KEY` |
| Nội dung được bảo vệ | Danh tính bên gọi và quyền: `iss=cinema-core`, `aud=payment-service`, `scope=payments:write`, `jti` | Toàn vẹn nội dung: HMAC-SHA256 trên chuỗi `<timestamp>.<rawBody>`; `eventId` nằm trong body | Chỉ chứng minh bên gọi biết khóa |
| Thời hạn | TTL 60 giây (`SERVICE_TOKEN_LIFETIME_SECONDS`) | Lệch thời gian tối đa 5 phút (`WEBHOOK_MAX_SKEW_SECONDS = 300`) | Không có |
| Chống phát lại | Token ngắn hạn, có `jti` | Có: kiểm tra thời điểm và chống trùng `eventId` trên `payment_events` | Không có |
| Chống giả mạo nội dung | Chữ ký phía bên gọi; nội dung request không nằm trong chữ ký | Có: chữ ký bao phủ toàn bộ raw body | Không có |
| So sánh an toàn thời gian | Thư viện `jose` xác minh chữ ký | `safeEqual` trên chữ ký hex | Băm SHA-256 cả hai giá trị rồi dùng `timingSafeEqual` |
| Chế độ bắt buộc | Production bắt buộc (`requireServiceToken`); phát triển có thể dùng `X-Api-Key` | Luôn bắt buộc | Luôn bắt buộc |
| Mức độ phù hợp | Hướng nhạy cảm nhất (tạo thanh toán, hoàn tiền) | Hướng nhận kết quả tiền, cần toàn vẹn và chống phát lại | Hướng ít rủi ro (gửi email) |

Phân tích lựa chọn theo từng hướng:

- **Core → Payment dùng Ed25519 Service Token.** Đây là hướng có thể làm phát sinh giao dịch tiền, nên cần bảo mật mạnh nhất. Khóa riêng chỉ nằm ở Core (`SERVICE_TOKEN_PRIVATE_KEY`); Payment chỉ giữ khóa công khai (`SERVICE_TOKEN_PUBLIC_KEY`), nên việc lộ cấu hình Payment không cho phép giả mạo token. Token chỉ có hiệu lực 60 giây, gắn với một đối tượng (`aud`) và một quyền (`scope`), nên có thể thu hẹp thiệt hại nếu bị đánh cắp. Hàm `createServiceAuth` của Payment bỏ qua hoàn toàn `X-Api-Key` khi `requireServiceToken` bật, mặc định bật ở production.
- **Payment → Core dùng HMAC-SHA256 Webhook.** Webhook mang kết quả quyết định việc xác nhận đơn, nên phải bảo đảm toàn vẹn nội dung. Chữ ký tính trên chuỗi `<timestamp>.<rawBody>`, vì vậy sửa một ký tự trong body hoặc timestamp đều làm chữ ký sai. Core giữ lại body gốc ngay khi phân tích JSON (`req.rawBody` trong `express.json({ verify })`) để tính lại chữ ký trên đúng chuỗi byte đã nhận. Hàm `verifyWebhook` kiểm tra chữ ký trước, sau đó mới kiểm tra độ lệch thời gian, vì timestamp thuộc phần được ký. Việc chống phát lại hoàn tất bằng cách ghi `eventId` làm khóa chính bảng `payment_events`.
- **Core → Notification dùng `X-Api-Key`.** Notification không thao tác tiền hay dữ liệu bền vững; rủi ro tối đa là bị lạm dụng để gửi email, vốn đã bị giới hạn bởi mạng nội bộ và không có rewrite công khai. Một khóa API là đủ cho mức rủi ro này. Để tránh rò rỉ qua thời gian phản hồi, middleware `requireApiKey` băm SHA-256 cả khóa nhận được lẫn khóa kỳ vọng, rồi so sánh hai chuỗi băm có độ dài cố định bằng `timingSafeEqual`.

### 2.2.3. Giải trình các câu hỏi kiến trúc mở

Đặc tả use case của mô-đun thanh toán còn một số câu hỏi mở. Nhóm đã chốt từng điểm như trong Bảng 2.6.

**Bảng 2.6. Các câu hỏi kiến trúc mở và quyết định đã chốt**

| Mã câu hỏi | Câu hỏi | Quyết định | Lý do và căn cứ |
|---|---|---|---|
| `UC23-Q01` | Payment gửi lại webhook chưa được xác nhận bao nhiêu lần? | Tối đa 3 lần | Trong `webhook-dispatcher.js`, `maxAttempts = 3`, chờ `500 × số lần thử` mili giây giữa các lần. Chỉ thử lại khi lỗi mạng, timeout, 5xx hoặc 429; các mã 4xx khác bị coi là bị từ chối và dừng. Mỗi lần gửi được ký lại với timestamp mới, còn `eventId` giữ nguyên để việc chống trùng vẫn đúng |
| `UC23-Q02` | Bảng sự kiện webhook lưu ở CSDL nào? | `payment_events` lưu tại `cinema_core`, khóa chính `event_id` | Phía nhận mới là nơi cần chống xử lý trùng; đặt tại Core bảo đảm việc ghi sự kiện và việc cập nhật đơn nằm trong cùng một giao dịch. Phù hợp với nguyên tắc mỗi dịch vụ chỉ dùng CSDL của mình. Bản đặc tả ban đầu dự kiến tên `webhook_events`; tên cuối cùng trong lược đồ là `payment_events` |
| `UC23-Q04` | Thanh toán thành công đến muộn thì xử lý thế nào? | Tự động hoàn tiền | Nếu đơn đã `expired`, Core không xác nhận đơn và không phát vé, mà yêu cầu hoàn 100% với `reason: payment_expired`. Cách này tránh bắt người dùng chờ duyệt thủ công cho một lỗi không do họ gây ra |
| `UC05-Q01` | Có gia hạn thời gian giữ ghế khi bắt đầu thanh toán không? | Không gia hạn; giữ ghế 7 phút | `HOLD_TTL_SECONDS=420`, tối đa đến giờ chiếu, không có thời gian ân hạn. Gia hạn sẽ cho phép chiếm ghế lâu hơn mức cần thiết và làm phức tạp việc chống giữ ghế ảo. Bản đặc tả ban đầu ghi khoảng 5 phút; giá trị được chốt là 7 phút |
| `UC05-Q04` | Khi thanh toán lỗi, ghế được giữ hay nhả ngay? | Giữ ghế đến hết hạn ban đầu | Người dùng có thể thử lại trong thời gian giữ ghế còn lại; nếu không thử lại, ghế được nhả khi hết hạn. Trạng thái giữ ghế chỉ do thời gian hết hạn quyết định, nên luồng đơn giản và dễ kiểm thử |
| `UC08-Q02` | Hoàn tiền có gồm combo không? | Có, hoàn 100% `total_amount` (gồm combo) | Hoàn tiền thực hiện trên khoản thanh toán gốc; chỉ hoàn vé nhưng không hoàn combo sẽ làm lệch số tiền với `payments`. Hoàn tiền lỗi được thử lại bằng bản ghi mới và `Idempotency-Key` mới |

### 2.2.4. Đánh đổi và thách thức thực tế

**Cold start trên Render free tier.** Dịch vụ miễn phí bị đưa vào trạng thái ngủ khi không có truy cập, nên lời gọi đầu tiên có thể mất hàng chục giây. Nếu dùng ngưỡng timeout ngắn, lời gọi liên dịch vụ sẽ lỗi 504 không cần thiết. Giải pháp là biến môi trường `UPSTREAM_TIMEOUT_MS` (mặc định 15 000 ms), được dùng ở cả `service-clients.js` (Core gọi Payment và Notification) lẫn `webhook-dispatcher.js` (Payment gọi Core). Khi hết thời gian chờ, Core trả `504 UPSTREAM_TIMEOUT`; khi không kết nối được, Core trả `502 UPSTREAM_UNAVAILABLE`. Đánh đổi là người dùng có thể chờ lâu hơn ở lần truy cập đầu sau thời gian không hoạt động. Script đo hiệu năng cũng chịu ảnh hưởng này nên đặt ngưỡng điều hướng 90 giây và thực hiện một lần chạy khởi động (warm-up) trước khi đo.

**Quản lý cặp khóa PEM.** Chữ ký Ed25519 yêu cầu một cặp khóa dạng PEM: khóa riêng (PKCS#8) cấu hình ở Core, khóa công khai cấu hình ở Payment. Khóa PEM nhiều dòng phải được truyền đúng định dạng qua biến môi trường, và mỗi môi trường phải dùng cặp khóa riêng. Tiêu đề JWT hiện chỉ chứa `alg` và `typ`, không có `kid`, nên việc xoay khóa đòi hỏi cập nhật đồng thời cả hai dịch vụ. Với cấu hình Docker Compose mặc định, hai biến khóa để trống và Core dùng `X-Api-Key` để thuận tiện phát triển; lựa chọn này chấp nhận được cho môi trường cục bộ, nhưng bị chặn ở production bởi `requireServiceToken`.

**Giao dịch bất đồng bộ và tính idempotent.** Thanh toán là quy trình bất đồng bộ: lời gọi tạo thanh toán trả về `202`, kết quả đến sau qua webhook, còn SPA kiểm tra định kỳ. Mạng có thể làm lặp hoặc đảo thứ tự các lời gọi, nên mỗi lời gọi ghi (tạo đơn, thanh toán, hoàn tiền) mang `Idempotency-Key` riêng. Có hai điểm kỹ thuật đáng lưu ý:

- Payment cần tuần tự hóa các request đồng thời cùng khóa idempotency. Khóa hàng (row lock) không dùng được vì ở request đầu tiên hàng chưa tồn tại, nên `KnexPaymentRepository.lockIdempotencyKey` dùng khóa tư vấn mức giao dịch của PostgreSQL:

  ```js
  SELECT pg_advisory_xact_lock(hashtextextended(?, 0))  -- khóa theo "<scope>:<key>"
  ```

- Các ràng buộc duy nhất bảo vệ bất biến nghiệp vụ ở tầng CSDL: `payments_one_pending_per_booking_uq` (mỗi đơn tối đa một thanh toán `pending`) và `refunds_one_active_per_payment_uq` (mỗi khoản thanh toán tối đa một hoàn tiền `pending` hoặc `succeeded`). Việc chốt trạng thái dùng compare-and-set (`WHERE status = 'pending'`), nên chỉ một lần chốt thành công.

**Vercel rewrite cùng origin để xử lý cookie và CORS.** Refresh token nằm trong cookie `HttpOnly`, `SameSite=Strict`. Nếu SPA (Vercel) và API (Render) khác miền, trình duyệt sẽ không gửi cookie ở ngữ cảnh khác site và phải cấu hình CORS với `credentials`. Với các rewrite trong `vercel.json`, trình duyệt chỉ giao tiếp với một origin duy nhất (miền Vercel), còn việc chuyển tiếp về Core diễn ra ở phía máy chủ. Nhờ đó cookie hoạt động ổn định và bề mặt CORS ở production thu hẹp. Core vẫn cấu hình CORS chỉ cho phép các origin trong `AUTH_ALLOWED_ORIGINS` (không dùng `*` khi bật `credentials`), phục vụ cả môi trường phát triển nơi SPA chạy ở cổng 5173 gọi trực tiếp cổng 3001. Đánh đổi là mọi request đều đi qua thêm một chặng proxy.

---

## 2.3. Kiến trúc kết xuất giao diện CSR và SSR, cùng số liệu đo thực tế

### 2.3.1. Chiến lược hybrid

Hệ thống dùng chiến lược kết xuất lai, mỗi cách được áp dụng đúng nơi phù hợp nhất:

- **CSR (Client-Side Rendering) cho luồng tương tác.** Toàn bộ giao diện chính nằm trong `apps/web`, gồm React 19, Vite, React Router với các route tải lười (`lazy: () => import(...)`) và TanStack Query để cache dữ liệu máy chủ. Các luồng chọn ghế, đặt vé, thanh toán, tra cứu và quản trị đòi hỏi tương tác liên tục và trạng thái cục bộ phong phú, nên phù hợp với SPA. Việc tách bundle theo route giúp giảm kích thước tải ban đầu.
- **SSR (Server-Side Rendering) cho trang chia sẻ.** Endpoint `GET /share/movies/:movieId` trả về trang HTML hoàn chỉnh, có thẻ OpenGraph và Twitter Card, để bot của mạng xã hội và công cụ tìm kiếm đọc được nội dung ngay trong HTML thô, điều mà SPA không làm được vì HTML ban đầu của SPA chỉ chứa `<div id="root"></div>`.

Theo ràng buộc của đề bài, SSR chỉ dùng cho trang chia sẻ và không dùng framework full stack. Trang SSR do Core API sinh ra bằng chuỗi mẫu (template string) trong `services/api/src/routes/share.routes.js`, không dùng thêm framework nào. Trang này không chứa JavaScript; nút "Đặt vé ngay" là một liên kết thường đưa người dùng sang trang `/movies/:movieId` của SPA để tiếp tục đặt vé. Trên cloud, đường dẫn `/share/*` được Vercel rewrite về Core API, nên người dùng và bot truy cập qua cùng một miền với SPA.

### 2.3.2. Cài đặt SSR và các biện pháp an toàn

**Trang `/share/movies/:movieId`** lấy thông tin phim từ `catalogService.getMovieById`, lấy tối đa 5 suất chiếu có trạng thái `on_sale` từ `showtimesService.listShowtimes`, rồi dựng HTML. Thời gian hiển thị theo múi giờ `Asia/Ho_Chi_Minh` và giá theo VND bằng `Intl` (ví dụ `20/12/2026`, `19:30`, `95.000 ₫`). Với UUID sai định dạng hoặc phim không tồn tại, trang trả về trang lỗi HTML với mã 400 hoặc 404 (kèm `noindex`) thay vì JSON.

Ba biện pháp an toàn đáng lưu ý:

1. **`escapeHtml()`.** Mọi giá trị động chèn vào HTML đều đi qua hàm thay thế năm ký tự đặc biệt (`&`, `<`, `>`, `"`, `'`) bằng thực thể HTML tương ứng. Điều này ngăn chặn XSS khi tên phim, tóm tắt, phân loại độ tuổi, thể loại hoặc tên rạp chứa mã độc.
2. **`resolvePosterUrl()`.** Hàm chuyển đường dẫn poster thành URL tuyệt đối và chỉ chấp nhận ba dạng hợp lệ: đường dẫn bắt đầu bằng `/` (nối vào origin của SPA, vì tệp poster nằm trong `apps/web/public`), `http://` và `https://`. Các dạng nguy hiểm đều bị loại, trả về `null` để trang bỏ thẻ ảnh: URL tương đối giao thức (`//host`), `/\host`, `javascript:`, `data:` và đường dẫn tương đối không có dấu `/` đầu.
3. **CSP nới riêng cho trang chia sẻ.** Trang dùng `helmet.contentSecurityPolicy` với ba điều chỉnh: bỏ `upgrade-insecure-requests` (để chạy được qua HTTP khi phát triển cục bộ), cho phép CSS nội tuyến (`style-src 'self' 'unsafe-inline'`) và ảnh từ xa (`img-src 'self' http: https: data:`). Chỉ thị `script-src 'self'` được giữ nguyên, nên ngay cả khi có sự cố escape, trình duyệt vẫn không chạy script nội tuyến.

**Kiểm thử.** Tệp `services/api/tests/share.routes.test.js` gồm 10 khối kiểm thử (9 khối `it` và 1 khối `it.each` với 5 trường hợp URL poster không an toàn), tương ứng 14 trường hợp chạy. Các khối kiểm thử bao phủ: thẻ OpenGraph và Twitter Card; tham số truy vấn suất chiếu (tối đa 5, `on_sale`); múi giờ hiển thị; trạng thái rỗng khi không có suất chiếu; escape XSS ở mọi trường (thẻ `<script>`, dấu nháy phá thuộc tính); poster `http(s)` giữ nguyên và poster tương đối được nối vào `PUBLIC_WEB_URL`; loại bỏ 5 dạng URL poster không an toàn (`//`, `javascript:`, `data:`, đường dẫn không có `/` đầu, `/\`); các chỉ thị CSP; và hai trang lỗi 400 và 404 mà không gọi service nghiệp vụ khi UUID không hợp lệ.

### 2.3.3. Phương pháp đo

Phép đo do script `apps/web/scripts/measure-ssr-csr.mjs` thực hiện bằng Playwright (Chromium headless), nhằm so sánh một trang CSR và một trang SSR của cùng một bộ phim trên bản triển khai Vercel:

- **URL CSR:** `/movies/11111111-1111-4111-8111-111111111101` (trang chi tiết phim của SPA).
- **URL SSR:** `/share/movies/11111111-1111-4111-8111-111111111101` (trang chia sẻ SSR).
- **Quy trình:** mỗi URL có 1 lần tải khởi động (warm-up) để làm nóng bộ nhớ đệm phía Render và Vercel, sau đó 5 lần chạy đo. Mỗi lần chạy dùng một browser context mới và tắt bộ nhớ đệm HTTP (`Network.setCacheDisabled`). Kết quả báo cáo là **trung vị** của 5 lần chạy.
- **Chỉ số:**
  - TTFB: `responseStart` của Navigation Timing.
  - FCP: mục `first-contentful-paint` của Paint Timing.
  - Load time: `loadEventEnd` của Navigation Timing.
  - Transfer size: tổng `encodedDataLength` của các request (bỏ qua URL `data:`), thu qua giao thức CDP.
  - Số request HTTP: đếm sự kiện `Network.requestWillBeSent`.
- Sau khi sự kiện `load` xảy ra, script chờ trạng thái `networkidle` và thêm 500 ms để tính cả các lời gọi API mà trang CSR thực hiện sau `load`.
- **Kiểm chứng HTML thô:** script tải HTML gốc của hai URL bằng `fetch` (không chạy JavaScript) và chạy 9 phép kiểm tra: trang SSR có mã 200 `text/html`, chứa tên phim và có `og:title`, `og:description`, `og:image`; trang CSR có mã 200 `text/html`, chứa `<div id="root"></div>`, không chứa tên phim và không có `og:title`.

### 2.3.4. Kết quả đo

**Bảng 2.7. So sánh CSR và SSR: trung vị của 5 lần chạy (không cache, context mới)**

| Metric | CSR | SSR | SSR so với CSR |
|---|---:|---:|---:|
| TTFB (ms) | 184 | 190 | +3% |
| FCP (ms) | 476 | 456 | -4% |
| Load time (ms) | 455 | 521 | +15% |
| Transfer size (KB) | 378.1 | 65.7 | -83% |
| HTTP requests | 36 | 2 | -94% |

**Bảng 2.8. Kiểm chứng HTML thô**

| Phép kiểm tra | Kết quả |
|---|:---:|
| SSR returns 200 text/html | PASS |
| SSR HTML contains movie title "Hành trình giữa các vì sao" | PASS |
| SSR HTML has og:title | PASS |
| SSR HTML has og:description | PASS |
| SSR HTML has og:image | PASS |
| CSR returns 200 text/html | PASS |
| CSR HTML contains `<div id="root"></div>` | PASS |
| CSR HTML does NOT contain movie title | PASS |
| CSR HTML has no og:title | PASS |

Kết quả: **9/9 phép kiểm tra đạt (PASS)**. Kích thước HTML thô sau giải mã: CSR 1.1 KB, SSR 4.1 KB. Cả hai trang đều được nén `Content-Encoding: br`.

**Bảng 2.9. Số liệu gốc của 5 lần chạy**

| Page | Run | TTFB (ms) | FCP (ms) | Load (ms) | KB | Requests |
|---|---:|---:|---:|---:|---:|---:|
| CSR | 1 | 188 | 652 | 618 | 378.2 | 36 |
| CSR | 2 | 180 | 476 | 447 | 378.2 | 36 |
| CSR | 3 | 184 | 472 | 450 | 378.1 | 36 |
| CSR | 4 | 187 | 516 | 485 | 378.1 | 36 |
| CSR | 5 | 184 | 476 | 455 | 378.1 | 36 |
| SSR | 1 | 204 | 492 | 564 | 65.7 | 2 |
| SSR | 2 | 187 | 432 | 516 | 65.7 | 2 |
| SSR | 3 | 200 | 452 | 521 | 65.7 | 2 |
| SSR | 4 | 186 | 472 | 482 | 65.7 | 2 |
| SSR | 5 | 190 | 456 | 522 | 65.7 | 2 |

### 2.3.5. Phân tích số liệu

**TTFB xấp xỉ nhau (184 ms so với 190 ms, +3%).** Chênh lệch nhỏ, nằm trong biên dao động giữa các lần chạy (TTFB của SSR dao động từ 186 đến 204 ms). Có thể hiểu rằng thời gian phản hồi byte đầu tiên chủ yếu do hạ tầng mạng và Vercel quyết định, chứ không phải do cách kết xuất. Đáng chú ý là SSR phải đi qua rewrite của Vercel đến Core API trên Render và gọi CSDL, nhưng TTFB vẫn gần bằng TTFB của tệp tĩnh. Điều này cho thấy dịch vụ ở trạng thái "ấm" sau lần tải khởi động. Với dịch vụ đang ngủ (cold start), TTFB của SSR sẽ cao hơn nhiều (xem Mục 2.2.4).

**FCP của SSR nhanh hơn nhẹ (456 ms so với 476 ms, -4%).** Trang SSR có nội dung chữ ngay trong HTML đầu tiên và không cần chờ JavaScript, nên trình duyệt có thể vẽ sớm. Tuy nhiên mức chênh chỉ 20 ms trên mẫu 5 lần chạy, và các khoảng dao động của hai nhóm chồng lấn nhau (FCP của SSR từ 432 đến 492 ms, của CSR từ 472 đến 652 ms), nên không nên kết luận rằng SSR luôn nhanh hơn về FCP. Điểm đáng nói hơn là độ ổn định: lần chạy đầu của CSR (652 ms) cao bất thường so với bốn lần còn lại, và đây là lý do báo cáo dùng trung vị thay vì trung bình.

**Load time của CSR thấp hơn (455 ms so với 521 ms, SSR cao hơn 15%).** Kết quả này ngược với kỳ vọng thông thường rằng SSR nhanh hơn. Nhóm chưa có dấu vết mạng (network trace) chi tiết để xác định nguyên nhân, nên các giải thích dưới đây là **giả thuyết hợp lý** chứ chưa được kiểm chứng:

- Trang SSR được sinh động ở Core API sau khi gọi CSDL, và đi qua thêm chặng rewrite từ Vercel tới Render; phần tải về của tài liệu HTML do đó có thể kéo dài hơn một tệp tĩnh.
- Sự kiện `load` của trang SSR phải chờ ảnh poster (đặt trực tiếp trong HTML bằng thẻ `<img>`) tải xong. Với trang CSR, nhiều tài nguyên (dữ liệu phim, ảnh) được yêu cầu sau sự kiện `load` do JavaScript kích hoạt nên không nằm trong `loadEventEnd`.
- Hai trang khác nhau về luồng tải: CSR tải nhiều tệp JS, CSS, phông chữ song song (36 request), trong khi SSR chỉ có 2 request (HTML và poster) nhưng tuần tự hơn.

Cần lưu ý thêm rằng Load time chỉ đo đến `loadEventEnd`, trong khi transfer size và số request được thu đến khi mạng rảnh (`networkidle`). Hai nhóm chỉ số này đo trên các cửa sổ thời gian khác nhau, nên Load time của CSR có thể phản ánh thấp hơn thời điểm người dùng thực sự thấy dữ liệu phim. Để làm rõ, các phép đo bổ sung nên gồm LCP và một network trace chi tiết.

**Transfer size của SSR giảm 83% (65.7 KB so với 378.1 KB).** Trang CSR phải tải bundle JavaScript, CSS và phông chữ (`@fontsource/be-vietnam-pro`, `@fontsource/noto-sans`, `@fontsource/oswald`) trước khi hiển thị nội dung. Trang SSR chỉ gồm HTML nén (kích thước giải mã 4.1 KB) kèm CSS nội tuyến và ảnh poster. Lợi ích này đặc biệt có ý nghĩa với người dùng mạng di động hoặc băng thông thấp.

**Số request HTTP của SSR giảm 94% (2 so với 36).** Đây là hệ quả trực tiếp của việc nội tuyến CSS, không dùng JavaScript và không phụ thuộc phông chữ ngoài. Ít request giúp giảm chi phí bắt tay kết nối và rủi ro lỗi từng phần.

**Bot đọc được thẻ `og:*` ngay trong HTML thô.** Đây là lợi ích quyết định của SSR, và là lý do nó được giữ lại dù Load time không thắng. Bảng 2.8 cho thấy HTML thô của SSR chứa tên phim, `og:title`, `og:description` và `og:image`, trong khi HTML thô của CSR chỉ có `<div id="root"></div>` và không có tên phim hay thẻ OpenGraph. Bot của mạng xã hội thường không chạy JavaScript, nên với trang CSR, bản xem trước liên kết sẽ trống; với trang SSR, bản xem trước có tiêu đề, mô tả và poster.

### 2.3.6. Hạn chế của phép đo và kết luận

Khi diễn giải số liệu cần lưu ý các hạn chế sau:

1. **Hai trang không tương đương hoàn toàn về chức năng.** Trang CSR là trang chi tiết phim đầy đủ (có tương tác, thao tác chọn suất chiếu), còn trang SSR là trang chia sẻ gọn nhẹ chỉ để đọc. Mức giảm 83% dung lượng và 94% số request một phần đến từ sự khác biệt về chức năng chứ không chỉ do cách kết xuất. Vì vậy, các con số này mô tả chi phí tải của hai trang trong hệ thống này, không phải mức tiết kiệm khi chuyển cùng một giao diện từ CSR sang SSR.
2. **Mẫu nhỏ.** Chỉ 5 lần chạy cho mỗi trang, trên một bộ phim, từ một vị trí mạng. Chênh lệch ở TTFB (+3%) và FCP (-4%) nằm trong biên dao động nên không có ý nghĩa thống kê.
3. **Phụ thuộc hạ tầng free tier.** Kết quả thu được khi các dịch vụ đã được làm nóng bằng lần tải khởi động; kết quả với dịch vụ đang ngủ sẽ khác.
4. **FCP chưa phản ánh nội dung có ý nghĩa.** Trang CSR có thể vẽ phần giao diện khung (ví dụ thông báo tải) trước khi có dữ liệu phim, nên FCP của CSR không đồng nghĩa người dùng đã thấy thông tin phim.

**Kết luận.** Số liệu cho thấy SSR không làm thời gian phản hồi hay FCP kém đi đáng kể, giảm mạnh lượng dữ liệu truyền và số request, và quan trọng nhất là cung cấp nội dung cùng thẻ `og:*` trong HTML thô cho bot. Ngược lại, SPA phù hợp hơn cho các luồng tương tác phức tạp như chọn ghế, thanh toán và quản trị. Chiến lược hybrid vì vậy là lựa chọn hợp lý: dùng CSR cho toàn bộ ứng dụng và dùng SSR có chọn lọc cho đúng điểm cần SEO và xem trước liên kết, với chi phí bảo trì thấp vì không cần thêm framework.
