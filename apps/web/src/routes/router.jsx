import { createBrowserRouter, Navigate, Link, useRouteError } from 'react-router';
import Layout from '../components/CustomerLayout';
import AdminLayout from '../layouts/AdminLayout';
import { AdminGuard, RequireAdminRoles, useAdminAuth } from '../features/admin/auth-context';

function ErrorPage() {
  const error = useRouteError();
  return (
    <main className="shell">
      <h1>Không mở được trang</h1>
      <p role="alert">{error?.message || 'Trang không tồn tại hoặc đã xảy ra lỗi.'}</p>
      <Link to="/movies">Về danh sách phim</Link>
    </main>
  );
}

function AdminIndexRedirect() {
  const { isManager, isStaff } = useAdminAuth();
  const target = isStaff ? '/admin/check-in' : isManager ? '/admin/showtimes' : '/admin/cinemas';
  return <Navigate to={target} replace />;
}

function withRoles(allowedRoles, importPage) {
  return async () => {
    const mod = await importPage();
    const PageComponent = mod.Component;
    return {
      ...mod,
      Component: function ProtectedPage() {
        return (
          <RequireAdminRoles allowedRoles={allowedRoles}>
            <PageComponent />
          </RequireAdminRoles>
        );
      },
    };
  };
}

export const router = createBrowserRouter([
  {
    element: <Layout />,
    HydrateFallback: () => <main className="shell"><p role="status">Đang mở ứng dụng…</p></main>,
    errorElement: <ErrorPage />,
    children: [
      { index: true, element: <Navigate to="/movies" replace /> },
      { path: 'movies/:movieId', lazy: () => import('../pages/MovieDetailPage') },
      { path: 'schedule', lazy: () => import('../pages/SchedulePage') },
      { path: 'movies', lazy: () => import('../pages/CatalogPage') },
      { path: 'booking/:showtimeId/seats', lazy: () => import('../pages/SeatsPage') },
      { path: 'booking/:showtimeId/checkout', lazy: () => import('../pages/CheckoutPage') },
      { path: 'bookings/:bookingId/result', lazy: () => import('../pages/ResultPage') },
      { path: 'bookings/:bookingId/payment', lazy: () => import('../pages/PaymentPage') },
      { path: 'lookup', lazy: () => import('../pages/LookupPage') },
      ...['login', 'register', 'verify-email', 'profile', 'booking-history'].map((path) => ({
        path,
        lazy: () => import('../pages/AccountPage'),
      })),
      { path: '*', element: <section><h1>Không tìm thấy trang</h1><Link to="/movies">Về danh sách phim</Link></section> },
    ],
  },
  {
    path: 'admin',
    element: (
      <AdminGuard>
        <AdminLayout />
      </AdminGuard>
    ),
    HydrateFallback: () => <p role="status">Đang mở khu vực quản trị…</p>,
    errorElement: <ErrorPage />,
    children: [
      { index: true, element: <AdminIndexRedirect /> },
      { path: 'cinemas', lazy: withRoles(['admin', 'manager'], () => import('../pages/admin/CinemasPage')) },
      { path: 'rooms', lazy: withRoles(['admin', 'manager'], () => import('../pages/admin/RoomsPage')) },
      { path: 'movies', lazy: withRoles(['admin', 'manager'], () => import('../pages/admin/MoviesPage')) },
      { path: 'showtimes', lazy: withRoles(['admin', 'manager'], () => import('../pages/admin/ShowtimesPage')) },
      { path: 'reports', lazy: withRoles(['admin', 'manager'], () => import('../pages/admin/ReportsPage')) },
      { path: 'pricing', lazy: withRoles(['admin'], () => import('../pages/admin/PricingPage')) },
      { path: 'users', lazy: withRoles(['admin'], () => import('../pages/admin/UsersPage')) },
      { path: 'bookings', lazy: withRoles(['admin', 'manager', 'staff'], () => import('../pages/admin/BookingsPage')) },
      { path: 'check-in', lazy: () => import('../pages/admin/CheckInPage') },
      { path: 'audience', lazy: () => import('../pages/admin/AudiencePage') },
      { path: '*', element: <AdminIndexRedirect /> },
    ],
  },
]);
