# Kiến trúc front-end

## 1. Tổ chức ứng dụng

CineVibe là SPA dùng React và Vite. `main.jsx` khởi tạo React, còn `App.jsx` lắp ghép `QueryClientProvider → BookingProvider → RouterProvider`. Front-end gọi các dịch vụ qua HTTP. Dữ liệu nghiệp vụ như ghế còn trống, lượt giữ ghế, giá tiền và trạng thái thanh toán do backend xác nhận.

`cinemaApi` chuyển DTO của API thành dữ liệu phù hợp với giao diện. `accountApi` phụ trách phiên đăng nhập, hồ sơ, lịch sử và hủy vé của thành viên. Các trang sử dụng TanStack Query để theo dõi trạng thái tải dữ liệu, tái sử dụng cache và làm mới dữ liệu liên quan sau thao tác ghi.

## 2. Điều hướng bằng React Router Data Router

Ứng dụng khai báo route object với `createBrowserRouter` trong `routes/router.jsx`. Trang con được hiển thị qua `Outlet` của layout tương ứng. Các trang nghiệp vụ khai báo `lazy: () => import(...)` để tải module trang khi người dùng truy cập. Router hiển thị trạng thái mở ứng dụng trong lúc khởi tạo và chuyển sang trang lỗi khi không thể mở route.

![Cây định tuyến front-end](diagrams/01-cay-dinh-tuyen.png)

`showtimeId` định danh suất chiếu qua các bước chọn ghế và nhập thông tin. `bookingId` định danh đơn trên trang thanh toán và kết quả. Nhánh quản trị dùng `AdminGuard` và giới hạn các trang theo vai trò phù hợp. Backend kiểm tra quyền đối với từng yêu cầu API.

## 3. Tổ chức các component chính

![Tổ chức component chính](diagrams/02-to-chuc-component.png)

- `CustomerLayout` chứa điều hướng desktop và di động, tìm kiếm phim và menu tài khoản. `ShowtimeSchedule` được dùng ở trang lịch chiếu chung và trang chi tiết phim.
- `SeatMap` thể hiện sơ đồ và trạng thái ghế. `ComboPicker` điều chỉnh số lượng bắp nước. Các thao tác cập nhật lựa chọn của luồng đặt vé.
- `Steps`, `Timer` và `Summary` trong `BookingParts.jsx` trình bày tiến trình, thời gian giữ và tổng tiền. `ResultPage` tạo ảnh QR từ token vé đã phát hành. `CancelBookingButton` xác nhận thao tác và làm mới cache sau khi hủy thành công.

## 4. Luồng dữ liệu Flux khi đặt vé

State nghiệp vụ phía client được giữ trong `BookingProvider`. Component phát `action` qua `dispatch`, `bookingReducer` tính state mới, rồi Context cung cấp state cho các component sử dụng `useBooking`. Lời gọi HTTP được thực hiện trong handler hoặc hook truy vấn. Reducer chỉ chuyển đổi state.

![Luồng dữ liệu Flux khi đặt vé](diagrams/03-luong-du-lieu-flux.png)

1. Khi chọn suất chiếu, `SHOWTIME_SELECTED` đặt lại lựa chọn của suất cũ nếu mã suất thay đổi.
2. `SEATS_SELECTED` và `COMBOS_SELECTED` cập nhật lựa chọn. Thay đổi lựa chọn làm mất hiệu lực bản giữ ghế và đơn đang lưu trong reducer.
3. Khi backend giữ ghế thành công, `HOLD_CREATED` lưu bản giữ ghế. `HOLD_EXPIRED` xóa lượt giữ, lựa chọn ghế và đơn hiện tại để người dùng chọn lại.
4. Sau khi nhập thông tin và tạo đơn, `CONTACT_SAVED` và `BOOKING_CREATED` cập nhật Context. Trang thanh toán và kết quả truy vấn theo `bookingId`. Hook `useBookingStatus` kiểm tra lại định kỳ khi giao dịch đang chờ và dừng khi có kết quả hoặc hết thời gian chờ.
5. Khi backend xác nhận và phát hành vé, trang kết quả hiển thị QR. `RESET` đưa reducer về trạng thái ban đầu khi người dùng rời luồng bằng nút về danh sách phim hoặc đặt lại vé.

## 5. Phân loại state và nơi lưu trữ

| Loại state | Nơi lưu | Ví dụ và lý do |
|---|---|---|
| Dữ liệu từ server | TanStack Query cache | Phim, suất chiếu, danh sách ghế, combo, chi tiết đơn, hồ sơ và lịch sử. Query key mô tả tài nguyên và bộ lọc. Sau khi hủy vé, các query liên quan được làm mới. |
| Bộ lọc có thể chia sẻ | URL qua `useSearchParams` | `q`, `status`, `cinemaId`, `movieId`, `date`, `format`, `timeSlot`, `page` tùy màn hình. Tải lại và điều hướng quay lại có thể khôi phục bộ lọc. Đổi bộ lọc đặt trang về 1. |
| State luồng đặt vé | `BookingContext` và `useReducer` | Suất chiếu, mã ghế, combo, lượt giữ, thông tin người nhận và đơn vừa tạo. Các màn hình chia sẻ cùng state qua provider. |
| State cục bộ | `useState`, `useRef`, React Hook Form | Slide đang hiển thị, menu đang mở, lựa chọn tạm của đặt vé nhanh, dữ liệu nhập, thông báo lỗi và khóa thao tác gửi trùng. |
| Phiên và khôi phục trong tab | Bộ nhớ ứng dụng, cookie backend và `sessionStorage` | Access token thành viên nằm trong bộ nhớ. Refresh token đi qua cookie do backend quản lý. `bookingSession` dùng `sessionStorage` cho token giữ ghế khách vãng lai và dữ liệu lựa chọn cần để khôi phục trong tab. |

## 6. Minh chứng giao diện và hiệu năng

Bộ ảnh bàn giao có hai nhóm `screenshots/desktop` (1280 px) và `screenshots/mobile` (360 px). Ảnh minh họa các bước từ tìm phim đến tra cứu vé và lịch sử đặt vé, sử dụng tài khoản và giao dịch mô phỏng trên môi trường kiểm thử.

Đo trên bản production chạy bằng Docker Compose local bằng preset Lighthouse Desktop tại `/movies`. Xem kết quả và điều kiện đo trong thư mục `lighthouse`. Kết quả local dùng làm minh chứng cho cấu hình đã kiểm thử.

**Mã nguồn đối chiếu** `apps/web/src/App.jsx`, `routes/router.jsx`, `components/CustomerLayout.jsx`, `components/ShowtimeSchedule.jsx`, `features/booking/context.jsx`, `features/booking/reducer.js`, `features/booking/use-booking-status.js`, `lib/booking-session.js` và các trang tương ứng.
