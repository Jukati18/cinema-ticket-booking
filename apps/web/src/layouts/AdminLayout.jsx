import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { Armchair, Building2, CalendarClock, ChartColumn, Clapperboard, Film, LogOut, ShieldCheck } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { Brand } from '@/components/CustomerLayout';
import { useAdminAuth } from '@/features/admin/auth-context';
import { accountApi } from '@/lib/account-api';
import { Button } from '@/components/ui/button';

const links = [
  { to: '/admin/cinemas', label: 'Rạp chiếu', icon: Building2 },
  { to: '/admin/rooms', label: 'Phòng chiếu', icon: Armchair },
  { to: '/admin/movies', label: 'Phim & Thể loại', icon: Film },
  { to: '/admin/showtimes', label: 'Suất chiếu', icon: CalendarClock },
];

const upcoming = [
  { label: 'Báo cáo', icon: ChartColumn },
];

const titles = {
  '/admin/cinemas': 'Quản lý rạp chiếu',
  '/admin/rooms': 'Quản lý phòng chiếu & sơ đồ ghế',
  '/admin/movies': 'Quản lý phim',
  '/admin/showtimes': 'Quản lý suất chiếu',
};

const badges = {
  '/admin/cinemas': 'Cinema',
  '/admin/rooms': 'Room & Seat',
  '/admin/movies': 'Movie & Genre',
  '/admin/showtimes': 'Showtime',
};

function AdminSidebarUser({ user, isManager }) {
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
        {isManager ? 'Quản lý rạp' : 'Quản trị viên'}
      </p>
      <Button type="button" size="sm" variant="ghost" onClick={handleLogout}>
        <LogOut size={14} aria-hidden="true" /> Đăng xuất
      </Button>
    </div>
  );
}

export default function AdminLayout() {
  const { pathname } = useLocation();
  const { user, isManager, standalone } = useAdminAuth();
  const title = titles[pathname] || 'Khu vực quản trị';
  const badgeText = badges[pathname] || 'Admin';

  return (
    <div className="admin-app">
      <a className="skip-link" href="#content">Bỏ qua điều hướng</a>
      <aside className="admin-sidebar">
        <Link to="/admin/movies" aria-label="CineVibe quản trị"><Brand /></Link>
        <p className="eyebrow">Quản trị</p>
        <nav className="admin-nav" aria-label="Mục quản trị">
          {links.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to}><Icon size={16} aria-hidden="true" />{label}</NavLink>
          ))}
          {upcoming.map(({ label, icon: Icon }) => (
            <span key={label} aria-disabled="true"><Icon size={16} aria-hidden="true" />{label}</span>
          ))}
        </nav>
        {!standalone && user && <AdminSidebarUser user={user} isManager={isManager} />}
        <Link className="admin-exit" to="/movies">Về trang khách</Link>
      </aside>
      <div className="admin-main">
        <header className="admin-header">
          <div>
            <p className="eyebrow">{isManager ? 'Vận hành rạp' : 'Hệ thống quản trị'}</p>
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
