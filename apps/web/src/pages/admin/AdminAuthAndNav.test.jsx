import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';

vi.mock('@/features/auth/use-account', () => ({
  useAccount: vi.fn(),
}));

vi.mock('@/lib/account-api', () => ({
  accountApi: {
    getProfile: vi.fn(),
    logout: vi.fn(),
  },
}));

vi.mock('@/lib/admin-api', () => ({
  adminApi: {
    listCinemas: vi.fn(),
    listMovies: vi.fn(),
    listGenres: vi.fn(),
  },
}));

import { useAccount } from '@/features/auth/use-account';
import { accountApi } from '@/lib/account-api';
import { adminApi } from '@/lib/admin-api';
import { AdminGuard } from '@/features/admin/auth-context';
import AdminLayout from '@/layouts/AdminLayout';
import { Component as CinemasPage } from './CinemasPage';
import { Component as MoviesPage } from './MoviesPage';

const CINEMA_1_ID = '11111111-1111-4111-8111-111111111111';
const CINEMA_2_ID = '22222222-2222-4222-8222-222222222222';

function renderAdminRoute(initialEntry = '/admin/cinemas') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(
    [
      { path: '/login', element: <div>Trang đăng nhập</div> },
      { path: '/movies', element: <div>Trang khách</div> },
      {
        path: '/admin',
        element: (
          <AdminGuard>
            <AdminLayout />
          </AdminGuard>
        ),
        children: [
          { path: 'cinemas', element: <CinemasPage /> },
          { path: 'rooms', element: <div>Quản lý phòng</div> },
          { path: 'movies', element: <MoviesPage /> },
          { path: 'showtimes', element: <div>Quản lý suất chiếu</div> },
        ],
      },
    ],
    { initialEntries: [initialEntry] },
  );

  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe('Admin authentication guard and RBAC scoping', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    adminApi.listCinemas.mockResolvedValue([
      { id: CINEMA_1_ID, name: 'Cinema Quận 1', address: 'Q1', city: 'TP.HCM', isActive: true },
      { id: CINEMA_2_ID, name: 'Cinema Quận 7', address: 'Q7', city: 'TP.HCM', isActive: true },
    ]);
    adminApi.listMovies.mockResolvedValue([]);
    adminApi.listGenres.mockResolvedValue({ supported: true, items: [] });
  });

  it('redirects unauthenticated visitors to /login', async () => {
    useAccount.mockReturnValue(null);
    renderAdminRoute('/admin/cinemas');
    expect(await screen.findByText('Trang đăng nhập')).toBeInTheDocument();
  });

  it('blocks customer role with 403 forbidden notice', async () => {
    useAccount.mockReturnValue({
      accessToken: 'tok',
      user: { id: 'u1', fullName: 'Khách A', role: 'customer' },
    });
    renderAdminRoute('/admin/cinemas');
    expect(await screen.findByRole('heading', { name: 'Không có quyền truy cập' })).toBeInTheDocument();
  });

  it('renders all 4 navigation links for admin and allows admin actions', async () => {
    useAccount.mockReturnValue({
      accessToken: 'tok',
      user: { id: 'u-admin', fullName: 'Admin Hà', role: 'admin' },
    });
    accountApi.getProfile.mockResolvedValue({
      id: 'u-admin',
      email: 'admin@example.test',
      fullName: 'Admin Hà',
      phone: null,
      role: 'admin',
      status: 'active',
      emailVerified: true,
      cinemaId: null,
    });

    renderAdminRoute('/admin/cinemas');

    expect(await screen.findByRole('link', { name: 'Rạp chiếu' })).toHaveAttribute('href', '/admin/cinemas');
    expect(screen.getByRole('link', { name: 'Phòng chiếu' })).toHaveAttribute('href', '/admin/rooms');
    expect(screen.getByRole('link', { name: 'Phim & Thể loại' })).toHaveAttribute('href', '/admin/movies');
    expect(screen.getByRole('link', { name: 'Suất chiếu' })).toHaveAttribute('href', '/admin/showtimes');
    expect(screen.getByRole('button', { name: 'Thêm rạp' })).toBeInTheDocument();
    expect(await screen.findByText('Cinema Quận 1')).toBeInTheDocument();
    expect(screen.getByText('Cinema Quận 7')).toBeInTheDocument();
  });

  it('scopes manager to assigned cinema and hides admin-only cinema & movie CRUD actions', async () => {
    useAccount.mockReturnValue({
      accessToken: 'tok',
      user: { id: 'u-mgr', fullName: 'Quản lý Duy', role: 'manager' },
    });
    accountApi.getProfile.mockResolvedValue({
      id: 'u-mgr',
      email: 'manager@example.test',
      fullName: 'Quản lý Duy',
      phone: null,
      role: 'manager',
      status: 'active',
      emailVerified: true,
      cinemaId: CINEMA_1_ID,
    });

    renderAdminRoute('/admin/cinemas');

    expect(await screen.findByText('Cinema Quận 1')).toBeInTheDocument();
    expect(screen.queryByText('Cinema Quận 7')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Thêm rạp' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xóa' })).not.toBeInTheDocument();
  });
});
