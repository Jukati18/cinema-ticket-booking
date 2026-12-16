import { errorText } from '../lib/api-errors';
import CancelBookingButton from '../components/CancelBookingButton';
import { useAccount } from '../features/auth/use-account';
import QRCode from 'qrcode';
import { useState, useEffect } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useBookingStatus, isAwaitingPayment } from '../features/booking/use-booking-status';
import { Check, Clock3, CircleAlert, Ticket, Copy, ShieldCheck } from 'lucide-react';
import { cinemaApi, isMock } from '../lib/cinema-api';
import { money, screeningRoomName, showtime } from '../lib/format';
import { useBooking } from '../features/booking/context';
import { Steps, QueryState } from '../components/BookingParts';
import { Button } from '../components/ui/button';

export function Component() {
 const { bookingId } = useParams(); const navigate = useNavigate(); const { dispatch } = useBooking(); const [copyStatus, setCopyStatus] = useState('');
 const account = useAccount();
 const lookup = useLocation().state?.lookup;
 const client = useQueryClient();
 const query = useBookingStatus(bookingId,{enabled:!lookup});
 const [qr,setQr]=useState([]);
 const [retrying,setRetrying]=useState(false);
 const [retryError,setRetryError]=useState('');
 const booking = lookup || query.data;
 const combos = booking?.combos ?? [];
 const comboTotal = combos.reduce((sum, combo) => sum + (combo.lineAmount ?? combo.quantity * combo.price), 0);
 const ticketTotal = booking?.seatsAmount ?? (booking?.subtotalAmount ?? booking?.totalAmount) - comboTotal;
 const tickets = booking?.tickets; const success = booking?.status === 'confirmed'; const pending = isAwaitingPayment(booking); const Icon = pending ? Clock3 : success ? Check : CircleAlert;
 const canRetryPayment = !lookup && booking?.status === 'pending' && booking.paymentStatus === 'failed';
 async function retryPayment() {
  setRetrying(true);
  setRetryError('');
  try {
   await cinemaApi.startPayment(bookingId, booking.paymentMethod, { retry: true });
  } catch (error) {
   if (!['PAYMENT_IN_PROGRESS', 'BOOKING_ALREADY_PAID'].includes(error.code)) {
    setRetryError(errorText(error));
    return;
   }
  } finally {
   setRetrying(false);
  }
  // Let the payment screen fetch the new attempt before deciding whether to poll.
  void client.invalidateQueries({ queryKey: ['booking', bookingId], refetchType: 'none' });
  navigate(`/bookings/${bookingId}/payment`, { replace: true });
 }
 useEffect(()=>{
  let active=true;
  const issued=tickets?.filter(ticket=>ticket.status==='issued'&&ticket.qrToken)||[];
  Promise.all(issued.map(async ticket=>({seat:ticket.seatLabel,url:await QRCode.toDataURL(ticket.qrToken,{width:256,margin:3})})))
   .then(codes=>{if(active)setQr(codes);}).catch(()=>{if(active)setQr([]);});
  return ()=>{active=false;};
 },[tickets]);
 async function copyReference() { try { await navigator.clipboard.writeText(booking.reference); setCopyStatus('Đã sao chép mã đặt chỗ'); } catch { setCopyStatus('Không sao chép được. Bạn có thể chọn và sao chép mã bên trên'); } }
 return <><Steps step={3} />{query.timedOut&&<p role="status" className="notice">Chưa nhận được kết quả sau 30 giây. Đơn vẫn đang chờ xác nhận. <button onClick={query.checkAgain}>Kiểm tra lại</button></p>}<QueryState query={lookup?{isPending:false,isError:false}:query}>{booking && <section className="result"><div className="result-heading"><div className="status-icon"><Icon size={28} /></div><div role="status" aria-live="polite"><p className="eyebrow">{isMock ? 'Kết quả chạy thử' : 'Kết quả đặt vé'}</p><h1>{pending ? 'Đang xác nhận thanh toán' : success ? 'Chỗ ngồi đã sẵn sàng' : booking.status === 'expired' ? 'Lượt đặt vé đã hết hạn' : booking.status==='cancelled' ? 'Vé đã hủy' : 'Thanh toán chưa thành công'}</h1><p>{pending ? 'Vui lòng chờ hệ thống trả kết quả.' : success ? 'Đặt vé thành công. Lưu lại mã đặt chỗ của bạn.' : 'Bạn có thể chọn lại suất chiếu và ghế để bắt đầu lượt đặt mới.'}</p></div></div>
 <div className="digital-pass"><div className="pass-main">
  <div className="pass-label"><Ticket size={24} className="cyan" />CineVibe Digital Pass<span className="badge blue ml-auto">{booking.showtime.format}</span></div>
  <div className="pass-content">
   {booking.movie.posterUrl && <img src={booking.movie.posterUrl} alt={'Poster ' + booking.movie.title} width="160" height="240" loading="lazy" />}
   <div className="pass-information">
    <p className="eyebrow">{success ? 'Đặt chỗ đã xác nhận' : 'Thông tin lượt đặt'}</p>
    <h2>{booking.movie.title}</h2>
    <div className="pass-details">
     <p><small>ĐỊA ĐIỂM</small>{booking.showtime.cinemaName}<br /><span className="cyan">{screeningRoomName(booking.showtime.roomName)}</span></p>
     <p><small>SUẤT CHIẾU</small>{showtime(booking.showtime.startsAt)}</p>
     <p><small>GHẾ ĐÃ CHỌN</small><strong className="amber">{booking.seatIds.join(', ')}</strong></p>
     {booking.movie.durationMinutes > 0 && <p><small>THỜI LƯỢNG</small>{booking.movie.durationMinutes} phút</p>}
    </div>
    <dl className="pass-prices" aria-label="Chi tiết giá tiền">
     <div><dt>Tiền vé</dt><dd>{money(ticketTotal)}</dd></div>
     {combos.map((combo) => <div key={combo.id ?? combo.name}>
      <dt>{combo.quantity} × {combo.name}</dt><dd>{money(combo.lineAmount ?? combo.quantity * combo.price)}</dd>
     </div>)}
     {booking.discountAmount > 0 && <div><dt>Mã giảm giá {booking.promoCode}</dt><dd>−{money(booking.discountAmount)}</dd></div>}
     <div className="pass-total"><dt>{success ? 'Đã thanh toán' : 'Tổng thanh toán'}</dt><dd>{money(booking.totalAmount)}</dd></div>
    </dl>
   </div>
  </div>
 </div><aside className="pass-stub"><ShieldCheck size={40} /><span className="badge blue mt-4">{pending ? 'ĐANG XÁC NHẬN' : success ? 'ĐẶT CHỖ THÀNH CÔNG' : 'ĐẶT CHỖ CHƯA HOÀN TẤT'}</span>{success ? <>{!lookup && qr.map(({seat,url})=><img key={seat} className="ticket-qr" src={url} width="220" height="220" alt={`Mã QR ghế ${seat}`}/>)}<div className="reference-box"><p className="eyebrow">Mã đặt chỗ</p><div className="result-code" aria-label="Mã đặt chỗ">{booking.reference}</div><Button variant="secondary" onClick={copyReference}><Copy size={16} />Sao chép mã</Button></div><p role="status">{copyStatus || 'Lưu mã này để tra cứu vé.'}</p></> : <p className="mt-6">{pending ? 'Kết quả sẽ tự cập nhật khi có phản hồi.' : 'Vui lòng tạo một lượt đặt mới để tiếp tục.'}</p>}</aside></div>
 {isMock && <p className="notice">Đây là dữ liệu demo trong phiên trình duyệt này. Không có vé thật, email thật hoặc giao dịch tiền. QR chỉ dùng minh họa, không có giá trị vào rạp.</p>}{canRetryPayment && <Button disabled={retrying} onClick={retryPayment}>{retrying ? 'Đang thử lại…' : 'Thử lại thanh toán'}</Button>}{retryError && <p role="alert">{retryError}</p>}{!pending && <div className="actions">{!lookup && account?.user.role === 'customer' && <CancelBookingButton bookingId={bookingId} status={booking.status} startsAt={booking.showtime.startsAt} />}<Button onClick={() => { dispatch({ type: 'RESET' }); navigate('/movies'); }}>{success ? 'Về danh sách phim' : 'Đặt lại vé'}</Button></div>}</section>}</QueryState></>;
}
