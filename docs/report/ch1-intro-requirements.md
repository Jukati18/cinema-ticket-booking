# Chương 1. Giới thiệu và Phân tích yêu cầu

Chương này trình bày bối cảnh, mục tiêu và phạm vi của đồ án *Cinema Ticket Booking System*, các tác nhân cùng ma trận phân quyền, và tập hợp use case (UC) và user story (US) của toàn hệ thống. Nguồn tư liệu gồm đề bài đồ án, các tài liệu đặc tả UC/US do từng thành viên soạn (SCRUM-19, SCRUM-22, SCRUM-25 và các đặc tả mô-đun đặt vé, thanh toán), biên bản họp ngày 18/11/2026, tài liệu quy ước API (`api-conventions.md`, `booking-state-machine.md`) và đặc tả OpenAPI phiên bản triển khai v1.2.0.

**Quy ước trình bày.**

- Mã UC01–UC23 và US01–US31 được giữ nguyên như trong tài liệu nguồn.
- "Bản nháp" là các đặc tả soạn trong tháng 11/2026. "Triển khai v1.2.0" là hành vi của hệ thống thực tế theo OpenAPI v1.2.0.
- Khi hai nguồn khác nhau, chương này lấy **triển khai v1.2.0** làm chuẩn và ghi rõ điểm lệch tại mục 1.3.9.
- Số tiền là số nguyên VND; thời điểm trao đổi giữa các dịch vụ theo ISO 8601 (UTC), hiển thị theo múi giờ `Asia/Ho_Chi_Minh`.

---

## 1.1. Bối cảnh, mục tiêu và phạm vi hệ thống

### 1.1.1. Bối cảnh và bài toán

Một chuỗi rạp chiếu phim tại Việt Nam cần một nền tảng đặt vé trực tuyến cho phép khách hàng tìm phim, chọn suất chiếu, chọn ghế trên sơ đồ phòng chiếu, thanh toán và nhận vé điện tử mà không phải đến quầy. Bài toán đặt ra bốn thách thức nghiệp vụ chính:

1. **Tranh chấp ghế đồng thời.** Nhiều người có thể chọn cùng một ghế. Hệ thống phải giữ ghế tạm thời, nguyên tử (hoặc giữ toàn bộ, hoặc không giữ ghế nào) và tự nhả ghế khi hết hạn.
2. **Thanh toán bất đồng bộ.** Kết quả thanh toán đến từ một dịch vụ độc lập qua webhook. Hệ thống phải chống giả mạo, chống phát lại và xử lý trường hợp kết quả đến muộn.
3. **Hủy vé và hoàn tiền.** Việc hủy phải theo chính sách, hoàn tiền không được trùng lặp.
4. **Phân quyền theo cụm rạp.** Nhân viên và quản lý chỉ thao tác trên cụm rạp của mình, còn khách vãng lai vẫn phải đặt vé và tra cứu vé được mà không cần tài khoản.

### 1.1.2. Mục tiêu

- **Về nghiệp vụ:** hoàn thành các luồng thiết lập hệ thống, đăng ký tài khoản, đặt vé (khách hàng và khách vãng lai) và vận hành suất chiếu. Xem thêm UC01–UC23 ở mục 1.3.
- **Về kỹ thuật:** xây dựng SPA bằng React kết hợp ba dịch vụ Express theo kiến trúc hướng dịch vụ (SOA), giao tiếp bằng RESTful API có đặc tả OpenAPI. Xác thực dùng JWT và refresh token xoay vòng. Lời gọi giữa các dịch vụ được bảo mật bằng token dịch vụ Ed25519, API key và webhook ký HMAC.
- **Về chất lượng:** kiểm thử tự động (đơn vị, tích hợp, component, end-to-end, bảo mật) với độ bao phủ của `services/api` tối thiểu 60%. Hệ thống đóng gói bằng Docker, chạy được bằng `docker compose up` và triển khai trên cloud với URL công khai.

### 1.1.3. Phạm vi

| Nhóm | Nội dung |
|---|---|
| **Trong phạm vi (bắt buộc)** | Tìm kiếm phim và suất chiếu (autocomplete, lọc theo rạp, ngày, định dạng, khung giờ). Sơ đồ ghế (thường, VIP, đôi) và giữ ghế. Combo bắp nước. Đặt vé có tài khoản và không cần tài khoản (guest checkout). Thanh toán qua dịch vụ giả lập. Vé điện tử QR gửi qua email. Tra cứu và hủy vé theo chính sách. Đăng ký, đăng nhập, phân quyền. Quản trị rạp, phòng, phim, suất chiếu, bảng giá, người dùng. Soát vé. Báo cáo doanh thu, số vé, tỉ lệ lấp đầy. |
| **Mở rộng (điểm cộng)** | Cập nhật ghế thời gian thực bằng WebSocket, cổng thanh toán thật, trợ lý ảo dùng LLM, đăng nhập Google, đo tải bằng autocannon. |
| **Ràng buộc** | Giao diện chính là SPA render phía client, SSR chỉ dùng cho trang chia sẻ. Mỗi dịch vụ chỉ đọc và ghi CSDL của chính nó. Thanh toán chỉ là giả lập (`mock_card`, `mock_wallet`). Giao diện tiếng Việt, mã nguồn và API đặt tên tiếng Anh. |
| **Quy mô** | Nhóm 5 sinh viên, tổng thời lượng 160 giờ, chia thành 5 sprint (Sprint 5 là tuần đệm; nếu chỉ có 4 tuần thì gộp vào cuối Sprint 4). |

### 1.1.4. Kiến trúc tổng quan

Hệ thống gồm **một SPA React** và **ba dịch vụ Express** giao tiếp qua REST/JSON:

| Thành phần | Trách nhiệm chính |
|---|---|
| **SPA (React 19, Vite)** | Giao diện khách hàng và giao diện quản trị/soát vé. Chỉ gọi REST API, không truy cập CSDL trực tiếp và không gọi trực tiếp dịch vụ thanh toán hay thông báo. |
| **Core API** (`services/api`) | Xác thực và phân quyền; danh mục phim, rạp, phòng, suất chiếu, giá, combo; sơ đồ ghế, giữ ghế, đặt vé, hủy vé; xử lý webhook thanh toán; báo cáo, soát vé. Dữ liệu nằm trong CSDL `cinema_core`. |
| **Payment Service** | Tạo giao dịch thanh toán và hoàn tiền giả lập, gửi kết quả về Core bằng webhook ký HMAC. Có CSDL riêng (`payments`, `refunds`). |
| **Notification Service** | Gửi email (xác thực, vé điện tử kèm QR, thông báo hết hạn/hủy/hoàn tiền) qua Nodemailer; môi trường phát triển dùng Mailpit. Core ghi tác vụ vào `email_deliveries` và một worker gọi Notification sau khi giao dịch cơ sở dữ liệu đã commit. |

Các nguyên tắc kiến trúc áp dụng xuyên suốt:

- **Mỗi dịch vụ có CSDL riêng.** Dữ liệu giữa các dịch vụ chỉ đi qua API có xác thực.
- **Bảo mật server-to-server.** Core gọi Payment bằng token dịch vụ Ed25519 (`aud=payment-service`, `scope=payments:write`, hạn tối đa 60 giây). `X-Api-Key` chỉ là phương án dự phòng cho môi trường phát triển. Payment gọi Core bằng webhook ký HMAC-SHA256 kèm dấu thời gian.
- **Hợp đồng API thống nhất.** Phong bì `data`/`meta`/`error`, định dạng tiền và thời gian, `Idempotency-Key`, mã lỗi chuẩn hóa. Phân tích chi tiết kiến trúc SOA và so sánh CSR/SSR nằm ở chương kiến trúc.

### 1.1.5. Phân công thành viên

| Mã | Thành viên | Vai trò | Phạm vi trách nhiệm chính |
|---|---|---|---|
| **M1** | Việt | Team Lead / DevOps + Payment | Quy trình Git, review Pull Request, Docker Compose, CI/CD, triển khai cloud. Dịch vụ thanh toán giả lập, webhook HMAC, API key và token dịch vụ Ed25519. OpenAPI/Swagger, SSR trang chia sẻ, báo cáo kiến trúc. |
| **M2** | Phong | Backend Core | ERD, migration, seed. API phim, rạp, phòng, ghế, suất chiếu, bảng giá, combo. Giữ ghế, đặt vé, hủy vé, tra cứu bằng mã. Trạng thái suất chiếu, tối ưu truy vấn. |
| **M3** | Khánh Lê | Backend Auth + Notification + Report | Đăng ký, xác thực email, đăng nhập, JWT, refresh token. Phân quyền (`authorize`, `scopeToCinema`, chống IDOR). Dịch vụ thông báo (email, QR). Hồ sơ, lịch sử đặt vé. Thống kê, soát vé. Kiểm thử bảo mật. |
| **M4** | Dương Châu Phát | Frontend – Khách hàng | Trang chủ, phim, lịch chiếu, tìm kiếm autocomplete. SeatMap, luồng đặt vé (Context + `useReducer`), combo, thanh toán, guest checkout, tra cứu và hủy vé. Responsive, Lighthouse. |
| **M5** | Phan Thành Lộc | Frontend – Admin/Staff + QA | Layout và CRUD quản trị, dashboard thống kê (Recharts), giao diện soát vé. Kiểm thử Vitest, React Testing Library, Playwright. Báo cáo kiểm thử, video demo. |

---

## 1.2. Các tác nhân (Actors) và ma trận phân quyền

### 1.2.1. Các tác nhân

| Tác nhân | Mô tả | Phạm vi |
|---|---|---|
| **Guest** (khách vãng lai) | Người dùng chưa đăng nhập. Xem phim, lịch chiếu; đặt vé không cần tài khoản; tra cứu và hủy vé bằng mã đặt chỗ. | Toàn hệ thống (khu vực công khai) |
| **Customer** (khách hàng) | Người dùng đã đăng ký và xác thực email. Có các quyền của Guest, thêm hồ sơ, lịch sử đặt vé và thông tin đặt vé điền sẵn. | Dữ liệu của chính mình |
| **Staff** (nhân viên rạp) | Nhân viên được gán cho **một cụm rạp** (`cinema_id`). Soát vé và xem danh sách khán giả các suất của cụm rạp mình. | Cụm rạp được gán |
| **Manager** (quản lý rạp) | Quản lý một cụm rạp. Kế thừa quyền Staff, quản lý suất chiếu, xem đặt chỗ và báo cáo của cụm rạp mình. | Cụm rạp được gán |
| **Admin** (quản trị viên) | Toàn quyền: cụm rạp, phòng chiếu, phim, bảng giá, suất chiếu, đặt chỗ, người dùng, báo cáo. | Toàn hệ thống |

Ngoài ra còn hai tác nhân hệ thống: **Payment Service** (tác nhân chính của UC23, tác nhân hỗ trợ của UC05 và UC08) và **Notification Service** (tác nhân hỗ trợ của UC06).

### 1.2.2. Ma trận phân quyền

Ký hiệu: ✔ = được phép; ✔\* = được phép trong phạm vi cụm rạp được gán (`cinema_id`); ✖ = không áp dụng; – = đặc tả không gán chức năng này cho vai trò đó.

| Chức năng (UC) | Guest | Customer | Staff | Manager | Admin |
|---|:---:|:---:|:---:|:---:|:---:|
| Tìm phim, xem chi tiết phim, lịch chiếu, sơ đồ ghế (UC01, UC02) | ✔ | ✔ | ✔ | ✔ | ✔ |
| Giữ ghế, chọn combo, tạo đơn, thanh toán (UC03, UC04, UC05) | ✔ (qua `X-Booking-Token`) | ✔ | – | – | – |
| Tra cứu vé và hủy vé bằng mã đặt chỗ (UC07, UC08) | ✔ | ✔ | – | – | – |
| Đăng ký và xác thực email (UC09) | ✔ | ✖ | ✖ | ✖ | ✖ |
| Đăng nhập, làm mới phiên, đăng xuất (UC10) | ✖ | ✔ | ✔ | ✔ | ✔ |
| Đổi hoặc đặt lại mật khẩu; hồ sơ và lịch sử đặt vé (UC11, UC12) | ✖ | ✔ | – | – | – |
| Soát vé (UC18) | ✖ | ✖ | ✔\* | ✔\* | – |
| Xem danh sách khán giả của suất chiếu (UC19) | ✖ | ✖ | ✔\* | ✔\* | – |
| Quản lý suất chiếu và chuyển trạng thái (UC16, UC17) | ✖ | ✖ | ✖ | ✔\* | ✔ |
| Xem đặt chỗ và báo cáo doanh thu, số vé, lấp đầy (UC21) | ✖ | ✖ | ✖ | ✔\* | ✔ (toàn hệ thống) |
| Quản lý phim và thể loại (UC14) | ✖ | ✖ | ✖ | ✖ | ✔ |
| Quản lý rạp, phòng chiếu, sơ đồ ghế (UC13) | ✖ | ✖ | ✖ | ✖ | ✔ |
| Quản lý bảng giá và combo (UC15) | ✖ | ✖ | ✖ | ✖ | ✔ |
| Quản lý người dùng và vai trò (UC20) | ✖ | ✖ | ✖ | ✖ | ✔ |

### 1.2.3. Nguyên tắc kiểm tra phân quyền

1. **Kiểm tra ở server, không chỉ ẩn nút trên giao diện.** Mọi endpoint cần bảo vệ đều đi qua middleware `authorize` (kiểm tra vai trò) và `scopeToCinema` (giới hạn theo `cinema_id` của người dùng). Việc này được kiểm tra trên cả tài nguyên hiện có lẫn tài nguyên đích. Ví dụ: Manager của rạp A không sửa được suất chiếu của rạp B, kể cả khi biết ID.
2. **Phạm vi `cinema_id` của Staff và Manager.** Mỗi tài khoản Staff hoặc Manager được gán cho một cụm rạp. Mọi truy vấn danh sách khán giả, soát vé, suất chiếu, đặt chỗ và báo cáo bị ràng buộc theo cụm rạp đó. Admin không bị giới hạn phạm vi này.
3. **Chống IDOR.** Khi tài nguyên không tồn tại, không đủ điều kiện tra cứu công khai, hoặc thuộc người khác, server trả cùng một phản hồi `404 NOT_FOUND`, nên không thể phân biệt các trường hợp này. `403 FORBIDDEN` chỉ dùng khi đã đăng nhập nhưng không đủ quyền chức năng.
4. **Guest và `X-Booking-Token`.**
   - Khi Guest giữ ghế (`POST /showtimes/{id}/holds`), server trả `bookingToken` là chuỗi ngẫu nhiên không thể đoán. Server chỉ lưu bản băm (`seat_holds.hold_token_hash`); SPA giữ `holdId` và token trong `sessionStorage` của tab.
   - Token được gửi trong header `X-Booking-Token` để chứng minh quyền sở hữu hold và đơn đặt vé sinh ra từ hold đó. Customer dùng `Authorization: Bearer` thay cho token này.
   - Khi đơn đạt trạng thái cuối (`confirmed`, `cancelled`, `expired`), token không còn thực hiện được thao tác ghi. Token chỉ còn đọc được `GET /bookings/{bookingId}` trong cửa sổ tối đa 30 phút kể từ lúc tạo hold, để lượt polling cuối nhận đủ kết quả và mã QR.
   - Token thiếu hoặc không khớp trả `404 NOT_FOUND`.
   - Tra cứu và hủy vé về sau của Guest yêu cầu cả `bookingCode` và `email`.
5. **Xác thực người dùng đã đăng nhập.** Access token JWT có hạn 15 phút và chỉ giữ trong bộ nhớ. Refresh token nằm trong cookie `HttpOnly`, `SameSite=Strict`, được xoay vòng, và việc dùng lại bị phát hiện để thu hồi cả họ token. API đăng ký chỉ nhận `fullName`, `email`, `password`, client không thể tự gán vai trò.

---

## 1.3. Tổng hợp use case chính và user story toàn hệ thống

### 1.3.1. Bảng tổng hợp theo mô-đun

Cột "Mức" cho biết mức đặc tả trong tài liệu nguồn: **CT** = chi tiết (luồng chính, nhánh, tiêu chí chấp nhận), **TT** = tóm tắt (đăng ký UC và dữ liệu liên quan). Cột "Phụ trách" nêu người soạn đặc tả và phụ trách backend của UC.

**Mô-đun A. Catalog và Khách hàng**

| UC | Tên use case | Actor chính | Mức | US liên quan | Phụ trách |
|---|---|---|:---:|---|---|
| UC01 | Tìm phim và suất chiếu | Guest, Customer | CT | US01 (gợi ý tìm phim), US02 (lọc suất chiếu) | Châu Phát |
| UC02 | Xem chi tiết phim và lịch chiếu | Guest, Customer | CT | US03 (xem chi tiết phim) | Châu Phát |

**Mô-đun B. Ghế, Đặt vé, Combo, Suất chiếu**

| UC | Tên use case | Actor chính | Mức | US liên quan | Phụ trách |
|---|---|---|:---:|---|---|
| UC03 | Chọn và giữ ghế | Guest, Customer | CT | US04, US05, US06 | Phong |
| UC04 | Chọn combo bắp nước | Guest, Customer | CT | US08 | Phong |
| UC07 | Tra cứu vé bằng mã đặt chỗ | Guest, Customer | CT | US10 | Phong |
| UC22 | Nhả ghế hết hạn giữ | Hệ thống | CT | US07 | Phong |
| UC13 | Quản lý rạp, phòng chiếu, sơ đồ ghế | Admin | TT | US21 | Phong |
| UC15 | Quản lý bảng giá và combo | Admin | TT | US23 | Phong |
| UC16 | Quản lý suất chiếu (không trùng phòng) | Manager, Admin | TT | US24, US25 | Phong |

**Mô-đun C. Thanh toán, Hoàn tiền, Webhook**

| UC | Tên use case | Actor chính | Mức | US liên quan | Phụ trách |
|---|---|---|:---:|---|---|
| UC05 | Nhập thông tin và thanh toán (phần giao diện và phần thanh toán) | Guest, Customer | CT | US09, US12, US13 | Châu Phát (giao diện), Việt (thanh toán), Phong (đặt chỗ, giữ ghế) |
| UC08 | Hủy vé theo chính sách (phần hoàn tiền) | Guest, Customer | CT (phần hoàn tiền) | US11, US15\* | Phong (điều kiện hủy, số tiền hoàn), Việt (hoàn tiền) |
| UC23 | Xử lý webhook kết quả thanh toán | Payment Service | CT | US15 | Việt |

\* UC08 được liệt kê ở mức TT trong đặc tả mô-đun đặt vé của Phong; phần hoàn tiền do Việt đặc tả chi tiết. US11 (hủy vé) thuộc Phong. US15 gắn với UC23, còn việc hoàn tiền tự động khi webhook đến muộn nối UC23 với UC08.

**Mô-đun D. Xác thực, Email, Check-in, Báo cáo**

| UC | Tên use case | Actor chính | Mức | US liên quan | Phụ trách |
|---|---|---|:---:|---|---|
| UC06 | Nhận vé điện tử (QR) qua email | Guest, Customer | CT | US14 | Khánh Lê |
| UC09 | Đăng ký tài khoản và xác thực email | Guest | CT | US16 | Khánh Lê |
| UC10 | Đăng nhập, đăng xuất, làm mới phiên | Customer, Staff, Manager, Admin | CT | US17 | Khánh Lê |
| UC11 | Đặt lại và đổi mật khẩu | Customer | TT | US18 | Khánh Lê |
| UC12 | Quản lý hồ sơ và xem lịch sử đặt vé | Customer | TT | US19 | Khánh Lê |
| UC18 | Soát vé | Staff | TT | US27, US28 | Khánh Lê (API), Lộc (giao diện) |
| UC19 | Xem danh sách khán giả của suất chiếu | Staff, Manager | TT | US29 | Khánh Lê (API), Lộc (giao diện) |
| UC20 | Quản lý người dùng và vai trò | Admin | TT | US20 | Khánh Lê |
| UC21 | Xem báo cáo doanh thu, số vé, tỉ lệ lấp đầy | Manager, Admin | TT | US30, US31 | Khánh Lê (API), Lộc (dashboard) |

**Mô-đun E. Quản trị và Vận hành**

| UC | Tên use case | Actor chính | Mức | US liên quan | Phụ trách |
|---|---|---|:---:|---|---|
| UC14 | Quản lý phim và thể loại | Admin | CT | US22 | Lộc |
| UC17 | Chuyển trạng thái suất chiếu | Manager | CT | US26 | Lộc (đặc tả, giao diện), Phong (API) |

UC13, UC15, UC16 (mô-đun B) cũng có giao diện quản trị do Lộc đảm nhiệm; dữ liệu màn hình của chúng được Lộc tổng hợp trong đặc tả SCRUM-25.

**Đối chiếu độ phủ.** Toàn hệ thống có 23 use case (UC01–UC23) và 31 user story (US01–US31). Các US phân bổ như sau:

- US01–US03: mô-đun A.
- US04–US11: mô-đun B và C (US09 trải dài UC03, UC04, UC05, UC06; US25 là câu chuyện xuyên suốt về phạm vi cụm rạp của Manager).
- US12, US13, US15: Việt, mô-đun C.
- US14, US16–US20, US27–US31: Khánh Lê, mô-đun D.
- US21, US23, US24: Phong, mô-đun B.
- US22, US26: Lộc, mô-đun E.

Mỗi UC đều có ít nhất một US; mỗi US đều quy về ít nhất một UC.

Các mục 1.3.2 đến 1.3.6 trình bày chi tiết UC01, UC02, UC05, UC08 (phần hoàn tiền) và UC23. Mỗi mục nêu luồng chính (tóm lược), các nhánh theo đúng mã trong đặc tả, các tiêu chí chấp nhận Given–When–Then và quy tắc nghiệp vụ. Phần **Đối chiếu v1.2.0** của mỗi mục ghi nhận điều chỉnh đã áp dụng trong triển khai.

---

### 1.3.2. UC01 — Tìm phim và suất chiếu

| Trường | Nội dung |
|---|---|
| Mục tiêu | Tìm phim hoặc suất chiếu đáp ứng nhu cầu của người dùng |
| Actor chính | Guest, Customer |
| Kích hoạt | Người dùng mở danh sách phim/suất chiếu, nhập từ khóa hoặc đổi bộ lọc |
| Tiền điều kiện | Truy cập được khu vực công khai; không bắt buộc đăng nhập |
| Hậu điều kiện thành công | Hiển thị kết quả phù hợp hoặc chuyển tới phim/suất đã chọn; URL phản ánh điều kiện tìm kiếm |
| Hậu điều kiện thất bại | Không tạo đặt chỗ, không giữ ghế, không đổi dữ liệu nghiệp vụ; người dùng sửa điều kiện hoặc thử lại |

**Luồng chính.**

| Bước | Tác nhân | Hành động |
|:---:|---|---|
| 1 | Người dùng | Mở danh sách phim hoặc trang lịch chiếu |
| 2 | Hệ thống | Hiển thị kết quả ban đầu và các bộ lọc |
| 3 | Người dùng | Nhập từ khóa tên phim |
| 4 | Hệ thống | Hiển thị gợi ý tên và poster phù hợp với từ khóa hiện tại |
| 5 | Người dùng | Chọn rạp, ngày, định dạng và/hoặc khung giờ |
| 6 | Hệ thống | Kiểm chứng điều kiện tìm kiếm |
| 7 | Hệ thống | Lưu điều kiện vào URL; đưa kết quả về trang 1 khi điều kiện thay đổi |
| 8 | Hệ thống | Hiển thị kết quả và phân trang, kèm tên rạp rõ ràng và giờ theo múi giờ Việt Nam |
| 9 | Người dùng | Chọn một phim để xem chi tiết hoặc một suất đang mở bán |
| 10 | Hệ thống | Mở UC02 cho đúng phim, hoặc chuyển đúng `showtimeId` sang UC03 |

**Nhánh thay thế và ngoại lệ.**

| Mã nhánh | Loại | Rẽ từ bước | Điều kiện | Xử lý và kết quả |
|---|---|:---:|---|---|
| 3.1 Từ khóa rỗng | Thay thế | 4 | Từ khóa rỗng | Hiển thị kết quả theo các bộ lọc còn lại, không báo lỗi nhập liệu. Tiếp tục bước 5 |
| 3.2 Không có kết quả | Thay thế | 8 | Không phim/suất nào khớp | Hiển thị thông báo và thao tác xóa/đổi bộ lọc; không hiển thị suất của điều kiện cũ như kết quả mới. Chờ đổi điều kiện rồi quay lại bước 5 |
| 3.3 Đổi từ khóa nhanh | Thay thế | 4 | Từ khóa đổi trước khi phản hồi trước hoàn tất | Trì hoãn (debounce) yêu cầu gợi ý; hủy hoặc bỏ qua phản hồi cũ để không ghi đè kết quả của từ khóa mới. Tiếp tục bước 3 với từ khóa mới nhất |
| 3.4 Tham số URL sai | Ngoại lệ | 6 | Tham số URL không hợp lệ | Chuẩn hóa hoặc báo lỗi theo quy tắc API; không gửi giá trị sai lên backend. Chờ điều kiện đúng rồi lặp lại bước 6 |
| 3.5 Lỗi mạng/dịch vụ | Ngoại lệ | 8 | Yêu cầu dữ liệu thất bại | Hiển thị lỗi, cho thử lại, giữ nguyên điều kiện hợp lệ. Chờ thử lại bước 8 |
| 3.6 Thao tác bàn phím | Thay thế | 4 | Người dùng dùng bàn phím với danh sách gợi ý | Lên/Xuống chọn gợi ý, Enter mở kết quả, Escape đóng gợi ý; focus luôn nhìn thấy được. Tiếp tục bước 9 hoặc đóng gợi ý |

**Tiêu chí chấp nhận.**

| Mã | Given | When | Then |
|---|---|---|---|
| UC01-AC01 Kết hợp bộ lọc | Có phim/suất khớp với rạp, ngày, định dạng và khung giờ đã chọn | Người dùng tìm kiếm | Chỉ hiển thị kết quả thỏa mọi điều kiện, kèm tên rạp và giờ Việt Nam rõ ràng |
| UC01-AC02 Chọn gợi ý | Danh sách gợi ý có phim khớp | Người dùng chọn gợi ý bằng chuột hoặc bàn phím | UC02 mở cho đúng phim đó |
| UC01-AC03 Không có kết quả | Không có suất nào khớp điều kiện | Người dùng tìm kiếm | Có thông báo không có kết quả và thao tác đổi/xóa bộ lọc; không phát sinh giữ ghế hay đặt chỗ |
| UC01-AC04 Bỏ qua phản hồi cũ | Từ khóa mới đã thay từ khóa cũ | Phản hồi của từ khóa cũ đến muộn | Kết quả hiển thị vẫn ứng với từ khóa hiện tại |
| UC01-AC05 Khôi phục điều kiện | URL chứa bộ lọc hợp lệ | Người dùng tải lại trang | Bộ lọc hợp lệ được khôi phục; đổi bộ lọc đưa kết quả về trang 1 |

**Quy tắc nghiệp vụ.** UC01-BR01: tìm kiếm không cần đăng nhập; không chọn rạp nghĩa là *Tất cả rạp*. UC01-BR02: các bộ lọc áp dụng đồng thời; ngày và giờ theo `Asia/Ho_Chi_Minh`. UC01-BR03: chỉ suất `on_sale` mới được sang bước chọn ghế; tìm kiếm không tạo hold.

**Đối chiếu v1.2.0.** Các câu hỏi mở UC01-Q01 và UC01-Q02 đã được chốt như sau:

- Gợi ý dùng `GET /movies?q=<chuỗi>&pageSize=10`, với `q` tối thiểu 2 ký tự và debounce 300 ms phía giao diện.
- `GET /showtimes` nhận `movieId`, `cinemaId`, `date` (`YYYY-MM-DD`), `format` (`2D`, `3D`, `IMAX`, phân tách bằng dấu phẩy), `timeSlot` (`morning` < 12:00, `afternoon` 12:00–16:59, `evening` 17:00–21:59, `night` ≥ 22:00) và `status` (công khai mặc định `on_sale`).
- Phân trang mặc định `pageSize=20`, tối đa 100 (vượt quá trả `400 VALIDATION_ERROR`); sắp xếp theo `startTime` hoặc `priceFromAmount`.
- Giao diện loại bỏ tham số URL không hợp lệ trước khi gọi API (nhánh 3.4).
- API v1.2.0 **không có `showtimes.language`** và không có trường "định dạng được hỗ trợ" riêng trên rạp. Định dạng lấy từ thuộc tính `format` của từng suất.

---

### 1.3.3. UC02 — Xem chi tiết phim và lịch chiếu

| Trường | Nội dung |
|---|---|
| Mục tiêu | Hiểu thông tin phim, xem lịch chiếu và chọn suất phù hợp |
| Actor chính | Guest, Customer |
| Kích hoạt | Người dùng chọn poster/tên phim hoặc mở trang chi tiết |
| Tiền điều kiện | Có `movieId` từ danh sách hoặc đường dẫn trực tiếp; không bắt buộc đăng nhập |
| Hậu điều kiện thành công | Hiển thị đúng thông tin phim; nếu chọn suất thì UC03 nhận đúng `showtimeId`. Xem phim hoặc chọn suất chưa phải là giữ ghế thành công |
| Hậu điều kiện thất bại | Không tạo booking hay thanh toán; hold trước đó chỉ thay đổi sau thao tác được xác nhận và phản hồi hợp lệ của backend |

**Luồng chính.**

| Bước | Tác nhân | Hành động |
|:---:|---|---|
| 1 | Người dùng | Mở chi tiết phim bằng định danh từ danh sách hoặc URL trực tiếp |
| 2 | Hệ thống | Tải chi tiết phim và lịch chiếu, hiển thị trạng thái đang tải |
| 3 | Hệ thống | Hiển thị tên, poster, thể loại, thời lượng, nội dung, phân loại tuổi và các thông tin phụ nếu có |
| 4 | Người dùng | Đọc thông tin phim |
| 5 | Người dùng | Chọn xem trailer (nếu có) |
| 6 | Hệ thống | Mở trailer hợp lệ và cho đóng để quay về trang hiện tại |
| 7 | Người dùng | Yêu cầu xem lịch chiếu của phim và chọn bộ lọc |
| 8 | Hệ thống | Hiển thị các suất của phim, nhóm theo rạp và định dạng, giờ tăng dần |
| 9 | Người dùng | Chọn một suất đang mở bán |
| 10 | Hệ thống | Yêu cầu xác nhận nếu người dùng đang có lựa chọn/hold ở suất khác |
| 11 | Người dùng | Xác nhận đổi suất khi được yêu cầu |
| 12 | Hệ thống | Phối hợp nhả hold cũ theo hợp đồng, rồi chuyển đúng `showtimeId` sang UC03 cùng phim, rạp, phòng, giờ tương ứng |

**Nhánh thay thế và ngoại lệ.**

| Mã nhánh | Loại | Rẽ từ bước | Điều kiện | Xử lý và kết quả |
|---|---|:---:|---|---|
| 3.1 Không tìm thấy phim | Ngoại lệ | 2 | Phim không tồn tại | Hiển thị trang không tìm thấy kèm liên kết về danh sách phim. Kết thúc |
| 3.2 Thiếu thông tin phụ | Thay thế | 3 | Thiếu các trường tùy chọn | Hiển thị "Đang cập nhật" hoặc ẩn trường; không tự bịa diễn viên, quốc gia, trailer, đánh giá. Tiếp tục bước 4 |
| 3.3 Không có suất phù hợp | Thay thế | 8 | Không suất nào khớp bộ lọc | Giữ thông tin phim, báo rõ và cho đổi bộ lọc. Chờ đổi bộ lọc ở bước 7 |
| 3.4 Ngừng bán/đã chiếu | Ngoại lệ | 9 | Suất không còn mở bán hoặc đã bắt đầu | Chặn tiếp tục khi đã biết trạng thái này; backend kiểm tra lại khi giữ ghế để xử lý trường hợp vừa đổi trạng thái. Không vào UC03, chờ chọn suất khác ở bước 7 |
| 3.5 Lỗi tải | Ngoại lệ | 2 | Không tải được chi tiết hoặc lịch chiếu | Hiển thị lỗi và nút thử lại, không làm mất bộ lọc hợp lệ. Chờ thử lại bước 2 |
| 3.6 Hủy đổi suất | Thay thế | 10 | Người dùng hủy xác nhận đổi suất | Giữ nguyên lựa chọn/hold còn hiệu lực, không tự xóa. Kết thúc thao tác đổi suất |

**Tiêu chí chấp nhận.**

| Mã | Given | When | Then |
|---|---|---|---|
| UC02-AC01 Đúng chi tiết phim | Định danh phim hợp lệ | Mở từ liên kết danh sách hoặc URL trực tiếp | Hiển thị đúng tên, poster, nội dung, thể loại, thời lượng, phân loại tuổi của phim |
| UC02-AC02 Chọn suất | Phim có suất đang mở bán | Người dùng chọn suất | UC03 nhận đúng `showtimeId` và hiển thị đúng phim, rạp, phòng, giờ, không tự động xác nhận hold |
| UC02-AC03 Phim không tồn tại | Định danh phim không tồn tại | Mở chi tiết | Hiển thị trạng thái không tìm thấy và đường quay về danh sách |
| UC02-AC04 Thiếu thông tin phụ hoặc suất | Phim tồn tại nhưng thiếu thông tin phụ hoặc chưa có suất phù hợp | Người dùng xem | Thông tin hiện có vẫn hiển thị, không bịa dữ liệu, vẫn đổi được bộ lọc suất |
| UC02-AC05 Hủy đổi suất | Người dùng có hold hợp lệ và đang đổi suất | Người dùng hủy xác nhận | Lựa chọn/hold trước đó được giữ lại |

**Quy tắc nghiệp vụ.** UC02-BR01: hiển thị đúng dữ liệu được cung cấp, không bịa trường thiếu. UC02-BR02: suất phải thuộc phim đang xem, nhóm theo rạp/định dạng và giờ tăng dần. UC02-BR03: chọn suất không phải là hold đã xác nhận; backend kiểm tra lại điều kiện bán khi giữ ghế.

**Đối chiếu v1.2.0.**

- Chỉ suất `on_sale` và chưa đến giờ chiếu mới đặt được vé (UC02-Q01). Các trạng thái khác bị từ chối bằng `422 SHOWTIME_NOT_ON_SALE`.
- Việc nhả hold cũ khi đổi suất (UC02-Q02) được thực hiện nguyên tử trong chính thao tác giữ ghế ở suất mới: hold cũ chỉ bị nhả khi hold mới thành công, nên nếu giữ ghế mới thất bại thì hold cũ không đổi.
- Không có `showtimes.language`, nên nhóm hiển thị theo *rạp và định dạng*.
- Dữ liệu phim và suất lấy từ `GET /movies/{movieId}` và `GET /showtimes/{showtimeId}`; phim không tồn tại trả `404 NOT_FOUND`.

---

### 1.3.4. UC05 — Nhập thông tin và thanh toán (gộp phần giao diện và phần thanh toán)

UC05 được đặc tả ở hai tài liệu: phần **giao diện** (Châu Phát) và phần **thanh toán** (Việt). Mục này gộp hai phần thành một mô tả thống nhất. Mã nhánh và mã tiêu chí được đánh tiền tố `FE` (phần giao diện) hoặc `PAY` (phần thanh toán), vì hai tài liệu nguồn đều dùng chung các mã `UC05-AC01…` và `Flow 2a…`.

| Trường | Nội dung |
|---|---|
| Mục tiêu | Hoàn tất nhập thông tin liên hệ và thanh toán giả lập cho một seat hold còn hiệu lực, cho đến khi đơn được xác nhận hoặc thanh toán thất bại |
| Actor chính | Guest, Customer |
| Actor hỗ trợ | Payment Service (nhà cung cấp thanh toán giả lập) |
| Kích hoạt | Người dùng tiếp tục từ bước chọn ghế và combo |
| Tiền điều kiện | Có hold còn hiệu lực từ UC03 (chưa hết hạn); combo từ UC04 nếu đã chọn |
| Hậu điều kiện thành công | Core xác nhận đơn (`confirmed`); ghế chuyển từ giữ sang đã bán (`booked`); hiển thị đúng mã đặt chỗ và số tiền; giao UC06 phát hành vé. Giao diện **không tự xác nhận** thanh toán |
| Hậu điều kiện thất bại | Không có vé hợp lệ cho giao dịch thất bại, bị hủy hoặc hết hạn. Hold giữ nguyên thời điểm hết hạn gốc; ghế được nhả theo UC22. Kết quả chưa rõ vẫn ở trạng thái chờ, không suy ra thành công hay thất bại |

**Luồng chính (gộp, theo triển khai v1.2.0).**

| Bước | Tác nhân | Hành động |
|:---:|---|---|
| 1 | Hệ thống (SPA) | Lấy hold hiện tại (`GET /holds/{holdId}`) và hiển thị phim, rạp, phòng, suất, ghế, combo, chi tiết giá cùng thời gian giữ còn lại từ backend |
| 2 | Người dùng | Nhập họ tên, email, số điện thoại; Customer có thể sửa thông tin hồ sơ điền sẵn theo quy tắc nhóm chốt |
| 3 | Hệ thống (SPA) | Kiểm chứng họ tên, email, điện thoại bằng react-hook-form và zod, dùng chung quy tắc với backend |
| 4 | Hệ thống (SPA → Core) | Gửi `POST /bookings` gồm `holdId`, `contact`, `combos`, `expectedTotalAmount` (nếu có), kèm `X-Booking-Token` hoặc `Authorization` và `Idempotency-Key`; khóa gửi lặp trong lúc xử lý |
| 5 | Hệ thống (Core) | Kiểm tra hold `active`, `now ≤ expires_at`, suất `on_sale`; tính giá phía server; tạo đơn `pending_payment` với `paymentDueAt = hold.expires_at` (không gia hạn); trả `201`. Lệch tổng tiền với `expectedTotalAmount` thì trả `409 PRICE_CHANGED` |
| 6 | Người dùng | Chọn một phương thức thanh toán giả lập (`mock_card` hoặc `mock_wallet`) và xác nhận thanh toán |
| 7 | Hệ thống (SPA → Core) | Gửi `POST /bookings/{bookingId}/payments` với `method` và một `Idempotency-Key` **riêng** |
| 8 | Hệ thống (Core → Payment) | Core xác nhận đơn `pending_payment`, `now ≤ paymentDueAt` và chưa có giao dịch `pending`; gọi `POST /internal/payments` bằng token dịch vụ Ed25519. Payment tạo `payments` ở trạng thái `pending`. Core trả `202` (JSON) kèm số tiền, thời hạn và hướng dẫn thanh toán |
| 9 | Hệ thống (SPA) | Hiển thị hướng dẫn thanh toán của phương thức đã chọn, số tiền do backend trả và thời gian còn lại |
| 10 | Người dùng | Thực hiện thao tác thanh toán giả lập |
| 11 | Payment Service | Ghi kết quả (`succeeded`, `failed` hoặc `expired`) và gửi webhook ký HMAC về Core (UC23) |
| 12 | Hệ thống (SPA) | Theo dõi bằng `GET /bookings/{bookingId}`: 2 giây một lần trong 30 giây đầu, sau đó 5 giây một lần đến `paymentDueAt` |
| 13 | Hệ thống | Sau khi Core xác nhận, hiển thị mã đặt chỗ, chi tiết giá và kết quả thành công; Core kích hoạt UC06 phát hành vé. SPA không gọi trực tiếp Notification |

**Nhánh thay thế và ngoại lệ.**

| Mã nhánh | Loại | Rẽ từ bước | Điều kiện | Xử lý và kết quả |
|---|---|:---:|---|---|
| FE-3.1 Form không hợp lệ | Ngoại lệ | 3 | Thiếu hoặc sai thông tin người nhận | Hiện lỗi cạnh trường, focus trường sai đầu tiên, không gửi yêu cầu tạo đơn. Quay lại bước 2 |
| FE-3.2 Hold hết hạn/không thuộc suất | Ngoại lệ | 5 | Hold hết hạn hoặc thuộc suất khác | Chặn gửi, giải thích và đưa về chọn ghế; backend quyết định việc nhả ghế. Kết thúc checkout, quay lại UC03 để lấy hold mới (`409 HOLD_EXPIRED`) |
| FE-3.3 Giá hoặc ghế thay đổi | Ngoại lệ | 5 | Backend phát hiện giá hoặc tình trạng ghế đổi | Lấy dữ liệu mới và yêu cầu người dùng xem lại trước khi tiếp tục; không ghi đè hold của người khác. Chờ xác nhận rồi lặp lại gửi tạo đơn (`409 PRICE_CHANGED`) |
| FE-3.4 Thanh toán thất bại/hủy/hết hạn | Ngoại lệ | 12 | Backend báo thất bại, hủy hoặc hết hạn | Hiển thị đúng trạng thái và hướng xử lý; backend quyết định được thử lại, tạo giao dịch mới hay giữ ghế lại. Kết thúc giao dịch hiện tại; chỉ thử lại khi được cho phép |
| FE-3.5 Quá thời gian sau khi gửi | Ngoại lệ | 5 | Không nhận phản hồi sau khi gửi tạo đơn | Tra cứu theo booking hoặc `Idempotency-Key` trước khi tạo lại để tránh đơn trùng. Nếu đã tạo thì tiếp tục, ngược lại chờ kết quả dứt khoát |
| FE-3.6 Đổi phương thức thanh toán | Thay thế | 9 | Người dùng muốn đổi phương thức | Quay lại bước chọn phương thức, giữ thông tin liên hệ và hold còn hạn; không để hai giao dịch cùng có thể thanh toán (khi còn giao dịch `pending` trả `409 PAYMENT_IN_PROGRESS`). Quay lại bước 6 nếu hold còn hiệu lực |
| FE-3.7 Làm mới/mở liên kết trực tiếp | Thay thế | 1 | Người dùng tải lại hoặc mở URL trực tiếp | Lấy lại trạng thái từ backend; kiểm tra quyền xem và giới hạn dữ liệu cá nhân theo hợp đồng, không chỉ dựa vào ID trên URL. Tiếp tục bước 9 hoặc 12 theo trạng thái backend |
| PAY-2a Hold hết hạn trước khi trả tiền | Ngoại lệ | 8 | Hold hết hạn hoặc ghế đã nhả trước khi người dùng thanh toán | Không tạo giao dịch, đơn không được xác nhận, thông báo và đề nghị quay lại chọn ghế. Kết thúc; có thể bắt đầu lại từ UC03 |
| PAY-3a Payment Service không khả dụng | Ngoại lệ | 8 | Không kết nối được hoặc quá thời gian chờ khi yêu cầu thanh toán | Không coi giao dịch nào là thành công, hold không đổi, báo tạm thời không thanh toán được và cho thử lại khi hold còn hiệu lực. Quay lại bước 7 nếu thử lại |
| PAY-6a Thanh toán thất bại | Ngoại lệ | 10 | Thanh toán giả lập bị từ chối hoặc lỗi | `payments.status = failed`; đơn vẫn `pending_payment`; ghế giữ đến hết hạn gốc, không gia hạn; cho thử lại (có thể đổi phương thức) bằng `Idempotency-Key` mới hoặc hủy. Nếu hủy hoặc hết hạn thì kết thúc và nhả ghế theo UC22 |
| PAY-6b Không hoàn tất trước khi hết hạn | Ngoại lệ | 10 | Người dùng chưa hoàn tất khi hold hết hạn | Nhả ghế theo UC22; giao dịch được ghi `expired`; thông báo hết thời gian thanh toán. Kết thúc; có thể bắt đầu lại từ UC03 |

**Tiêu chí chấp nhận.**

| Mã | Given | When | Then |
|---|---|---|---|
| UC05-FE-AC01 Thanh toán được xác nhận | Hold và thông tin liên hệ hợp lệ, đã chọn một phương thức | Backend xác nhận đơn sau khi thanh toán thành công | Hiển thị đúng mã đặt chỗ, chi tiết giá và kết quả; luồng chuyển sang UC06 |
| UC05-FE-AC02 Thông tin liên hệ sai | Một trường bắt buộc thiếu hoặc sai | Người dùng bấm tiếp tục | Có phản hồi ở mức trường và không gửi yêu cầu tạo đơn |
| UC05-FE-AC03 Hold hết hạn | Backend xác định hold đã hết hạn | Người dùng gửi checkout | Không tạo đơn từ hold đó; người dùng được thông báo và quay lại chọn ghế |
| UC05-FE-AC04 Chống đơn trùng | Một thao tác tạo đơn đã gửi kèm idempotency key | Gửi lặp hoặc thử lại sau khi mất kết nối | Thao tác cũ được tra cứu hoặc tái sử dụng, không tạo thêm đơn |
| UC05-FE-AC05 Không phát vé sớm | Thanh toán đang chờ, thất bại, bị hủy hoặc hết hạn | Người dùng xem kết quả | Trạng thái backend được hiển thị chính xác, không có vé hợp lệ |
| UC05-FE-AC06 Giữ phương thức đã chọn | Phương thức đã chọn ở bước liên hệ | Màn hình thanh toán mở ra | Hướng dẫn khớp phương thức và số tiền backend, không bắt chọn lại |
| UC05-PAY-AC01 Thanh toán thành công | Hold hợp lệ, đơn đang chờ thanh toán | Người dùng chọn thanh toán và hoàn tất trên trang giả lập | Thanh toán `succeeded` đúng tổng đơn; đơn được xác nhận; ghế `booked`; người dùng thấy mã đặt chỗ |
| UC05-PAY-AC02 Số tiền do hệ thống tính | Đơn có ghế giữ và combo đã chọn | Người dùng chọn thanh toán | Số tiền bằng tổng đơn (VND nguyên) do hệ thống tính, bất kể số tiền do thiết bị người dùng hiển thị hoặc gửi |
| UC05-PAY-AC03 Hold hết hạn trước khi thanh toán | Hold của đơn đã hết hạn | Người dùng chọn thanh toán | Không tạo giao dịch; đơn không được xác nhận; người dùng được thông báo và đề nghị quay lại chọn ghế |
| UC05-PAY-AC04 Không trùng giao dịch chờ | Đơn đã có giao dịch `pending` | Người dùng yêu cầu thanh toán lại (nhấp đúp, tải lại trang) | Không tạo giao dịch thứ hai; dùng giao dịch đang chờ |
| UC05-PAY-AC05 Thanh toán thất bại | Đơn có giao dịch `pending` và hold hợp lệ | Thanh toán thất bại | Ghi `failed`; đơn chưa xác nhận; ghế giữ đến hạn gốc; người dùng được đề nghị thử lại |
| UC05-PAY-AC06 Payment Service không khả dụng | Người dùng đã chọn thanh toán, Payment Service không kết nối được | Hệ thống yêu cầu thanh toán | Không có thanh toán nào được coi là thành công; hold không đổi; thông báo tạm thời không thanh toán được |
| UC05-PAY-AC07 Không hoàn tất đúng hạn | Đơn có giao dịch `pending` chưa hoàn tất | Hold hết hạn | Ghế được nhả; giao dịch ghi `expired`; mọi lần hoàn tất sau đó bị từ chối |

**Quy tắc nghiệp vụ (gộp).**

- BR (giao diện): backend quyết định giá, quyền sử dụng hold và trạng thái đơn/thanh toán. Hold hết hạn không tạo được đơn và gửi trùng không tạo đơn trùng. Chỉ xác nhận của backend mới tạo thành công; thanh toán chờ hoặc thất bại không lộ vé hợp lệ. Tiền là VND nguyên; thời điểm theo ISO 8601 và hiển thị giờ Việt Nam.
- BR (thanh toán): số tiền do server tính, không tin số tiền từ thiết bị (PAY-BR01). Chỉ thanh toán khi hold còn hiệu lực (PAY-BR02). Mỗi đơn có tối đa một giao dịch `pending` tại một thời điểm (PAY-BR03). Số tiền là VND nguyên (PAY-BR04). Guest và Customer đều thanh toán được (PAY-BR05; xem điều chỉnh về quyền sở hữu ở mục 1.3.9).

**Đối chiếu v1.2.0.**

- **Thời hạn giữ ghế là 7 phút** (`HOLD_TTL_SECONDS=420`), tối đa đến giờ bắt đầu suất. Con số này thay cho 5 phút (biên bản họp 18/11/2026, câu hỏi PAY-Q01) và 10 phút (UC03-Q01). Đếm ngược chạy suốt các bước combo, thông tin liên hệ và thanh toán; không gia hạn khi tạo đơn hay khi đổi phương thức.
- **Hai bước API.** `POST /bookings` **không** mang `paymentMethod`. Phương thức (`mock_card` hoặc `mock_wallet`) chỉ gửi ở `POST /bookings/{bookingId}/payments`, cả hai lời gọi có `Idempotency-Key` riêng.
- **Kết quả thanh toán qua polling.** Lời gọi thanh toán trả `202` JSON để SPA polling thay vì chuyển hướng sang một trang cổng thanh toán riêng. SPA không bao giờ nhận webhook.
- **Mã giảm giá** (ví dụ `GIAM20K`) chỉ là tính năng mock/demo, không thuộc yêu cầu đã duyệt (UC05-Q04).
- Việc thử lại sau `failed` chỉ cần hold còn hiệu lực và dùng `Idempotency-Key` mới; chưa có giới hạn số lần thử trong tài liệu nguồn.

---

### 1.3.5. UC08 — Hủy vé theo chính sách (phần hoàn tiền)

Phần *điều kiện hủy* và *số tiền hoàn* thuộc Phong. Phần dưới đây là phần **hoàn tiền** (Việt): bắt đầu khi yêu cầu hủy được chấp nhận với số tiền hoàn lớn hơn 0 và kết thúc khi kết quả hoàn tiền được ghi nhận và hiển thị.

| Trường | Nội dung |
|---|---|
| Mục tiêu | Hoàn lại số tiền cho Guest hoặc Customer sau khi việc hủy đơn đã được chấp nhận theo chính sách |
| Actor chính | Guest, Customer |
| Actor hỗ trợ | Payment Service |
| Kích hoạt | Hệ thống chấp nhận yêu cầu hủy một đơn đã thanh toán với số tiền hoàn lớn hơn 0 |
| Tiền điều kiện | (1) Đơn có thanh toán thành công. (2) Việc hủy đã được chấp nhận theo chính sách và số tiền hoàn đã được xác định. (3) Số tiền hoàn không vượt quá số đã thanh toán trừ phần đã hoàn |
| Hậu điều kiện thành công | Có bản ghi hoàn tiền với trạng thái hoàn tất; đơn ghi nhận kết quả hoàn tiền; người dùng thấy số tiền và mã tham chiếu hoàn |
| Hậu điều kiện thất bại | Không có hoàn tiền hoàn tất cho yêu cầu; tổng hoàn không vượt số đã thanh toán, bản ghi thanh toán gốc không đổi; hoàn tiền thất bại hoặc đang chờ được lưu để thử lại |

**Luồng chính.**

| Bước | Tác nhân | Hành động |
|:---:|---|---|
| 1 | Hệ thống | Gửi yêu cầu hoàn tiền tới Payment Service kèm mã đơn, mã thanh toán, số tiền hoàn, lý do và mã tham chiếu yêu cầu duy nhất |
| 2 | Payment Service | Kiểm tra thanh toán tồn tại, ở trạng thái thành công và số tiền không vượt phần còn được hoàn |
| 3 | Payment Service | Kiểm tra chưa có hoàn tiền nào được tạo cho cùng mã tham chiếu yêu cầu |
| 4 | Payment Service | Tạo bản ghi hoàn tiền ở trạng thái `pending` |
| 5 | Payment Service | Xử lý hoàn tiền giả lập và ghi nhận kết quả |
| 6 | Payment Service | Trả kết quả hoàn tiền (mã hoàn, số tiền, trạng thái) cho hệ thống |
| 7 | Hệ thống | Ghi kết quả hoàn tiền lên đơn |
| 8 | Hệ thống | Hiển thị xác nhận hoàn tiền với số tiền và mã tham chiếu |

**Nhánh thay thế và ngoại lệ.**

| Mã nhánh | Loại | Rẽ từ bước | Điều kiện | Xử lý và kết quả |
|---|---|:---:|---|---|
| 1a Payment Service không khả dụng | Ngoại lệ | 1 | Không kết nối được hoặc quá thời gian chờ khi yêu cầu hoàn | Hệ thống ghi nhận hoàn tiền còn phải yêu cầu để thử lại; báo người dùng việc hoàn tiền chưa xong và sẽ được theo dõi. Kết thúc phần hoàn tiền; có thể thử lại sau |
| 2a Không được hoàn | Ngoại lệ | 2 | Không tìm thấy thanh toán, thanh toán chưa thành công, hoặc số tiền lớn hơn phần còn được hoàn | Payment Service từ chối kèm lý do và không tạo hoàn tiền; hệ thống ghi nhận không có hoàn tiền và báo không thể xử lý tự động. Kết thúc phần hoàn tiền |
| 3a Yêu cầu hoàn trùng | Ngoại lệ | 3 | Đã có hoàn tiền cho cùng mã tham chiếu | Payment Service trả kết quả hoàn đã có, không tạo hoàn tiền mới. Tiếp tục tại bước 6 |
| 5a Xử lý hoàn tiền thất bại | Ngoại lệ | 5 | Tiến trình hoàn tiền giả lập thất bại | Ghi bản ghi hoàn tiền thất bại kèm lý do; hệ thống ghi nhận và không hiển thị khoản hoàn nào là hoàn tất; báo người dùng sẽ được theo dõi. Kết thúc phần hoàn tiền; có thể thử lại |

**Tiêu chí chấp nhận.**

| Mã | Given | When | Then |
|---|---|---|---|
| UC08-AC01 Hoàn tiền thành công | Việc hủy được chấp nhận cho đơn có thanh toán thành công, số tiền hoàn nằm trong số đã trả | Hệ thống yêu cầu hoàn tiền | Bản ghi hoàn tiền hoàn tất, đơn ghi nhận kết quả, người dùng thấy số tiền và mã tham chiếu |
| UC08-AC02 Trần hoàn tiền | Thanh toán 200.000 ₫ đã hoàn 150.000 ₫ | Yêu cầu hoàn thêm 100.000 ₫ cho cùng thanh toán | Yêu cầu bị từ chối, không tạo hoàn tiền, tổng đã hoàn giữ nguyên 150.000 ₫ |
| UC08-AC03 Chỉ hoàn thanh toán đã trả | Thanh toán đang `pending`, `failed` hoặc `expired` | Yêu cầu hoàn tiền | Yêu cầu bị từ chối, không tạo hoàn tiền |
| UC08-AC04 Không hoàn trùng | Đã có hoàn tiền cho một mã tham chiếu yêu cầu | Gửi lại cùng yêu cầu | Không tạo hoàn tiền thứ hai, trả lại kết quả hoàn đã có |
| UC08-AC05 Hoàn tiền thất bại | Yêu cầu hoàn hợp lệ đã được Payment Service chấp nhận | Tiến trình hoàn thất bại | Hoàn tiền ghi `failed`, không khoản nào hiển thị là hoàn tất, người dùng được báo sẽ theo dõi |
| UC08-AC06 Payment Service không khả dụng | Việc hủy đã được chấp nhận với số tiền hoàn | Payment Service không kết nối được khi yêu cầu hoàn | Không khoản hoàn nào hiển thị là hoàn tất, hoàn tiền được ghi là còn phải yêu cầu, người dùng được báo sẽ theo dõi |

**Quy tắc nghiệp vụ.** BR01: tổng các khoản hoàn của một thanh toán không vượt số đã thanh toán. BR02: chỉ thanh toán thành công mới được hoàn. BR03: chính sách hủy quyết định số tiền hoàn, còn Payment Service hoàn đúng số tiền được giao. BR04: mỗi yêu cầu hủy tạo tối đa một hoàn tiền. BR05: hoàn tiền thực hiện trên thanh toán gốc.

**Đối chiếu v1.2.0.**

- **Trạng thái cuối là `succeeded`** (bản nháp ghi `COMPLETED`). Các giá trị của hoàn tiền là `pending`, `succeeded`, `failed`. Trên đơn, `refund_status` nhận `none`, `pending`, `succeeded`, `failed`.
- **Hoàn 100%.** Số tiền hoàn bằng `total_amount` của đơn, gồm cả vé và combo, nên câu hỏi mở về combo (Q02) được chốt là hoàn cùng vé. Chính sách hủy chốt là hủy được khi đơn `confirmed`, suất `on_sale`, không có vé đã dùng và còn ít nhất 120 phút trước giờ chiếu (vi phạm trả `422 CANCELLATION_NOT_ALLOWED`).
- **Hoàn tiền thất bại được thử lại bằng bản ghi mới và `Idempotency-Key` mới**, không dùng lại khóa của lần lỗi. Việc tự động thử lại chỉ xảy ra sau khi bản ghi trước đã ở `failed`.
- Core gọi `POST /internal/refunds` (`reason` là `booking_cancelled` hoặc `payment_expired`). Kết quả đến Core qua webhook `refund.succeeded` hoặc `refund.failed`; thất bại không khôi phục vé đã hủy. Khi hoàn thành công, hệ thống gửi email `refund_confirmation` (câu hỏi Q04).
- Hoàn vượt 100% giá trị thanh toán bị chặn bằng `409 REFUND_ALREADY_COMPLETED`, giữ nguyên trần hoàn của UC08-AC02.

---

### 1.3.6. UC23 — Xử lý webhook kết quả thanh toán

| Trường | Nội dung |
|---|---|
| Mục tiêu | Chấp nhận thông báo kết quả thanh toán do Payment Service gửi và áp dụng mỗi thông báo thật đúng một lần lên đơn; thông báo giả mạo, quá cũ hoặc lặp không được xác nhận đơn hay đổi kết quả thanh toán |
| Actor chính | Payment Service |
| Kích hoạt | Payment Service gửi thông báo kết quả thanh toán cho hệ thống |
| Tiền điều kiện | (1) Có giao dịch thanh toán của đơn ở trạng thái `pending`. (2) Hai bên dùng chung khóa bí mật ký cho môi trường hiện tại |
| Hậu điều kiện thành công | Sự kiện được ghi một lần và đánh dấu đã xử lý; kết quả thanh toán của đơn khớp với Payment Service; nếu thành công và đơn đang chờ thanh toán thì đơn được xác nhận và ghế được bán; nhận lại cùng sự kiện không đổi gì thêm |
| Hậu điều kiện thất bại | Thông báo bị từ chối không đổi đơn, ghế, thanh toán; lần bị từ chối được ghi để kiểm toán mà không lưu bí mật; Payment Service được báo để thử lại khi phù hợp |

**Luồng chính.**

| Bước | Tác nhân | Hành động |
|:---:|---|---|
| 1 | Payment Service | Gửi thông báo gồm mã sự kiện, loại sự kiện, mã thanh toán, mã đơn, số tiền, trạng thái kết quả, thời điểm sự kiện và chữ ký |
| 2 | Hệ thống | Kiểm tra chữ ký bằng khóa bí mật dùng chung |
| 3 | Hệ thống | Kiểm tra thời điểm sự kiện nằm trong cửa sổ cho phép 5 phút |
| 4 | Hệ thống | Kiểm tra mã sự kiện chưa được xử lý |
| 5 | Hệ thống | Ghi nhận sự kiện đã nhận |
| 6 | Hệ thống | Kiểm tra thanh toán và đơn tồn tại, số tiền bằng tổng đơn, đơn đang chờ thanh toán |
| 7 | Hệ thống | Áp dụng kết quả: thành công thì xác nhận đơn và chuyển ghế giữ thành ghế bán; thất bại thì ghi nhận thất bại và để đơn chưa xác nhận |
| 8 | Hệ thống | Đánh dấu sự kiện đã xử lý và xác nhận đã nhận với Payment Service |
| 9 | Hệ thống | Nếu thanh toán thành công, yêu cầu gửi vé điện tử (UC06) |

**Nhánh thay thế và ngoại lệ.**

| Mã nhánh | Loại | Rẽ từ bước | Điều kiện | Xử lý và kết quả |
|---|---|:---:|---|---|
| 2a Chữ ký không hợp lệ | Ngoại lệ | 2 | Chữ ký thiếu, sai định dạng hoặc không khớp nội dung | Từ chối là không được phép (không đổi trạng thái nghiệp vụ, không lộ chữ ký mong đợi), ghi lần bị từ chối để kiểm toán. Kết thúc |
| 3a Thông báo quá cũ | Ngoại lệ | 3 | Thời điểm sự kiện cũ hơn 5 phút hoặc muộn hơn hiện tại quá dung sai nhỏ | Từ chối là không được phép, ghi để kiểm toán. Kết thúc |
| 4a Thông báo trùng | Ngoại lệ | 4 | Mã sự kiện đã được xử lý | Xác nhận đã nhận thành công mà không áp dụng lại và không yêu cầu gửi vé lần nữa. Kết thúc, không đổi thêm gì |
| 6a Thông báo không nhất quán | Ngoại lệ | 6 | Không tìm thấy thanh toán/đơn hoặc số tiền khác tổng đơn | Đánh dấu sự kiện thất bại để rà soát thủ công, không đổi đơn, ghế, thanh toán; từ chối thông báo. Kết thúc |
| 6b Thanh toán thành công khi đơn không còn xác nhận được | Ngoại lệ | 6 | Thanh toán thành công nhưng đơn không còn chờ thanh toán (ví dụ hold hết hạn, ghế đã nhả) | Không xác nhận đơn, không bán ghế nào; đánh dấu sự kiện đã xử lý và ghi nhận cần hoàn tiền; yêu cầu hoàn tiền toàn bộ (UC08, phần hoàn tiền); xác nhận đã nhận. Kết thúc |
| 7a Lỗi xử lý | Ngoại lệ | 7 | Lỗi nội bộ khi áp dụng kết quả | Không để lại cập nhật dở dang, không đánh dấu sự kiện đã xử lý, trả lỗi để Payment Service gửi lại. Tiếp tục bước 1 khi sự kiện được gửi lại |

**Tiêu chí chấp nhận.**

| Mã | Given | When | Then |
|---|---|---|---|
| UC23-AC01 Thông báo hợp lệ được áp dụng | Thanh toán `pending`, đơn đang chờ, thông báo thành công có chữ ký hợp lệ và thời điểm gần đây | Hệ thống xử lý thông báo | Đơn được xác nhận, ghế được bán, sự kiện ghi đã xử lý, xác nhận đã nhận, yêu cầu gửi vé điện tử đúng một lần |
| UC23-AC02 Thông báo bị sửa | Nội dung (ví dụ số tiền) bị đổi sau khi ký | Hệ thống nhận thông báo | Bị từ chối là không được phép; đơn, ghế, thanh toán không đổi |
| UC23-AC03 Thiếu hoặc sai chữ ký | Không có chữ ký, hoặc ký bằng khóa khác | Hệ thống nhận thông báo | Bị từ chối là không được phép; không đổi trạng thái |
| UC23-AC04 Thông báo cũ | Chữ ký đúng nhưng thời điểm sự kiện cũ hơn 5 phút | Hệ thống nhận thông báo | Bị từ chối, không đổi trạng thái |
| UC23-AC05 Thông báo trùng | Sự kiện đã được xử lý | Payment Service gửi lại cùng sự kiện | Xác nhận đã nhận thành công; đơn, ghế và yêu cầu gửi vé không đổi hay lặp lại |
| UC23-AC06 Trùng đồng thời | Cùng một sự kiện được gửi hai lần cùng lúc | Hệ thống xử lý cả hai | Kết quả được áp dụng đúng một lần |
| UC23-AC07 Số tiền lệch | Thông báo ký đúng nhưng số tiền khác tổng đơn | Hệ thống xử lý | Sự kiện đánh dấu thất bại để rà soát thủ công; không đổi trạng thái |
| UC23-AC08 Thành công đến muộn | Hold đã hết hạn và ghế đã nhả, sau đó có thông báo thành công | Hệ thống xử lý | Đơn không được xác nhận, không ghế nào được bán, yêu cầu hoàn tiền toàn bộ |
| UC23-AC09 Kết quả thất bại | Thanh toán `pending`, đơn đang chờ | Nhận thông báo hợp lệ báo thất bại | Ghi nhận thất bại, đơn chưa xác nhận, ghế giữ đến hạn gốc |
| UC23-AC10 Lỗi xử lý | Thông báo hợp lệ đến và hệ thống lỗi khi áp dụng | Hệ thống phản hồi Payment Service | Không còn cập nhật dở dang, sự kiện không đánh dấu đã xử lý, sự kiện gửi lại được áp dụng đúng một lần |

**Quy tắc nghiệp vụ.** BR01: mỗi thông báo phải có chữ ký hợp lệ trên nội dung, gồm mã sự kiện và thời điểm. BR02: thông báo cũ hơn 5 phút bị từ chối. BR03: mỗi mã sự kiện được áp dụng tối đa một lần. BR04: số tiền phải bằng tổng đơn. BR05: thông báo bị từ chối không đổi trạng thái nào. BR06: mỗi môi trường dùng khóa bí mật riêng, khóa và chữ ký không ghi log hay trả về. BR07: thanh toán thành công nhưng đơn không còn xác nhận được thì hoàn tiền toàn bộ.

**Đối chiếu v1.2.0.**

- **Bảng sự kiện.** Core lưu sự kiện webhook trong `cinema_core` ở bảng **`payment_events`** (khóa chính `event_id`), không phải `webhook_events` như bản nháp; điều này chốt câu hỏi Q02 về nơi lưu sự kiện.
- **Chữ ký và dấu thời gian.** Payment gửi `X-Webhook-Timestamp` (giây epoch, lệch tối đa 5 phút) và `X-Webhook-Signature` là HMAC-SHA256 của chuỗi `<timestamp>.<rawBody>`. Core kiểm tra chữ ký theo thời gian hằng số trên byte thô trước khi kiểm chứng JSON, nên yêu cầu giả mạo luôn nhận `401` (`WEBHOOK_SIGNATURE_INVALID` hoặc `WEBHOOK_TIMESTAMP_EXPIRED`), không bao giờ là `400`.
- **Trùng sự kiện.** Core khóa đơn và hold (`FOR UPDATE`) trước khi đọc `payment_events`; sự kiện đã xử lý trả `200 { duplicate: true }`.
- **Webhook đến muộn được hoàn tiền tự động 100%** (`reason: payment_expired`), **không có thời gian ân hạn**. Khi `now > paymentDueAt`, đơn thành `expired`, `payment_id` và `paid_at` để `NULL`, **không phát hành vé**, hold và ghế được nhả theo phạm vi (không đụng hold mới của người khác), và gửi email `booking_payment_expired`. Câu hỏi mở Q04 vì vậy được chốt là hoàn tự động.
- **Payment gửi lại webhook tối đa 3 lần** khi chưa được xác nhận.
- **Doanh thu.** Khoản hoàn `payment_expired` không được trừ khỏi doanh thu của các đơn `confirmed`, vì đơn `expired` chưa từng được tính doanh thu.

---

### 1.3.7. Đối chiếu US12, US13, US15 (M1)

| US | Phát biểu (tóm lược) | UC liên quan | Tiêu chí chấp nhận | Hiện thực trong v1.2.0 |
|---|---|---|---|---|
| **US12** Thanh toán đơn đặt vé | Là Guest hoặc Customer, tôi muốn thanh toán đơn đã giữ ghế trên trang giả lập và thấy rõ thanh toán thành công hay không, để biết đơn được xác nhận trước khi hold hết hạn | UC05, UC23 | (1) Hold hợp lệ và hoàn tất thanh toán thì thấy thông báo thành công và mã đặt chỗ. (2) Chưa hoàn tất mà hold hết hạn thì được báo hết thời gian và không hoàn tất được giao dịch đó | `POST /bookings/{id}/payments` trả `202`; SPA polling `GET /bookings/{id}` đến khi `confirmed` (có `bookingCode`). Quá hạn: thanh toán/đơn `expired`, thanh toán mới trả `409 HOLD_EXPIRED` |
| **US13** Xử lý thanh toán thất bại | Là Guest hoặc Customer, tôi muốn được báo rõ khi thanh toán thất bại và thử lại khi hold còn hiệu lực, để lỗi tạm thời không làm mất ghế | UC05 (nhánh PAY-6a, PAY-6b), UC22 | (1) Thất bại khi hold còn hạn: có thông báo rõ và tùy chọn thử lại, ghế giữ đến hạn gốc. (2) Không thử lại và hold hết hạn: ghế được nhả (UC22) | `payments.status = failed`, đơn giữ `pending_payment`; thử lại bằng `Idempotency-Key` mới (có thể đổi `method`). Đang có giao dịch `pending` thì `409 PAYMENT_IN_PROGRESS`. Hết hạn: UC22 nhả ghế |
| **US15** Chỉ nhận kết quả thanh toán thật | Là Core, tôi muốn chỉ nhận kết quả thanh toán khi hợp lệ, gần đây và chưa xử lý, để thông báo giả mạo hoặc lặp không xác nhận được đơn | UC23 | (1) Chữ ký sai hoặc sự kiện cũ hơn 5 phút: bị từ chối, không đổi gì. (2) Sự kiện đã xử lý nhận lại: xác nhận đã nhận, không đổi đơn, ghế, yêu cầu vé | HMAC-SHA256 + `X-Webhook-Timestamp` (lệch ≤ 5 phút) → `401`; `payment_events.event_id` là khóa chính → `200 { duplicate: true }` |

---

### 1.3.8. Luồng đặt vé end-to-end

Luồng sau mô tả hành trình của một Guest đặt vé, theo hành vi triển khai v1.2.0. Customer đi cùng luồng này nhưng dùng `Authorization` thay cho `X-Booking-Token`.

| Bước | Giai đoạn (UC) | Hành động và API chính | Trạng thái, kết quả |
|:---:|---|---|---|
| 1 | Tìm phim (UC01) | Gợi ý `GET /movies?q=…`; lọc `GET /showtimes?…` theo rạp, ngày, định dạng, khung giờ | Danh sách phân trang; điều kiện lưu trong URL |
| 2 | Chọn suất (UC02) | `GET /movies/{movieId}`, `GET /showtimes/{showtimeId}`; chọn suất `on_sale` | `showtimeId` chuyển sang UC03; chưa có hold |
| 3 | Giữ ghế (UC03) | `GET /showtimes/{id}/seats` (polling 5 giây); `POST /showtimes/{id}/holds` với `seatIds`; đổi ghế `PUT /holds/{id}`, nhả `DELETE /holds/{id}` | Hold `active` 7 phút (`HOLD_TTL_SECONDS=420`), tối đa 8 chỗ; trả `bookingToken` cho Guest; ghế thành `held` |
| 4 | Combo (UC04) | `GET /combos`; lựa chọn giữ ở trạng thái giao diện cho đến khi tạo đơn | Tối đa 10 mỗi combo; combo tùy chọn |
| 5 | Tạo đơn (UC05, giao diện) | `POST /bookings` (`holdId`, `contact`, `combos`, `expectedTotalAmount`) + `Idempotency-Key` | Đơn `pending_payment`, có `bookingCode`; giá do server khóa; `paymentDueAt` = hết hạn hold |
| 6 | Thanh toán (UC05, thanh toán) | `POST /bookings/{id}/payments` với `method`; Core gọi Payment `POST /internal/payments` (token Ed25519); SPA polling `GET /bookings/{id}` | Giao dịch `pending`, trả `202` |
| 7 | Webhook HMAC (UC23) | Payment gửi `POST /internal/webhooks/payments` (HMAC-SHA256, dấu thời gian, `event_id`); Core xử lý trong một giao dịch CSDL | Đúng hạn: `confirmed`, hold `consumed`, ghế `booked`, vé `issued`. Muộn: đơn `expired`, không phát vé, hoàn 100% |
| 8 | Phát hành QR và email (UC06) | Core ghi `email_deliveries`; worker lấy QR từ vé đã lưu và gửi qua Notification sau khi commit | Mỗi ghế vật lý một vé và một `qrToken` (ghế đôi tính một); thử lại sau 30 giây, 2 phút, 10 phút; lỗi email không đảo trạng thái đơn |
| 9 | Tra cứu vé (UC07) | `POST /bookings/lookup` với `bookingCode` và `email` | Dữ liệu cá nhân được che; không trả `qrToken`; giới hạn 5 yêu cầu mỗi 15 phút theo IP |
| 10 | Hủy vé và hoàn tiền (UC08) | `POST /bookings/cancellation` (Guest) hoặc `POST /bookings/{id}/cancellation` (Customer) với `Idempotency-Key` | Đơn `cancelled`, vé `cancelled`, ghế `available`; Core gọi `POST /internal/refunds` (100%); webhook `refund.succeeded` thì gửi email hoàn tiền |

Nhánh phụ: nếu người dùng bỏ dở, hold hết hạn và ghế được nhả theo UC22 (kiểm tra lười khi đọc sơ đồ ghế hoặc tạo hold, cộng với tiến trình nền chạy định kỳ).

---

### 1.3.9. Đối chiếu thay đổi từ bản nháp đặc tả (11/2026) sang phiên bản triển khai v1.2.0

Các dòng 1 đến 12 theo đúng danh sách điểm lệch đã thống nhất của nhóm. Các dòng 13 đến 15 là điểm lệch bổ sung, phát hiện khi đối chiếu tài liệu nguồn với tài liệu quy ước API.

| # | Nội dung | Bản nháp (11/2026) | Triển khai v1.2.0 |
|:---:|---|---|---|
| 1 | Thời hạn giữ ghế | 5 phút (biên bản 18/11/2026; PAY-Q01) hoặc 10 phút (UC03-Q01) | **7 phút** (`HOLD_TTL_SECONDS=420`), tối đa đến giờ bắt đầu suất, không gia hạn |
| 2 | UC05, cấu trúc API | Mô tả như một bước tạo đơn kèm phương thức thanh toán | **Hai bước API**: `POST /bookings` không mang `paymentMethod`; sau đó `POST /bookings/{bookingId}/payments` mang `method: mock_card` hoặc `mock_wallet`, mỗi lời gọi có `Idempotency-Key` riêng |
| 3 | UC05, kết quả thanh toán | Trang thanh toán giả lập; theo dõi bằng cơ chế do nhóm chốt | Trả **`202` JSON**; SPA **polling** `GET /bookings/{id}` (2 giây trong 30 giây đầu, sau đó 5 giây), không chuyển hướng sang trang cổng riêng |
| 4 | UC05, mã giảm giá (UC05-Q04) | Chưa chốt | `GIAM20K` chỉ là tính năng **mock/demo** |
| 5 | UC08 (hoàn tiền), trạng thái cuối | `COMPLETED` | **`succeeded`** |
| 6 | UC08 (hoàn tiền), mức hoàn | Do chính sách quyết định, chưa chốt tỉ lệ; combo chưa chốt | **100%** của `total_amount` (vé và combo) |
| 7 | UC08 (hoàn tiền), thử lại khi thất bại | Dùng lại cùng mã tham chiếu yêu cầu (BR04) | Thử lại bằng **bản ghi mới và `Idempotency-Key` mới**, không dùng lại khóa của lần lỗi |
| 8 | UC23, bảng lưu sự kiện | Đề xuất `webhook_events` | **`payment_events`** trong `cinema_core` (khóa chính `event_id`) |
| 9 | UC23, webhook đến muộn | Hoàn tiền tự động hay duyệt thủ công còn là câu hỏi (Q04); ân hạn chưa chốt | **Hoàn 100% tự động** (`reason: payment_expired`), **không có thời gian ân hạn**, **không phát vé** |
| 10 | UC23, gửi lại webhook | Chưa chốt (Q01) | Payment gửi lại tối đa **3 lần** |
| 11 | Quyền sở hữu của Guest ở bước thanh toán/xem đơn | PAY-BR05 diễn đạt rút gọn: Guest thanh toán "không cần xác thực" | Dùng **`X-Booking-Token`** (lưu băm ở `seat_holds.hold_token_hash`); sai hoặc thiếu token trả `404`, không phải không có xác thực nào |
| 12 | UC01/UC02, dữ liệu suất và rạp | Có `language` của suất và định dạng hỗ trợ của rạp | **Không có `showtimes.language`**, không có trường định dạng hỗ trợ riêng trên rạp; nhóm theo rạp và `format` |
| 13 (bổ sung) | UC04, nơi lưu lựa chọn combo | Lưu ở phiên đặt vé tại backend (UC04-Q05, UC03-Q09) | Lựa chọn combo ở trạng thái giao diện và gửi cùng `POST /bookings`; backend chỉ ghi `booking_combos` khi tạo đơn |
| 14 (bổ sung) | UC07, thông tin tra cứu | Chỉ cần mã đặt chỗ (UC07-BR01); có thể hiển thị QR (UC07-Q04) | Cần **`bookingCode` và `email`**; mã không tồn tại, sai email hoặc đơn không đủ điều kiện đều trả cùng `404 NOT_FOUND`; **không trả `qrToken`** |
| 15 (bổ sung) | Enum trạng thái suất chiếu | UC17 dùng `draft`, `on_sale`, `started`, `completed` | Tài liệu quy ước API liệt kê bộ lọc `scheduled`, `on_sale`, `closed`, `started`, `completed`. Cần nhóm xác nhận lại để thống nhất một tập giá trị trước khi chốt báo cáo |
