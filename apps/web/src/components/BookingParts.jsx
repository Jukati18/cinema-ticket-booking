import { Clock3, ShieldCheck, Ticket } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useBooking } from '../features/booking/context';
import { money, showtime, countdown, remainingSeconds } from '../lib/format';
import { errorText } from '../lib/api-errors';
import { isMock } from '../lib/cinema-api';
export function Steps({ step }) { return <ol className="steps" aria-label="Tiến trình đặt vé">{['Chọn ghế & Bắp nước', 'Thông tin & Thanh toán', 'Nhận vé'].map((label, i) => <li key={label} className={i + 1 < Math.max(1,step-1) ? 'step-complete' : undefined} aria-current={Math.max(1,step-1) === i + 1 ? 'step' : undefined}><span className="step-number">{i + 1 < Math.max(1,step-1) ? '✓' : i + 1}</span>{label}</li>)}</ol>; }
export function Timer({ expiresAt, onExpire }) {
  const [remaining, setRemaining] = useState(() => remainingSeconds(expiresAt));
  useEffect(() => { const tick = () => { const seconds = remainingSeconds(expiresAt); setRemaining(seconds); if (!seconds) onExpire(); }; tick(); const timer = setInterval(tick, 1000); return () => clearInterval(timer); }, [expiresAt, onExpire]);
  return <p className="timer" role="timer" aria-label="Thời gian giữ ghế còn lại"><Clock3 size={16} />Giữ ghế còn {countdown(remaining)}</p>;
}
export function Summary({ show, seats = [], combos = [], total = 0, discount = 0, appliedCode, locked = false, onPromoChange, children }) {
 const booking=useBooking(); const [draft,setDraft]=useState(''); const [error,setError]=useState('');
 const code=appliedCode !== undefined ? appliedCode : booking?.promoCode || ''; const reduction=discount || (code==='GIAM20K' ? Math.min(total,20000) : 0);
  return <aside className="panel summary" aria-label="Tóm tắt đặt vé"><div className="summary-head">{show.movie.posterUrl && <img src={show.movie.posterUrl} alt={`Poster ${show.movie.title}`} className="summary-poster" width="88" height="128" />}<div><span className="badge blue">{show.format} · PHỤ ĐỀ</span><h2>{show.movie.title}</h2><p className="muted text-xs">{show.movie.durationMinutes} phút</p></div></div><p className="eyebrow">Chi tiết đặt vé</p><div className="summary-row"><span>Rạp</span><span>{show.cinemaName}</span></div><div className="summary-row"><span>Phòng</span><span>{show.roomName}</span></div><div className="summary-row"><span>Suất chiếu</span><span>{showtime(show.startsAt)}</span></div><div className="summary-row"><span>Ghế đã chọn</span><span>{seats.length ? seats.join(', ') : 'Chưa chọn'}</span></div>{combos.map((c) => <div className="summary-row" key={c.id}><span>{c.quantity} × {c.name}</span><span>{money(c.quantity * c.price)}</span></div>)}{!locked && isMock && booking && <div className="promo-entry"><label htmlFor="promo-code">Mã giảm giá</label><div><input id="promo-code" value={draft} placeholder="Nhập mã giảm giá" onChange={e=>setDraft(e.target.value)}/><button type="button" onClick={()=>{if(draft.trim().toUpperCase()==='GIAM20K'){if(onPromoChange)onPromoChange('GIAM20K');else booking.setPromoCode('GIAM20K');setError('');}else setError('Mã không hợp lệ. Mã demo: GIAM20K');}}>Áp dụng</button></div>{error&&<p role="alert">{error}</p>}{code&&<p>{code} <button type="button" onClick={()=>onPromoChange ? onPromoChange('') : booking.setPromoCode('')}>Gỡ</button></p>}</div>}{reduction>0 && <><div className="summary-row"><span>Tạm tính</span><span>{money(total)}</span></div><div className="summary-row cyan"><span>Giảm giá {code}</span><span>−{money(reduction)}</span></div></>}<div className="summary-row total"><span>Tổng thanh toán</span><span>{money(Math.max(0,total-reduction))}</span></div><p className="muted text-xs text-right">VND</p>{children}<div className="summary-note"><ShieldCheck size={20} className="amber shrink-0" /><span>Kiểm tra suất chiếu và ghế trước khi thanh toán. Giá được xác nhận khi giữ ghế.</span></div><div className="summary-note"><Ticket size={18} className="cyan shrink-0" /><span>Guest checkout · Không cần tài khoản</span></div></aside>;
}
export function QueryState({ query, children }) {
  if (query.isPending) return <p role="status">Đang tải dữ liệu…</p>;
  if (query.isError) return <div role="alert">
    {query.error?.code !== 'RATE_LIMITED' && query.error?.status !== 429 && <p>{errorText(query.error)}</p>}
    <button type="button" className="underline" onClick={() => query.refetch()}>Thử lại</button>
  </div>;
  return children;
}
