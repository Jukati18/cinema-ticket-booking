import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { cinemaApi, isMock } from '../lib/cinema-api';
import { useBooking } from '../features/booking/context';
import { Summary, QueryState } from '../components/BookingParts';
import SeatMap from '../components/SeatMap';
import { Button } from '../components/ui/button';
import { CalendarDays, Film } from 'lucide-react';
import { money, screeningRoomName, showtime } from '../lib/format';
import ComboPicker from '../components/ComboPicker';
import { errorText } from '../lib/api-errors';
export function Component() {
  const { showtimeId } = useParams(); const navigate = useNavigate(); const client = useQueryClient(); const { state, dispatch, promoCode } = useBooking();
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [scenario, setScenario] = useState('success');
  const show = useQuery({ queryKey: ['showtime', showtimeId], queryFn: () => cinemaApi.getShowtime(showtimeId) });
  const menu = useQuery({ queryKey: ['combos',show.data?.cinemaId], queryFn: () => cinemaApi.getCombos(show.data.cinemaId), enabled: Boolean(show.data?.cinemaId) });
  const map = useQuery({
    queryKey: ['seats', showtimeId],
    queryFn: ({ signal }) => cinemaApi.getSeats(showtimeId, signal),
    refetchInterval: query => query.state.status === 'error' ? false : 30_000,
  });
  useEffect(() => { dispatch({ type: 'SHOWTIME_SELECTED', id: showtimeId }); }, [dispatch, showtimeId]);
  const ids = state.showtimeId === showtimeId ? state.seatIds : [];
  const selected = ids.filter((id) => map.data?.seats.some((s) => s.id === id && s.status === 'available'));
  const total = map.data?.seats.filter((s) => selected.includes(s.id)).reduce((sum, s) => sum + s.price, 0) || 0;
  const comboLines = (menu.data || []).filter((c) => state.comboItems.some((v) => v.comboId === c.id)).map((c) => ({ ...c, quantity: state.comboItems.find((v) => v.comboId === c.id).quantity }));
  const comboAmount = comboLines.reduce((sum, c) => sum + c.quantity * c.price, 0);
  const subtotal = total + comboAmount;
  const estimate = isMock && promoCode === 'GIAM20K' ? Math.max(0, subtotal - 20_000) : subtotal;
  async function hold() {
    if (busy) return; setBusy(true); setError('');
    try { const result = await cinemaApi.createHold({ showtimeId, seatIds: selected, comboItems: state.comboItems, promoCode, scenario }); dispatch({ type: 'HOLD_CREATED', hold: result }); navigate(`/booking/${showtimeId}/checkout?hold=${encodeURIComponent(result.id)}`); }
    catch (e) { setError(errorText(e)); dispatch({ type: 'SEATS_SELECTED', ids: [] }); await client.invalidateQueries({ queryKey: ['seats', showtimeId] }); }
    finally { setBusy(false); }
  }
  return <div className="seat-selection-page">
    <div className="page-heading">
      <h1>Chọn chỗ ngồi của bạn</h1>
      <p className="muted">Ghế được giữ sau khi bạn bấm Đặt vé.</p>
    </div>
    <QueryState query={show}><QueryState query={map}>
      {show.data && map.data && <>
        <div className="booking-grid seat-selection-grid">
          <section className="panel">
            <div className="seat-room">
              <Film size={28} className="cyan shrink-0" />
              <div>
                <span className="badge red">{show.data.cinemaName}</span>
                <h2 className="mt-3 mb-0">Sơ đồ {screeningRoomName(show.data.roomName)}</h2>
                <p className="flex items-center gap-2"><CalendarDays size={14} />{showtime(show.data.startsAt)} · {show.data.format}</p>
              </div>
            </div>
            <SeatMap seats={map.data.seats} layout={map.data.layout} selected={selected}
              disabled={busy || map.isError} onChange={(next) => {
                setError('');
                dispatch({ type: 'SEATS_SELECTED', ids: next });
              }} />
            {selected.length !== ids.length && <p className="notice" role="status">Trạng thái ghế đã thay đổi. Vui lòng kiểm tra lựa chọn.</p>}
            {isMock && <details className="dev-tools">
              <summary>Tình huống chạy thử</summary>
              <label htmlFor="hold-scenario" className="mt-3">Kết quả giữ ghế giả lập</label>
              <select id="hold-scenario" value={scenario} onChange={(event) => setScenario(event.target.value)}>
                <option value="success">Giữ ghế thành công · 7 phút</option>
                <option value="conflict">Ghế bị khách khác giữ</option>
                <option value="expired">Giữ ghế chỉ 8 giây để thử hết hạn</option>
              </select>
            </details>}
          </section>
          <section className="panel seat-selection-combos" aria-label="Bắp và nước">
            <QueryState query={menu}>
              <ComboPicker menu={menu.data || []} value={state.comboItems}
                onChange={(items) => dispatch({ type: 'COMBOS_SELECTED', items })} disabled={busy} />
            </QueryState>
            {isMock && <Summary show={show.data} seats={selected} combos={comboLines} total={subtotal} />}
          </section>
        </div>
        <aside className="seat-booking-bar" aria-label="Tóm tắt nhanh">
          <div className="shell seat-booking-bar-inner">
            <div className="seat-booking-bar-details">
              <h2 className="movie-title">{show.data.movie.title}</h2>
              <p>{show.data.cinemaName} · {screeningRoomName(show.data.roomName)} · {showtime(show.data.startsAt)}</p>
              <p><strong>Ghế</strong> {selected.length ? selected.join(', ') : 'Chưa chọn'}</p>
              {comboLines.length > 0 && <p><strong>Bắp nước</strong> {comboLines.map(combo => combo.quantity + ' × ' + combo.name).join(', ')}</p>}
            </div>
            <div className="seat-booking-bar-actions">
              <p aria-live="polite"><span>Tạm tính</span> <strong>{money(estimate)}</strong></p>
              <Button disabled={!selected.length || busy || (state.comboItems.length > 0 && !menu.isSuccess)} onClick={hold}>
                {busy ? 'Đang giữ ghế…' : isMock ? ('Tiếp tục với ' + selected.length + ' ghế') : 'Đặt vé'}
              </Button>
              <button type="button" className="seat-booking-change" disabled={busy} onClick={() => navigate('/movies')}>Đổi suất chiếu</button>
            </div>
            {error && <p className="error seat-booking-error" role="alert">{error}</p>}
          </div>
        </aside>
      </>}
    </QueryState></QueryState>
  </div>;
}
