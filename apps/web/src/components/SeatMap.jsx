import { Heart, DoorOpen, X, Hourglass } from 'lucide-react';
import { toggleSeats } from '../features/booking/seats';
import { money } from '../lib/format';

const seatTypes = [
 { type: 'standard', label: 'Ghế thường', unit: '/ ghế' },
 { type: 'vip', label: 'VIP', unit: '/ ghế' },
 { type: 'couple', label: 'Ghế đôi', unit: '/ cặp' },
];

function fallbackLayout(seats) {
 if(seats.length&&seats.every(seat=>seat.rowPosition>0&&seat.columnPosition>0)){
  const cells=seats.map(seat=>({kind:'seat',row:seat.rowPosition-1,column:seat.columnPosition-1,columnSpan:seat.capacity||1,seatIds:[seat.id]}));
  const rowLabels=[...new Map(seats.map(seat=>[seat.rowPosition,{label:seat.row,row:seat.rowPosition-1}])).values()];
  return {rows:Math.max(...seats.map(seat=>seat.rowPosition)),columns:Math.max(...cells.map(cell=>cell.column+cell.columnSpan)),rowLabels,cells};
 }
 const labels = [...new Set(seats.map((s) => s.row))];
 const columns = Math.max(1, ...labels.map((row) => seats.filter((s) => s.row === row).length));
 return { rows: labels.length, columns, rowLabels: labels.map((label, row) => ({ label, row })), cells: labels.flatMap((label, row) => seats.filter((s) => s.row === label).map((seat, column) => ({ kind: 'seat', row, column, seatIds: [seat.id] }))) };
}
export default function SeatMap({ seats, layout, selected, onChange, disabled = false }) {
 const room = layout || fallbackLayout(seats);
 const seatsById = new Map(seats.map(seat => [seat.id, seat]));
 const pricesByType = new Map();
 for (const cell of room.cells) {
  if (cell.kind !== 'seat') continue;
  const group = cell.seatIds.map(id => seatsById.get(id));
  const type = group[0]?.type;
  if (!type) continue;
  const range = pricesByType.get(type) ?? { min: Infinity, max: -Infinity };
  if (group.every(seat => Number.isFinite(seat?.price))) {
   const total = group.reduce((sum, seat) => sum + seat.price, 0);
   range.min = Math.min(range.min, total);
   range.max = Math.max(range.max, total);
  }
  pricesByType.set(type, range);
 }
 const seatColumns = new Set(room.cells.filter((c) => c.kind === 'seat').flatMap((c) => Array.from({ length: c.columnSpan || 1 }, (_, i) => c.column + i)));
 const columnTracks = Array.from({ length: room.columns }, (_, i) => seatColumns.has(i) ? 36 : 18);
 const rowTracks = Array.from({ length: room.rows }, (_, i) => room.cells.some((c) => c.kind === 'seat' && c.row === i) ? 36 : room.cells.some((c) => c.kind === 'exit' && c.row === i) ? 28 : 8);
 const boardWidth = 32 + columnTracks.reduce((sum, width) => sum + width, 0) + (room.columns + 1) * 6;
 const compactWidth = 32 + columnTracks.reduce((sum, width) => sum + (width === 36 ? 26 : 13), 0) + (room.columns + 1) * 4;
 const gridColumns = columnTracks.map(width => `minmax(0, ${width}fr)`).join(' ');
 return <><div className="seat-scroll physical-room-scroll" tabIndex={0} role="region" aria-label="Sơ đồ rạp chiếu, có thể cuộn ngang"><div className="physical-room" style={{ minWidth: compactWidth, maxWidth: boardWidth }}><div className="seat-screen"><div className="screen" /><p className="screen-label">Màn hình</p></div><div className="auditorium-grid" role="group" aria-label="Sơ đồ chọn ghế" style={{ gridTemplateColumns: `16px ${gridColumns} 16px`, gridTemplateRows: rowTracks.map((height) => `${height}px`).join(' ') }}>
 {room.rowLabels?.map(({ label, row }) => <span key={`left-${label}`} className="row-label" style={{ gridColumn: 1, gridRow: row + 1 }}>{label}</span>)}
 {room.rowLabels?.map(({ label, row }) => <span key={`right-${label}`} className="row-label" style={{ gridColumn: room.columns + 2, gridRow: row + 1 }}>{label}</span>)}
 {room.cells.map((cell, index) => {
  const style = { gridColumn: `${cell.column + 2} / span ${cell.columnSpan || 1}`, gridRow: `${cell.row + 1} / span ${cell.rowSpan || 1}` };
  if (cell.kind === 'aisle') return <div key={`aisle-${index}`} className="floor-aisle" style={style} aria-hidden="true" />;
  if (cell.kind === 'exit') return <div key={`exit-${index}`} className="room-exit" style={style}><DoorOpen size={14} />{cell.label}</div>;
  if (cell.kind !== 'seat') return null;
  const group = cell.seatIds.map(id => seatsById.get(id));
  if (!group.length || group.some((s) => !s)) return null;
  const first = group[0]; const couple = first.type === 'couple';
  const sold = group.some((s) => s.status === 'sold'); const held = group.some((s) => s.status === 'held');
  const unavailable = group.some((s) => s.status !== 'available'); const pressed = group.every((s) => selected.includes(s.id));
  return <button key={cell.seatIds.join('-')} type="button" style={style} className={`seat physical-seat ${first.type} ${couple ? 'couple-pair' : ''} ${sold ? 'is-sold' : held ? 'is-held' : ''}`} disabled={disabled || unavailable} aria-label={`Ghế ${cell.seatIds.join('–')}, ${couple ? 'ghế đôi' : first.type === 'vip' ? 'VIP' : 'thường'}, ${unavailable ? 'không khả dụng' : 'còn trống'}`} aria-pressed={pressed} onClick={() => onChange(toggleSeats(selected, first, seats))}>{sold ? <X size={15} aria-hidden="true"/> : held ? <Hourglass size={13} aria-hidden="true"/> : couple ? <><Heart size={15} aria-hidden="true" /><span>{group.length===1?first.id:`${first.row}${group.map((s) => s.number).join('–')}`}</span></> : first.id}</button>;
 })}</div></div></div>
 <p className="seat-map-hint">Khoảng trống thể hiện lối đi hoặc vị trí không đặt ghế. Trên màn hình nhỏ, vuốt ngang để xem toàn bộ phòng.</p>
 {pricesByType.size > 0 && <section className="seat-price-guide" aria-label="Giá ghế theo loại">
  <ul className="seat-price-list">{seatTypes.map(({ type, label, unit }) => {
   const range = pricesByType.get(type);
   if (!range) return null;
   const price = Number.isFinite(range.min)
    ? (range.min === range.max ? money(range.min) : `${money(range.min)} – ${money(range.max)}`)
    : null;
   return <li key={type} className={`seat-price-card seat-price-${type}`}>
    <span className="seat-price-label">{type === 'couple' ? <Heart size={15} aria-hidden="true" /> : <i className={`dot ${type}`} aria-hidden="true" />}{label}</span>
    {price && <div><strong>{price}</strong> <small>{unit}</small></div>}
   </li>;
  })}</ul>
 </section>}
 <div className="legend seat-status-legend"><span><i className="dot selected" />Đang chọn</span><span><i className="dot unavailable" />Không khả dụng</span></div>
 {pricesByType.has('couple') && <p className="muted text-sm">Mỗi ghế đôi dành cho hai người.</p>}
 </>;
}
