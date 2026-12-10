import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, Percent, RefreshCw, Ticket, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/common/DataTable';
import { useAdminAuth } from '@/features/admin/auth-context';
import { adminApi } from '@/lib/admin-api';
import { adminErrorText } from '@/lib/api-errors';
import { vietnamDate } from '@/lib/catalog-query';
import { money, showtime as formatDateTime } from '@/lib/format';

function defaultRange() {
  const today = new Date();
  const weekAgo = new Date(today.getTime() - 7 * 86_400_000);
  return {
    fromDate: vietnamDate(weekAgo),
    toDate: vietnamDate(today),
  };
}

export function Component() {
  const { isManager, assignedCinemaId } = useAdminAuth();
  const initialRange = useMemo(() => defaultRange(), []);
  const [fromDate, setFromDate] = useState(initialRange.fromDate);
  const [toDate, setToDate] = useState(initialRange.toDate);
  const [cinemaFilter, setCinemaFilter] = useState(assignedCinemaId || '');
  const [movieFilter, setMovieFilter] = useState('');

  const effectiveCinemaId = isManager ? assignedCinemaId : cinemaFilter;

  const cinemasQuery = useQuery({
    queryKey: ['admin-cinemas'],
    queryFn: ({ signal }) => adminApi.listCinemas(signal),
    retry: false,
  });

  const moviesQuery = useQuery({
    queryKey: ['admin-movies'],
    queryFn: ({ signal }) => adminApi.listMovies(signal),
    retry: false,
  });

  const reportQuery = useQuery({
    queryKey: ['admin-revenue-report', fromDate, toDate, effectiveCinemaId || 'all', movieFilter || 'all'],
    queryFn: ({ signal }) =>
      adminApi.getRevenueReport(
        {
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
          cinemaId: effectiveCinemaId || undefined,
          movieId: movieFilter || undefined,
        },
        signal,
      ),
    enabled: !isManager || Boolean(assignedCinemaId),
    retry: false,
  });

  const availableCinemas = useMemo(() => {
    const list = cinemasQuery.data || [];
    if (isManager && assignedCinemaId) {
      return list.filter((c) => c.id === assignedCinemaId);
    }
    return list;
  }, [cinemasQuery.data, isManager, assignedCinemaId]);

  const movies = moviesQuery.data || [];
  const report = reportQuery.data;
  const rows = report?.items || [];

  return (
    <div className="admin-page">
      <div className="admin-page-bar">
        <p className="muted">
          {isManager
            ? 'Thống kê doanh thu, số vé bán ra và tỷ lệ lấp đầy tại rạp được phân công.'
            : 'Thống kê doanh thu, số vé bán ra và tỷ lệ lấp đầy toàn hệ thống rạp.'}
        </p>
        <Button type="button" variant="outline" disabled={reportQuery.isFetching} onClick={() => reportQuery.refetch()}>
          <RefreshCw size={16} aria-hidden="true" /> Cập nhật báo cáo
        </Button>
      </div>

      {isManager && !assignedCinemaId && (
        <p className="notice admin-warning" role="alert">
          Tài khoản Quản lý chưa được gán rạp phụ trách nên chưa thể xem báo cáo.
        </p>
      )}

      <section className="panel admin-form-panel" aria-label="Bộ lọc báo cáo">
        <div className="admin-showtime-filters">
          <label className="admin-filter">
            Từ ngày
            <input
              aria-label="Từ ngày"
              type="date"
              value={fromDate}
              onChange={(event) => setFromDate(event.target.value)}
            />
          </label>
          <label className="admin-filter">
            Đến ngày
            <input
              aria-label="Đến ngày"
              type="date"
              value={toDate}
              onChange={(event) => setToDate(event.target.value)}
            />
          </label>
          <label className="admin-filter">
            Rạp chiếu
            <select
              aria-label="Lọc báo cáo theo rạp"
              value={effectiveCinemaId || ''}
              disabled={isManager}
              onChange={(event) => setCinemaFilter(event.target.value)}
            >
              {!isManager && <option value="">Tất cả rạp</option>}
              {availableCinemas.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
          <label className="admin-filter">
            Phim
            <select
              aria-label="Lọc báo cáo theo phim"
              value={movieFilter}
              onChange={(event) => setMovieFilter(event.target.value)}
            >
              <option value="">Tất cả phim</option>
              {movies.map((m) => (
                <option key={m.id} value={m.id}>{m.title}</option>
              ))}
            </select>
          </label>
        </div>
      </section>

      {report && !report.supported && (
        <p className="notice admin-warning" role="status">
          Máy chủ hiện chưa mở endpoint <code>/api/v1/reports/revenue</code>; số liệu bên dưới được tổng hợp ước tính từ dữ liệu suất chiếu hiện có.
        </p>
      )}

      {reportQuery.isPending ? (
        <div className="panel"><p role="status">Đang tổng hợp báo cáo doanh thu…</p></div>
      ) : reportQuery.isError ? (
        <div className="panel" role="alert">
          <p>{adminErrorText(reportQuery.error)}</p>
          <Button type="button" variant="outline" onClick={() => reportQuery.refetch()}>Thử lại</Button>
        </div>
      ) : (
        <>
          <section className="admin-kpi-grid" aria-label="Chỉ số tổng quan">
            <article className="panel admin-kpi-card">
              <div className="admin-kpi-head">
                <span className="muted">Tổng doanh thu</span>
                <Wallet size={18} className="cyan" aria-hidden="true" />
              </div>
              <strong className="admin-kpi-value">{money(report?.totalRevenueAmount || 0)}</strong>
            </article>
            <article className="panel admin-kpi-card">
              <div className="admin-kpi-head">
                <span className="muted">Số vé bán ra</span>
                <Ticket size={18} className="amber" aria-hidden="true" />
              </div>
              <strong className="admin-kpi-value">{report?.ticketsSold ?? 0} vé</strong>
            </article>
            <article className="panel admin-kpi-card">
              <div className="admin-kpi-head">
                <span className="muted">Tỷ lệ lấp đầy</span>
                <Percent size={18} className="cyan" aria-hidden="true" />
              </div>
              <strong className="admin-kpi-value">{report?.occupancyRate ?? 0}%</strong>
            </article>
            <article className="panel admin-kpi-card">
              <div className="admin-kpi-head">
                <span className="muted">Số suất chiếu</span>
                <BarChart3 size={18} className="amber" aria-hidden="true" />
              </div>
              <strong className="admin-kpi-value">{rows.length}</strong>
            </article>
          </section>

          <DataTable
            rows={rows}
            rowKey={(item) => item.id}
            pageSize={10}
            searchPlaceholder="Tìm theo tên phim, rạp hoặc phòng"
            getSearchText={(item) => `${item.movieTitle} ${item.cinemaName} ${item.roomName}`}
            emptyMessage="Không có dữ liệu doanh thu trong khoảng thời gian đã chọn."
            columns={[
              { id: 'movie', header: 'Phim', cell: (item) => <strong>{item.movieTitle}</strong> },
              {
                id: 'cinema',
                header: 'Rạp / Phòng',
                cell: (item) => `${item.cinemaName} · ${item.roomName}`,
              },
              {
                id: 'startTime',
                header: 'Suất chiếu',
                cell: (item) => (item.startTime ? formatDateTime(item.startTime) : '—'),
              },
              {
                id: 'ticketsSold',
                header: 'Vé bán',
                cell: (item) => `${item.ticketsSold}/${item.capacity}`,
              },
              {
                id: 'occupancy',
                header: 'Lấp đầy',
                cell: (item) => <span className="badge blue">{item.occupancyRate}%</span>,
              },
              {
                id: 'revenue',
                header: 'Doanh thu',
                cell: (item) => <strong>{money(item.revenueAmount)}</strong>,
              },
            ]}
          />
        </>
      )}
    </div>
  );
}
