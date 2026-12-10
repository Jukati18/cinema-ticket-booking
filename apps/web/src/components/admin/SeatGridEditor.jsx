import { useMemo, useState } from 'react';
import { Ban, CheckCircle2, Heart } from 'lucide-react';
import { Button } from '@/components/ui/button';

export function buildSeatMatrix(rowCount, columnCount) {
  const rows = Math.max(1, Math.min(20, Number(rowCount) || 1));
  const cols = Math.max(1, Math.min(24, Number(columnCount) || 1));
  const seats = [];
  for (let r = 1; r <= rows; r += 1) {
    const rowLabel = String.fromCharCode(64 + r);
    for (let c = 1; c <= cols; c += 1) {
      const seatNumber = String(c).padStart(2, '0');
      seats.push({
        id: `${rowLabel}-${seatNumber}`,
        label: `${rowLabel}${seatNumber}`,
        rowLabel,
        seatNumber,
        rowPosition: r,
        columnPosition: c,
        type: 'standard',
        isActive: true,
      });
    }
  }
  return seats;
}

const NEXT_TYPE = {
  standard: 'vip',
  vip: 'couple',
  couple: 'standard',
};

const TYPE_LABELS = {
  standard: 'Thường',
  vip: 'VIP',
  couple: 'Ghế đôi',
};

const TOOLS = [
  { id: 'cycle', label: 'Đổi loại ghế (Thường → VIP → Đôi)' },
  { id: 'standard', label: 'Đặt Thường' },
  { id: 'vip', label: 'Đặt VIP' },
  { id: 'couple', label: 'Đặt Ghế đôi' },
  { id: 'toggle-active', label: 'Bật/Tắt bảo trì' },
];

export function SeatGridEditor({ seats, onChange, disabled = false }) {
  const [tool, setTool] = useState('cycle');

  const { rowGroups, maxCol, stats } = useMemo(() => {
    const byRow = new Map();
    let maxColumn = 1;
    let activeCount = 0;
    let disabledCount = 0;
    let standardCount = 0;
    let vipCount = 0;
    let coupleCount = 0;

    for (const seat of seats) {
      maxColumn = Math.max(maxColumn, seat.columnPosition || 1);
      if (seat.isActive) activeCount += 1;
      else disabledCount += 1;

      if (seat.type === 'vip') vipCount += 1;
      else if (seat.type === 'couple') coupleCount += 1;
      else standardCount += 1;

      const key = seat.rowPosition;
      if (!byRow.has(key)) {
        byRow.set(key, { rowPosition: key, rowLabel: seat.rowLabel, items: [] });
      }
      byRow.get(key).items.push(seat);
    }

    const sortedRows = [...byRow.values()]
      .sort((a, b) => a.rowPosition - b.rowPosition)
      .map((group) => ({
        ...group,
        items: group.items.sort((a, b) => a.columnPosition - b.columnPosition),
      }));

    return {
      rowGroups: sortedRows,
      maxCol: maxColumn,
      stats: {
        total: seats.length,
        activeCount,
        disabledCount,
        standardCount,
        vipCount,
        coupleCount,
      },
    };
  }, [seats]);

  function handleSeatClick(target) {
    if (disabled) return;
    onChange(
      seats.map((seat) => {
        if (seat.rowPosition !== target.rowPosition || seat.columnPosition !== target.columnPosition) {
          return seat;
        }
        if (tool === 'toggle-active') {
          return { ...seat, isActive: !seat.isActive };
        }
        if (tool === 'cycle') {
          return { ...seat, type: NEXT_TYPE[seat.type] || 'standard' };
        }
        return { ...seat, type: tool };
      }),
    );
  }

  function applyRowType(rowPosition, nextType) {
    if (disabled) return;
    onChange(
      seats.map((seat) => (seat.rowPosition === rowPosition ? { ...seat, type: nextType } : seat)),
    );
  }

  return (
    <div className="admin-seat-editor">
      <div className="admin-seat-tools" role="toolbar" aria-label="Công cụ cấu hình ghế">
        {TOOLS.map((item) => (
          <Button
            key={item.id}
            type="button"
            size="sm"
            variant={tool === item.id ? 'default' : 'outline'}
            disabled={disabled}
            aria-pressed={tool === item.id}
            onClick={() => setTool(item.id)}
          >
            {item.label}
          </Button>
        ))}
      </div>

      <div className="admin-seat-stats">
        <span className="badge">Tổng: {stats.total}</span>
        <span className="badge blue">Hoạt động: {stats.activeCount}</span>
        <span className="badge gold">Bảo trì: {stats.disabledCount}</span>
        <span className="badge">Thường: {stats.standardCount}</span>
        <span className="badge">VIP: {stats.vipCount}</span>
        <span className="badge">Ghế đôi: {stats.coupleCount}</span>
      </div>

      <div className="screen" />
      <p className="screen-label">Màn hình</p>

      <div className="seat-scroll" tabIndex={0} role="region" aria-label="Lưới cấu hình sơ đồ ghế">
        {rowGroups.length === 0 ? (
          <p className="muted">Phòng chiếu chưa có ghế nào.</p>
        ) : (
          <div className="admin-seat-rows">
            {rowGroups.map((group) => (
              <div key={group.rowPosition} className="admin-seat-row">
                <span className="row-label">{group.rowLabel}</span>
                <div
                  className="admin-seat-row-cells"
                  style={{ gridTemplateColumns: `repeat(${maxCol}, minmax(44px, 1fr))` }}
                >
                  {group.items.map((seat) => {
                    const label = seat.label || `${seat.rowLabel}${seat.seatNumber}`;
                    const typeName = TYPE_LABELS[seat.type] || 'Thường';
                    const stateName = seat.isActive ? 'hoạt động' : 'bảo trì';
                    return (
                      <button
                        key={`${seat.rowPosition}-${seat.columnPosition}`}
                        type="button"
                        disabled={disabled}
                        style={{ gridColumn: seat.columnPosition }}
                        className={`seat admin-seat-cell ${seat.type} ${seat.isActive ? '' : 'is-maintenance'}`}
                        aria-label={`Ghế ${label}, ${typeName}, trạng thái ${stateName}`}
                        aria-pressed={!seat.isActive}
                        onClick={() => handleSeatClick(seat)}
                      >
                        <span className="admin-seat-code">
                          {seat.type === 'couple' && <Heart size={11} aria-hidden="true" />}
                          {label}
                        </span>
                        <small>{seat.isActive ? typeName : 'Bảo trì'}</small>
                      </button>
                    );
                  })}
                </div>
                <div className="admin-seat-row-quick">
                  <button
                    type="button"
                    className="admin-mini-btn"
                    disabled={disabled}
                    onClick={() => applyRowType(group.rowPosition, 'standard')}
                    title={`Đặt hàng ${group.rowLabel} thành ghế thường`}
                  >
                    Thường
                  </button>
                  <button
                    type="button"
                    className="admin-mini-btn"
                    disabled={disabled}
                    onClick={() => applyRowType(group.rowPosition, 'vip')}
                    title={`Đặt hàng ${group.rowLabel} thành VIP`}
                  >
                    VIP
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="legend">
        <span><i className="dot" />Ghế thường</span>
        <span><i className="dot vip" />VIP</span>
        <span><i className="dot couple" />Ghế đôi</span>
        <span><Ban size={13} aria-hidden="true" />Bảo trì (ngừng phục vụ)</span>
        <span><CheckCircle2 size={13} aria-hidden="true" />Click vào ghế để áp dụng công cụ đang chọn</span>
      </div>
    </div>
  );
}
