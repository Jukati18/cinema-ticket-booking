import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Lock, Shield, Unlock, UserCog } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DataTable } from '@/components/common/DataTable';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Form, SelectField, useZodForm } from '@/components/common/Form';
import { useAdminAuth } from '@/features/admin/auth-context';
import { USER_ROLES, userRoleSchema } from '@/features/admin/schemas';
import { adminApi } from '@/lib/admin-api';
import { adminErrorText } from '@/lib/api-errors';

const ROLE_LABELS = {
  customer: 'Khách hàng',
  staff: 'Nhân viên rạp',
  manager: 'Quản lý rạp',
  admin: 'Quản trị viên',
};

const ROLE_BADGE = {
  admin: 'red',
  manager: 'blue',
  staff: 'gold',
  customer: '',
};

function UserRoleForm({ account, cinemas, busy, onSave, onCancel }) {
  const methods = useZodForm(userRoleSchema, {
    defaultValues: {
      role: account.role || 'customer',
      cinemaId: account.cinemaId || '',
      status: account.status === 'locked' ? 'locked' : 'active',
    },
  });

  const watchedRole = methods.watch('role');
  const needsCinema = watchedRole === 'staff' || watchedRole === 'manager';

  return (
    <section className="panel admin-form-panel">
      <div className="form-heading">
        <h2>Phân quyền tài khoản · {account.fullName}</h2>
        <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>Đóng</Button>
      </div>
      <p className="muted">Email: {account.email}</p>
      <Form methods={methods} className="admin-form admin-form-two" onSubmit={onSave}>
        <SelectField
          name="role"
          label="Vai trò"
          options={USER_ROLES.map((role) => ({ value: role, label: ROLE_LABELS[role] }))}
        />
        <SelectField
          name="cinemaId"
          label="Rạp phụ trách"
          disabled={!needsCinema}
          placeholder={needsCinema ? 'Chọn rạp phụ trách' : 'Không áp dụng'}
          options={cinemas.map((c) => ({ value: c.id, label: c.name }))}
        />
        <SelectField
          name="status"
          label="Trạng thái tài khoản"
          options={[
            { value: 'active', label: 'Đang hoạt động' },
            { value: 'locked', label: 'Đã khóa' },
          ]}
        />
        <div className="actions">
          <Button type="submit" disabled={busy}>
            {busy ? 'Đang lưu…' : 'Lưu phân quyền'}
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>Hủy</Button>
        </div>
      </Form>
    </section>
  );
}

export function Component() {
  const client = useQueryClient();
  const { user: currentUser } = useAdminAuth();
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [editor, setEditor] = useState(null);
  const [confirmToggle, setConfirmToggle] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [warning, setWarning] = useState('');

  const usersQuery = useQuery({
    queryKey: ['admin-users'],
    queryFn: ({ signal }) => adminApi.listUsers(signal),
    retry: false,
  });

  const cinemasQuery = useQuery({
    queryKey: ['admin-cinemas'],
    queryFn: ({ signal }) => adminApi.listCinemas(signal),
    retry: false,
  });

  const cinemas = cinemasQuery.data || [];
  const cinemaNameById = useMemo(
    () => new Map(cinemas.map((cinema) => [cinema.id, cinema.name])),
    [cinemas],
  );

  const users = usersQuery.data?.items || [];
  const usersSupported = usersQuery.data?.supported ?? true;

  const visibleUsers = useMemo(() => {
    return users.filter((item) => {
      if (roleFilter !== 'all' && item.role !== roleFilter) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      return true;
    });
  }, [users, roleFilter, statusFilter]);

  async function handleSaveUser(values) {
    if (!editor) return;
    setBusy(true);
    setNotice('');
    setWarning('');
    try {
      const needsCinema = values.role === 'staff' || values.role === 'manager';
      const updated = await adminApi.updateUser(editor.id, {
        role: values.role,
        cinemaId: needsCinema ? values.cinemaId : null,
        status: values.status,
      });
      setNotice(`Đã cập nhật phân quyền cho tài khoản “${updated.fullName || editor.fullName}”.`);
      setEditor(null);
      await client.invalidateQueries({ queryKey: ['admin-users'] });
    } catch (error) {
      setWarning(adminErrorText(error, 'user-save'));
    } finally {
      setBusy(false);
    }
  }

  async function executeToggleLock() {
    if (!confirmToggle) return;
    setBusy(true);
    setNotice('');
    setWarning('');
    try {
      const nextStatus = confirmToggle.status === 'locked' ? 'active' : 'locked';
      const updated = await adminApi.updateUser(confirmToggle.id, { status: nextStatus });
      setNotice(
        nextStatus === 'locked'
          ? `Đã khóa tài khoản “${updated.fullName || confirmToggle.fullName}”.`
          : `Đã mở khóa tài khoản “${updated.fullName || confirmToggle.fullName}”.`,
      );
      setConfirmToggle(null);
      await client.invalidateQueries({ queryKey: ['admin-users'] });
    } catch (error) {
      setWarning(adminErrorText(error, 'user-save'));
      setConfirmToggle(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-page">
      <div className="admin-page-bar">
        <p className="muted">
          Quản lý tài khoản người dùng, phân quyền vai trò, gán rạp phụ trách và khóa/mở khóa tài khoản.
        </p>
      </div>

      {notice && <p className="notice" role="status">{notice}</p>}
      {warning && <p className="notice admin-warning" role="alert">{warning}</p>}

      {usersQuery.data && !usersSupported && (
        <p className="notice admin-warning" role="status">
          Máy chủ hiện chưa mở endpoint <code>/api/v1/users</code> để quản lý tài khoản từ giao diện.
        </p>
      )}

      {editor && (
        <UserRoleForm
          key={editor.id}
          account={editor}
          cinemas={cinemas}
          busy={busy}
          onSave={handleSaveUser}
          onCancel={() => setEditor(null)}
        />
      )}

      {usersQuery.isPending ? (
        <div className="panel"><p role="status">Đang tải danh sách tài khoản…</p></div>
      ) : usersQuery.isError ? (
        <div className="panel" role="alert">
          <p>{adminErrorText(usersQuery.error)}</p>
          <Button type="button" variant="outline" onClick={() => usersQuery.refetch()}>Thử lại</Button>
        </div>
      ) : (
        <DataTable
          rows={visibleUsers}
          rowKey={(item) => item.id}
          pageSize={10}
          searchPlaceholder="Tìm theo họ tên, email hoặc số điện thoại"
          getSearchText={(item) => `${item.fullName} ${item.email} ${item.phone || ''}`}
          emptyMessage={usersSupported ? 'Không có tài khoản nào phù hợp.' : 'Chưa có dữ liệu tài khoản từ máy chủ.'}
          toolbar={(
            <div className="admin-showtime-filters">
              <label className="admin-filter">
                Vai trò
                <select
                  aria-label="Lọc theo vai trò"
                  value={roleFilter}
                  onChange={(event) => setRoleFilter(event.target.value)}
                >
                  <option value="all">Tất cả vai trò</option>
                  {USER_ROLES.map((role) => (
                    <option key={role} value={role}>{ROLE_LABELS[role]}</option>
                  ))}
                </select>
              </label>
              <label className="admin-filter">
                Trạng thái
                <select
                  aria-label="Lọc theo trạng thái tài khoản"
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value)}
                >
                  <option value="all">Tất cả</option>
                  <option value="active">Đang hoạt động</option>
                  <option value="locked">Đã khóa</option>
                </select>
              </label>
            </div>
          )}
          columns={[
            {
              id: 'user',
              header: 'Tài khoản',
              cell: (item) => (
                <div>
                  <strong>{item.fullName}</strong>
                  <small className="block muted">{item.email}</small>
                </div>
              ),
            },
            { id: 'phone', header: 'Số điện thoại', cell: (item) => item.phone || '—' },
            {
              id: 'role',
              header: 'Vai trò',
              cell: (item) => (
                <span className={`badge ${ROLE_BADGE[item.role] || ''}`}>
                  <Shield size={12} aria-hidden="true" /> {ROLE_LABELS[item.role] || item.role}
                </span>
              ),
            },
            {
              id: 'cinema',
              header: 'Rạp phụ trách',
              cell: (item) =>
                item.cinemaId
                  ? cinemaNameById.get(item.cinemaId) || item.cinemaName || item.cinemaId
                  : item.role === 'admin'
                    ? 'Toàn hệ thống'
                    : '—',
            },
            {
              id: 'status',
              header: 'Trạng thái',
              cell: (item) => (
                <span className={`badge ${item.status === 'locked' ? 'red' : 'blue'}`}>
                  {item.status === 'locked' ? 'Đã khóa' : 'Hoạt động'}
                </span>
              ),
            },
            {
              id: 'actions',
              header: 'Thao tác',
              cell: (item) => {
                const isSelf = currentUser?.id === item.id;
                const isLocked = item.status === 'locked';
                return (
                  <div className="admin-row-actions">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isSelf}
                      onClick={() => {
                        setEditor(item);
                        setNotice('');
                        setWarning('');
                      }}
                    >
                      <UserCog size={14} aria-hidden="true" /> Phân quyền
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={isLocked ? 'secondary' : 'ghost'}
                      disabled={isSelf}
                      onClick={() => setConfirmToggle(item)}
                    >
                      {isLocked ? <Unlock size={14} aria-hidden="true" /> : <Lock size={14} aria-hidden="true" />}
                      {isLocked ? 'Mở khóa' : 'Khóa'}
                    </Button>
                  </div>
                );
              },
            },
          ]}
        />
      )}

      <ConfirmDialog
        open={Boolean(confirmToggle)}
        busy={busy}
        tone={confirmToggle?.status === 'locked' ? 'warning' : 'danger'}
        title={
          confirmToggle?.status === 'locked'
            ? `Mở khóa tài khoản “${confirmToggle?.fullName}”?`
            : `Khóa tài khoản “${confirmToggle?.fullName}”?`
        }
        description={
          confirmToggle?.status === 'locked'
            ? 'Tài khoản sẽ có thể đăng nhập và sử dụng hệ thống trở lại.'
            : 'Tài khoản bị khóa sẽ không thể đăng nhập hoặc thao tác cho đến khi được mở khóa.'
        }
        confirmLabel={confirmToggle?.status === 'locked' ? 'Mở khóa' : 'Khóa tài khoản'}
        onConfirm={executeToggleLock}
        onCancel={() => setConfirmToggle(null)}
      />
    </div>
  );
}
