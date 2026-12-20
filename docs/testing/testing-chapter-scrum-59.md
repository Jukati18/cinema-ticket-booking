# Chương Kiểm thử (Testing)

Báo cáo tổng hợp cho **SCRUM-59**, dựa trên bộ kiểm thử E2E hoàn thiện từ **SCRUM-58** đã tích hợp sau `main` (nhánh `test/SCRUM-58-playwright-e2e`). Tài liệu trình bày chiến lược kiểm thử 4 tầng, số liệu thực thi và độ bao phủ mã nguồn (code coverage) của hệ thống **Cinema Ticket Booking**. Mọi số liệu dưới đây được trích xuất trực tiếp từ kết quả chạy kiểm thử thực tế trên workspace hiện tại và tài liệu minh chứng trong repository (`docs/report/security-and-testing.md`, `docs/archive/compose-e2e-repeat-report.md`); các phần chưa có file output đều ghi rõ trạng thái và lệnh tái tạo.

---

## 1. Tổng quan chiến lược kiểm thử 4 tầng

Hệ thống áp dụng mô hình kiểm thử phân tầng từ đơn vị logic đến luồng nghiệp vụ đầu cuối trên stack Docker Compose thật:

| Tầng kiểm thử | Công cụ chính | Phạm vi & Mục tiêu | Vị trí mã nguồn kiểm thử |
| :--- | :--- | :--- | :--- |
| **1. Unit Test** | Vitest | Kiểm thử hàm thuần, reducer đặt vé, schema Zod, chuẩn hóa lỗi, ký/xác minh JWT & Ed25519, redaction log, client API. | `services/*/tests/unit/`, `services/api/tests/*.test.js`, `apps/web/src/lib/*.test.js`, `apps/web/src/features/**/*.test.js` |
| **2. Integration Test** | Vitest + Supertest + PostgreSQL 17 | Kiểm thử API HTTP theo endpoint thật trên PostgreSQL đã chạy migration & seed: giữ ghế, webhook HMAC thanh toán, RBAC/IDOR, khóa tài khoản, báo cáo doanh thu, gửi email HTML qua Notification. | `services/api/tests/integration/`, `services/payment/tests/integration/`, `services/notification/tests/` |
| **3. Component Test** | Vitest + React Testing Library + jsdom | Kiểm thử component và trang React (`SeatMap`, `DataTable`, `Form`, `CheckoutPage`, các trang quản trị CRUD/RBAC/Check-in/Reports/Bookings) với API giả lập có kiểm soát. | `apps/web/src/components/**/*.test.jsx`, `apps/web/src/pages/**/*.test.jsx` |
| **4. End-to-End (E2E)** | Playwright (Chromium headless) | Kiểm thử luồng nghiệp vụ hoàn chỉnh trên 6 container Docker Compose thật (`web`, `api`, `payment`, `notification`, `postgres`, `mailpit`), gồm SSR Open Graph, Swagger UI, xác thực email qua Mailpit, đặt vé/thanh toán QR, và vận hành rạp đa vai trò. | `apps/web/e2e/compose-e2e.spec.js`, `apps/web/e2e/flows/flow-1..5.spec.js` (và bộ mock `apps/web/e2e/*.spec.js`) |

---

## 2. Bảng tổng hợp số lượng test case & kết quả

### 2.1 Kết quả chạy thực tế tại phiên hiện tại (bàn giao SCRUM-59)

| Tầng / Gói kiểm thử | Công cụ | Total | Passed | Failed | Skipped | Thời gian | Trạng thái & Ghi chú |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | :--- |
| **Web (Unit + Component RTL)** (`apps/web`) | Vitest + RTL (`jsdom`) | 88 | 88 | 0 | 0 | 28.22s | Đã chạy trực tiếp qua `npm --prefix apps/web test` (`24/24` file test pass). |
| **E2E Docker Compose** (`apps/web/e2e/compose-e2e.spec.js` + `flows/`) | Playwright (`--workers=1`) | 11 | 11 | 0 | 0 | 47.1s | Đã chạy trực tiếp qua `PLAYWRIGHT_BASE_URL=http://localhost:5173 PW_REUSE_SERVER=true npm --prefix apps/web run test:e2e` (6 baseline + 5 luồng nghiệp vụ). |
| **E2E Mock Mode** (`apps/web/e2e/*.spec.js`, 13 file) | Playwright (`--mode test`) | — | — | — | — | — | **Chưa chạy lại ở phiên hiện tại.** Lệnh chạy lại: `npm --prefix apps/web exec playwright test -- --config apps/web/playwright.config.js`. |

### 2.2 Các tầng Backend (`services/api`, `services/payment`, `services/notification`)

Trên máy host cục bộ hiện chưa cài `node_modules` cho các thư mục `services/*` (các service đang chạy trong container Docker và được kiểm thử tự động trên GitHub Actions CI). Do đó, chưa có file output chạy mới ở phiên hiện tại:

| Service / Tầng | Trạng thái phiên hiện tại | Số liệu tham chiếu (`0ac9340`) | Ghi chú lệnh chạy lại |
| :--- | :--- | :--- | :--- |
| **Core API** (`services/api`: Unit + Integration) | **Chưa xuất / Không có file output mới** | `227` test đạt (`docs/report/security-and-testing.md`) | Xem lệnh (1) bên dưới |
| **Payment Service** (`services/payment`: Unit + Integration) | **Chưa xuất / Không có file output mới** | `70` test đạt (`docs/report/security-and-testing.md`) | Xem lệnh (2) bên dưới |
| **Notification Service** (`services/notification`: Unit + Integration) | **Chưa xuất / Không có file output mới** | `19` test đạt (`docs/report/security-and-testing.md`) | Xem lệnh (3) bên dưới |

Lệnh chạy lại trên môi trường có `node_modules`:

1. Core API: `npm --prefix services/api ci && npm --prefix services/api run test:coverage`
2. Payment Service: `npm --prefix services/payment ci && npm --prefix services/payment test`
3. Notification Service: `npm --prefix services/notification ci && npm --prefix services/notification test`

---

## 3. Bảng độ bao phủ mã nguồn (Code Coverage)

| Service / Package | Statements | Branches | Functions | Lines | Trạng thái & Nguồn dữ liệu |
| :--- | ---: | ---: | ---: | ---: | :--- |
| **Core API (`services/api`)** | 77,96% | 76,01% | 81,78% | 79,23% (`2.358/2.976`) | Số liệu từ báo cáo HTML coverage tại commit `0ac9340` (`docs/report/security-and-testing.md`, `docs/report/scrum-53-coverage.png`). Chưa xuất lại file mới tại phiên hiện tại. |
| **Payment Service (`services/payment`)** | — | — | — | — | **Chưa xuất / Không có file.** `services/payment/package.json` chưa cấu hình `test:coverage`. |
| **Notification Service (`services/notification`)** | — | — | — | — | **Chưa xuất / Không có file.** `services/notification/package.json` chưa cấu hình `test:coverage`. |
| **Web Frontend (`apps/web`)** | — | — | — | — | **Chưa xuất / Không có file.** Package `apps/web` chưa cài `@vitest/coverage-v8` (`npx --prefix apps/web vitest run --coverage` báo thiếu dependency). |

Lệnh xuất coverage cho từng gói:

- Core API: `npm --prefix services/api run test:coverage`
- Payment / Notification / Web (sau khi cài `@vitest/coverage-v8`): `npx --prefix <package> vitest run --coverage`

---

## 4. Chi tiết 5 luồng E2E nghiệp vụ (`apps/web/e2e/flows/`)

Bên cạnh 6 ca kiểm thử nền trong `compose-e2e.spec.js` (catalog, SSR Open Graph, Swagger UI, guest checkout, RBAC `/admin/*`, `/admin/reports` + `/admin/bookings`), bộ E2E Docker Compose đã mở rộng thêm 5 luồng nghiệp vụ đầy đủ:

1. **Flow 1 (`flow-1-system-setup.spec.js` — `5.0s`)**: Admin đăng nhập và tạo mới trọn bộ dữ liệu cấu hình qua UI: Rạp chiếu → Phòng chiếu & lưới ghế → Thể loại & Phim → Quy tắc giá vé & Combo → Suất chiếu; tự động dọn dẹp tài nguyên sau test.
2. **Flow 2 (`flow-2-register-verify.spec.js` — `3.0s`)**: Khách hàng đăng ký tài khoản mới → polling Mailpit API (`/api/v1/messages`, `/api/v1/message/:id`) lấy link `/verify-email#token=...` → xác thực email → đăng nhập → kiểm tra trang `/booking-history`.
3. **Flow 3 (`flow-3-customer-booking.spec.js` — `6.2s`)**: Khách hàng tìm phim → chọn suất chiếu, ghế và combo → thanh toán qua Payment service → nhận vé QR và xác nhận email chứa mã đặt chỗ đã tới Mailpit.
4. **Flow 4 (`flow-4-guest-booking.spec.js` — `4.9s`)**: Khách vãng lai đặt vé trên suất `on_sale` cách giờ chiếu tối thiểu 3 giờ → nhận trang kết quả QR → tra cứu tại `/lookup` bằng mã đặt chỗ + email → hủy vé thành công.
5. **Flow 5 (`flow-5-showtime-operations.spec.js` — `10.2s`)**: Manager tạo phòng & suất chiếu trong khung giờ check-in (`+15 phút`) và mở bán (`on_sale`) → khách đặt vé lấy `qrToken` → Staff check-in QR thành công lần 1 và bị chặn ở lần quét thứ 2 (`Đã sử dụng`) → Manager chuyển trạng thái `started` → `completed`.

---

## 5. Ghi chú môi trường & hạn chế / rủi ro còn tồn tại

1. **Khớp `Origin` / CORS (`403 INVALID_ORIGIN`)**: Backend cấu hình `AUTH_ALLOWED_ORIGINS=http://localhost:5173`. Khi chạy Playwright E2E với `http://127.0.0.1:5173`, các request `/auth/*` sẽ bị từ chối `403`. Bắt buộc dùng `PLAYWRIGHT_BASE_URL=http://localhost:5173`.
2. **Giới hạn tần suất (Rate Limit `429 RATE_LIMITED`)**:
   - `docker-compose.yml` mặc định `AUTH_RATE_LIMIT_MAX=10` và `GLOBAL_RATE_LIMIT_MAX=100` trong cửa sổ 15 phút.
   - Riêng `lookupRateLimit` (`services/api/src/middlewares/rate-limit.middleware.js`) giới hạn cứng `5` request / 15 phút trong bộ nhớ tiến trình `api`.
   - **Tác động:** Chạy song song nhiều worker hoặc chạy lặp lại bộ E2E nhiều lần liên tiếp trên cùng container `api` sẽ chạm ngưỡng `429` ở `/auth/*` hoặc `/api/v1/bookings/lookup`. Cần chạy tuần tự `--workers=1`, nâng `AUTH_RATE_LIMIT_MAX=100` và `GLOBAL_RATE_LIMIT_MAX=1000` trong CI (`.github/workflows/ci.yml`), và restart nhẹ container `api` (`docker compose restart api`) giữa các đợt chạy lặp cục bộ.
3. **Ràng buộc thời gian thực của nghiệp vụ**:
   - Check-in chỉ mở trong khoảng `[startsAt - 30 phút, endsAt)` (`CHECK_IN_WINDOW_CLOSED`). Flow 5 phải tạo suất chiếu động ở thời điểm `now + 15 phút` để vừa hiển thị đặt vé `on_sale` vừa hợp lệ cho Staff check-in.
   - Hủy vé bị chặn khi quá gần giờ chiếu, nên Flow 4 lọc động suất `on_sale` có `startTime > now + 3 giờ` thay vì chọn cố định suất đầu tiên.
4. **Phân quyền đọc `qrToken` của guest**: Endpoint `POST /api/v1/bookings/lookup` cố ý không trả về `qrToken` để tránh lộ mã vé qua tra cứu; Flow 5 đọc `qrToken` bằng header `X-Booking-Token` lưu trong `sessionStorage` (`cinevibe.guest-hold.<bookingId>`).
5. **Cô lập dữ liệu & trạng thái container khi chốt kết quả**:
   - Các flow tạo thực thể mới dùng tiền tố `E2E-SCRUM58-` (giữ theo helper từ SCRUM-58) và email `+e2e@example.test`, có hook `afterAll` dọn dữ liệu; tuy nhiên các suất chiếu đã chuyển sang `completed` có vé gắn kèm sẽ không xóa cứng được và tồn tại như dữ liệu lịch sử nếu không reset volume DB.
   - Trong lượt chạy E2E chốt **11/11 passed (47.1s)**, container `cinema-api-1` được restart nhẹ (`docker compose restart api`) ngay trước khi bắt đầu suite để làm mới bộ đếm `lookupRateLimit` trong bộ nhớ (không reset PostgreSQL volume).
