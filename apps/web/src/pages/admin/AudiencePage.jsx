import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/common/DataTable';
import { useAdminAuth } from '@/features/admin/auth-context';
import { adminApi } from '@/lib/admin-api';
import { adminErrorText } from '@/lib/api-errors';
import { vietnamDate, vietnamTime } from '@/lib/catalog-query';
import { showtime as formatDateTime } from '@/lib/format';

const SEAT_STATUS_LABELS = {
  booked: 'Đã đặt',
  sold: 'Đã đặt',
  held: 'Đang giữ',
  available: 'Còn trống',
};

const SEAT_TYPE_LABELS = {
  standard: 'Thường',
  vip: 'VIP',
  couple: 'Ghế đôi',
};

const CHECKIN_STATUS_LABELS = {
  used: 'Đã check-in',
  checked_in: 'Đã check-in',
  issued: 'Chưa check-in',
  not_checked_in: 'Chưa check-in',
  cancelled: 'Đã hủy',
};

export function Component() {
  const { isAdmin, assignedCinemaId } = useAdminAuth();
  const [selectedCinemaId, setSelectedCinemaId] = useState(assignedCinemaId || '');
  const [selectedDate, setSelectedDate] = useState(() => vietnamDate(new Date()));
  const [selectedShowtimeId, setSelectedShowtimeId] = useState('');
  const [seatStatusFilter, setSeatStatusFilter] = useState('all');

  const effectiveCinemaId = isAdmin ? selectedCinemaId : assignedCinemaId;

  const cinemasQuery = useQuery({
    queryKey: ['admin-cinemas'],
    queryFn: ({ signal }) => adminApi.listCinemas(signal),
    retry: false,
  });

  const showtimesQuery = useQuery({
    queryKey: ['admin-audience-showtimes', effectiveCinemaId || 'all', selectedDate || 'all'],
    queryFn: ({ signal }) =>
      adminApi.listShowtimes(
        {
          cinemaId: effectiveCinemaId || undefined,
          date: selectedDate || undefined,
          status: 'all',
        },
        signal,
      ),
    enabled: isAdmin || Boolean(assignedCinemaId),
    retry: false,
  });

  const showtimes = useMemo(() => {
    const list = showtimesQuery.data || [];
    if (!isAdmin && assignedCinemaId) {
      return list.filter((s) => s.cinema?.id === assignedCinemaId);
    }
    return list;
  }, [showtimesQuery.data, isAdmin, assignedCinemaId]);

  useEffect(() => {
    if (showtimes.length === 0) {
      setSelectedShowtimeId('');
      return;
    }
    if (!showtimes.some((s) => s.id === selectedShowtimeId)) {
      setSelectedShowtimeId(showtimes[0].id);
    }
  }, [showtimes, selectedShowtimeId]);

  const audienceQuery = useQuery({
    queryKey: ['admin-showtime-audience', selectedShowtimeId],
    queryFn: ({ signal }) => adminApi.getShowtimeAudience(selectedShowtimeId, signal),
    enabled: Boolean(selectedShowtimeId),
    retry: false,
  });

  const availableCinemas = useMemo(() => {
    const list = cinemasQuery.data || [];
    if (!isAdmin && assignedCinemaId) {
      return list.filter((c) => c.id === assignedCinemaId);
    }
    return list;
  }, [cinemasQuery.data, isAdmin, assignedCinemaId]);

  const currentShowtime = useMemo(
    () => showtimes.find((s) => s.id === selectedShowtimeId) || null,
    [showtimes, selectedShowtimeId],
  );

  const normalizedRows = useMemo(() => {
    const payload = audienceQuery.data;
    if (!payload) return [];

    if (payload.supported && Array.isArray(payload.audience)) {
      return payload.audience.map((item, idx) => ({
        key: item.ticketId || `${item.bookingCode}-${item.seatCode}-${idx}`,
        seatLabel: item.seatCode || item.seatLabel || '—',
        seatType: item.seatType || 'standard',
        seatStatus: 'booked',
        bookingCode: item.bookingCode || '—',
        customerName: item.customerName || '—',
        maskedPhone: item.maskedPhone || '—',
        checkInStatus: item.checkInStatus || 'issued',
        checkedInAt: item.checkedInAt || null,
      }));
    }

    return (payload.seats || []).map((seat) => ({
      key: seat.id || seat.label,
      seatLabel: seat.label || `${seat.rowLabel}${seat.seatNumber}`,
      seatType: seat.type || 'standard',
      seatStatus: seat.status || 'available',
      bookingCode: seat.bookingCode || '—',
      customerName: seat.customerName || '—',
      maskedPhone: seat.maskedPhone || '—',
      checkInStatus:
        seat.checkInStatus ||
        (seat.status === 'booked' || seat.status === 'sold' ? 'issued' : 'none'),
      checkedInAt: seat.checkedInAt || null,
    }));
  }, [audienceQuery.data]);

  const filteredRows = useMemo(() => {
    if (seatStatusFilter === 'all') return normalizedRows;
    if (seatStatusFilter === 'used') {
      return normalizedRows.filter((r) => ['used', 'checked_in'].includes(r.checkInStatus));
    }
    if (seatStatusFilter === 'issued') {
      return normalizedRows.filter((r) => ['issued', 'not_checked_in'].includes(r.checkInStatus));
    }
    return normalizedRows.filter((r) => r.seatStatus === seatStatusFilter);
  }, [normalizedRows, seatStatusFilter]);

  const summary = useMemo(() => {
    const total = normalizedRows.length;
    const booked = normalizedRows.filter((r) => r.seatStatus === 'booked' || r.seatStatus === 'sold').length;
    const held = normalizedRows.filter((r) => r.seatStatus === 'held').length;
    const available = normalizedRows.filter((r) => r.seatStatus === 'available').length;
    const checkedIn = normalizedRows.filter((r) => ['used', 'checked_in'].includes(r.checkInStatus)).length;
    return { total, booked, held, available, checkedIn };
  }, [normalizedRows]);

  return (
    <div className="admin-page">
      <div className="admin-page-bar">
        <p className="muted">
          Theo dõi tình trạng ghế, mã đặt chỗ và trạng thái check-in của khán giả theo từng suất chiếu.
        </p>
        <Button
          type="button"
          variant="outline"
          disabled={!selectedShowtimeId || audienceQuery.isFetching}
          onClick={() => audienceQuery.refetch()}
        >
          <RefreshCw size={16} aria-hidden="true" /> Làm mới
        </Button>
      </div>

      {!isAdmin && !assignedCinemaId && (
        <p className="notice admin-warning" role="alert">
          Tài khoản của bạn chưa được gán rạp phụ trách.
        </p>
      )}

      <section className="panel admin-form-panel">
        <div className="admin-showtime-filters">
          <label className="admin-filter">
            Rạp chiếu
            <select
              aria-label="Chọn rạp chiếu"
              value={effectiveCinemaId || ''}
              disabled={!isAdmin}
              onChange={(event) => setSelectedCinemaId(event.target.value)}
            >
              {isAdmin && <option value="">Tất cả rạp</option>}
              {availableCinemas.map((cinema) => (
                <option key={cinema.id} value={cinema.id}>{cinema.name}</option>
              ))}
            </select>
          </label>
          <label className="admin-filter">
            Ngày chiếu
            <input
              aria-label="Chọn ngày chiếu"
              type="date"
              value={selectedDate}
              onChange={(event) => setSelectedDate(event.target.value)}
            />
          </label>
          <label className="admin-filter admin-audience-showtime-select">
            Suất chiếu
            <select
              aria-label="Chọn suất chiếu"
              value={selectedShowtimeId}
              onChange={(event) => setSelectedShowtimeId(event.target.value)}
            >
              {showtimes.length === 0 ? (
                <option value="">Không có suất chiếu trong ngày</option>
              ) : (
                showtimes.map((st) => (
                  <option key={st.id} value={st.id}>
                    {vietnamTime(st.startTime)} · {st.movie?.title} ({st.auditorium?.name} · {st.format})
                  </option>
                ))
              )}
            </select>
          </label>
        </div>
      </section>

      {currentShowtime && (
        <section className="panel admin-form-panel" aria-label="Tóm tắt suất chiếu">
          <div className="admin-seat-header">
            <div>
              <h2><Users size={18} aria-hidden="true" /> {currentShowtime.movie?.title}</h2>
              <p className="muted">
                {currentShowtime.cinema?.name} · {currentShowtime.auditorium?.name} · {formatDateTime(currentShowtime.startTime)} ({currentShowtime.format})
              </p>
            </div>
            <div className="admin-seat-stats">
              <span className="badge">Tổng ghế: {summary.total}</span>
              <span className="badge red">Đã đặt: {summary.booked}</span>
              <span className="badge gold">Đang giữ: {summary.held}</span>
              <span className="badge">Trống: {summary.available}</span>
              <span className="badge blue">Đã check-in: {summary.checkedIn}</span>
            </div>
          </div>
          {audienceQuery.data && !audienceQuery.data.supported && (
            <p className="muted">
              Máy chủ hiện cung cấp dữ liệu ghế trực tiếp của suất chiếu (`/seats`); thông tin mã đặt chỗ chi tiết sẽ hiển thị khi có endpoint `/audience`.
            </p>
          )}
        </section>
      )}

      {showtimesQuery.isPending || (selectedShowtimeId && audienceQuery.isPending) ? (
        <div className="panel"><p role="status">Đang tải danh sách khán giả và sơ đồ ghế…</p></div>
      ) : showtimesQuery.isError ? (
        <div className="panel" role="alert">
          <p>{adminErrorText(showtimesQuery.error)}</p>
          <Button type="button" variant="outline" onClick={() => showtimesQuery.refetch()}>Thử lại</Button>
        </div>
      ) : audienceQuery.isError ? (
        <div className="panel" role="alert">
          <p>{adminErrorText(audienceQuery.error)}</p>
          <Button type="button" variant="outline" onClick={() => audienceQuery.refetch()}>Thử lại</Button>
        </div>
      ) : !selectedShowtimeId ? (
        <div className="panel">
          <p className="muted">Vui lòng chọn ngày có suất chiếu để xem danh sách khán giả.</p>
        </div>
      ) : (
        <DataTable
          rows={filteredRows}
          rowKey={(row) => row.key}
          pageSize={12}
          searchPlaceholder="Tìm theo mã ghế, mã đặt chỗ hoặc tên khách"
          getSearchText={(row) => `${row.seatLabel} ${row.bookingCode} ${row.customerName} ${row.maskedPhone}`}
          emptyMessage="Không có dữ liệu ghế hoặc khán giả phù hợp."
          toolbar={(
            <label className="admin-filter">
              Lọc trạng thái
              <select
                aria-label="Lọc trạng thái ghế và check-in"
                value={seatStatusFilter}
                onChange={(event) => setSeatStatusFilter(event.target.value)}
              >
                <option value="all">Tất cả</option>
                <option value="booked">Đã đặt</option>
                <option value="held">Đang giữ</option>
                <option value="available">Còn trống</option>
                <option value="used">Đã check-in</option>
                <option value="issued">Chưa check-in</option>
              </select>
            </label>
          )}
          columns={[
            {
              id: 'seat',
              header: 'Ghế',
              cell: (row) => (
                <div className="admin-row-actions">
                  <strong>{row.seatLabel}</strong>
                  <span className="badge">{SEAT_TYPE_LABELS[row.seatType] || row.seatType}</span>
                </div>
              ),
            },
            {
              id: 'seatStatus',
              header: 'Trạng thái ghế',
              cell: (row) => (
                <span className={`badge ${row.seatStatus === 'booked' || row.seatStatus === 'sold' ? 'red' : row.seatStatus === 'held' ? 'gold' : ''}`}>
                  {SEAT_STATUS_LABELS[row.seatStatus] || row.seatStatus}
                </span>
              ),
            },
            {
              id: 'bookingCode',
              header: 'Mã đặt chỗ',
              cell: (row) => <strong>{row.bookingCode}</strong>,
            },
            {
              id: 'customer',
              header: 'Khách hàng',
              cell: (row) => (
                row.customerName !== '—'
                  ? <span>{row.customerName} <small className="muted">({row.maskedPhone})</small></span>
                  : '—'
              ),
            },
            {
              id: 'checkInStatus',
              header: 'Check-in',
              cell: (row) => {
                if (row.checkInStatus === 'none') return '—';
                const isUsed = ['used', 'checked_in'].includes(row.checkInStatus);
                return (
                  <span className={`badge ${isUsed ? 'blue' : 'gold'}`}>
                    {CHECKIN_STATUS_LABELS[row.checkInStatus] || row.checkInStatus}
                  </span>
                );
              },
            },
            {
              id: 'checkedInAt',
              header: 'Giờ check-in',
              cell: (row) => (row.checkedInAt ? formatDateTime(row.checkedInAt) : '—'),
            },
          ]}
        />
      )}
    </div>
  );
}
