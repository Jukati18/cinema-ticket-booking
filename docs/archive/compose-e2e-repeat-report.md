# Báo cáo chạy lặp E2E (kế thừa SCRUM-58 — Docker Compose Stack)

- **Trạng thái:** Pass (12/12 lượt lặp) — Sẵn sàng review
- **Nhánh tham chiếu:** `test/SCRUM-58-playwright-e2e`
- **File test chính:** `apps/web/e2e/compose-e2e.spec.js`

## 1. Mục tiêu

Xác minh các luồng nghiệp vụ đầu cuối (End-to-End) của hệ thống đặt vé xem phim chạy trực tiếp trên stack Docker Compose thật (không dùng Vite mock server), bao gồm:

- Danh mục phim & luồng khách đặt vé.
- Trang SSR chia sẻ Open Graph và tài liệu Swagger UI.
- Phân quyền khu vực quản trị `/admin/*`.
- Dashboard báo cáo doanh thu (`/admin/reports`) và quản lý đơn đặt vé (`/admin/bookings`).

Đánh giá độ ổn định qua chạy lặp nhiều lượt và bảo toàn dữ liệu seed gốc (không sửa, xóa hoặc hủy đơn mẫu `CB3P5S9V`; ghi nhận rõ tác dụng phụ có kiểm soát của lượt đặt ghế mới).

## 2. Phạm vi & Môi trường kiểm thử

- **Biến môi trường:** `PLAYWRIGHT_BASE_URL=http://localhost:5173`, `PW_REUSE_SERVER=true`
- **Trình duyệt:** `chromium` (headless, theo `apps/web/playwright.config.js`)
- **Phạm vi mã nguồn:** Không chỉnh sửa code backend, migrations hay thư mục `services/`.
- **Hạ tầng Docker Compose (6 container `Up (healthy)`):**
  - `cinema-web-1` (port `5173`)
  - `cinema-api-1` (port `3001`)
  - `cinema-payment-1` (port `3002`)
  - `cinema-notification-1` (port `3003`)
  - `cinema-postgres-1` (port `5432`, đã seed `01_reference.js`, `02_showtimes.js`, `03_demo_users_and_bookings.js`)
  - `cinema-mailpit-1` (ports `1025`, `8025`)

## 3. Ma trận Test Case

| STT | Tên Test Case (`compose-e2e.spec.js`) | Phạm vi kiểm tra | Điều kiện / Dữ liệu kiểm thử | Kết quả |
| --- | --- | --- | --- | --- |
| 1 | `catalog shows the seeded movie` | Trang `/movies` hiển thị phim đã seed | `MOVIE_TITLE = 'Hành trình giữa các vì sao'` | Pass (2/2 lượt) |
| 2 | `SSR share page has Open Graph title and a link back to the SPA` | Trang SSR `/share/movies/:id` có `meta og:title` và liên kết về SPA | `MOVIE_ID = 11111111-1111-4111-8111-111111111101` | Pass (2/2 lượt) |
| 3 | `Swagger UI loads` | Trang tài liệu API `/docs/` tải thành công `.swagger-ui` | `http://localhost:3001/docs/` | Pass (2/2 lượt) |
| 4 | `guest books a seat end to end` | Chọn ghế -> giữ ghế -> thanh toán (webhook) -> nhận mã đặt vé 8 ký tự | Suất `on_sale` có ghế `standard` trống | Pass (2/2 lượt) |
| 5 | `blocks unauthenticated and customer access to /admin/*` | Chuyển hướng chưa đăng nhập về `/login`; chặn `customer` vào `/admin/reports` | `an@example.test` (`customer`) | Pass (2/2 lượt) |
| 6 | `admin navigates dashboard, /admin/reports (KPI + Recharts), and /admin/bookings` | Đăng nhập admin; sidebar; `/admin/reports` (`GET /api/v1/reports/revenue` 200, 4 KPI, bộ lọc, 2 biểu đồ Recharts); `/admin/bookings` (tra cứu `CB3P5S9V` + `mai@example.test`, ghế `E01`, mở/đóng hộp thoại hủy an toàn) | `admin@example.test`, đơn seed `CB3P5S9V` | Pass (2/2 lượt) |

## 4. Kết quả chạy lặp

```powershell
$env:PLAYWRIGHT_BASE_URL='http://localhost:5173'
$env:PW_REUSE_SERVER='true'
npx --prefix apps/web playwright test --config apps/web/playwright.config.js e2e/compose-e2e.spec.js --workers=1 --repeat-each=2
```

- **Tổng hợp kết quả:** `12 passed (26.2s)` (6 test case × 2 lượt lặp, tỷ lệ pass 100%).

## 5. Lỗi đã gặp & Cách xử lý

| Hiện tượng / Mã lỗi | Nguyên nhân | Cách xử lý |
| --- | --- | --- |
| `403 INVALID_ORIGIN` | Chạy với `PLAYWRIGHT_BASE_URL=http://127.0.0.1:5173`, lệch `AUTH_ALLOWED_ORIGINS` của API Docker Compose (`http://localhost:5173`). | Dùng đúng `PLAYWRIGHT_BASE_URL=http://localhost:5173`. |
| `429 RATE_LIMITED` khi chạy 2 workers | Chạy song song 2 workers kết hợp `--repeat-each=2` vượt ngưỡng rate-limit của API. | Chạy tuần tự `--workers=1`; nếu cần reset bộ đếm in-memory thì chạy `docker compose restart api`. |
| Strict mode violation trên `getByLabel('Mã đặt chỗ')` *(đối chiếu lại `git diff` nếu áp dụng)* | Trùng một phần nhãn giữa bộ lọc bảng và form tra cứu nhanh ở `/admin/bookings`. | Dùng `{ exact: true }` cho `Mã đặt chỗ` và `Email khách hàng`. |

## 6. Rủi ro & Hạn chế còn lại

- **Rate-limit theo cửa sổ thời gian:** Chạy lặp liên tiếp quá dày trên stack Compose vẫn có thể gặp `429 RATE_LIMITED`.
- **Tác động dữ liệu:** `guest books a seat end to end` tạo đơn đặt vé mới trên ghế trống; `/admin/bookings` chỉ mở/đóng hộp thoại hủy nên chưa kiểm thử hủy thật đơn `CB3P5S9V` qua UI.
- **Độ phủ vai trò:** Chưa có test E2E riêng trên Compose cho `manager` và `staff` (ví dụ `/admin/check-in`, `/admin/audience`).
