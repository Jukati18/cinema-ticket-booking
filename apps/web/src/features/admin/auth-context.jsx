import { createContext, useContext } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldAlert, LogIn } from 'lucide-react';
import { accountApi } from '../../lib/account-api';
import { useAccount } from '../auth/use-account';
import { adminErrorText } from '../../lib/api-errors';

const DEFAULT_ADMIN_AUTH = {
  user: null,
  role: 'admin',
  cinemaId: null,
  assignedCinemaId: null,
  isAdmin: true,
  isManager: false,
  isStaff: false,
  standalone: true,
};

const AdminAuthContext = createContext(DEFAULT_ADMIN_AUTH);

export function useAdminAuth() {
  return useContext(AdminAuthContext);
}

export function AdminAuthProvider({ value, children }) {
  return <AdminAuthContext.Provider value={value}>{children}</AdminAuthContext.Provider>;
}

export function RequireAdminRoles({ allowedRoles, children }) {
  const { role, isStaff } = useAdminAuth();
  if (allowedRoles.includes(role)) {
    return children;
  }
  return (
    <section className="panel" role="alert">
      <div className="admin-dialog-head">
        <ShieldAlert size={22} className="amber" aria-hidden="true" />
        <h2>Không có quyền truy cập trang cấu hình</h2>
      </div>
      <p className="muted">
        Tài khoản của bạn không được phép truy cập chức năng cấu hình hệ thống. Vui lòng sử dụng mục Check-in vé hoặc Danh sách khán giả.
      </p>
      <div className="actions">
        <Link className="hero-button" to={isStaff ? '/admin/check-in' : '/admin'}>
          Về trang vận hành
        </Link>
      </div>
    </section>
  );
}

export function AdminGuard({ children }) {
  const location = useLocation();
  const client = useQueryClient();
  const account = useAccount({ restore: true });
  const role = account?.user?.role;
  const isAllowedRole = role === 'admin' || role === 'manager' || role === 'staff';

  const profileQuery = useQuery({
    queryKey: ['admin-profile', account?.user?.id],
    queryFn: ({ signal }) => accountApi.getProfile(signal),
    enabled: Boolean(account && isAllowedRole),
    retry: false,
  });

  if (account === undefined) {
    return (
      <main className="shell admin-guard-screen">
        <div className="panel">
          <p role="status">Đang kiểm tra phiên đăng nhập quản trị…</p>
        </div>
      </main>
    );
  }

  if (account === null) {
    return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
  }

  if (!isAllowedRole) {
    return (
      <main className="shell admin-guard-screen">
        <section className="panel" role="alert">
          <ShieldAlert size={28} className="amber" aria-hidden="true" />
          <h1>Không có quyền truy cập</h1>
          <p className="muted">
            Khu vực vận hành & quản trị chỉ dành cho tài khoản <strong>Admin</strong>, <strong>Quản lý rạp</strong> hoặc <strong>Nhân viên rạp</strong>.
          </p>
          <div className="actions">
            <Link className="hero-button" to="/movies">Về trang khách</Link>
            <button
              type="button"
              className="admin-secondary-btn"
              onClick={async () => {
                await accountApi.logout();
                client.clear();
              }}
            >
              <LogIn size={16} aria-hidden="true" /> Đăng nhập tài khoản khác
            </button>
          </div>
        </section>
      </main>
    );
  }

  if (profileQuery.isPending) {
    return (
      <main className="shell admin-guard-screen">
        <div className="panel">
          <p role="status">Đang tải thông tin phân quyền rạp…</p>
        </div>
      </main>
    );
  }

  if (profileQuery.isError) {
    if (profileQuery.error?.status === 401) {
      return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
    }
    return (
      <main className="shell admin-guard-screen">
        <section className="panel" role="alert">
          <h1>Không tải được hồ sơ quản trị</h1>
          <p className="muted">{adminErrorText(profileQuery.error)}</p>
          <div className="actions">
            <button type="button" className="hero-button" onClick={() => profileQuery.refetch()}>
              Thử lại
            </button>
            <Link to="/movies">Về trang khách</Link>
          </div>
        </section>
      </main>
    );
  }

  const user = profileQuery.data;
  const assignedCinemaId = user.cinemaId ?? user.assignedCinemaId ?? null;
  const authValue = {
    user,
    role: user.role,
    cinemaId: assignedCinemaId,
    assignedCinemaId,
    isAdmin: user.role === 'admin',
    isManager: user.role === 'manager',
    isStaff: user.role === 'staff',
    standalone: false,
  };

  return <AdminAuthProvider value={authValue}>{children}</AdminAuthProvider>;
}
