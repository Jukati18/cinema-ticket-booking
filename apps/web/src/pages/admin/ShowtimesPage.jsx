import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, CalendarClock, Pencil, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/common/DataTable';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Form, SelectField, TextField, useZodForm } from '@/components/common/Form';
import { useAdminAuth } from '@/features/admin/auth-context';
import { ROOM_FORMATS, showtimeFormSchema } from '@/features/admin/schemas';
import { adminApi } from '@/lib/admin-api';
import { adminErrorText } from '@/lib/api-errors';
import { vietnamDate, vietnamTime } from '@/lib/catalog-query';
import { showtime as formatDateTime } from '@/lib/format';

const STATUS_LABELS = {
  scheduled: 'Bản nháp (Chờ mở bán)',
  on_sale: 'Đang mở bán',
  closed: 'Đã đóng bán',
  started: 'Đang chiếu',
  completed: 'Đã hoàn thành',
};

const STATUS_BADGE = {
  scheduled: 'gold',
  on_sale: 'red',
  closed: 'gold',
  started: 'blue',
  completed: '',
};

const NEXT_LIFECYCLE_TRANSITION = {
  scheduled: {
    nextStatus: 'on_sale',
    buttonLabel: 'Mở bán vé',
    title: 'Mở bán vé cho suất chiếu?',
    description:
      'Suất chiếu sẽ chuyển sang trạng thái Đang mở bán để khách hàng có thể đặt vé trực tuyến. Hệ thống yêu cầu phòng chiếu có sơ đồ ghế hoạt động và bảng giá vé hợp lệ.',
  },
  on_sale: {
    nextStatus: 'started',
    buttonLabel: 'Bắt đầu chiếu',
    title: 'Chuyển suất chiếu sang Đang chiếu?',
    description:
      'Sau khi chuyển sang Đang chiếu, lượt đặt vé trực tuyến cho suất chiếu này sẽ bị đóng ngay lập tức.',
  },
  closed: {
    nextStatus: 'started',
    buttonLabel: 'Bắt đầu chiếu',
    title: 'Chuyển suất chiếu sang Đang chiếu?',
    description: 'Suất chiếu sẽ chuyển sang trạng thái Đang chiếu phục vụ check-in.',
  },
  started: {
    nextStatus: 'completed',
    buttonLabel: 'Hoàn thành',
    title: 'Đánh dấu suất chiếu Đã hoàn thành?',
    description:
      'Sau khi hoàn thành, suất chiếu sẽ chốt trạng thái vòng đời và không thể quay lại trạng thái trước đó.',
  },
};

function defaultDateInVietnam() {
  return vietnamDate(new Date());
}

function showtimeToFormValues(item, cinemas, screens, movies, lockedCinemaId) {
  if (!item) {
    const cinemaId = lockedCinemaId || cinemas[0]?.id || '';
    const firstRoom = screens.find((s) => s.cinemaId === cinemaId);
    return {
      cinemaId,
      auditoriumId: firstRoom?.id || '',
      movieId: movies[0]?.id || '',
      format: '2D',
      showDate: defaultDateInVietnam(),
      startClock: '19:00',
      status: 'scheduled',
    };
  }
  return {
    cinemaId: item.cinema?.id || lockedCinemaId || '',
    auditoriumId: item.auditorium?.id || '',
    movieId: item.movie?.id || '',
    format: item.format || '2D',
    showDate: vietnamDate(item.startTime),
    startClock: vietnamTime(item.startTime),
    status: item.status === 'on_sale' ? 'on_sale' : 'scheduled',
  };
}

function ShowtimeForm({ item, cinemas, screens, movies, lockedCinemaId, busy, onSave, onCancel }) {
  const methods = useZodForm(showtimeFormSchema, {
    defaultValues: showtimeToFormValues(item, cinemas, screens, movies, lockedCinemaId),
  });

  const watchedCinemaId = methods.watch('cinemaId');
  const filteredRooms = useMemo(
    () => screens.filter((room) => room.cinemaId === watchedCinemaId && room.isActive !== false),
    [screens, watchedCinemaId],
  );

  useEffect(() => {
    if (item) return;
    const currentRoomId = methods.getValues('auditoriumId');
    if (filteredRooms.length > 0 && !filteredRooms.some((room) => room.id === currentRoomId)) {
      methods.setValue('auditoriumId', filteredRooms[0].id);
    } else if (filteredRooms.length === 0 && currentRoomId) {
      methods.setValue('auditoriumId', '');
    }
  }, [item, filteredRooms, methods]);

  return (
    <section className="panel admin-form-panel">
      <div className="form-heading">
        <h2>{item ? 'Sửa lịch suất chiếu' : 'Tạo suất chiếu mới'}</h2>
        <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>Đóng</Button>
      </div>
      <Form methods={methods} className="admin-form admin-form-two" onSubmit={onSave}>
        <SelectField
          name="cinemaId"
          label="Rạp chiếu"
          disabled={Boolean(item) || Boolean(lockedCinemaId)}
          placeholder="Chọn rạp chiếu"
          options={cinemas.map((c) => ({ value: c.id, label: c.name }))}
        />
        <SelectField
          name="auditoriumId"
          label="Phòng chiếu"
          disabled={Boolean(item)}
          placeholder="Chọn phòng chiếu"
          options={filteredRooms.map((r) => ({
            value: r.id,
            label: `${r.name} (${r.totalSeats} ghế)`,
          }))}
        />
        <SelectField
          name="movieId"
          label="Phim"
          disabled={Boolean(item)}
          placeholder="Chọn phim"
          options={movies.map((m) => ({
            value: m.id,
            label: `${m.title} (${m.durationMinutes} phút)`,
          }))}
        />
        <SelectField
          name="format"
          label="Định dạng"
          options={ROOM_FORMATS.map((fmt) => ({ value: fmt, label: fmt }))}
        />
        <TextField name="showDate" label="Ngày chiếu" type="date" />
        <TextField name="startClock" label="Giờ bắt đầu (GMT+7)" type="time" />
        {!item && (
          <SelectField
            name="status"
            label="Trạng thái khởi tạo"
            options={[
              { value: 'scheduled', label: 'Bản nháp (Chờ mở bán)' },
              { value: 'on_sale', label: 'Mở bán ngay' },
            ]}
          />
        )}
        <div className="actions">
          <Button type="submit" disabled={busy}>
            {busy ? 'Đang lưu…' : item ? 'Lưu thay đổi' : 'Tạo suất chiếu'}
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>Hủy</Button>
        </div>
      </Form>
    </section>
  );
}

export function Component() {
  const client = useQueryClient();
  const { isManager, assignedCinemaId } = useAdminAuth();

  const [cinemaFilter, setCinemaFilter] = useState(assignedCinemaId || '');
  const [roomFilter, setRoomFilter] = useState('');
  const [movieFilter, setMovieFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [editor, setEditor] = useState(null);
  const [confirmAction, setConfirmAction] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [warning, setWarning] = useState('');

  const effectiveCinemaId = isManager ? assignedCinemaId : cinemaFilter;

  const cinemasQuery = useQuery({
    queryKey: ['admin-cinemas'],
    queryFn: ({ signal }) => adminApi.listCinemas(signal),
    retry: false,
  });

  const screensQuery = useQuery({
    queryKey: ['admin-screens', effectiveCinemaId || 'all'],
    queryFn: ({ signal }) => adminApi.listScreens(effectiveCinemaId || undefined, signal),
    enabled: !isManager || Boolean(assignedCinemaId),
    retry: false,
  });

  const moviesQuery = useQuery({
    queryKey: ['admin-movies'],
    queryFn: ({ signal }) => adminApi.listMovies(signal),
    retry: false,
  });

  const showtimesQuery = useQuery({
    queryKey: [
      'admin-showtimes',
      effectiveCinemaId || 'all',
      movieFilter || 'all',
      dateFilter || 'all',
      statusFilter || 'all',
    ],
    queryFn: ({ signal }) =>
      adminApi.listShowtimes(
        {
          cinemaId: effectiveCinemaId || undefined,
          movieId: movieFilter || undefined,
          date: dateFilter || undefined,
          status: statusFilter,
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

  const screens = screensQuery.data || [];
  const movies = moviesQuery.data || [];

  const filterRooms = useMemo(() => {
    if (!effectiveCinemaId) return screens;
    return screens.filter((s) => s.cinemaId === effectiveCinemaId);
  }, [screens, effectiveCinemaId]);

  const visibleShowtimes = useMemo(() => {
    const list = showtimesQuery.data || [];
    return list.filter((item) => {
      if (isManager && assignedCinemaId && item.cinema?.id !== assignedCinemaId) return false;
      if (roomFilter && item.auditorium?.id !== roomFilter) return false;
      return true;
    });
  }, [showtimesQuery.data, isManager, assignedCinemaId, roomFilter]);

  async function handleSaveShowtime(values) {
    setBusy(true);
    setNotice('');
    setWarning('');
    try {
      const startIso = new Date(`${values.showDate}T${values.startClock}:00+07:00`).toISOString();
      if (editor?.id) {
        const updated = await adminApi.updateShowtime(editor.id, {
          format: values.format,
          startTime: startIso,
        });
        setNotice(`Đã cập nhật suất chiếu phim “${updated.movie?.title || ''}”.`);
      } else {
        const created = await adminApi.createShowtime({
          movieId: values.movieId,
          auditoriumId: values.auditoriumId,
          format: values.format,
          startTime: startIso,
          status: values.status,
        });
        setNotice(`Đã tạo suất chiếu mới cho phim “${created.movie?.title || ''}”.`);
      }
      setEditor(null);
      await client.invalidateQueries({ queryKey: ['admin-showtimes'] });
    } catch (error) {
      setWarning(adminErrorText(error, values.status === 'on_sale' ? 'showtime-open-sale' : 'showtime-save'));
    } finally {
      setBusy(false);
    }
  }

  async function executeConfirm() {
    if (!confirmAction) return;
    setBusy(true);
    setNotice('');
    setWarning('');
    try {
      if (confirmAction.type === 'delete') {
        await adminApi.deleteShowtime(confirmAction.showtime.id);
        setNotice(`Đã xóa suất chiếu phim “${confirmAction.showtime.movie?.title}”.`);
        if (editor?.id === confirmAction.showtime.id) setEditor(null);
      } else if (confirmAction.type === 'transition') {
        const updated = await adminApi.updateShowtime(confirmAction.showtime.id, {
          status: confirmAction.nextStatus,
        });
        setNotice(
          `Đã chuyển suất chiếu “${updated.movie?.title || confirmAction.showtime.movie?.title}” sang trạng thái ${STATUS_LABELS[updated.status]}.`,
        );
      }
      setConfirmAction(null);
      await client.invalidateQueries({ queryKey: ['admin-showtimes'] });
    } catch (error) {
      const context =
        confirmAction.type === 'delete'
          ? 'showtime-delete'
          : confirmAction.nextStatus === 'on_sale'
            ? 'showtime-open-sale'
            : 'showtime-transition';
      setWarning(adminErrorText(error, context));
      setConfirmAction(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-page">
      <div className="admin-page-bar">
        <p className="muted">
          {isManager
            ? 'Lên lịch và điều phối vòng đời suất chiếu trong phạm vi rạp được phân công.'
            : 'Quản lý lịch chiếu và vòng đời mở bán trên toàn hệ thống rạp.'}
        </p>
        <Button
          type="button"
          disabled={isManager && !assignedCinemaId}
          onClick={() => {
            setEditor({ id: null });
            setNotice('');
            setWarning('');
          }}
        >
          <Plus size={16} aria-hidden="true" /> Thêm suất chiếu
        </Button>
      </div>

      {isManager && !assignedCinemaId && (
        <p className="notice admin-warning" role="alert">
          Tài khoản Quản lý chưa được gán rạp phụ trách. Vui lòng liên hệ Admin để cấu hình rạp.
        </p>
      )}

      {notice && <p className="notice" role="status">{notice}</p>}
      {warning && <p className="notice admin-warning" role="alert">{warning}</p>}

      {editor && (
        <ShowtimeForm
          key={editor.id || 'new'}
          item={editor.id ? editor : null}
          cinemas={availableCinemas}
          screens={screens}
          movies={movies}
          lockedCinemaId={isManager ? assignedCinemaId : ''}
          busy={busy}
          onSave={handleSaveShowtime}
          onCancel={() => setEditor(null)}
        />
      )}

      {showtimesQuery.isPending ? (
        <div className="panel"><p role="status">Đang tải danh sách suất chiếu…</p></div>
      ) : showtimesQuery.isError ? (
        <div className="panel" role="alert">
          <p>{adminErrorText(showtimesQuery.error)}</p>
          <Button type="button" variant="outline" onClick={() => showtimesQuery.refetch()}>Thử lại</Button>
        </div>
      ) : (
        <DataTable
          rows={visibleShowtimes}
          rowKey={(item) => item.id}
          pageSize={10}
          searchPlaceholder="Tìm theo tên phim, rạp hoặc phòng chiếu"
          getSearchText={(item) =>
            `${item.movie?.title || ''} ${item.cinema?.name || ''} ${item.auditorium?.name || ''} ${item.format}`
          }
          emptyMessage="Không có suất chiếu nào phù hợp bộ lọc."
          toolbar={(
            <div className="admin-showtime-filters">
              <label className="admin-filter">
                Rạp chiếu
                <select
                  aria-label="Lọc suất chiếu theo rạp"
                  value={effectiveCinemaId || ''}
                  disabled={isManager}
                  onChange={(event) => {
                    setCinemaFilter(event.target.value);
                    setRoomFilter('');
                  }}
                >
                  {!isManager && <option value="">Tất cả rạp</option>}
                  {availableCinemas.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </label>
              <label className="admin-filter">
                Phòng chiếu
                <select
                  aria-label="Lọc suất chiếu theo phòng"
                  value={roomFilter}
                  onChange={(event) => setRoomFilter(event.target.value)}
                >
                  <option value="">Tất cả phòng</option>
                  {filterRooms.map((r) => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </select>
              </label>
              <label className="admin-filter">
                Phim
                <select
                  aria-label="Lọc suất chiếu theo phim"
                  value={movieFilter}
                  onChange={(event) => setMovieFilter(event.target.value)}
                >
                  <option value="">Tất cả phim</option>
                  {movies.map((m) => (
                    <option key={m.id} value={m.id}>{m.title}</option>
                  ))}
                </select>
              </label>
              <label className="admin-filter">
                Ngày chiếu
                <input
                  aria-label="Lọc suất chiếu theo ngày"
                  type="date"
                  value={dateFilter}
                  onChange={(event) => setDateFilter(event.target.value)}
                />
              </label>
              <label className="admin-filter">
                Trạng thái
                <select
                  aria-label="Lọc suất chiếu theo trạng thái"
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                >
                  <option value="all">Tất cả trạng thái</option>
                  <option value="scheduled">Bản nháp (Chờ mở bán)</option>
                  <option value="on_sale">Đang mở bán</option>
                  <option value="started">Đang chiếu</option>
                  <option value="completed">Đã hoàn thành</option>
                  <option value="closed">Đã đóng bán</option>
                </select>
              </label>
            </div>
          )}
          columns={[
            {
              id: 'movie',
              header: 'Phim',
              cell: (item) => (
                <div>
                  <strong>{item.movie?.title}</strong>
                  <small className="block muted">{item.format} · {item.movie?.durationMinutes} phút</small>
                </div>
              ),
            },
            {
              id: 'location',
              header: 'Rạp / Phòng',
              cell: (item) => (
                <div>
                  <strong>{item.cinema?.name}</strong>
                  <small className="block muted">{item.auditorium?.name}</small>
                </div>
              ),
            },
            {
              id: 'time',
              header: 'Thời gian (GMT+7)',
              cell: (item) => (
                <div>
                  <span>{formatDateTime(item.startTime)}</span>
                  <small className="block muted">Kết thúc: {vietnamTime(item.endTime)}</small>
                </div>
              ),
            },
            {
              id: 'status',
              header: 'Trạng thái',
              cell: (item) => (
                <span className={`badge ${STATUS_BADGE[item.status] || ''}`}>
                  {STATUS_LABELS[item.status] || item.status}
                </span>
              ),
            },
            {
              id: 'actions',
              header: 'Thao tác & Vòng đời',
              cell: (item) => {
                const transition = NEXT_LIFECYCLE_TRANSITION[item.status];
                const isMutable = !['started', 'completed'].includes(item.status);
                return (
                  <div className="admin-row-actions">
                    {transition && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() =>
                          setConfirmAction({
                            type: 'transition',
                            showtime: item,
                            nextStatus: transition.nextStatus,
                            title: transition.title,
                            description: transition.description,
                            confirmLabel: transition.buttonLabel,
                          })
                        }
                      >
                        <ArrowRight size={14} aria-hidden="true" /> {transition.buttonLabel}
                      </Button>
                    )}
                    {isMutable && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditor(item);
                          setNotice('');
                          setWarning('');
                        }}
                      >
                        <Pencil size={14} aria-hidden="true" /> Sửa
                      </Button>
                    )}
                    {isMutable && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setConfirmAction({
                            type: 'delete',
                            showtime: item,
                            title: `Xóa suất chiếu “${item.movie?.title}”?`,
                            description:
                              'Suất chiếu chưa có khách giữ ghế hoặc đặt vé sẽ bị xóa vĩnh viễn.',
                            confirmLabel: 'Xóa suất chiếu',
                          })
                        }
                      >
                        <Trash2 size={14} aria-hidden="true" /> Xóa
                      </Button>
                    )}
                    {!transition && !isMutable && (
                      <span className="muted text-xs flex items-center gap-1">
                        <CalendarClock size={14} aria-hidden="true" /> Đã chốt vòng đời
                      </span>
                    )}
                  </div>
                );
              },
            },
          ]}
        />
      )}

      <ConfirmDialog
        open={Boolean(confirmAction)}
        busy={busy}
        tone={confirmAction?.type === 'delete' ? 'danger' : 'warning'}
        title={confirmAction?.title || ''}
        description={confirmAction?.description || ''}
        confirmLabel={confirmAction?.confirmLabel || 'Xác nhận'}
        onConfirm={executeConfirm}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
