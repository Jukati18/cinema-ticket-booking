# SCRUM-56 · Bàn giao chương Kiến trúc front-end

- `kien-truc-front-end.md` là nội dung chương báo cáo, có cây route, sơ đồ component, luồng Flux và bảng phân loại state.
- `diagrams` chứa tệp draw.io ba trang có thể chỉnh sửa và ba ảnh PNG xuất ở tỷ lệ 2×.
- `screenshots/desktop` và `screenshots/mobile` chứa hai bộ ảnh PNG ở viewport 1280 px và 360 px. Ảnh được chụp ở tỷ lệ điểm ảnh 2× để rõ chữ khi đưa vào PDF.
- `lighthouse` chứa ảnh điểm, báo cáo HTML và dữ liệu JSON của lần đo Lighthouse Desktop.

| Ảnh | Chú thích đề xuất |
|---|---|
| `01-home` | Trang chủ với phim nổi bật và điều hướng khách hàng. |
| `02-movie-detail` | Trang chi tiết phim với thông tin do API cung cấp. |
| `03-showtimes` | Lịch chiếu với bộ lọc ngày, phim, rạp, định dạng và khung giờ. |
| `04-seat-selection` | Sơ đồ ghế và tổng tiền tạm tính khi chọn ghế. |
| `05-concessions` | Chọn số lượng combo và cập nhật tổng tiền. |
| `06-checkout` | Biểu mẫu người nhận vé và phương thức thanh toán. |
| `07-payment` | Trang theo dõi giao dịch mô phỏng qua backend. |
| `08-digital-ticket` | Vé điện tử với thông tin suất chiếu và chi tiết giá. |
| `09-ticket-qr` | Mã QR và mã đặt chỗ do giao dịch kiểm thử tạo ra. |
| `10-ticket-lookup` | Tra cứu vé theo mã đặt chỗ và email. |
| `11-profile` | Hồ sơ của tài khoản demo. |
| `12-booking-history` | Lịch sử đặt vé và thao tác hủy vé của thành viên. |

Code đối chiếu với `main` tại `be0ec53`. Ảnh giao diện sử dụng production build local và dữ liệu demo. Bộ ảnh đã cập nhật bản sửa căn giữa sơ đồ ghế trên mobile sau khi phát hiện vấn đề lúc chụp.

Lighthouse Desktop đo tại `http://localhost:5173/movies` trước bản chỉnh riêng cho trang chọn ghế. Kết quả Performance 99/100, LCP 0,9 giây, TBT 0 ms và CLS 0,002. Chưa có URL triển khai cloud để đối chiếu, vì vậy tài liệu ghi rõ môi trường local.
