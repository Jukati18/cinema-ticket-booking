import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Grid3X3, Pencil, Plus, Save, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/common/DataTable';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Form, SelectField, TextField, useZodForm } from '@/components/common/Form';
import { SeatGridEditor, buildSeatMatrix } from '@/components/admin/SeatGridEditor';
import { useAdminAuth } from '@/features/admin/auth-context';
import { roomSchema } from '@/features/admin/schemas';
import { adminApi } from '@/lib/admin-api';
import { adminErrorText } from '@/lib/api-errors';

function RoomForm({ room, cinemas, lockedCinemaId, busy, onSave, onCancel }) {
  const defaultCinemaId = room?.cinemaId || lockedCinemaId || cinemas[0]?.id || '';
  const methods = useZodForm(roomSchema, {
    defaultValues: {
      cinemaId: defaultCinemaId,
      name: room?.name || '',
      rowCount: room ? 6 : 6,
      columnCount: room ? 8 : 8,
      status: room?.isActive === false ? 'inactive' : 'active',
    },
  });

  const rowCount = methods.watch('rowCount');
  const columnCount = methods.watch('columnCount');
  const [draftSeats, setDraftSeats] = useState(() => (room ? [] : buildSeatMatrix(6, 8)));

  function regenerateGrid() {
    setDraftSeats(buildSeatMatrix(rowCount, columnCount));
  }

  return (
    <section className="panel admin-form-panel">
      <div className="form-heading">
        <h2>{room ? `Sửa phòng “${room.name}”` : 'Thêm phòng chiếu mới'}</h2>
        <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>Đóng</Button>
      </div>
      <Form
        methods={methods}
        className="admin-form admin-form-two"
        onSubmit={(values) => onSave(values, draftSeats)}
      >
        <SelectField
          name="cinemaId"
          label="Rạp chiếu"
          disabled={Boolean(room) || Boolean(lockedCinemaId)}
          placeholder="Chọn rạp chiếu"
          options={cinemas.map((cinema) => ({ value: cinema.id, label: cinema.name }))}
        />
        <TextField name="name" label="Tên phòng chiếu" placeholder="Ví dụ: Phòng 03" />
        {!room && (
          <>
            <TextField name="rowCount" label="Số hàng ghế" type="number" min="1" max="20" step="1" />
            <TextField name="columnCount" label="Số cột ghế" type="number" min="1" max="24" step="1" />
          </>
        )}
        <SelectField
          name="status"
          label="Trạng thái"
          options={[
            { value: 'active', label: 'Đang hoạt động' },
            { value: 'inactive', label: 'Ngừng hoạt động' },
          ]}
        />
        {!room && (
          <div className="admin-full-span">
            <div className="admin-seat-header">
              <div>
                <h3>Cấu hình lưới ghế ban đầu</h3>
                <p className="muted">Tùy chỉnh loại ghế và trạng thái bảo trì trước khi tạo phòng.</p>
              </div>
              <Button type="button" size="sm" variant="outline" onClick={regenerateGrid}>
                Tạo lại lưới {rowCount || 6} × {columnCount || 8}
              </Button>
            </div>
            <SeatGridEditor seats={draftSeats} onChange={setDraftSeats} disabled={busy} />
          </div>
        )}
        <div className="actions">
          <Button type="submit" disabled={busy}>
            {busy ? 'Đang lưu…' : room ? 'Lưu thay đổi' : 'Tạo phòng chiếu'}
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>Hủy</Button>
        </div>
      </Form>
    </section>
  );
}

function RoomSeatConfigurator({ screenId, onClose, onSaved, onError }) {
  const [seats, setSeats] = useState([]);
  const [saving, setSaving] = useState(false);

  const detailQuery = useQuery({
    queryKey: ['admin-screen-detail', screenId],
    queryFn: ({ signal }) => adminApi.getScreen(screenId, signal),
    retry: false,
  });

  useEffect(() => {
    if (detailQuery.data?.seats) {
      setSeats(detailQuery.data.seats);
    }
  }, [detailQuery.data]);

  async function saveSeatMap() {
    setSaving(true);
    try {
      const updated = await adminApi.updateScreenSeats(screenId, seats);
      onSaved(updated);
    } catch (error) {
      if (error?.status === 404 || error?.code === 'NOT_FOUND') {
        onError(
          'Máy chủ hiện chưa hỗ trợ API cập nhật sơ đồ ghế cho phòng đã tồn tại (chỉ lưu lưới ghế khi tạo phòng mới).',
        );
      } else {
        onError(adminErrorText(error, 'screen-save'));
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="panel admin-form-panel" aria-label="Cấu hình sơ đồ ghế">
      <div className="form-heading">
        <h2>
          Sơ đồ ghế {detailQuery.data ? `· ${detailQuery.data.cinemaName} — ${detailQuery.data.name}` : ''}
        </h2>
        <Button type="button" variant="ghost" disabled={saving} onClick={onClose}>Đóng</Button>
      </div>

      {detailQuery.isPending ? (
        <p role="status">Đang tải sơ đồ ghế của phòng chiếu…</p>
      ) : detailQuery.isError ? (
        <div role="alert">
          <p>{adminErrorText(detailQuery.error)}</p>
          <Button type="button" variant="outline" onClick={() => detailQuery.refetch()}>Thử lại</Button>
        </div>
      ) : (
        <>
          <SeatGridEditor seats={seats} onChange={setSeats} disabled={saving} />
          <div className="actions">
            <Button type="button" disabled={saving || seats.length === 0} onClick={saveSeatMap}>
              <Save size={16} aria-hidden="true" />
              {saving ? 'Đang lưu sơ đồ ghế…' : 'Lưu sơ đồ ghế'}
            </Button>
            <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
              Đóng
            </Button>
          </div>
        </>
      )}
    </section>
  );
}

export function Component() {
  const client = useQueryClient();
  const { isManager, assignedCinemaId } = useAdminAuth();
  const [selectedCinemaId, setSelectedCinemaId] = useState(assignedCinemaId || '');
  const [editor, setEditor] = useState(null);
  const [seatScreenId, setSeatScreenId] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [warning, setWarning] = useState('');

  const effectiveCinemaId = isManager ? assignedCinemaId : selectedCinemaId;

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

  const availableCinemas = useMemo(() => {
    const list = cinemasQuery.data || [];
    if (isManager && assignedCinemaId) {
      return list.filter((c) => c.id === assignedCinemaId);
    }
    return list;
  }, [cinemasQuery.data, isManager, assignedCinemaId]);

  const screens = screensQuery.data || [];

  async function handleSaveRoom(values, draftSeats) {
    setBusy(true);
    setNotice('');
    setWarning('');
    try {
      if (editor?.id) {
        const updated = await adminApi.updateScreen(editor.id, {
          name: values.name,
          isActive: values.status === 'active',
        });
        setNotice(`Đã cập nhật phòng “${updated.name}”.`);
      } else {
        const created = await adminApi.createScreen({
          cinemaId: isManager && assignedCinemaId ? assignedCinemaId : values.cinemaId,
          name: values.name,
          isActive: values.status === 'active',
          seats: draftSeats.map(({ rowLabel, seatNumber, rowPosition, columnPosition, type, isActive }) => ({
            rowLabel,
            seatNumber,
            rowPosition,
            columnPosition,
            type,
            isActive,
          })),
        });
        setNotice(`Đã tạo phòng “${created.name}” với ${created.seats?.length ?? 0} ghế.`);
      }
      setEditor(null);
      await client.invalidateQueries({ queryKey: ['admin-screens'] });
    } catch (error) {
      setWarning(adminErrorText(error, 'screen-save'));
    } finally {
      setBusy(false);
    }
  }

  async function executeDelete() {
    if (!confirmDelete) return;
    setBusy(true);
    setNotice('');
    setWarning('');
    try {
      await adminApi.deleteScreen(confirmDelete.id);
      setNotice(`Đã xóa phòng “${confirmDelete.name}”.`);
      if (editor?.id === confirmDelete.id) setEditor(null);
      if (seatScreenId === confirmDelete.id) setSeatScreenId(null);
      setConfirmDelete(null);
      await client.invalidateQueries({ queryKey: ['admin-screens'] });
    } catch (error) {
      setWarning(adminErrorText(error, 'screen-delete'));
      setConfirmDelete(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-page">
      <div className="admin-page-bar">
        <p className="muted">
          {isManager
            ? 'Quản lý phòng chiếu và cấu hình sơ đồ ghế trong phạm vi rạp được phân công.'
            : 'Quản lý phòng chiếu và cấu hình lưới ghế theo từng rạp.'}
        </p>
        <Button
          type="button"
          disabled={isManager && !assignedCinemaId}
          onClick={() => {
            setEditor({ id: null });
            setSeatScreenId(null);
            setNotice('');
            setWarning('');
          }}
        >
          <Plus size={16} aria-hidden="true" /> Thêm phòng chiếu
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
        <RoomForm
          key={editor.id || 'new'}
          room={editor.id ? screens.find((s) => s.id === editor.id) : null}
          cinemas={availableCinemas}
          lockedCinemaId={isManager ? assignedCinemaId : ''}
          busy={busy}
          onSave={handleSaveRoom}
          onCancel={() => setEditor(null)}
        />
      )}

      {seatScreenId && (
        <RoomSeatConfigurator
          key={seatScreenId}
          screenId={seatScreenId}
          onClose={() => setSeatScreenId(null)}
          onSaved={async (updated) => {
            setWarning('');
            setNotice(`Đã lưu sơ đồ ghế phòng “${updated?.name || ''}”.`);
            await client.invalidateQueries({ queryKey: ['admin-screens'] });
            await client.invalidateQueries({ queryKey: ['admin-screen-detail', seatScreenId] });
          }}
          onError={(message) => {
            setNotice('');
            setWarning(message);
          }}
        />
      )}

      {screensQuery.isPending ? (
        <div className="panel"><p role="status">Đang tải danh sách phòng chiếu…</p></div>
      ) : screensQuery.isError ? (
        <div className="panel" role="alert">
          <p>{adminErrorText(screensQuery.error)}</p>
          <Button type="button" variant="outline" onClick={() => screensQuery.refetch()}>Thử lại</Button>
        </div>
      ) : (
        <DataTable
          rows={screens}
          rowKey={(screen) => screen.id}
          pageSize={8}
          searchPlaceholder="Tìm theo tên phòng hoặc tên rạp"
          getSearchText={(screen) => `${screen.name} ${screen.cinemaName}`}
          emptyMessage="Chưa có phòng chiếu nào trong rạp đang chọn."
          toolbar={(
            <label className="admin-filter">
              Rạp chiếu
              <select
                aria-label="Lọc theo rạp"
                value={effectiveCinemaId || ''}
                disabled={isManager}
                onChange={(event) => setSelectedCinemaId(event.target.value)}
              >
                {!isManager && <option value="">Tất cả rạp</option>}
                {availableCinemas.map((cinema) => (
                  <option key={cinema.id} value={cinema.id}>{cinema.name}</option>
                ))}
              </select>
            </label>
          )}
          columns={[
            { id: 'name', header: 'Tên phòng', cell: (screen) => <strong>{screen.name}</strong> },
            { id: 'cinema', header: 'Rạp chiếu', cell: (screen) => screen.cinemaName },
            { id: 'seats', header: 'Số ghế hoạt động', cell: (screen) => screen.totalSeats },
            {
              id: 'status',
              header: 'Trạng thái',
              cell: (screen) => (
                <span className={`badge ${screen.isActive ? 'blue' : 'gold'}`}>
                  {screen.isActive ? 'Đang hoạt động' : 'Ngừng hoạt động'}
                </span>
              ),
            },
            {
              id: 'actions',
              header: 'Thao tác',
              cell: (screen) => (
                <div className="admin-row-actions">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSeatScreenId(screen.id);
                      setEditor(null);
                      setNotice('');
                      setWarning('');
                    }}
                  >
                    <Grid3X3 size={14} aria-hidden="true" /> Sơ đồ ghế
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditor(screen);
                      setSeatScreenId(null);
                      setNotice('');
                      setWarning('');
                    }}
                  >
                    <Pencil size={14} aria-hidden="true" /> Sửa
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setConfirmDelete(screen)}
                  >
                    <Trash2 size={14} aria-hidden="true" /> Xóa
                  </Button>
                </div>
              ),
            },
          ]}
        />
      )}

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        busy={busy}
        tone="danger"
        title={`Xóa phòng “${confirmDelete?.name}”?`}
        description="Nếu phòng đã có suất chiếu, hệ thống sẽ từ chối xóa để giữ toàn vẹn lịch chiếu."
        confirmLabel="Xóa phòng"
        onConfirm={executeDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
