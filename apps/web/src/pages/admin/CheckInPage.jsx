import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, QrCode, RotateCcw, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Form, TextField, useZodForm } from '@/components/common/Form';
import { useAdminAuth } from '@/features/admin/auth-context';
import { checkInSchema } from '@/features/admin/schemas';
import { adminApi } from '@/lib/admin-api';
import { adminErrorText } from '@/lib/api-errors';
import { showtime as formatDateTime } from '@/lib/format';

function classifyErrorBadge(error) {
  if (error?.code === 'TICKET_ALREADY_USED') return { label: 'Đã sử dụng / Đã hủy', badge: 'gold' };
  if (error?.code === 'TICKET_NOT_ELIGIBLE') return { label: 'Chưa thanh toán', badge: 'gold' };
  if (error?.code === 'CHECK_IN_WINDOW_CLOSED') return { label: 'Ngoài khung giờ', badge: 'gold' };
  if (error?.status === 404 || error?.code === 'NOT_FOUND') return { label: 'Không tìm thấy / Sai rạp', badge: 'red' };
  if (error?.status === 403 || error?.code === 'FORBIDDEN') return { label: 'Không có quyền', badge: 'red' };
  return { label: 'Check-in thất bại', badge: 'red' };
}

function maskToken(token) {
  const clean = String(token || '').trim();
  if (clean.length <= 10) return clean;
  return `${clean.slice(0, 6)}…${clean.slice(-4)}`;
}

export function Component() {
  const { isAdmin, assignedCinemaId } = useAdminAuth();
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState(null);
  const [history, setHistory] = useState([]);

  const methods = useZodForm(checkInSchema, {
    defaultValues: { qrToken: '' },
  });

  const cinemasQuery = useQuery({
    queryKey: ['admin-cinemas'],
    queryFn: ({ signal }) => adminApi.listCinemas(signal),
    retry: false,
  });

  const assignedCinema = useMemo(
    () => (cinemasQuery.data || []).find((cinema) => cinema.id === assignedCinemaId),
    [cinemasQuery.data, assignedCinemaId],
  );

  async function handleCheckIn(values) {
    setBusy(true);
    setOutcome(null);
    const token = values.qrToken.trim();
    try {
      const data = await adminApi.checkInTicket(token);
      const nextOutcome = {
        ok: true,
        badge: 'blue',
        statusLabel: 'Hợp lệ · Đã check-in',
        data,
        qrToken: token,
      };
      setOutcome(nextOutcome);
      setHistory((prev) => [
        {
          id: `${data.ticketId}-${Date.now()}`,
          ok: true,
          bookingCode: data.bookingCode,
          seatLabel: data.seatLabel,
          checkedInAt: data.checkedInAt,
          tokenPreview: maskToken(token),
          message: 'Đã check-in thành công',
        },
        ...prev.slice(0, 14),
      ]);
      methods.reset({ qrToken: '' });
    } catch (error) {
      const meta = classifyErrorBadge(error);
      const message = adminErrorText(error, 'check-in');
      setOutcome({
        ok: false,
        badge: meta.badge,
        statusLabel: meta.label,
        message,
        qrToken: token,
      });
      setHistory((prev) => [
        {
          id: `err-${Date.now()}`,
          ok: false,
          bookingCode: '—',
          seatLabel: '—',
          checkedInAt: new Date().toISOString(),
          tokenPreview: maskToken(token),
          message: `${meta.label}: ${message}`,
        },
        ...prev.slice(0, 14),
      ]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-page">
      <div className="admin-page-bar">
        <p className="muted">
          {assignedCinema
            ? `Đang trực quầy check-in tại ${assignedCinema.name}.`
            : 'Quét mã QR hoặc nhập mã vé để kiểm tra trạng thái và xác nhận check-in.'}
        </p>
      </div>

      {isAdmin && (
        <p className="notice admin-warning" role="status">
          Lưu ý: API check-in tại rạp chỉ cho phép tài khoản <strong>Nhân viên (staff)</strong> hoặc <strong>Quản lý rạp (manager)</strong> được phân công rạp thực hiện.
        </p>
      )}

      {!isAdmin && !assignedCinemaId && (
        <p className="notice admin-warning" role="alert">
          Tài khoản của bạn chưa được gán rạp phụ trách nên không thể check-in vé.
        </p>
      )}

      <section className="panel admin-form-panel">
        <div className="form-heading">
          <h2><QrCode size={20} aria-hidden="true" /> Quét hoặc nhập mã vé</h2>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => {
              methods.reset({ qrToken: '' });
              setOutcome(null);
            }}
          >
            <RotateCcw size={14} aria-hidden="true" /> Nhập lại
          </Button>
        </div>

        <Form methods={methods} className="admin-checkin-form" onSubmit={handleCheckIn}>
          <TextField
            name="qrToken"
            label="Mã QR / Mã vé"
            placeholder="Ví dụ: tk_9X4mQ2pL8vR1nK6w"
            autoComplete="off"
          />
          <div className="actions">
            <Button type="submit" disabled={busy || (!isAdmin && !assignedCinemaId)}>
              {busy ? 'Đang kiểm tra…' : 'Kiểm tra & Xác nhận check-in'}
            </Button>
          </div>
        </Form>

        {outcome && (
          <div
            className={`admin-checkin-result ${outcome.ok ? 'is-success' : 'is-error'}`}
            role={outcome.ok ? 'status' : 'alert'}
          >
            <div className="admin-checkin-result-head">
              {outcome.ok ? (
                <CheckCircle2 size={22} className="cyan" aria-hidden="true" />
              ) : (
                <XCircle size={22} className="text-[#ff9aad]" aria-hidden="true" />
              )}
              <span className={`badge ${outcome.badge}`}>{outcome.statusLabel}</span>
            </div>

            {outcome.ok ? (
              <dl className="admin-checkin-details">
                <div>
                  <dt>Mã đặt chỗ</dt>
                  <dd>{outcome.data.bookingCode}</dd>
                </div>
                <div>
                  <dt>Ghế</dt>
                  <dd>{outcome.data.seatLabel}</dd>
                </div>
                <div>
                  <dt>Trạng thái vé</dt>
                  <dd>Đã sử dụng (used)</dd>
                </div>
                <div>
                  <dt>Thời gian check-in</dt>
                  <dd>{formatDateTime(outcome.data.checkedInAt)}</dd>
                </div>
              </dl>
            ) : (
              <p className="admin-checkin-error-msg">{outcome.message}</p>
            )}
          </div>
        )}
      </section>

      <section className="panel" aria-label="Lịch sử check-in trong phiên">
        <h2>Lịch sử kiểm tra gần đây</h2>
        {history.length === 0 ? (
          <p className="muted">Chưa có lượt check-in nào trong phiên làm việc này.</p>
        ) : (
          <div className="admin-table-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th scope="col">Mã vé</th>
                  <th scope="col">Mã đặt chỗ</th>
                  <th scope="col">Ghế</th>
                  <th scope="col">Kết quả</th>
                  <th scope="col">Thời gian</th>
                </tr>
              </thead>
              <tbody>
                {history.map((entry) => (
                  <tr key={entry.id}>
                    <td><code>{entry.tokenPreview}</code></td>
                    <td><strong>{entry.bookingCode}</strong></td>
                    <td>{entry.seatLabel}</td>
                    <td>
                      <span className={`badge ${entry.ok ? 'blue' : 'red'}`}>
                        {entry.ok ? 'Thành công' : 'Từ chối'}
                      </span>{' '}
                      <span className="muted">{entry.message}</span>
                    </td>
                    <td>{formatDateTime(entry.checkedInAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
