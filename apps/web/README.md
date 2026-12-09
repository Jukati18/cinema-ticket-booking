# Frontend khách hàng

React + Vite, JavaScript/JSX, React Router, TanStack Query, Tailwind, react-hook-form và zod. SCRUM-33/34 bổ sung catalog và luồng đặt vé theo [api-conventions.md](../../docs/api/api-conventions.md), đặc biệt mục 3–6.

## Chạy local

Từ thư mục repo:

```powershell
npm ci --prefix apps/web
npm run dev --prefix apps/web
```

Mở http://localhost:5173/movies. Mặc định dùng mock; không cần PostgreSQL hoặc backend. /admin/movies là trang demo Admin của nhóm, không thuộc phạm vi thay đổi UI khách hàng này.

Vite đọc biến môi trường từ file `.env` ở root. Đặt `VITE_DATA_SOURCE=api` và `VITE_API_URL=http://localhost:3001` để chạy với backend. Mở frontend qua `http://localhost:5173` hoặc cấu hình `AUTH_ALLOWED_ORIGINS` trên API cho đúng origin của frontend. Dùng cùng hostname cho cả frontend và API để cookie refresh hoạt động. Các route đăng ký, đăng nhập, refresh và hồ sơ dùng `/auth/*` và `/me`. Danh mục, giữ ghế và lịch sử dùng `/api/v1`.

Chế độ `mock` dùng dữ liệu giả lập cho danh mục và đặt vé. Lịch sử ở chế độ API cần endpoint `GET /api/v1/me/bookings` từ SCRUM-39. Đăng ký có thể chuyển sang màn hình chờ xác thực ngay khi server tiếp nhận, còn bước hoàn tất xác thực cần endpoint xác thực email. Luồng đặt vé hoàn chỉnh ở chế độ API cần các endpoint combo, booking, thanh toán, tra cứu và hủy vé của backend.

## SCRUM-33

- Ô tìm kiếm ở header gợi ý từ hai ký tự, debounce 300 ms. Query dùng AbortSignal để hủy/bỏ phản hồi cũ. Lên/xuống chọn, Enter mở chi tiết, Escape đóng; có trạng thái chờ, rỗng và lỗi/thử lại.
- Danh sách phim phân trang 5 phim/trang. q, status và page nằm trong URL; thay bộ lọc đưa về trang 1. Banner và đặt vé nhanh độc lập với trang kết quả.
- Lịch chiếu lọc movieId, cinemaId, date, format và timeSlot trước phân trang 20 suất/trang. timeSlot gồm morning, afternoon, evening, night theo giờ Asia/Ho_Chi_Minh. Tải lại trang giữ điều kiện URL; định dạng mới dùng 2D, 3D và IMAX theo hợp đồng thay vì các nhãn marketing cũ.
- Wire DTO trả { data, meta }, UUID, startTime/endTime UTC có hậu tố Z. Adapter chuyển thành view model cho giao diện cũ; giờ và ngày trên giao diện được định dạng lại theo Việt Nam.

## SCRUM-34

1. GET /showtimes/{id}/seats lấy ID ghế và giá từ hệ thống.
2. POST /showtimes/{id}/holds chỉ gửi seatIds dạng UUID. Token trả về được tách ngay vào booking-session.js và lưu theo holdId trong sessionStorage của tab.
3. POST /bookings gửi holdId, contact và combos (comboId, quantity) với Idempotency-Key riêng. Mã giảm giá chỉ dùng trong demo. Backend/mock quyết định số tiền cuối.
4. POST /bookings/{id}/payments gửi { method } và Idempotency-Key dạng UUID trong header. Gửi lại cùng thao tác giữ cùng key; sau payment failed, nút Thử lại tạo key mới. Nếu tạo booking xong nhưng khởi tạo payment lỗi, checkout giữ ID vừa tạo trong bộ nhớ để không tạo booking mới.
5. GET /bookings/{id} có X-Booking-Token, polling mỗi 2 giây tối đa 30 giây. Dừng khi terminal, payment succeeded/failed hoặc lỗi. Hết 30 giây vẫn hiển thị đang chờ, không suy ra thất bại; Kiểm tra lại mở một đợt kiểm tra có cùng giới hạn.
6. Lỗi hiển thị qua error.code → tiếng Việt. Không render error.message hoặc details[].message của server. Validation field dựa vào đường dẫn contact.*; giữ requestId cho việc truy vết. Xung đột tải lại sơ đồ ghế; HOLD_EXPIRED chặn checkout/reset draft; BOOKING_ALREADY_PAID chuyển tới kết quả.

Checkout dùng GET /holds/{id} để khôi phục lượt giữ còn hạn sau khi tải lại cùng tab. Sau khi frontend nhận kết quả cuối, phiên đặt chỗ được dọn và kết quả đã đọc tiếp tục hiển thị trong phiên hiện tại.

Tra cứu POST /bookings/lookup dùng bookingCode + email, trả snapshot đã che contact và không cấp token mới. Mock lưu dữ liệu nghiệp vụ mô phỏng trong sessionStorage của tab để kiểm tra lookup sau refresh; đây không phải backend thật. Trong sản phẩm thật, dữ liệu nghiệp vụ và kiểm tra quyền nằm trên server.

## Cấu trúc triển khai

| File | Vai trò |
|---|---|
| src/lib/http.js | Base /api/v1, envelope, 204, hủy/timeout, mã lỗi và requestId |
| src/lib/cinema-api.js | API facade và chuyển DTO sang view model |
| src/lib/booking-session.js | Phiên giữ ghế theo tab, idempotency key và lựa chọn combo |
| src/lib/api-errors.js | Bản dịch mã lỗi an toàn |
| src/mocks/contract.js | Mock transport có endpoint, envelope, UUID, quyền sở hữu và idempotency |
| src/mocks/cinema.js | Dữ liệu/nghiệp vụ giả lập cũ, chỉ dùng phía mock transport |
| src/mocks/fixture-ids.js | UUID fixture xác định; không dùng để sinh token hay hash bảo mật |
| src/components/MovieSearch.jsx | Autocomplete có bàn phím và chống phản hồi cũ |
| src/components/ShowtimeSchedule.jsx | Bộ lọc và phân trang lịch chiếu |
| src/features/booking/use-booking-status.js | Polling có giới hạn, kiểm tra lại thủ công |

## Hợp đồng API và chế độ demo

Frontend dùng conventions v1.0 và OpenAPI Guest Booking trên main làm mốc tích hợp.

- Dùng pending_payment/booked ở wire theo ví dụ mục 6 của conventions; view model giữ pending/sold để không đổi toàn bộ UI.
- Metadata bổ sung của phim và layout chi tiết của phòng là phần mở rộng demo. UI hỗ trợ tọa độ ghế từ API v1.
- GET /combos lấy danh sách combo toàn hệ thống với meta. Checkout gọi GET /holds/{id} khi cần khôi phục lượt giữ ghế.
- DELETE /holds/{id} giải phóng lượt giữ đang hoạt động.
- Thanh toán gửi mock_card hoặc mock_wallet. Mã GIAM20K và endpoint /demo/... dành cho chế độ mock.
- Kết quả đặt vé tạo QR từ qrToken của từng vé. Tra cứu công khai hiển thị snapshot đã che thông tin và hỗ trợ yêu cầu hủy khi canCancel là true.
- Trong chế độ API, dịch vụ thanh toán mô phỏng xử lý giao dịch và gửi webhook về API. Frontend đọc kết quả từ API đặt vé. Token của khách vãng lai được giữ theo tab để tải lại trang kết quả trong thời hạn backend cho phép.
- Bản API hiện hỗ trợ đăng ký, đăng nhập, refresh phiên, hồ sơ và lịch sử vé. Bước xác thực email cần endpoint từ dịch vụ Auth.

## Kiểm tra

```powershell
npm run lint --prefix apps/web
npm test --prefix apps/web
npm run build --prefix apps/web
cd apps/web
npx playwright test --workers=3
```

Unit/component test kiểm tra debounce và hủy phản hồi cũ, UUID/envelope/filter, header quyền sở hữu, khôi phục lượt giữ ghế trong cùng tab, payment retry/idempotency, thông báo theo code và thời hạn polling thực tế. E2E kiểm tra tìm kiếm, URL/phân trang, khung giờ, các phương thức mock, combo, promo demo, lookup bằng email và khôi phục lượt giữ ghế sau refresh. Test Admin của nhóm vẫn chạy trong bộ test chung.
