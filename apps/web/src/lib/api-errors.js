const messages = {
 INVALID_CREDENTIALS:'Email hoặc mật khẩu chưa đúng.', EMAIL_NOT_VERIFIED:'Email chưa được xác thực.',
 HOLD_ALREADY_USED:'Lượt giữ này đã được dùng để đặt vé.', PAYMENT_IN_PROGRESS:'Giao dịch đang được xử lý. Bạn có thể kiểm tra trạng thái đặt vé.',
 COMBO_NOT_AVAILABLE:'Combo này hiện không còn bán.', COMBO_QUANTITY_EXCEEDED:'Số lượng combo vượt quá giới hạn.',
 PRICE_CHANGED:'Giá đã thay đổi. Vui lòng kiểm tra lại đơn đặt vé.',
 VALIDATION_ERROR:'Thông tin chưa hợp lệ. Vui lòng kiểm tra các trường đã nhập.', INVALID_QUERY:'Điều kiện tìm kiếm chưa hợp lệ.',
 UNAUTHENTICATED:'Phiên đặt vé không còn hợp lệ. Vui lòng chọn lại ghế.', TOKEN_EXPIRED:'Phiên đăng nhập đã hết hạn.', TOKEN_INVALID:'Phiên đăng nhập không hợp lệ.', REFRESH_TOKEN_REUSED:'Phiên đăng nhập đã kết thúc.',
 FORBIDDEN:'Bạn không có quyền thực hiện thao tác này.', NOT_FOUND:'Không tìm thấy thông tin phù hợp hoặc bạn không có quyền xem.', BOOKING_NOT_FOUND:'Không tìm thấy vé khớp mã đặt chỗ và email.', EMAIL_ALREADY_EXISTS:'Email này đã được sử dụng.', PAYLOAD_TOO_LARGE:'Dữ liệu gửi lên quá lớn.', RATE_LIMITED:'Bạn thao tác quá nhanh. Vui lòng chờ rồi thử lại.', INTERNAL_ERROR:'Hệ thống đang gặp sự cố. Vui lòng thử lại sau.', UPSTREAM_UNAVAILABLE:'Dịch vụ thanh toán đang tạm gián đoạn.', UPSTREAM_TIMEOUT:'Dịch vụ chưa trả lời kịp. Vui lòng kiểm tra trạng thái trước khi thử lại.',
 SEAT_ALREADY_HELD:'Một số ghế vừa được khách khác giữ. Sơ đồ đã được tải lại, vui lòng chọn lại.', SEAT_ALREADY_BOOKED:'Một số ghế đã được bán. Vui lòng chọn ghế khác.', HOLD_EXPIRED:'Thời gian giữ ghế đã hết. Vui lòng chọn lại ghế.', BOOKING_ALREADY_PAID:'Đặt chỗ đã thanh toán. Bạn có thể xem vé.', ORPHAN_SEAT_NOT_ALLOWED:'Lựa chọn để lại ghế lẻ. Vui lòng chọn lại.', SEAT_LIMIT_EXCEEDED:'Mỗi lượt được chọn tối đa 8 ghế.', SHOWTIME_NOT_ON_SALE:'Suất chiếu này không còn mở bán.', CANCELLATION_NOT_ALLOWED:'Đặt chỗ này không đủ điều kiện hủy.', TICKET_ALREADY_USED:'Vé này đã được sử dụng.', PAYMENT_FAILED:'Thanh toán chưa thành công. Bạn có thể thử lại khi lượt giữ còn hạn.',
 INVALID_PAYMENT_METHOD:'Phương thức thanh toán chưa hợp lệ.', INVALID_SEATS:'Vui lòng chọn ghế hợp lệ và chọn đủ cặp ghế đôi.', INVALID_COMBO:'Combo hoặc số lượng chưa hợp lệ.', INVALID_PROMO:'Mã giảm giá không hợp lệ.', BOOKING_EXISTS:'Lượt giữ này đã có đặt chỗ. Vui lòng kiểm tra lượt đặt hiện tại.',
 NETWORK_ERROR:'Không kết nối được máy chủ. Vui lòng kiểm tra mạng và thử lại.', REQUEST_TIMEOUT:'Yêu cầu quá thời gian chờ. Vui lòng kiểm tra trạng thái trước khi gửi lại.', INVALID_RESPONSE:'Dữ liệu hệ thống chưa đúng định dạng. Vui lòng thử lại sau.',
};
export function errorText(error) { return messages[error?.code] || 'Không thể hoàn tất thao tác. Vui lòng thử lại sau.'; }
export function fieldErrorText(detail) {
 const field=detail.field?.split('.').at(-1);
 return { fullName:'Kiểm tra lại họ và tên.', email:'Kiểm tra lại địa chỉ email.', phone:'Kiểm tra lại số điện thoại.' }[field] || 'Giá trị chưa hợp lệ. Vui lòng kiểm tra lại.';
}
