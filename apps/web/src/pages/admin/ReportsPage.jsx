import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, Percent, RefreshCw, Ticket, Wallet } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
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
  const rows = useMemo(() => report?.items || [], [report]);

  const dailySeries = useMemo(() => {
    if (Array.isArray(report?.byDay) && report.byDay.length > 0) {
      return [...report.byDay].sort((a, b) => String(a.date).localeCompare(String(b.date)));
    }
    const byDay = new Map();
    for (const item of rows) {
      const date = item.startTime ? vietnamDate(item.startTime) : '—';
      if (!byDay.has(date)) byDay.set(date, { date, revenueAmount: 0, ticketsSold: 0 });
      const group = byDay.get(date);
      group.revenueAmount += Number(item.revenueAmount || 0);
      group.ticketsSold += Number(item.ticketsSold || 0);
    }
    return [...byDay.values()].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  }, [report, rows]);

  const movieSeries = useMemo(() => {
    if (Array.isArray(report?.byMovie) && report.byMovie.length > 0) {
      return [...report.byMovie].sort((a, b) => b.revenueAmount - a.revenueAmount).slice(0, 8);
    }
    const byMovie = new Map();
    for (const item of rows) {
      const title = item.movieTitle || '—';
      if (!byMovie.has(title)) byMovie.set(title, { movieTitle: title, revenueAmount: 0, ticketsSold: 0 });
      const group = byMovie.get(title);
      group.revenueAmount += Number(item.revenueAmount || 0);
      group.ticketsSold += Number(item.ticketsSold || 0);
    }
    return [...byMovie.values()].sort((a, b) => b.revenueAmount - a.revenueAmount).slice(0, 8);
  }, [report, rows]);

  const occupancySeries = useMemo(() => {
    if (Array.isArray(report?.byCinema) && report.byCinema.length > 0) {
      return [...report.byCinema].sort((a, b) => b.occupancyRate - a.occupancyRate);
    }
    const byCinema = new Map();
    for (const item of rows) {
      const name = item.cinemaName || '—';
      if (!byCinema.has(name)) byCinema.set(name, { cinemaName: name, occupiedCapacity: 0, capacity: 0 });
      const group = byCinema.get(name);
      group.occupiedCapacity += Number(item.occupiedCapacity ?? item.ticketsSold ?? 0);
      group.capacity += Number(item.capacity || 0);
    }
    return [...byCinema.values()]
      .map((g) => ({
        cinemaName: g.cinemaName,
        occupancyRate: g.capacity > 0 ? Math.round((g.occupiedCapacity * 1000) / g.capacity) / 10 : 0,
      }))
      .sort((a, b) => b.occupancyRate - a.occupancyRate);
  }, [report, rows]);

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

          <section className="admin-charts-grid" aria-label="Biểu đồ doanh thu">
            <article className="panel admin-chart-card">
              <h2>Doanh thu theo ngày</h2>
              {dailySeries.length === 0 ? (
                <p className="muted">Chưa có dữ liệu theo ngày.</p>
              ) : (
                <div className="admin-chart-box">
                  <ResponsiveContainer width="100%" height={260} minWidth={0}>
                    <AreaChart data={dailySeries} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                      <defs>
                        <linearGradient id="revenueFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#e11d48" stopOpacity={0.45} />
                          <stop offset="95%" stopColor="#e11d48" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#2d313d" />
                      <XAxis dataKey="date" stroke="#e5bdbe" fontSize={12} />
                      <YAxis
                        stroke="#e5bdbe"
                        fontSize={12}
                        tickFormatter={(value) => `${Math.round(value / 1000)}k`}
                      />
                      <Tooltip
                        contentStyle={{ background: '#191b23', border: '1px solid #32353d', borderRadius: 10 }}
                        formatter={(value, name) => [
                          name === 'Doanh thu' ? money(value) : `${value} vé`,
                          name,
                        ]}
                      />
                      <Legend />
                      <Area
                        type="monotone"
                        dataKey="revenueAmount"
                        name="Doanh thu"
                        stroke="#e11d48"
                        strokeWidth={2}
                        fillOpacity={1}
                        fill="url(#revenueFill)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </article>

            <article className="panel admin-chart-card">
              <h2>Doanh thu theo phim</h2>
              {movieSeries.length === 0 ? (
                <p className="muted">Chưa có dữ liệu theo phim.</p>
              ) : (
                <div className="admin-chart-box">
                  <ResponsiveContainer width="100%" height={280} minWidth={0}>
                    <BarChart data={movieSeries} margin={{ top: 10, right: 16, left: 0, bottom: 16 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#2d313d" />
                      <XAxis
                        dataKey="movieTitle"
                        stroke="#e5bdbe"
                        fontSize={11}
                        interval={0}
                        angle={-18}
                        textAnchor="end"
                        height={58}
                        tickFormatter={(value) => {
                          const text = String(value || '');
                          return text.length > 14 ? `${text.slice(0, 13)}…` : text;
                        }}
                      />
                      <YAxis
                        yAxisId="revenue"
                        stroke="#4cd7f6"
                        fontSize={12}
                        tickFormatter={(value) => `${Math.round(value / 1000)}k`}
                      />
                      <YAxis
                        yAxisId="tickets"
                        orientation="right"
                        stroke="#ffb95f"
                        fontSize={12}
                        allowDecimals={false}
                      />
                      <Tooltip
                        contentStyle={{ background: '#191b23', border: '1px solid #32353d', borderRadius: 10 }}
                        formatter={(value, name) => [
                          name === 'Doanh thu' ? money(value) : `${value} vé`,
                          name,
                        ]}
                      />
                      <Legend />
                      <Bar yAxisId="revenue" dataKey="revenueAmount" name="Doanh thu" fill="#4cd7f6" radius={[6, 6, 0, 0]} />
                      <Bar yAxisId="tickets" dataKey="ticketsSold" name="Vé bán" fill="#ffb95f" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </article>

            <article className="panel admin-chart-card">
              <h2>Tỷ lệ lấp đầy theo rạp</h2>
              {occupancySeries.length === 0 ? (
                <p className="muted">Chưa có dữ liệu tỷ lệ lấp đầy.</p>
              ) : (
                <div className="admin-chart-box">
                  <ResponsiveContainer width="100%" height={260} minWidth={0}>
                    <BarChart data={occupancySeries} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#2d313d" />
                      <XAxis dataKey="cinemaName" stroke="#e5bdbe" fontSize={12} />
                      <YAxis
                        stroke="#e5bdbe"
                        fontSize={12}
                        domain={[0, 100]}
                        tickFormatter={(value) => `${value}%`}
                      />
                      <Tooltip
                        contentStyle={{ background: '#191b23', border: '1px solid #32353d', borderRadius: 10 }}
                        formatter={(value) => [`${value}%`, 'Tỷ lệ lấp đầy']}
                      />
                      <Legend />
                      <Bar dataKey="occupancyRate" name="Tỷ lệ lấp đầy (%)" fill="#e11d48" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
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
