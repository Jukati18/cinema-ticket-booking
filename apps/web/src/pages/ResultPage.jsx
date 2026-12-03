import { errorText } from '../lib/api-errors';
import QRCode from 'qrcode';
import { useState, useEffect } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router';
import { useBookingStatus, isAwaitingPayment } from '../features/booking/use-booking-status';
import { Check, Clock3, CircleAlert, Ticket, Copy, ShieldCheck } from 'lucide-react';
import { cinemaApi, isMock } from '../lib/cinema-api';
import { money, showtime } from '../lib/format';
import { useBooking } from '../features/booking/context';
import { Steps, QueryState } from '../components/BookingParts';
import { Button } from '../components/ui/button';

export function Component() {
 const { bookingId } = useParams(); const navigate = useNavigate(); const { dispatch } = useBooking(); const [copyStatus, setCopyStatus] = useState('');
 const lookup = useLocation().state?.lookup;
 const query = useBookingStatus(bookingId,{enabled:!lookup});
 const [qr,setQr]=useState([]);
 const booking = lookup || query.data;
 const tickets = booking?.tickets; const success = booking?.status === 'confirmed'; const pending = isAwaitingPayment(booking); const Icon = pending ? Clock3 : success ? Check : CircleAlert;
 useEffect(()=>{
  let active=true;
  const issued=tickets?.filter(ticket=>ticket.status==='issued'&&ticket.qrToken)||[];
  Promise.all(issued.map(async ticket=>({seat:ticket.seatLabel,url:await QRCode.toDataURL(ticket.qrToken,{width:256,margin:3})})))
   .then(codes=>{if(active)setQr(codes);}).catch(()=>{if(active)setQr([]);});
  return ()=>{active=false;};
 },[tickets]);
 async function copyReference() { try { await navigator.clipboard.writeText(booking.reference); setCopyStatus('Đã sao chép mã đặt chỗ'); } catch { setCopyStatus('Không sao chép được. Bạn có thể chọn và sao chép mã bên trên'); } }
 return <><Steps step={4} />{query.timedOut&&<p role="status" className="notice">Chưa nhận được kết quả sau 30 giây. Đơn vẫn đang chờ xác nhận. <button onClick={query.checkAgain}>Kiểm tra lại</button></p>}<QueryState query={lookup?{isPending:false,isError:false}:query}>{booking && <section className="result"><div className="result-heading"><div className="status-icon"><Icon size={28} /></div><div role="status" aria-live="polite"><p className="eyebrow">{isMock ? 'Kết quả chạy thử' : 'Kết quả đặt vé'}</p><h1>{pending ? 'Đang xác nhận thanh toán' : success ? 'Chỗ ngồi đã sẵn sàng' : booking.status === 'expired' ? 'Lượt đặt vé đã hết hạn' : booking.status==='cancelled' ? 'Vé đã hủy' : 'Thanh toán chưa thành công'}</h1><p>{pending ? 'Vui lòng chờ hệ thống trả kết quả.' : success ? 'Đặt vé thành công. Lưu lại mã đặt chỗ của bạn.' : 'Bạn có thể chọn lại suất chiếu và ghế để bắt đầu lượt đặt mới.'}</p></div></div>
 {success && <div className="ticket-tabs"><span className="flex items-center gap-2"><Ticket size={18} />Vé vừa đặt</span><p className="muted text-xs mb-0">Mã đặt chỗ trong phiên demo</p></div>}
 <div className="digital-pass"><div className="pass-main"><div className="pass-label"><Ticket size={24} className="cyan" />CineVibe Digital Pass<span className="badge blue ml-auto">{booking.showtime.format}</span></div><div className="pass-content">{booking.movie.posterUrl && <img src={booking.movie.posterUrl} alt={`Poster ${booking.movie.title}`} width="160" height="240" />}<div className="min-w-0"><p className="eyebrow">{success ? 'Đặt chỗ đã xác nhận' : 'Thông tin lượt đặt'}</p><h2>{booking.movie.title}</h2><div className="pass-details"><p><small>RẠP CHIẾU</small>{booking.showtime.cinemaName}<br /><span className="cyan">{booking.showtime.roomName}</span></p><p><small>SUẤT CHIẾU</small>{showtime(booking.showtime.startsAt)}</p><p><small>GHẾ ĐÃ CHỌN</small><strong className="amber">{booking.seatIds.join(', ')}</strong></p><p><small>TỔNG THANH TOÁN</small><strong>{money(booking.totalAmount)}</strong></p></div></div></div>{booking.combos?.length > 0 && <div className="pass-combos"><h3>Bắp & nước đã đặt</h3>{booking.combos.map((c) => <p key={c.id}>{c.quantity} × {c.name} <strong>{money(c.quantity * c.price)}</strong></p>)}</div>}{booking.discountAmount>0 && <div className="summary-row"><span>Mã giảm giá {booking.promoCode}</span><span>−{money(booking.discountAmount)}</span></div>}<div className="pass-footer"><span>{booking.movie.durationMinutes} phút · {booking.showtime.format}</span><span>Giờ Việt Nam · VND</span></div></div><aside className="pass-stub"><ShieldCheck size={40} /><span className="badge blue mt-4">{pending ? 'ĐANG XÁC NHẬN' : success ? 'ĐẶT CHỖ THÀNH CÔNG' : 'ĐẶT CHỖ CHƯA HOÀN TẤT'}</span>{success ? <>{!lookup && qr.map(({seat,url})=><img key={seat} className="ticket-qr" src={url} width="220" height="220" alt={`Mã QR ghế ${seat}`}/>)}<div className="reference-box"><p className="eyebrow">Mã đặt chỗ</p><div className="result-code" aria-label="Mã đặt chỗ">{booking.reference}</div><Button variant="secondary" onClick={copyReference}><Copy size={16} />Sao chép mã</Button></div><p role="status">{copyStatus || 'Lưu mã này để đối chiếu trong bản chạy thử.'}</p></> : <p className="mt-6">{pending ? 'Kết quả sẽ tự cập nhật khi có phản hồi.' : 'Vui lòng tạo một lượt đặt mới để tiếp tục.'}</p>}</aside></div>
 {isMock && <p className="notice">Đây là dữ liệu demo trong phiên trình duyệt này. Không có vé thật, email thật hoặc giao dịch tiền. QR chỉ dùng minh họa, không có giá trị vào rạp.</p>}{booking?.status==='pending'&&booking?.paymentStatus==='failed'&&<Button onClick={async()=>{try{await cinemaApi.startPayment(bookingId,booking.paymentMethod,{retry:true});navigate(`/bookings/${bookingId}/payment`);}catch(error){setCopyStatus(errorText(error));}}}>Thử lại thanh toán</Button>}{copyStatus&&!success&&<p role="alert">{copyStatus}</p>}{!pending && <div className="actions"><Button onClick={() => { dispatch({ type: 'RESET' }); navigate('/movies'); }}>{success ? 'Về danh sách phim' : 'Đặt lại vé'}</Button></div>}</section>}</QueryState></>;
}
