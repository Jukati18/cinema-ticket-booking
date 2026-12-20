const messages = {
 SEAT_NOT_SELECTABLE:'Một số ghế không còn khả dụng. Vui lòng chọn ghế khác.',
 INVALID_CREDENTIALS:'Email hoặc mật khẩu chưa đúng.', EMAIL_NOT_VERIFIED:'Email chưa được xác thực.',
 HOLD_ALREADY_USED:'Lượt giữ này đã được dùng để đặt vé.', PAYMENT_IN_PROGRESS:'Giao dịch đang được xử lý. Bạn có thể kiểm tra trạng thái đặt vé.',
 COMBO_NOT_AVAILABLE:'Combo này hiện không còn bán.', COMBO_QUANTITY_EXCEEDED:'Số lượng combo vượt quá giới hạn.',
 PRICE_CHANGED:'Giá đã thay đổi. Vui lòng kiểm tra lại đơn đặt vé.',
 VALIDATION_ERROR:'Thông tin chưa hợp lệ. Vui lòng kiểm tra các trường đã nhập.', INVALID_QUERY:'Điều kiện tìm kiếm chưa hợp lệ.',
 UNAUTHENTICATED:'Phiên đặt vé không còn hợp lệ. Vui lòng chọn lại ghế.', TOKEN_EXPIRED:'Phiên đăng nhập đã hết hạn.', TOKEN_INVALID:'Phiên đăng nhập không hợp lệ.', REFRESH_TOKEN_REUSED:'Phiên đăng nhập đã kết thúc.',
 FORBIDDEN:'Bạn không có quyền thực hiện thao tác này.', NOT_FOUND:'Không tìm thấy thông tin phù hợp hoặc bạn không có quyền xem.', BOOKING_NOT_FOUND:'Không tìm thấy vé khớp mã đặt chỗ và email.', EMAIL_ALREADY_EXISTS:'Email này đã được sử dụng.', PAYLOAD_TOO_LARGE:'Dữ liệu gửi lên quá lớn.', RATE_LIMITED:'Bạn thao tác quá nhanh. Vui lòng chờ rồi thử lại.', INTERNAL_ERROR:'Hệ thống đang gặp sự cố. Vui lòng thử lại sau.', UPSTREAM_UNAVAILABLE:'Dịch vụ thanh toán đang tạm gián đoạn.', UPSTREAM_TIMEOUT:'Dịch vụ chưa trả lời kịp. Vui lòng kiểm tra trạng thái trước khi thử lại.',
 SEAT_ALREADY_HELD:'Một số ghế vừa được khách khác giữ. Sơ đồ đã được tải lại, vui lòng chọn lại.', SEAT_ALREADY_BOOKED:'Một số ghế đã được bán. Vui lòng chọn ghế khác.', HOLD_EXPIRED:'Thời gian giữ ghế đã hết. Vui lòng chọn lại ghế.', BOOKING_ALREADY_PAID:'Đặt chỗ đã thanh toán. Bạn có thể xem vé.', ORPHAN_SEAT_NOT_ALLOWED:'Lựa chọn để lại ghế lẻ. Vui lòng chọn lại.', SEAT_LIMIT_EXCEEDED:'Mỗi lượt được chọn tối đa 8 ghế.', SHOWTIME_NOT_ON_SALE:'Suất chiếu này không còn mở bán.', CANCELLATION_NOT_ALLOWED:'Đặt chỗ này không đủ điều kiện hủy.', TICKET_ALREADY_USED:'Vé này đã được sử dụng.', PAYMENT_FAILED:'Thanh toán chưa thành công. Bạn có thể thử lại khi lượt giữ còn hạn.',
 INVALID_PAYMENT_METHOD:'Phương thức thanh toán chưa hợp lệ.', INVALID_SEATS:'Vui lòng chọn ghế hợp lệ và chọn đủ cặp ghế đôi.', INVALID_COMBO:'Combo hoặc số lượng chưa hợp lệ.', INVALID_PROMO:'Mã giảm giá không hợp lệ.', BOOKING_EXISTS:'Lượt giữ này đã có đặt chỗ. Vui lòng kiểm tra lượt đặt hiện tại.',
 CONFLICT:'Dữ liệu đang xung đột hoặc không thể thực hiện thao tác ở trạng thái hiện tại.', SHOWTIME_OVERLAP:'Suất chiếu bị trùng khung giờ với một suất khác trong cùng phòng chiếu.',
 TICKET_NOT_ELIGIBLE:'Đơn đặt vé chưa thanh toán hoặc chưa được xác nhận.', CHECK_IN_WINDOW_CLOSED:'Ngoài khung giờ check-in (mở trước 30 phút và đóng khi hết suất).',
 NETWORK_ERROR:'Không kết nối được máy chủ. Vui lòng kiểm tra mạng và thử lại.', REQUEST_TIMEOUT:'Yêu cầu quá thời gian chờ. Vui lòng kiểm tra trạng thái trước khi gửi lại.', INVALID_RESPONSE:'Dữ liệu hệ thống chưa đúng định dạng. Vui lòng thử lại sau.',
};
export function errorText(error) { return messages[error?.code] || 'Không thể hoàn tất thao tác. Vui lòng thử lại sau.'; }
export function fieldErrorText(detail) {
 const field=detail.field?.split('.').at(-1);
 return { fullName:'Kiểm tra lại họ và tên.', email:'Kiểm tra lại địa chỉ email.', phone:'Kiểm tra lại số điện thoại.' }[field] || 'Giá trị chưa hợp lệ. Vui lòng kiểm tra lại.';
}

const adminContextConflictMessages = {
 'cinema-save': 'Tên rạp đã tồn tại trong hệ thống.',
 'cinema-delete': 'Không thể xóa rạp đang có phòng chiếu. Vui lòng xóa hoặc ngừng hoạt động các phòng trước.',
 'screen-save': 'Tên phòng chiếu đã tồn tại trong rạp này.',
 'screen-delete': 'Không thể xóa phòng chiếu đang có suất chiếu. Bạn có thể chuyển phòng sang trạng thái Ngừng hoạt động.',
 'movie-delete': 'Không thể xóa phim đang có suất chiếu. Hãy chuyển trạng thái phim sang Ngừng chiếu (Đã kết thúc).',
 'genre-save': 'Tên thể loại đã tồn tại trong hệ thống.',
 'genre-delete': 'Không thể xóa thể loại đang được gắn với phim.',
 'showtime-open-sale': 'Không thể mở bán suất chiếu vì phòng chiếu chưa có ghế hoạt động hoặc chưa cấu hình giá vé cho định dạng này.',
 'showtime-transition': 'Chuyển trạng thái suất chiếu không hợp lệ. Vòng đời chỉ cho phép tiến một chiều.',
 'showtime-save': 'Không thể lưu suất chiếu (rạp/phòng/phim chưa kích hoạt, phòng chưa có ghế hoặc đã có vé đặt).',
 'showtime-delete': 'Không thể xóa suất chiếu đã bắt đầu/kết thúc hoặc đã phát sinh giữ chỗ/đặt vé.',
 'combo-save': 'Tên combo đã tồn tại trong hệ thống.',
 'combo-delete': 'Không thể xóa combo đã có trong đơn đặt vé. Hãy chuyển sang Ngừng bán.',
 'user-save': 'Không thể cập nhật thông tin tài khoản ở trạng thái hiện tại.',
 'booking-cancel': 'Không thể hủy đơn đặt vé này (vé đã sử dụng, đã hủy hoặc sát giờ chiếu).',
};

export function adminErrorText(error, context) {
 if (!error) return 'Không thể hoàn tất thao tác. Vui lòng thử lại sau.';
 if (error.status === 401 || ['UNAUTHENTICATED', 'TOKEN_EXPIRED', 'TOKEN_INVALID', 'REFRESH_TOKEN_REUSED'].includes(error.code)) {
  return 'Phiên đăng nhập quản trị đã hết hạn hoặc chưa hợp lệ. Vui lòng đăng nhập lại.';
 }
 if (error.status === 403 || error.code === 'FORBIDDEN') {
  if (context === 'check-in') {
   return 'Chỉ tài khoản Nhân viên (staff) hoặc Quản lý rạp (manager) mới được phép check-in vé.';
  }
  return 'Bạn không có quyền thực hiện thao tác này.';
 }
 if (error.code === 'TICKET_ALREADY_USED') {
  return 'Vé này đã được check-in trước đó hoặc đã bị hủy.';
 }
 if (error.code === 'TICKET_NOT_ELIGIBLE') {
  return 'Đơn đặt vé chưa thanh toán hoặc chưa được xác nhận, không thể check-in.';
 }
 if (error.code === 'CHECK_IN_WINDOW_CLOSED') {
  return 'Chưa tới khung giờ check-in hoặc suất chiếu đã kết thúc (check-in mở trước giờ chiếu 30 phút).';
 }
 if (error.code === 'CANCELLATION_NOT_ALLOWED') {
  return adminContextConflictMessages['booking-cancel'];
 }
 if (error.code === 'SHOWTIME_OVERLAP') {
  return messages.SHOWTIME_OVERLAP;
 }
 if (error.code === 'CONFLICT') {
  const detailCode = error.details?.[0]?.code;
  if (detailCode === 'duplicate_name') {
   if (context === 'cinema-save') return adminContextConflictMessages['cinema-save'];
   if (context === 'screen-save') return adminContextConflictMessages['screen-save'];
   if (context === 'genre-save') return adminContextConflictMessages['genre-save'];
   if (context === 'combo-save') return adminContextConflictMessages['combo-save'];
  }
  return (context && adminContextConflictMessages[context]) || messages.CONFLICT;
 }
 if (error.status === 400 || error.code === 'VALIDATION_ERROR') {
  const detailCode = error.details?.[0]?.code;
  if (detailCode === 'invalid_reference') return 'Dữ liệu tham chiếu không tồn tại hoặc không hợp lệ.';
  if (detailCode === 'invalid_time_range') return 'Thời gian kết thúc phải sau thời gian bắt đầu.';
  return messages.VALIDATION_ERROR;
 }
 if (error.status === 404 || error.code === 'NOT_FOUND') {
  if (context === 'check-in') {
   return 'Không tìm thấy vé hợp lệ hoặc vé thuộc rạp khác ngoài phạm vi phụ trách.';
  }
  return 'Không tìm thấy dữ liệu hoặc dữ liệu nằm ngoài phạm vi rạp được phân công.';
 }
 return errorText(error);
}
