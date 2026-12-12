import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Power, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/common/DataTable';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Form, SelectField, TextField, useZodForm } from '@/components/common/Form';
import { useAdminAuth } from '@/features/admin/auth-context';
import { cinemaSchema } from '@/features/admin/schemas';
import { adminApi } from '@/lib/admin-api';
import { adminErrorText } from '@/lib/api-errors';

function cinemaToFormValues(cinema) {
  if (!cinema) {
    return { name: '', address: '', city: '', status: 'active' };
  }
  return {
    name: cinema.name || '',
    address: cinema.address || '',
    city: cinema.city || '',
    status: cinema.isActive === false ? 'inactive' : 'active',
  };
}

function CinemaForm({ cinema, busy, onSave, onCancel }) {
  const methods = useZodForm(cinemaSchema, { defaultValues: cinemaToFormValues(cinema) });
  return (
    <section className="panel admin-form-panel">
      <div className="form-heading">
        <h2>{cinema ? 'Sửa thông tin rạp' : 'Thêm rạp chiếu'}</h2>
        <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>Đóng</Button>
      </div>
      <Form methods={methods} className="admin-form admin-form-two" onSubmit={onSave}>
        <TextField name="name" label="Tên rạp" placeholder="Ví dụ: Cinema Quận 3" />
        <TextField name="city" label="Thành phố" placeholder="Ví dụ: TP. Hồ Chí Minh" />
        <TextField name="address" label="Địa chỉ" placeholder="Số nhà, đường, quận/huyện" />
        <SelectField
          name="status"
          label="Trạng thái"
          options={[
            { value: 'active', label: 'Đang hoạt động' },
            { value: 'inactive', label: 'Ngừng hoạt động' },
          ]}
        />
        <div className="actions">
          <Button type="submit" disabled={busy}>
            {busy ? 'Đang lưu…' : cinema ? 'Lưu thay đổi' : 'Thêm rạp'}
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>Hủy</Button>
        </div>
      </Form>
    </section>
  );
}

export function Component() {
  const client = useQueryClient();
  const { isAdmin, isManager, assignedCinemaId } = useAdminAuth();
  const [statusFilter, setStatusFilter] = useState('all');
  const [editor, setEditor] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [warning, setWarning] = useState('');
  const [confirmAction, setConfirmAction] = useState(null);
  const [localRecords, setLocalRecords] = useState({});

  const cinemasQuery = useQuery({
    queryKey: ['admin-cinemas'],
    queryFn: ({ signal }) => adminApi.listCinemas(signal),
    retry: false,
  });

  const allCinemas = useMemo(() => {
    const base = cinemasQuery.data || [];
    const byId = new Map(base.map((item) => [item.id, item]));
    for (const [id, override] of Object.entries(localRecords)) {
      if (override === null) {
        byId.delete(id);
      } else {
        byId.set(id, { ...(byId.get(id) || {}), ...override });
      }
    }
    const list = [...byId.values()];
    if (isManager && assignedCinemaId) {
      return list.filter((item) => item.id === assignedCinemaId);
    }
    return list;
  }, [cinemasQuery.data, localRecords, isManager, assignedCinemaId]);

  const visibleCinemas = useMemo(() => {
    if (statusFilter === 'all') return allCinemas;
    const expectedActive = statusFilter === 'active';
    return allCinemas.filter((cinema) => (cinema.isActive ?? true) === expectedActive);
  }, [allCinemas, statusFilter]);

  async function handleSave(values) {
    setBusy(true);
    setWarning('');
    setNotice('');
    try {
      const payload = {
        name: values.name,
        address: values.address,
        city: values.city,
        isActive: values.status === 'active',
      };
      if (editor?.id) {
        const updated = await adminApi.updateCinema(editor.id, payload);
        setLocalRecords((prev) => ({ ...prev, [updated.id]: updated }));
        setNotice(
          updated.isActive
            ? `Đã cập nhật rạp “${updated.name}”.`
            : `Đã cập nhật và chuyển rạp “${updated.name}” sang Ngừng hoạt động.`,
        );
      } else {
        const created = await adminApi.createCinema(payload);
        setLocalRecords((prev) => ({ ...prev, [created.id]: created }));
        setNotice(`Đã thêm rạp “${created.name}”.`);
      }
      setEditor(null);
      await client.invalidateQueries({ queryKey: ['admin-cinemas'] });
    } catch (error) {
      setWarning(adminErrorText(error, 'cinema-save'));
    } finally {
      setBusy(false);
    }
  }

  async function executeConfirm() {
    if (!confirmAction) return;
    setBusy(true);
    setWarning('');
    setNotice('');
    try {
      if (confirmAction.type === 'delete') {
        await adminApi.deleteCinema(confirmAction.cinema.id);
        setLocalRecords((prev) => ({ ...prev, [confirmAction.cinema.id]: null }));
        setNotice(`Đã xóa rạp “${confirmAction.cinema.name}”.`);
        if (editor?.id === confirmAction.cinema.id) setEditor(null);
      } else if (confirmAction.type === 'toggle') {
        const nextActive = !(confirmAction.cinema.isActive ?? true);
        const updated = await adminApi.updateCinema(confirmAction.cinema.id, { isActive: nextActive });
        setLocalRecords((prev) => ({ ...prev, [updated.id]: updated }));
        setNotice(
          nextActive
            ? `Đã kích hoạt lại rạp “${updated.name}”.`
            : `Đã ngừng hoạt động rạp “${updated.name}”.`,
        );
      }
      setConfirmAction(null);
      await client.invalidateQueries({ queryKey: ['admin-cinemas'] });
    } catch (error) {
      setWarning(adminErrorText(error, confirmAction.type === 'delete' ? 'cinema-delete' : 'cinema-save'));
      setConfirmAction(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-page">
      <div className="admin-page-bar">
        <p className="muted">
          {isAdmin
            ? 'Quản lý danh sách cụm rạp chiếu phim trong hệ thống.'
            : 'Bạn đang xem thông tin rạp được phân công (chỉ Admin mới được thêm, sửa hoặc xóa rạp).'}
        </p>
        {isAdmin && (
          <Button
            type="button"
            onClick={() => {
              setEditor({ id: null });
              setNotice('');
              setWarning('');
            }}
          >
            <Plus size={16} aria-hidden="true" /> Thêm rạp
          </Button>
        )}
      </div>

      {notice && <p className="notice" role="status">{notice}</p>}
      {warning && <p className="notice admin-warning" role="alert">{warning}</p>}

      {isAdmin && editor && (
        <CinemaForm
          key={editor.id || 'new'}
          cinema={editor.id ? allCinemas.find((c) => c.id === editor.id) : null}
          busy={busy}
          onSave={handleSave}
          onCancel={() => setEditor(null)}
        />
      )}

      {cinemasQuery.isPending ? (
        <div className="panel"><p role="status">Đang tải danh sách rạp chiếu…</p></div>
      ) : cinemasQuery.isError ? (
        <div className="panel" role="alert">
          <p>{adminErrorText(cinemasQuery.error)}</p>
          <Button type="button" variant="outline" onClick={() => cinemasQuery.refetch()}>Thử lại</Button>
        </div>
      ) : (
        <DataTable
          rows={visibleCinemas}
          rowKey={(cinema) => cinema.id}
          pageSize={8}
          searchPlaceholder="Tìm theo tên rạp hoặc thành phố"
          getSearchText={(cinema) => `${cinema.name} ${cinema.city} ${cinema.address}`}
          emptyMessage="Chưa có rạp chiếu nào phù hợp."
          toolbar={(
            <label className="admin-filter">
              Trạng thái
              <select
                aria-label="Lọc trạng thái rạp"
                value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
              >
                <option value="all">Tất cả</option>
                <option value="active">Đang hoạt động</option>
                <option value="inactive">Ngừng hoạt động</option>
              </select>
            </label>
          )}
          columns={[
            {
              id: 'name',
              header: 'Tên rạp',
              cell: (cinema) => <strong>{cinema.name}</strong>,
            },
            { id: 'city', header: 'Thành phố', cell: (cinema) => cinema.city || '—' },
            { id: 'address', header: 'Địa chỉ', cell: (cinema) => cinema.address },
            {
              id: 'status',
              header: 'Trạng thái',
              cell: (cinema) => (
                <span className={`badge ${cinema.isActive === false ? 'gold' : 'blue'}`}>
                  {cinema.isActive === false ? 'Ngừng hoạt động' : 'Đang hoạt động'}
                </span>
              ),
            },
            ...(isAdmin
              ? [
                  {
                    id: 'actions',
                    header: 'Thao tác',
                    cell: (cinema) => (
                      <div className="admin-row-actions">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setEditor(cinema);
                            setNotice('');
                            setWarning('');
                          }}
                        >
                          <Pencil size={14} aria-hidden="true" /> Sửa
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            setConfirmAction({
                              type: 'toggle',
                              cinema,
                            })
                          }
                        >
                          <Power size={14} aria-hidden="true" />
                          {cinema.isActive === false ? 'Kích hoạt' : 'Ngừng'}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setConfirmAction({
                              type: 'delete',
                              cinema,
                            })
                          }
                        >
                          <Trash2 size={14} aria-hidden="true" /> Xóa
                        </Button>
                      </div>
                    ),
                  },
                ]
              : []),
          ]}
        />
      )}

      <ConfirmDialog
        open={Boolean(confirmAction)}
        busy={busy}
        tone={confirmAction?.type === 'delete' ? 'danger' : 'warning'}
        title={
          confirmAction?.type === 'delete'
            ? `Xóa rạp “${confirmAction?.cinema?.name}”?`
            : confirmAction?.cinema?.isActive === false
              ? `Kích hoạt lại rạp “${confirmAction?.cinema?.name}”?`
              : `Ngừng hoạt động rạp “${confirmAction?.cinema?.name}”?`
        }
        description={
          confirmAction?.type === 'delete'
            ? 'Thao tác này sẽ xóa vĩnh viễn rạp nếu rạp không còn phòng chiếu. Nếu rạp đang có phòng chiếu, hệ thống sẽ từ chối để bảo toàn dữ liệu.'
            : confirmAction?.cinema?.isActive === false
              ? 'Rạp sẽ hoạt động trở lại và hiển thị trên hệ thống.'
              : 'Rạp ngừng hoạt động sẽ ẩn khỏi danh sách đặt vé của khách hàng.'
        }
        confirmLabel={confirmAction?.type === 'delete' ? 'Xóa rạp' : 'Xác nhận'}
        onConfirm={executeConfirm}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
