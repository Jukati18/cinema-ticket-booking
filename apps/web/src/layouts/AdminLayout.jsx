import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import {
  Armchair,
  Building2,
  CalendarClock,
  ChartColumn,
  Clapperboard,
  Film,
  LogOut,
  QrCode,
  ReceiptText,
  ShieldCheck,
  Ticket,
  Users,
  UserCog,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { Brand } from '@/components/CustomerLayout';
import { useAdminAuth } from '@/features/admin/auth-context';
import { accountApi } from '@/lib/account-api';
import { Button } from '@/components/ui/button';

const managementLinks = [
  { to: '/admin/cinemas', label: 'Rạp chiếu', icon: Building2 },
  { to: '/admin/rooms', label: 'Phòng chiếu', icon: Armchair },
  { to: '/admin/movies', label: 'Phim & Thể loại', icon: Film },
  { to: '/admin/showtimes', label: 'Suất chiếu', icon: CalendarClock },
  { to: '/admin/bookings', label: 'Đơn đặt vé', icon: ReceiptText },
  { to: '/admin/reports', label: 'Báo cáo', icon: ChartColumn },
];

const adminOnlyLinks = [
  { to: '/admin/pricing', label: 'Giá vé & Combo', icon: Ticket },
  { to: '/admin/users', label: 'Người dùng', icon: UserCog },
];

const operationLinks = [
  { to: '/admin/check-in', label: 'Check-in vé', icon: QrCode },
  { to: '/admin/audience', label: 'Danh sách khán giả', icon: Users },
];

const titles = {
  '/admin/cinemas': 'Quản lý rạp chiếu',
  '/admin/rooms': 'Quản lý phòng chiếu & sơ đồ ghế',
  '/admin/movies': 'Quản lý phim',
  '/admin/showtimes': 'Quản lý suất chiếu',
  '/admin/reports': 'Báo cáo doanh thu',
  '/admin/pricing': 'Quản lý giá vé & combo',
  '/admin/users': 'Quản lý người dùng & phân quyền',
  '/admin/bookings': 'Quản lý đơn đặt vé',
  '/admin/check-in': 'Check-in vé',
  '/admin/audience': 'Danh sách khán giả theo suất chiếu',
};

const badges = {
  '/admin/cinemas': 'Cinema',
  '/admin/rooms': 'Room & Seat',
  '/admin/movies': 'Movie & Genre',
  '/admin/showtimes': 'Showtime',
  '/admin/reports': 'Reports',
  '/admin/pricing': 'Pricing & Combo',
  '/admin/users': 'Users & RBAC',
  '/admin/bookings': 'Bookings',
  '/admin/check-in': 'Check-in',
  '/admin/audience': 'Audience',
};

function AdminSidebarUser({ user, isManager, isStaff }) {
  const navigate = useNavigate();
  const client = useQueryClient();

  async function handleLogout() {
    await accountApi.logout();
    client.clear();
    navigate('/login', { replace: true });
  }

  return (
    <div className="admin-sidebar-user">
      <p className="admin-user-name">{user.fullName}</p>
      <p className="admin-user-role">
        <ShieldCheck size={14} aria-hidden="true" />
        {isStaff ? 'Nhân viên rạp' : isManager ? 'Quản lý rạp' : 'Quản trị viên'}
      </p>
      <Button type="button" size="sm" variant="ghost" onClick={handleLogout}>
        <LogOut size={14} aria-hidden="true" /> Đăng xuất
      </Button>
    </div>
  );
}

export default function AdminLayout() {
  const { pathname } = useLocation();
  const { user, isAdmin, isManager, isStaff, standalone } = useAdminAuth();
  const title = titles[pathname] || 'Khu vực quản trị';
  const badgeText = badges[pathname] || 'Admin';
  const visibleLinks = isStaff
    ? operationLinks
    : isAdmin
      ? [...managementLinks, ...adminOnlyLinks, ...operationLinks]
      : [...managementLinks, ...operationLinks];

  return (
    <div className="admin-app">
      <a className="skip-link" href="#content">Bỏ qua điều hướng</a>
      <aside className="admin-sidebar">
        <Link to={isStaff ? '/admin/check-in' : '/admin/movies'} aria-label="CineVibe quản trị"><Brand /></Link>
        <p className="eyebrow">{isStaff ? 'Vận hành rạp' : 'Quản trị'}</p>
        <nav className="admin-nav" aria-label="Mục quản trị">
          {visibleLinks.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to}><Icon size={16} aria-hidden="true" />{label}</NavLink>
          ))}
        </nav>
        {!standalone && user && <AdminSidebarUser user={user} isManager={isManager} isStaff={isStaff} />}
        <Link className="admin-exit" to="/movies">Về trang khách</Link>
      </aside>
      <div className="admin-main">
        <header className="admin-header">
          <div>
            <p className="eyebrow">{isStaff || isManager ? 'Vận hành rạp' : 'Hệ thống quản trị'}</p>
            <h1>{title}</h1>
          </div>
          <span className="badge red"><Clapperboard size={14} aria-hidden="true" />{badgeText}</span>
        </header>
        <main id="content" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
