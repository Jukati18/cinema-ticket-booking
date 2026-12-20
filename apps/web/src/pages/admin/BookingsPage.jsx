import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Eye, RefreshCw, Search, Ticket } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/common/DataTable';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Form, TextField, useZodForm } from '@/components/common/Form';
import { useAdminAuth } from '@/features/admin/auth-context';
import { bookingLookupSchema } from '@/features/admin/schemas';
import { adminApi } from '@/lib/admin-api';
import { adminErrorText } from '@/lib/api-errors';
import { money, showtime as formatDateTime } from '@/lib/format';

const BOOKING_STATUS_LABELS = {
  pending_payment: 'Chờ thanh toán',
  confirmed: 'Đã xác nhận',
  cancelled: 'Đã hủy',
  expired: 'Hết hạn',
};

const BOOKING_STATUS_BADGE = {
  pending_payment: 'gold',
  confirmed: 'blue',
  cancelled: 'red',
  expired: '',
};

const REFUND_STATUS_LABELS = {
  none: 'Không hoàn tiền',
  pending: 'Đang hoàn tiền',
  succeeded: 'Đã hoàn tiền',
  failed: 'Hoàn tiền thất bại',
};

function BookingDetailPanel({ booking, onClose, onRequestCancel }) {
  if (!booking) return null;
  const seatsText = (booking.seats || [])
    .map((s) => s.label || `${s.rowLabel || ''}${s.seatNumber || ''}`)
    .filter(Boolean)
    .join(', ');

  return (
    <section className="panel admin-form-panel" aria-label="Chi tiết đơn đặt vé">
      <div className="form-heading">
        <h2>
          <Ticket size={18} aria-hidden="true" /> Đơn đặt vé #{booking.bookingCode}
        </h2>
        <Button type="button" variant="ghost" onClick={onClose}>Đóng</Button>
      </div>

      <dl className="admin-checkin-details">
        <div>
          <dt>Trạng thái</dt>
          <dd>
            <span className={`badge ${BOOKING_STATUS_BADGE[booking.status] || ''}`}>
              {BOOKING_STATUS_LABELS[booking.status] || booking.status}
            </span>
          </dd>
        </div>
        <div>
          <dt>Phim & Suất chiếu</dt>
          <dd>
            {booking.showtime?.movieTitle || '—'}
            {booking.showtime?.startTime ? ` · ${formatDateTime(booking.showtime.startTime)}` : ''}
          </dd>
        </div>
        <div>
          <dt>Rạp / Phòng</dt>
          <dd>
            {booking.showtime?.cinemaName || '—'}
            {booking.showtime?.auditoriumName ? ` · ${booking.showtime.auditoriumName}` : ''}
          </dd>
        </div>
        <div>
          <dt>Ghế</dt>
          <dd>{seatsText || '—'}</dd>
        </div>
        <div>
          <dt>Khách hàng</dt>
          <dd>
            {booking.contact?.fullName || '—'}
            {booking.contact?.email ? ` (${booking.contact.email})` : ''}
          </dd>
        </div>
        <div>
          <dt>Tổng thanh toán</dt>
          <dd>{money(booking.totalAmount || 0)}</dd>
        </div>
        <div>
          <dt>Hoàn tiền</dt>
          <dd>
            {REFUND_STATUS_LABELS[booking.refundStatus] || booking.refundStatus || '—'}
            {booking.refundedAmount ? ` (${money(booking.refundedAmount)})` : ''}
          </dd>
        </div>
      </dl>

      {booking.status === 'confirmed' && booking.id && (
        <div className="actions">
          <Button type="button" variant="destructive" size="sm" onClick={() => onRequestCancel(booking)}>
            <Ban size={14} aria-hidden="true" /> Hủy đơn đặt vé
          </Button>
        </div>
      )}
    </section>
  );
}

export function Component() {
  const client = useQueryClient();
  const { isAdmin, assignedCinemaId } = useAdminAuth();
  const [cinemaFilter, setCinemaFilter] = useState(assignedCinemaId || '');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');
  const [selectedBooking, setSelectedBooking] = useState(null);
  const [confirmCancel, setConfirmCancel] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [warning, setWarning] = useState('');

  const effectiveCinemaId = isAdmin ? cinemaFilter : assignedCinemaId;

  const lookupMethods = useZodForm(bookingLookupSchema, {
    defaultValues: { bookingCode: '', email: '' },
  });

  const cinemasQuery = useQuery({
    queryKey: ['admin-cinemas'],
    queryFn: ({ signal }) => adminApi.listCinemas(signal),
    retry: false,
  });

  const bookingsQuery = useQuery({
    queryKey: ['admin-bookings', effectiveCinemaId || 'all', statusFilter, dateFilter || 'all'],
    queryFn: ({ signal }) =>
      adminApi.listBookings(
        {
          cinemaId: effectiveCinemaId || undefined,
          status: statusFilter,
          date: dateFilter || undefined,
        },
        signal,
      ),
    enabled: isAdmin || Boolean(assignedCinemaId),
    retry: false,
  });

  const availableCinemas = useMemo(() => {
    const list = cinemasQuery.data || [];
    if (!isAdmin && assignedCinemaId) {
      return list.filter((c) => c.id === assignedCinemaId);
    }
    return list;
  }, [cinemasQuery.data, isAdmin, assignedCinemaId]);

  const bookings = bookingsQuery.data?.items || [];
  const bookingsSupported = bookingsQuery.data?.supported ?? true;

  const visibleBookings = useMemo(() => {
    return bookings.filter((item) => {
      if (!isAdmin && assignedCinemaId && item.showtime?.cinemaId && item.showtime.cinemaId !== assignedCinemaId) {
        return false;
      }
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      return true;
    });
  }, [bookings, isAdmin, assignedCinemaId, statusFilter]);

  async function handleLookup(values) {
    setBusy(true);
    setNotice('');
    setWarning('');
    try {
      const data = await adminApi.lookupBooking(values);
      setSelectedBooking(data);
      setNotice(`Đã tìm thấy đơn đặt vé #${data.bookingCode}.`);
    } catch (error) {
      setWarning(adminErrorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function openDetail(booking) {
    setNotice('');
    setWarning('');
    if (!booking.id) {
      setSelectedBooking(booking);
      return;
    }
    setBusy(true);
    try {
      const detail = await adminApi.getBookingDetail(booking.id);
      setSelectedBooking(detail);
    } catch (error) {
      setSelectedBooking(booking);
      setWarning(adminErrorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function executeCancel() {
    if (!confirmCancel?.id) return;
    setBusy(true);
    setNotice('');
    setWarning('');
    try {
      const cancelled = await adminApi.cancelBooking(confirmCancel.id);
      setNotice(`Đã hủy đơn đặt vé #${confirmCancel.bookingCode}.`);
      if (selectedBooking?.id === confirmCancel.id) {
        setSelectedBooking({ ...selectedBooking, ...cancelled, status: 'cancelled' });
      }
      setConfirmCancel(null);
      await client.invalidateQueries({ queryKey: ['admin-bookings'] });
    } catch (error) {
      setWarning(adminErrorText(error, 'booking-cancel'));
      setConfirmCancel(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-page">
      <div className="admin-page-bar">
        <p className="muted">
          {isAdmin
            ? 'Theo dõi, tra cứu và xử lý các đơn đặt vé trên toàn hệ thống.'
            : 'Theo dõi và tra cứu các đơn đặt vé thuộc rạp được phân công.'}
        </p>
        <Button
          type="button"
          variant="outline"
          disabled={bookingsQuery.isFetching}
          onClick={() => bookingsQuery.refetch()}
        >
          <RefreshCw size={16} aria-hidden="true" /> Làm mới
        </Button>
      </div>

      {!isAdmin && !assignedCinemaId && (
        <p className="notice admin-warning" role="alert">
          Tài khoản của bạn chưa được gán rạp phụ trách.
        </p>
      )}

      {notice && <p className="notice" role="status">{notice}</p>}
      {warning && <p className="notice admin-warning" role="alert">{warning}</p>}

      <section className="panel admin-form-panel" aria-label="Tra cứu nhanh đơn đặt vé">
        <div className="form-heading">
          <h2><Search size={18} aria-hidden="true" /> Tra cứu nhanh theo mã đặt chỗ</h2>
        </div>
        <Form methods={lookupMethods} className="admin-form admin-form-two" onSubmit={handleLookup}>
          <TextField name="bookingCode" label="Mã đặt chỗ" placeholder="Ví dụ: CB7K3M9P" />
          <TextField name="email" label="Email khách hàng" type="email" placeholder="guest@example.test" />
          <div className="actions">
            <Button type="submit" disabled={busy}>
              {busy ? 'Đang tra cứu…' : 'Tra cứu đơn vé'}
            </Button>
          </div>
        </Form>
      </section>

      {selectedBooking && (
        <BookingDetailPanel
          booking={selectedBooking}
          onClose={() => setSelectedBooking(null)}
          onRequestCancel={(booking) => setConfirmCancel(booking)}
        />
      )}

      {bookingsQuery.data && !bookingsSupported && (
        <p className="notice admin-warning" role="status">
          Máy chủ hiện chưa mở endpoint danh sách <code>/api/v1/bookings</code>; bạn vẫn có thể tra cứu trực tiếp bằng Mã đặt chỗ + Email ở trên.
        </p>
      )}

      {bookingsQuery.isPending ? (
        <div className="panel"><p role="status">Đang tải danh sách đơn đặt vé…</p></div>
      ) : bookingsQuery.isError ? (
        <div className="panel" role="alert">
          <p>{adminErrorText(bookingsQuery.error)}</p>
          <Button type="button" variant="outline" onClick={() => bookingsQuery.refetch()}>Thử lại</Button>
        </div>
      ) : (
        <DataTable
          rows={visibleBookings}
          rowKey={(item) => item.id || item.bookingCode}
          pageSize={10}
          searchPlaceholder="Tìm theo mã đặt chỗ, khách hàng hoặc tên phim"
          getSearchText={(item) =>
            `${item.bookingCode || ''} ${item.contact?.fullName || ''} ${item.contact?.email || ''} ${item.showtime?.movieTitle || ''}`
          }
          emptyMessage={
            bookingsSupported
              ? 'Không có đơn đặt vé nào phù hợp bộ lọc.'
              : 'Chưa có danh sách đặt vé từ máy chủ.'
          }
          toolbar={(
            <div className="admin-showtime-filters">
              <label className="admin-filter">
                Rạp chiếu
                <select
                  aria-label="Lọc đặt vé theo rạp"
                  value={effectiveCinemaId || ''}
                  disabled={!isAdmin}
                  onChange={(event) => setCinemaFilter(event.target.value)}
                >
                  {isAdmin && <option value="">Tất cả rạp</option>}
                  {availableCinemas.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </label>
              <label className="admin-filter">
                Trạng thái
                <select
                  aria-label="Lọc đặt vé theo trạng thái"
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                >
                  <option value="all">Tất cả trạng thái</option>
                  <option value="pending_payment">Chờ thanh toán</option>
                  <option value="confirmed">Đã xác nhận</option>
                  <option value="cancelled">Đã hủy</option>
                  <option value="expired">Hết hạn</option>
                </select>
              </label>
              <label className="admin-filter">
                Ngày chiếu
                <input
                  aria-label="Lọc đặt vé theo ngày"
                  type="date"
                  value={dateFilter}
                  onChange={(event) => setDateFilter(event.target.value)}
                />
              </label>
            </div>
          )}
          columns={[
            { id: 'code', header: 'Mã đặt chỗ', cell: (item) => <strong>{item.bookingCode}</strong> },
            {
              id: 'showtime',
              header: 'Phim / Suất chiếu',
              cell: (item) => (
                <div>
                  <strong>{item.showtime?.movieTitle || '—'}</strong>
                  <small className="block muted">
                    {item.showtime?.cinemaName || '—'}
                    {item.showtime?.startTime ? ` · ${formatDateTime(item.showtime.startTime)}` : ''}
                  </small>
                </div>
              ),
            },
            {
              id: 'contact',
              header: 'Khách hàng',
              cell: (item) => (
                <div>
                  <span>{item.contact?.fullName || '—'}</span>
                  <small className="block muted">{item.contact?.email || ''}</small>
                </div>
              ),
            },
            {
              id: 'totalAmount',
              header: 'Tổng tiền',
              cell: (item) => <strong>{money(item.totalAmount || 0)}</strong>,
            },
            {
              id: 'status',
              header: 'Trạng thái',
              cell: (item) => (
                <span className={`badge ${BOOKING_STATUS_BADGE[item.status] || ''}`}>
                  {BOOKING_STATUS_LABELS[item.status] || item.status}
                </span>
              ),
            },
            {
              id: 'actions',
              header: 'Thao tác',
              cell: (item) => (
                <div className="admin-row-actions">
                  <Button type="button" size="sm" variant="outline" onClick={() => openDetail(item)}>
                    <Eye size={14} aria-hidden="true" /> Chi tiết
                  </Button>
                  {item.status === 'confirmed' && item.id && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setConfirmCancel(item)}
                    >
                      <Ban size={14} aria-hidden="true" /> Hủy vé
                    </Button>
                  )}
                </div>
              ),
            },
          ]}
        />
      )}

      <ConfirmDialog
        open={Boolean(confirmCancel)}
        busy={busy}
        tone="danger"
        title={`Hủy đơn đặt vé #${confirmCancel?.bookingCode}?`}
        description="Hệ thống sẽ kiểm tra chính sách hủy vé (suất còn mở bán, chưa check-in và trước giờ chiếu tối thiểu 120 phút) và hoàn tiền theo quy định."
        confirmLabel="Xác nhận hủy vé"
        onConfirm={executeCancel}
        onCancel={() => setConfirmCancel(null)}
      />
    </div>
  );
}
