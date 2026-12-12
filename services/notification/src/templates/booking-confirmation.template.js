const htmlEscapes = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => htmlEscapes[character]);
}

function formatShowtime(startTime) {
  return new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date(startTime));
}

export function renderBookingConfirmation(payload) {
  const showtime = formatShowtime(payload.showtime.startTime);
  const seats = payload.seatLabels.join(', ');
  const subjectMovieTitle = payload.showtime.movieTitle.replace(/[\r\n]+/g, ' ');
  const subject = `Xác nhận đặt vé ${payload.bookingCode} – ${subjectMovieTitle}`;
  const entryInstructions = payload.tickets
    ? 'Vui lòng xuất trình mã QR trong ảnh đính kèm tương ứng với từng ghế khi soát vé.'
    : 'Vui lòng giữ mã đặt chỗ để đối chiếu tại rạp.';

  const text = [
    `Xin chào ${payload.recipient.fullName},`,
    '',
    'Lượt đặt vé của bạn đã được xác nhận.',
    `Mã đặt chỗ: ${payload.bookingCode}`,
    `Phim: ${payload.showtime.movieTitle}`,
    `Rạp: ${payload.showtime.cinemaName}`,
    `Phòng: ${payload.showtime.auditoriumName}`,
    `Định dạng: ${payload.showtime.format}`,
    `Suất chiếu: ${showtime}`,
    `Ghế: ${seats}`,
    '',
    entryInstructions,
  ].join('\n');

  const html = `<!doctype html>
<html lang="vi">
  <body style="font-family:Arial,sans-serif;color:#1f2937;line-height:1.5">
    <main style="max-width:640px;margin:0 auto;padding:24px">
      <h1 style="font-size:24px">Xác nhận đặt vé</h1>
      <p>Xin chào ${escapeHtml(payload.recipient.fullName)},</p>
      <p>Lượt đặt vé của bạn đã được xác nhận.</p>
      <p style="font-size:18px"><strong>Mã đặt chỗ: ${escapeHtml(payload.bookingCode)}</strong></p>
      <table style="border-collapse:collapse;width:100%">
        <tr><th style="text-align:left;padding:6px">Phim</th><td style="padding:6px">${escapeHtml(payload.showtime.movieTitle)}</td></tr>
        <tr><th style="text-align:left;padding:6px">Rạp</th><td style="padding:6px">${escapeHtml(payload.showtime.cinemaName)}</td></tr>
        <tr><th style="text-align:left;padding:6px">Phòng</th><td style="padding:6px">${escapeHtml(payload.showtime.auditoriumName)}</td></tr>
        <tr><th style="text-align:left;padding:6px">Định dạng</th><td style="padding:6px">${escapeHtml(payload.showtime.format)}</td></tr>
        <tr><th style="text-align:left;padding:6px">Suất chiếu</th><td style="padding:6px">${escapeHtml(showtime)}</td></tr>
        <tr><th style="text-align:left;padding:6px">Ghế</th><td style="padding:6px">${escapeHtml(seats)}</td></tr>
      </table>
      <p>${entryInstructions}</p>
    </main>
  </body>
</html>`;

  return { subject, text, html };
}
