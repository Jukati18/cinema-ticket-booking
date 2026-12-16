import { Clock3, ShieldCheck, Ticket } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useBooking } from '../features/booking/context';
import { money, screeningRoomName, showtime, countdown, remainingSeconds } from '../lib/format';
import { errorText } from '../lib/api-errors';
import { isMock } from '../lib/cinema-api';
export function Steps({ step }) { return <ol className="steps" aria-label="Tiến trình đặt vé">{['Thông tin khách hàng', 'Thanh toán', 'Thông tin vé'].map((label, i) => <li key={label} className={i + 1 < step ? 'step-complete' : undefined} aria-current={step === i + 1 ? 'step' : undefined}><span className="step-number">{i + 1 < step ? '✓' : i + 1}</span>{label}</li>)}</ol>; }
export function Timer({ expiresAt, onExpire }) {
  const [remaining, setRemaining] = useState(() => remainingSeconds(expiresAt));
  useEffect(() => { const tick = () => { const seconds = remainingSeconds(expiresAt); setRemaining(seconds); if (!seconds) onExpire(); }; tick(); const timer = setInterval(tick, 1000); return () => clearInterval(timer); }, [expiresAt, onExpire]);
  return <p className="timer" role="timer" aria-label="Thời gian giữ ghế còn lại"><Clock3 size={16} />Giữ ghế còn {countdown(remaining)}</p>;
}
export function Summary({ show, seats = [], combos = [], total = 0, discount = 0, appliedCode, locked = false, onPromoChange, hold, onExpire, children }) {
 const booking=useBooking(); const [draft,setDraft]=useState(''); const [error,setError]=useState('');
 const code=appliedCode !== undefined ? appliedCode : booking?.promoCode || ''; const reduction=discount || (code==='GIAM20K' ? Math.min(total,20000) : 0);
 const comboAmount = combos.reduce((sum, combo) => sum + combo.quantity * combo.price, 0);
 const seatTypeNames = { standard: 'Ghế thường', vip: 'Ghế VIP', couple: 'Ghế đôi' };
  return <aside className="panel summary" aria-label="Tóm tắt đặt vé"><div className="summary-head">{show.movie.posterUrl && <img src={show.movie.posterUrl} alt={`Poster ${show.movie.title}`} className="summary-poster" width="88" height="128" loading="lazy" />}<div><span className="badge blue">{show.format} · PHỤ ĐỀ</span><h2>{show.movie.title}</h2><p className="muted text-xs">{show.movie.durationMinutes} phút</p></div></div>{hold && <Timer expiresAt={hold.expiresAt} onExpire={onExpire} />}<p className="eyebrow">Chi tiết đặt vé</p><div className="summary-venue">
    <strong>{show.cinemaName}</strong>
    {hold && show.cinema?.address && <p className="muted text-sm">{show.cinema.address}</p>}
  </div>
  <table className="checkout-seat-table booking-info-table" aria-label="Thông tin suất chiếu">
    <tbody>
      {hold && show.movie.ageRating && <tr><th scope="row">Phân loại độ tuổi</th><td>{show.movie.ageRating}</td></tr>}
      <tr><th scope="row">Rạp chiếu</th><td>{screeningRoomName(show.roomName)}</td></tr>
      <tr><th scope="row">Suất chiếu</th><td>{showtime(show.startsAt)}</td></tr>
      {hold?.seats?.length > 0 && <tr><th scope="row">Số chỗ</th><td>{hold.seats.reduce((count, seat) => count + (seat.capacity ?? 1), 0)}</td></tr>}
      {hold?.seats?.length > 0 ? <tr><th scope="row">Ghế và loại ghế</th><td>
        {hold.seats.map(seat => <div key={seat.id}>{seat.label} · {seatTypeNames[seat.type] ?? 'Ghế'}</div>)}
      </td></tr> : <tr><th scope="row">Ghế đã chọn</th><td>{seats.length ? seats.join(', ') : 'Chưa chọn'}</td></tr>}
    </tbody>
  </table>
  <table className="checkout-seat-table booking-price-table" aria-label="Chi tiết giá tiền">
    <thead><tr><th scope="col">Khoản tiền</th><th scope="col">Thành tiền</th></tr></thead>
    <tbody>
      <tr><th scope="row">Tiền vé</th><td>{money(hold?.seatAmount ?? total - comboAmount)}</td></tr>
      <tr><th scope="row">Tiền bắp nước
        {combos.map(combo => <small key={combo.id}>{combo.quantity} × {combo.name}</small>)}
      </th><td>{money(comboAmount)}</td></tr>
    </tbody>
  </table>
  {!locked && isMock && booking && <div className="promo-entry"><label htmlFor="promo-code">Mã giảm giá</label><div><input id="promo-code" value={draft} placeholder="Nhập mã giảm giá" onChange={e=>setDraft(e.target.value)}/><button type="button" onClick={()=>{if(draft.trim().toUpperCase()==='GIAM20K'){if(onPromoChange)onPromoChange('GIAM20K');else booking.setPromoCode('GIAM20K');setError('');}else setError('Mã không hợp lệ. Mã demo: GIAM20K');}}>Áp dụng</button></div>{error&&<p role="alert">{error}</p>}{code&&<p>{code} <button type="button" onClick={()=>onPromoChange ? onPromoChange('') : booking.setPromoCode('')}>Gỡ</button></p>}</div>}{reduction>0 && <><div className="summary-row"><span>Tạm tính</span><span>{money(total)}</span></div><div className="summary-row cyan"><span>Giảm giá {code}</span><span>−{money(reduction)}</span></div></>}<div className="summary-row total"><span>Tổng thanh toán</span><span>{money(Math.max(0,total-reduction))}</span></div><p className="muted text-xs text-right">VND</p>{children}<div className="summary-note"><ShieldCheck size={20} className="amber shrink-0" /><span>Kiểm tra suất chiếu và ghế trước khi thanh toán. Giá được xác nhận khi giữ ghế.</span></div><div className="summary-note"><Ticket size={18} className="cyan shrink-0" /><span>Guest checkout · Không cần tài khoản</span></div></aside>;
}
export function QueryState({ query, children }) {
  if (query.isPending) return <p role="status">Đang tải dữ liệu…</p>;
  if (query.isError) return <div role="alert">
    <p>{errorText(query.error)}</p>
    <button type="button" className="underline" onClick={() => query.refetch()}>Thử lại</button>
  </div>;
  return children;
}
