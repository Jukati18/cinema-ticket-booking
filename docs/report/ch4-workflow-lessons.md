# CHƯƠNG 4. QUY TRÌNH LÀM VIỆC

Chương này trình bày cách nhóm tổ chức công việc trong suốt dự án Cinema Ticket Booking System: chiến lược Git và quy trình Pull Request (mục 4.1), đường ống tích hợp liên tục (mục 4.2), thống kê đóng góp theo thành viên (mục 4.3), rà soát an toàn của kho mã nguồn trước khi nộp (mục 4.4) và các bài học kinh nghiệm rút ra từ thực tế dự án (mục 4.5).

Nguyên tắc trình bày của chương: mỗi nhận định đều gắn với một nguồn kiểm chứng được trong kho mã nguồn (`CONTRIBUTING.md`, `.github/pull_request_template.md`, `.github/workflows/ci.yml`, `package.json`, số liệu Git và GitHub Pull Request). Những chỗ số liệu chưa thể đối chiếu từ nguồn được đánh dấu `[CẦN XÁC NHẬN: …]` và phải được xử lý trước khi nộp. Số liệu Pull Request được lấy đến PR #39 (hợp nhất lúc 08:01 UTC ngày 18/12/2026).

---

## 4.1. Chiến lược Git, quy ước commit và quản lý Pull Request

### 4.1.1. Chiến lược nhánh

Nhóm áp dụng mô hình nhánh đơn giản, phù hợp với nhóm 5 thành viên và chu kỳ 5 sprint theo tuần:

- Nhánh `main` luôn ở trạng thái chạy được, được bảo vệ và chỉ nhận thay đổi thông qua Pull Request khi CI đã thành công. Không đẩy trực tiếp lên `main`.
- Mỗi thành viên làm việc trên nhánh tách từ `main`, đặt tên theo mẫu `<tên>-sprint-<x>` (ví dụ `viet-sprint-1`, `phat-sprint-2`).
- Nhánh làm việc được định hướng là ngắn hạn (1–3 ngày), thường xuyên rebase hoặc merge `main` để giảm xung đột.

### 4.1.2. Quy ước commit (Conventional Commits)

Thông điệp commit có dạng `<type>(<scope>): <mô tả ngắn, thì hiện tại>`. Bảng 4.1 liệt kê các loại commit và phạm vi (scope) được quy ước trong `CONTRIBUTING.md`.

**Bảng 4.1.** Loại commit và phạm vi theo quy ước của nhóm

| Thành phần | Giá trị | Dùng cho |
|---|---|---|
| `type` | `feat` | Tính năng mới |
| `type` | `fix` | Sửa lỗi |
| `type` | `chore` | Cấu hình, build, phụ thuộc |
| `type` | `docs` | Tài liệu |
| `type` | `test` | Thêm hoặc sửa kiểm thử |
| `type` | `refactor` | Cấu trúc lại mã, không đổi hành vi |
| `type` | `ci` | GitHub Actions |
| `scope` | `api`, `payment`, `notification`, `web`, `docker`, `ci`, `docs` | Mô-đun bị tác động |

*Nguồn: `CONTRIBUTING.md`.* Ví dụ hợp lệ: `feat(api): add showtime list endpoint`.

Cần lưu ý rằng đường ống CI hiện tại (mục 4.2) không có bước kiểm tra định dạng thông điệp commit (ví dụ `commitlint`). Việc tuân thủ quy ước vì vậy dựa vào kỷ luật của từng thành viên và vào bước review.

### 4.1.3. Quy trình Pull Request

Quy trình được mô tả trong `CONTRIBUTING.md` và được cụ thể hóa bằng tệp mẫu `.github/pull_request_template.md`:

1. Mỗi Pull Request gắn với một ticket Jira và điền đủ các mục của mẫu: *What / Why* (mô tả ngắn và liên kết ticket), *Changes*, *How to test* và *Checklist*.
2. Checklist của mẫu yêu cầu xác nhận ba điều: kiểm tra lint và kiểm thử cục bộ đã đạt; không commit bí mật (`.env` chỉ giữ cục bộ, cập nhật `.env.example` nếu có biến mới); cập nhật đặc tả OpenAPI hoặc README nếu API hay cách cài đặt thay đổi.
3. Cần tối thiểu một người review; Team Lead (Việt, M1) review các PR chạm đến cấu hình, Docker và CI.
4. CI phải xanh trước khi hợp nhất; phương thức hợp nhất quy ước là *Squash and merge*.

```mermaid
flowchart LR
    J["Ticket Jira"] --> B["Nhánh ten-sprint-x tách từ main"]
    B --> C["Commit theo Conventional Commits"]
    C --> P["Mở PR, điền mẫu, gắn ticket Jira"]
    P --> CI["CI xanh"]
    CI --> R["Review tối thiểu 1 người"]
    R --> M["Squash and merge vào main"]
```

**Hình 4.1.** Vòng đời một Pull Request theo quy ước của nhóm (*Nguồn: `CONTRIBUTING.md`*)

### 4.1.4. Đối chiếu quy ước với thực tế lịch sử Git

Để bảo đảm tính trung thực của báo cáo, nhóm đối chiếu quy ước với dữ liệu thực tế của 38 Pull Request đã hợp nhất (#2–#39). Kết quả được tổng hợp ở Bảng 4.2.

**Bảng 4.2.** Quy ước và thực tế

| Nội dung | Quy ước | Thực tế ghi nhận |
|---|---|---|
| Phương thức hợp nhất | *Squash and merge* | Đa số PR dùng merge commit chuẩn (33 PR còn lại). Riêng PR #5–#7 và #23–#24 của Lộc (M5) dùng squash commit. Sự nhất quán thể hiện ở chỗ cả 5 PR này tương ứng đúng 5 commit của Lộc trên `main` (xem Bảng 4.6). |
| Liên kết Jira | Mỗi PR gắn một ticket | 25/38 PR (65,8%) có mã ticket `SCRUM-xx` trong tiêu đề. 13 PR còn lại gồm 10 PR của Việt (đặt tên `Viet sprint <x>` hoặc `docs: …`), PR #3, PR #8 (ghi `SCRUM-XX`, chưa điền mã thật) và PR #30 (ghi “Scrum 50” không theo định dạng). Số liệu chỉ dựa trên tiêu đề; phần mô tả PR có thể vẫn chứa liên kết ticket. |
| Vòng đời nhánh | 1–3 ngày | Các nhánh `viet-sprint-<x>` được dùng xuyên suốt một sprint và gom nhiều ticket: Việt mở 1, 2, 2 và 4 PR “Viet sprint” lần lượt ở Sprint 1, 2, 3 và 4, cộng thêm PR #2 về cấu trúc thư mục `docs`. |
| Định dạng tiêu đề PR | Conventional Commits | Phần lớn PR của Phong, Lộc, Khánh Lê và Châu Phát dùng dạng `feat(...)`, `docs(...)`, `test(...)` kèm mã ticket. Các PR “Viet sprint <x>” không theo định dạng này. |
| Review tối thiểu 1 người; `main` được bảo vệ | Bắt buộc | Dữ liệu `pr-stats.json` không chứa thông tin review và cấu hình bảo vệ nhánh. `[CẦN XÁC NHẬN: ảnh chụp trang Branch protection rules và danh sách người review của từng PR]` |

*Nguồn: `pr-stats.json`, `CONTRIBUTING.md`, lịch sử Git.*

Sự khác biệt về phương thức hợp nhất có hai hệ quả trái chiều. Merge commit giữ nguyên các commit trung gian và quyền tác giả của từng người, thuận lợi cho việc minh chứng đóng góp mà đề bài yêu cầu; ngược lại, nó làm lịch sử dài và nhiễu hơn so với squash. Squash cho lịch sử gọn nhưng gộp mọi commit của một PR thành một, khiến số commit của người dùng squash thấp hơn đáng kể so với khối lượng công việc thực tế (xem mục 4.3).

---

## 4.2. Đường ống CI/CD (`.github/workflows/ci.yml`)

### 4.2.1. Cấu hình chung

Tệp `ci.yml` được kích hoạt ở mọi sự kiện `pull_request` và khi `push` lên `main`. Một số lựa chọn cấu hình đáng chú ý:

- **Quyền tối thiểu:** `permissions: contents: read`, nghĩa là các job chỉ có quyền đọc mã nguồn.
- **Hủy lượt chạy cũ:** `concurrency` theo `ci-${{ github.ref }}` kèm `cancel-in-progress: true`, tránh lãng phí thời gian chạy khi có commit mới đẩy lên cùng nhánh.
- **Môi trường:** mọi job dùng `ubuntu-latest` và Node 22, đồng nhất với ràng buộc Node.js 22 trở lên của đề bài.
- **Tái lập cục bộ:** `package.json` ở thư mục gốc cung cấp các script `install:all`, `lint`, `test`, `up`, `down`, `keys:generate`, `smoke` và `openapi:lint`, giúp thành viên chạy lại các bước tương đương CI trước khi mở PR. Lưu ý lệnh `npm test` ở gốc không áp ngưỡng coverage; ngưỡng này chỉ được cưỡng chế trong CI.

### 4.2.2. Bốn job của đường ống

```mermaid
flowchart LR
    T["pull_request hoặc push vào main"] --> A["lint-and-test (matrix 4 gói)"]
    T --> B["openapi-lint"]
    A --> C["compose-smoke"]
    B --> C
    A --> D["playwright-e2e"]
    B --> D
```

**Hình 4.2.** Quan hệ phụ thuộc giữa các job CI (*Nguồn: `.github/workflows/ci.yml`*)

**Bảng 4.3.** Cấu hình bốn job của đường ống CI

| Job | Phụ thuộc | Môi trường và các bước chính | Kiểm chứng và đầu ra |
|---|---|---|---|
| `lint-and-test` | Không | Ma trận 4 gói: `services/api`, `services/payment`, `services/notification`, `apps/web` (`fail-fast: false`). Node 22, cache npm theo `package-lock.json` của từng gói. Dịch vụ PostgreSQL `postgres:17-alpine` có health check `pg_isready`. Các bước: `npm ci` → `npm run lint` → riêng `services/api`: `npm run db:setup` (migrate và seed trên CSDL trắng) → `npm run test:coverage` với `--coverage.thresholds.lines=60`; các gói còn lại: `npm test` → `npm audit --audit-level=high`. | Ngưỡng line coverage của Core API ≥ 60% (không đạt thì job thất bại). `npm audit` ở mức `high` trở lên làm job thất bại. Artifact: `npm-audit-api`, `npm-audit-payment`, `npm-audit-notification`, `npm-audit-web` và `api-coverage`; các bước audit và tải artifact chạy cả khi test thất bại (`!cancelled()`). |
| `openapi-lint` | Không | Node 22; chạy `npx --yes @redocly/cli@2.83.0 lint docs/api/openapi-guest-booking-v1.yaml`. | Đặc tả OpenAPI 3.1 hợp lệ theo bộ quy tắc của Redocly. Phiên bản công cụ được ghim cố định, trùng với lệnh `openapi:lint` trong `package.json` và với mô tả ở Chương 3. |
| `compose-smoke` | `lint-and-test`, `openapi-lint` | Sao chép `.env.example` thành `.env`; dựng PostgreSQL và chờ sẵn sàng (tối đa 90 giây); `docker compose build`; chạy `db:migrate` của API trên CSDL mới; dựng toàn bộ stack (tối đa 180 giây). | Gọi `/health` của ba dịch vụ (cổng 3001, 3002, 3003) và kiểm tra SPA tại cổng 5173. Gửi thư xác nhận đặt vé tới dịch vụ thông báo bằng `X-Api-Key`, sau đó truy vấn API của Mailpit (cổng 8025) tối đa 10 lần, mỗi lần cách 1 giây, để tìm mã đặt chỗ `CB7K3M9P`. Chạy `services/notification/scripts/check-booking-email-flow.js` để kiểm chứng thư vé của đơn khách vãng lai và khách hàng đã thanh toán có mã QR. Khi lỗi, in nhật ký `docker compose logs`; luôn dọn dẹp bằng `docker compose down -v`. |
| `playwright-e2e` | `lint-and-test`, `openapi-lint` | Dựng stack bằng `docker compose up -d --build --wait` (tối đa 180 giây); cài Chromium cho Playwright; đặt `PLAYWRIGHT_BASE_URL=http://localhost:5173` (dùng `localhost` thay vì `127.0.0.1` để khớp `AUTH_ALLOWED_ORIGINS`). | Chạy `e2e/compose-e2e.spec.js` trên Docker Compose thật, không dùng mock. Khi lỗi, in nhật ký và tải artifact `playwright-e2e-results` (`test-results/`, `playwright-report/`); luôn dọn dẹp bằng `docker compose down -v`. |

*Nguồn: `.github/workflows/ci.yml`, `package.json`.*

Thiết kế này có ba điểm đáng nhấn mạnh. Thứ nhất, hai job nặng (`compose-smoke`, `playwright-e2e`) chỉ chạy khi kiểm thử đơn vị và lint đặc tả đã đạt, nhờ đó tiết kiệm thời gian chạy khi lỗi xuất hiện sớm. Thứ hai, CSDL luôn được dựng lại từ trạng thái trắng ở cả hai mức (job `lint-and-test` và `compose-smoke` với `down -v`), nên lỗi migration bị phát hiện sớm. Thứ ba, hai job cuối kiểm chứng cả những phần mà test đơn vị khó bao phủ: Docker Compose, giao tiếp giữa các dịch vụ và thư vé có mã QR.

### 4.2.3. Kết quả kiểm thử ghi nhận gần nhất

Bảng 4.4 tổng hợp lần chạy kiểm thử được ghi nhận trong báo cáo bảo mật và kiểm thử (`docs/report/security-and-testing.md`) tại commit `0ac9340` (PR #35, hợp nhất lúc 15:57 UTC ngày 16/12/2026).

**Bảng 4.4.** Kết quả kiểm thử tại commit `0ac9340`

| Hạng mục | Kết quả |
|---|---|
| Core API (`services/api`) | 227 test đạt |
| Payment (`services/payment`) | 70 test đạt |
| Notification (`services/notification`) | 19 test đạt |
| Web (`apps/web`) | 84 test đạt |
| **Tổng** | **400 test đạt** |
| Line coverage của Core API | 79,23% (ngưỡng bắt buộc của đề bài và của CI: 60%) |
| `npm audit` | 0 lỗ hổng mức high/critical |

*Nguồn: `docs/report/security-and-testing.md`. `[CẦN XÁC NHẬN: đối chiếu từng con số với tệp gốc; tệp này không nằm trong gói dữ liệu dùng để soạn chương]`*

**Chú thích về phạm vi:** lần chạy trên chưa bao gồm phần trang SSR chia sẻ và các kịch bản E2E mới được bổ sung trên nhánh `viet-sprint-4` sau thời điểm đó. Do vậy, các con số ở Bảng 4.4 là cận dưới của bộ kiểm thử cuối cùng chứ không phải kết quả của phiên bản nộp bài. Số test của gói Web tăng từ 18 test ở Sprint 1 (bàn giao frontend ngày 19/11/2026) lên 84 test ở thời điểm này.

### 4.2.4. Giới hạn của đường ống hiện tại

- Tệp `ci.yml` chỉ gồm các job tích hợp liên tục (CI); không có job triển khai. Việc triển khai SPA lên Vercel và dịch vụ lên Render được mô tả ở Chương 2. `[CẦN XÁC NHẬN: cơ chế triển khai (tự động từ nhánh main qua tích hợp của nền tảng, hay thao tác thủ công) để mô tả chính xác phần CD]`
- Chương này không đưa ra tỉ lệ lượt chạy thành công của CI vì dữ liệu lịch sử Actions không nằm trong nguồn. `[CẦN BỔ SUNG: ảnh chụp tab Actions hiển thị các lượt chạy của PR gần nhất nếu muốn minh chứng]`
- Ngưỡng coverage chỉ áp dụng cho Core API và chỉ theo tiêu chí line coverage; ba gói còn lại chưa có ngưỡng.
- Bước `npm audit` dừng ở mức `high`; các lỗ hổng mức thấp hơn chỉ được lưu trong artifact.

---

## 4.3. Thống kê commit và Pull Request theo thành viên

### 4.3.1. Phạm vi và cách gộp danh tính

Số liệu commit lấy từ thống kê Git của kho mã (`git-stats.txt`), số liệu Pull Request lấy từ GitHub (`pr-stats.json`, gồm các PR đã hợp nhất). Vì một số thành viên commit bằng nhiều tên hoặc email khác nhau, các danh tính Git được gộp theo người như ở Bảng 4.5.

**Bảng 4.5.** Gộp danh tính Git theo thành viên

| Thành viên | Vai trò | Tên Git được gộp | Tài khoản GitHub (tác giả PR) |
|---|---|---|---|
| Việt | M1 – Team Lead, DevOps, dịch vụ thanh toán | `Jukati18` | `Jukati18` |
| Phong | M2 – Backend Core | `Truong Van Phong`, `Phong Max` | `tvphong2431` |
| Khánh Lê | M3 – Backend Auth, Notification, Report | `khanhletoichoi` | `khanhletoichoi` |
| Châu Phát | M4 – Frontend khách hàng | `PhatChau2006` | `PhatChau2006` |
| Lộc | M5 – Frontend Admin/Staff, QA | `phanthanhloc3107` | `phanthanhloc3107` |

*Nguồn: `git-stats.txt`, `pr-stats.json`. Trường “Dương Châu Phát” và “Khanh Le” là tên hiển thị của hai tài khoản trên GitHub, trùng với `PhatChau2006` và `khanhletoichoi`.*

Về phạm vi thời điểm: kho mã có 118 commit trên `origin/main`; nhánh `viet-sprint-4` đi trước `origin/main` 34 commit chưa hợp nhất tại thời điểm chụp số liệu. Ngoài ra, các PR #37–#39 (đều mang tên “Viet sprint 4”) được hợp nhất vào ngày 18/12/2026, do đó số liệu commit và số liệu PR có thể không cùng một thời điểm. `[CẦN XÁC NHẬN: chạy lại thống kê Git sau khi hợp nhất toàn bộ nhánh và ghi rõ mã commit cuối của origin/main]`

### 4.3.2. Số liệu theo thành viên

**Bảng 4.6.** Commit và Pull Request theo thành viên

| Thành viên | Commit trên `origin/main` | Tỉ lệ | Commit thêm ở nhánh chưa hợp nhất | Tổng commit (mọi nhánh) | PR đã hợp nhất | Trong đó dùng squash |
|---|---:|---:|---:|---:|---:|---:|
| Việt (M1) | 34 | 44,7% | 34 (`viet-sprint-4`) | 68 | 10 | 0 |
| Phong (M2) | 17 (16 + 1) | 22,4% | 0 | 17 | 8 | 0 |
| Châu Phát (M4) | 12 | 15,8% | 0 | 12 | 6 | 0 |
| Khánh Lê (M3) | 8 | 10,5% | 0 | 8 | 9 | 0 |
| Lộc (M5) | 5 | 6,6% | 2 | 7 | 5 | 5 |
| **Tổng** | **76** | **100%** | **36** | **112** | **38** | **5** |

*Nguồn: `git-stats.txt`, `pr-stats.json`. Tỉ lệ tính trên 76 commit của `origin/main` theo từng thành viên.*

Tổng 38 PR đã hợp nhất là các PR từ #2 đến #39; dữ liệu không có PR #1. Số commit theo thành viên cộng lại là 76, thấp hơn 118 commit của `origin/main`; phần chênh lệch 42 commit chưa được giải thích bởi dữ liệu hiện có (giả thuyết hợp lý là thống kê theo tác giả không đếm merge commit, nhưng chưa được kiểm chứng). `[CẦN XÁC NHẬN: lệnh Git đã dùng cho thống kê theo tác giả và nguyên nhân chênh lệch 76 so với 118]`

### 4.3.3. Nhận xét và giới hạn diễn giải

1. **Số commit không đo trực tiếp mức đóng góp.** Cả 5 PR của Lộc dùng squash nên mỗi PR chỉ để lại một commit; số commit 5 của Lộc phản ánh cách hợp nhất, không phản ánh khối lượng công việc. Việc đánh giá đóng góp cần xét thêm nội dung PR, ticket Jira và phần trả lời khi demo.
2. **Hai số liệu của Khánh Lê chưa khớp nhau.** Khánh Lê có 9 PR nhưng chỉ 8 commit trên `origin/main`, trong khi một PR hợp nhất bằng merge commit thường mang ít nhất một commit của tác giả. Điều này gợi ý có danh tính Git chưa được gộp hoặc có PR được hợp nhất theo cách khác. `[CẦN XÁC NHẬN: chạy git shortlog -sne và kiểm tra các PR của Khánh Lê]`
3. **Lộc có 2 commit nằm ngoài nhánh chính.** Tổng commit mọi nhánh của Lộc là 7, nhiều hơn 5 commit trên `origin/main`. `[CẦN XÁC NHẬN: hai commit này thuộc nhánh nào và có cần hợp nhất trước khi nộp không]`
4. **Phần lớn commit chưa hợp nhất thuộc về Việt.** 34 commit của `viet-sprint-4` làm tỉ lệ của Việt trên mọi nhánh lên 60,7% (68/112); tỉ lệ này sẽ giảm khi hợp nhất và thống kê lại.

### 4.3.4. Nhịp hợp nhất Pull Request theo tuần

Bảng 4.7 phân bố 38 PR theo tuần lịch (thứ Hai đến Chủ nhật, giờ UTC) dựa trên thời điểm hợp nhất. Các tuần lịch này gần với các sprint nhưng không trùng khớp chính xác với ranh giới sprint của nhóm.

**Bảng 4.7.** Số PR hợp nhất theo tuần

| Tuần | Khoảng ngày | Số PR | Các PR |
|---|---|---:|---|
| 1 | 16/11–22/11/2026 | 3 | #2, #3, #4 |
| 2 | 23/11–29/11/2026 | 3 | #5, #6, #7 |
| 3 | 30/11–06/12/2026 | 9 | #8–#16 |
| 4 | 07/12–13/12/2026 | 15 | #17–#31 |
| 5 | 14/12–18/12/2026 (đến thứ Sáu) | 8 | #32–#39 |
| **Tổng** | | **38** | #2–#39 |

*Nguồn: `pr-stats.json` (trường `mergedAt`).*

Khối lượng hợp nhất tăng mạnh ở hai tuần giữa kế hoạch (9 và 15 PR), tương ứng với giai đoạn đặt vé hoàn chỉnh và quản trị, bảo mật, vốn là hai sprint nặng nhất theo kế hoạch ban đầu. Tuần 2 chỉ có 3 PR, cả ba cùng được hợp nhất trong khoảng 16 phút của ngày 27/11/2026 (#5–#7 của Lộc), cho thấy công việc trong tuần này được hợp nhất dồn vào một thời điểm thay vì rải đều.

---

## 4.4. Rà soát an toàn Git và artifact trước khi nộp bài

### 4.4.1. Kết quả kiểm tra lịch sử Git

Thống kê Git của nhóm có một mục quét lịch sử theo các mẫu tệp nhạy cảm (`.env`, `dist`, `.pem`, `.key`). Kết quả của mục này để trống, tức là không có tệp nào khớp mẫu.

**Bảng 4.8.** Kết quả quét lịch sử Git theo mẫu tệp

| Đối tượng kiểm tra | Kết quả |
|---|---|
| Tệp `.env` thật bị commit | Không phát hiện |
| Thư mục `dist/` bị commit | Không phát hiện |
| Tệp khóa `.pem` bị commit | Không phát hiện |
| Tệp khóa `.key` bị commit | Không phát hiện |

*Nguồn: mục “SCAN .env / dist / .pem / .key IN HISTORY” trong `git-stats.txt`.*

Kết quả này phù hợp với quy tắc trong `CONTRIBUTING.md` (không bao giờ commit `.env`, bí mật, `node_modules` hay `dist`) và với mục “Bí mật cấu hình, thư viện” của yêu cầu bảo mật. Tệp `.env.example` được commit có chủ đích, vì CI sao chép nó thành `.env`; việc nó không xuất hiện trong kết quả cho thấy mẫu quét đã loại trừ tệp này. `[CẦN XÁC NHẬN: lệnh quét chính xác và phạm vi nhánh được quét]`

### 4.4.2. Giới hạn của phép kiểm tra

Phép kiểm tra trên có những giới hạn cần nêu rõ để tránh kết luận quá mức:

- **Quét theo mẫu tên tệp:** phép quét không phát hiện được bí mật nằm trong nội dung các tệp khác, ví dụ khóa API hoặc mật khẩu dán nhầm vào mã nguồn, tài liệu hay nhật ký, và không phát hiện tệp bí mật bị đổi tên (ví dụ `.env.local` hoặc `secrets.txt`).
- **Giá trị mặc định trong CI:** `ci.yml` chứa các giá trị cục bộ dùng cho kiểm thử như mật khẩu PostgreSQL `change-me` và `X-Api-Key` dạng `local-notification-api-key-change-me`. Đây là giá trị giữ chỗ, không phải bí mật triển khai, nhưng công cụ quét chuyên dụng có thể báo dương tính giả với chúng và cần được đưa vào danh sách bỏ qua.
- **Không thay thế các kiểm tra khác:** mục “Bí mật cấu hình, thư viện” còn yêu cầu tìm chuỗi bí mật trong thư mục `dist` của SPA và rà soát nhật ký. Các kiểm tra đó thuộc báo cáo bảo mật và kiểm thử.

Vì vậy, kết luận phù hợp là *không phát hiện tệp nhạy cảm bị commit theo các mẫu đã quét*, không phải *lịch sử Git hoàn toàn không chứa bí mật*.

### 4.4.3. Đề xuất kiểm tra sâu hơn

Nếu cần mức bảo đảm cao hơn trước khi nộp, nhóm có thể chạy một công cụ quét bí mật chuyên dụng như `gitleaks` trên toàn bộ lịch sử và mọi nhánh:

```bash
gitleaks detect --source . --log-opts="--all" --redact --report-format json --report-path gitleaks-report.json
```

Kết quả (kèm danh sách các dương tính giả đã được loại trừ có giải thích) có thể được đính kèm báo cáo làm minh chứng bổ sung.

---

## 4.5. Bài học kinh nghiệm thực tế từ dự án

### 4.5.1. OpenAPI-first giúp frontend làm song song, không chờ backend

**Bằng chứng.** Biên bản họp ngày 18/11/2026 đặt mục tiêu đầu tiên của tuần là chốt quy tắc giao tiếp giữa backend và frontend (“bên gửi gì, bên nhận gì”) trước khi làm use case và thiết kế cơ sở dữ liệu. Nhờ đó, ở Sprint 1, frontend hoàn thành luồng chọn suất chiếu, chọn ghế, nhập thông tin và hiển thị kết quả bằng dữ liệu mô phỏng (ticket SCRUM-24), gồm các trạng thái đang chờ, thất bại, xung đột và hết hạn. Bản bàn giao frontend ngày 19/11/2026 ghi nhận: 18 test đạt, 4 kịch bản Playwright trên mock đạt kèm kiểm tra bố cục không tràn ở 360, 768 và 1280 px, và JavaScript khởi tạo khoảng 112,41 KB gzip (dưới ngưỡng 250 KB của đề bài). Luồng này chạy được mà không cần bật cơ sở dữ liệu hay backend.

Về trình tự thời gian, PR frontend về danh mục và đặt vé khách vãng lai (#11) được hợp nhất ngày 04/12/2026, trước các PR backend về danh mục và giữ ghế (#15, #16 ngày 05/12) và về đặt vé (#19 ngày 08/12); luồng đặt vé khách hàng hoàn chỉnh (#25) được hợp nhất ngày 11/12. `[CẦN XÁC NHẬN: PR #11 dùng dữ liệu mock hay API thật]`

**Bài học.** Hợp đồng giao tiếp chốt sớm là điều kiện để hai nhánh công việc tiến song song. Hợp đồng đó cuối cùng được chốt thành đặc tả OpenAPI 3.1 phiên bản 1.2.0 (43 path, xem Chương 3) và được CI kiểm tra tính hợp lệ bằng Redocly ở mỗi PR.

**Hạn chế.** Ở Sprint 1, frontend dựa trên một bản *đề xuất* giao tiếp còn chờ Việt và Phong chốt từng endpoint, trường dữ liệu, enum và lỗi, chưa phải đặc tả OpenAPI chính thức. Mặt khác, Redocly chỉ bảo đảm đặc tả hợp lệ; không có kiểm thử hợp đồng tự động đối chiếu đặc tả với mã (xem bài học 4.5.4).

### 4.5.2. Từ bản nháp đặc tả (tháng 11/2026) đến hợp đồng chốt v1.2.0

**Bằng chứng.** Đặc tả không được viết đúng ngay từ đầu mà được tinh chỉnh qua nhiều sprint. Biên bản họp ngày 18/11/2026 mô tả “hệ thống giữ chỗ 5 phút”; các tài liệu use case và user story giai đoạn đầu (`UC01`, `UC02`, `UC05`, `Payment_Use_Cases_and_User_Stories.docx`) chứa các quyết định nháp đã được thay thế khi hợp đồng chốt. Bảng 4.9 đối chiếu một số thay đổi tiêu biểu.

**Bảng 4.9.** Một số thay đổi từ bản nháp sang hợp đồng chốt v1.2.0

| Nội dung | Bản nháp (11/2026) | Hợp đồng chốt v1.2.0 |
|---|---|---|
| Thời gian giữ ghế | 5 phút (biên bản 18/11) và 10 phút theo các tài liệu use case `[CẦN XÁC NHẬN: tài liệu UC nào ghi 10 phút]` | `HOLD_TTL_SECONDS=420` (7 phút); `expiresAt = min(createdAt + 420 giây, startTime)`; không gia hạn |
| Luồng đặt vé và thanh toán | Một bước tạo đơn `[CẦN XÁC NHẬN: trích dẫn từ UC05]` | Tách hai bước: tạo đơn (`bookings`) rồi tạo giao dịch (`payments`); thử lại và đổi phương thức không tạo đơn mới, idempotency độc lập từng bước, chỉ một giao dịch `pending` mỗi đơn (xem mục 3.1.6) |
| Bảng sự kiện webhook | `webhook_events` | `payment_events`, tra cứu theo `event_id` để chống xử lý trùng |
| Trạng thái giao dịch thành công | `COMPLETED` | `succeeded` |
| Hoàn tiền thất bại | `[CẦN XÁC NHẬN: mô tả trong bản nháp]` | Thử lại bằng bản ghi hoàn tiền mới và `Idempotency-Key` mới; chỉ mục `refunds_one_active_per_payment_uq` |

*Nguồn: biên bản họp 18/11/2026; các tài liệu use case giai đoạn đầu; bàn giao Chương 3.*

**Bài học.** Việc thay đổi quyết định là bình thường; điều quan trọng là mỗi thay đổi phải được phản ánh đồng bộ vào đặc tả, mã và tài liệu. Việc tách bước thanh toán ra khỏi bước tạo đơn là ví dụ rõ nhất: nó giải quyết câu hỏi mở UC05-Q03 và đồng thời làm thay đổi tên bảng, tên trạng thái và quy tắc hoàn tiền.

**Hạn chế.** Hợp đồng chốt vẫn còn những điểm chưa hội tụ hoàn toàn. Mã lỗi `INVALID_PROMO` và trường `discountAmount` đã có trong OpenAPI 1.2.0 nhưng câu hỏi mở UC05-Q04 về mã giảm giá vẫn chưa đóng; nếu mã giảm giá không được hiện thực, các mục này cần được loại khỏi đặc tả.

### 4.5.3. Kiểm soát migration cơ sở dữ liệu sớm trên CSDL trắng trong CI

**Bằng chứng.** Job `lint-and-test` chạy `npm run db:setup` (migrate và seed) trên PostgreSQL 17 mới tinh trước khi chạy test của Core API, còn job `compose-smoke` chạy `db:migrate` trên CSDL mới rồi hủy toàn bộ dữ liệu bằng `docker compose down -v` ở cuối. Cách làm này đặc biệt hữu ích vì hai thành viên cùng thêm migration trong cùng giai đoạn: PR xác thực của Khánh Lê (#10, hợp nhất 04/12/2026) và PR migration của Phong (#15, hợp nhất 05/12/2026). Theo ghi nhận của nhóm, hai tệp migration liên quan đến Auth đã xung đột nhau. `[CẦN XÁC NHẬN: tên hai tệp migration, PR hay commit xử lý và cách giải quyết]`

**Bài học.** Chạy migration từ CSDL trắng ở mỗi PR là cách rẻ nhất để phát hiện xung đột thứ tự migration và phụ thuộc ngầm vào dữ liệu có sẵn trên máy một người. Với dự án có nhiều người cùng sửa lược đồ, việc này nên có từ Sprint 1 thay vì khi tích hợp.

### 4.5.4. Độ lệch giữa tài liệu và mã nguồn khi chạy nhiều sprint

**Bằng chứng.** Càng nhiều sprint, tài liệu càng dễ lạc hậu so với mã. Các biểu hiện cụ thể trong dự án:

- Đợt đồng bộ đặc tả OpenAPI ngày 17/12/2026 phải bổ sung các path đã có trong mã như `/genres`, `/screens/{screenId}/seats`, `GET /bookings` và `GET /share/movies/{movieId}`, cùng tham số `includeInactive`; nghĩa là đặc tả đã chậm hơn mã trong nhiều ngày.
- Một số tài liệu mô tả dịch vụ thanh toán là lưu trữ trong bộ nhớ, trong khi mã đã dùng PostgreSQL qua Knex; thực tế chỉ bộ hẹn giờ giao dịch giả lập còn nằm trong bộ nhớ tiến trình. `[CẦN XÁC NHẬN: tài liệu cụ thể còn mô tả cũ]`
- Báo cáo bảo mật và kiểm thử được viết khi trang SSR chia sẻ chưa hoàn thành, nên trạng thái SSR trong báo cáo đó cần cập nhật (xem chú thích ở mục 4.2.3). Việc cập nhật tệp này thuộc phần của Khánh Lê.
- Khi soạn Chương 3, nhóm phát hiện những điểm chưa khớp giữa tài liệu và mã cần kiểm tra lại: mốc 30 phút của `X-Booking-Token`; giới hạn tốc độ của `PUT /holds/{id}` (tài liệu ghi có, nhưng tầng route chỉ áp cho `POST`); tiền tố mount của `/me/bookings`; và việc `POST /showtimes`, `POST /screens` thiếu `scopeToCinema` ở tầng route (cần Khánh Lê kiểm tra).
- Chính quy ước làm việc cũng lệch với thực hành: quy ước là *Squash and merge* nhưng đa số PR dùng merge commit; nhánh được định hướng sống 1–3 ngày nhưng nhánh sprint tồn tại cả sprint (xem Bảng 4.2).

**Bài học.** Đồng bộ tài liệu cần là một bước có chủ đích trong mỗi sprint chứ không để dồn về cuối. Hai việc đồng bộ chưa hoàn tất vào thời điểm viết chương này (Phong cập nhật `database-design-and-performance.md`, Khánh Lê cập nhật `security-and-testing.md`) là minh chứng cho rủi ro đó.

**Hướng cải thiện.** Bổ sung kiểm thử hợp đồng tự động (đối chiếu các route trong mã với đặc tả OpenAPI), thêm mục “đã đồng bộ OpenAPI và tài liệu” vào Definition of Done của từng sprint, và thêm bước `commitlint` vào CI để quy ước commit được cưỡng chế bằng công cụ.

### 4.5.5. Xử lý đặc thù của dịch vụ đám mây gói miễn phí và tách kiểm thử mock với E2E thật

**Bằng chứng về môi trường đám mây.** Việc triển khai SPA lên Vercel và dịch vụ lên gói miễn phí của Render đòi hỏi một số xử lý riêng:

- **Proxy cùng nguồn gốc (same-origin) qua Vercel rewrite:** Vercel chỉ chuyển tiếp `/api`, `/auth`, `/me`, `/share` và `/docs` đến backend. Cách này cần thiết vì cookie làm mới phiên `cinema_refresh` được đặt `SameSite=Strict`, `Path=/auth` nên chỉ được gửi lại trong ngữ cảnh cùng nguồn gốc; nếu SPA gọi thẳng sang miền khác, phiên đăng nhập sẽ không được duy trì.
- **Giới hạn thời gian chờ upstream (`UPSTREAM_TIMEOUT_MS`):** cấu hình thời gian chờ cho lời gọi giữa các dịch vụ để một dịch vụ khởi động chậm hoặc đang ngủ không làm treo yêu cầu. `[CẦN XÁC NHẬN: giá trị và vị trí cấu hình của UPSTREAM_TIMEOUT_MS]`
- **Gửi lại email theo bản ghi `email_deliveries`:** thư vé mã QR được gửi lại khi thất bại thay vì mất vé (PR #22 của Khánh Lê, “send QR tickets after payment and retry delivery”). `[CẦN XÁC NHẬN: bảng và cơ chế thử lại cụ thể]`
- **Rủi ro còn lại của dịch vụ thanh toán:** giao dịch giả lập được hẹn giờ trong bộ nhớ tiến trình, nên giao dịch `pending` sẽ không tự được chốt nếu dịch vụ Payment khởi động lại, tình huống có thể xảy ra khi máy chủ gói miễn phí tự ngủ hoặc khởi động lại.

**Bằng chứng về phân tầng kiểm thử.** Ở Sprint 1, kiểm thử Playwright chạy trên dữ liệu mock cục bộ (4 kịch bản). Ở giai đoạn sau, CI có job `playwright-e2e` chạy `e2e/compose-e2e.spec.js` trên Docker Compose thật và job `compose-smoke` kiểm tra thư vé có mã QR trong Mailpit. Số test của gói Web tăng từ 18 lên 84.

**Bài học.** Kiểm thử trên mock cho phản hồi nhanh và cho phép frontend tiến độc lập, nhưng chỉ kiểm thử trên hệ thống chạy thật (Docker Compose) mới phát hiện được lỗi tích hợp như cấu hình origin, cookie, giao tiếp giữa dịch vụ và gửi thư. Hai tầng kiểm thử bổ sung cho nhau và không thay thế nhau. Với dịch vụ đám mây gói miễn phí, thiết kế cần giả định rằng dịch vụ có thể chậm hoặc khởi động lại, và cần có timeout, cơ chế thử lại và phục hồi trạng thái để hệ thống vẫn nhất quán.

---

## Tiểu kết

Chương này đã trình bày quy trình làm việc của nhóm theo bốn khía cạnh: chiến lược Git và quy trình Pull Request (kèm đối chiếu trung thực giữa quy ước và thực tế), đường ống CI với bốn job kiểm chứng từ lint, kiểm thử đơn vị, đặc tả OpenAPI đến Docker Compose và E2E, thống kê đóng góp theo thành viên với phạm vi và giới hạn diễn giải được nêu rõ, và rà soát an toàn của kho mã nguồn. Năm bài học ở mục 4.5 cho thấy các yếu tố quyết định chất lượng của quy trình là hợp đồng giao tiếp chốt sớm, quản lý thay đổi đặc tả có chủ đích, kiểm soát migration trên CSDL trắng, đồng bộ tài liệu với mã và thiết kế chịu lỗi cho môi trường đám mây. Những điểm nhóm chưa đạt (cưỡng chế quy ước bằng công cụ, kiểm thử hợp đồng tự động, đồng bộ tài liệu liên tục) được ghi nhận như hướng cải thiện cho các dự án sau.
