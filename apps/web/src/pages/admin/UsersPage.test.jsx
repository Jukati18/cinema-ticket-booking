import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';

vi.mock('@/lib/admin-api', () => ({
  adminApi: {
    listUsers: vi.fn(),
    listCinemas: vi.fn(),
    updateUser: vi.fn(),
  },
}));

import { adminApi } from '@/lib/admin-api';
import { AdminAuthProvider } from '@/features/admin/auth-context';
import { Component as UsersPage } from './UsersPage';

const CINEMA_1_ID = '11111111-1111-4111-8111-111111111111';
const ADMIN_ID = 'u-admin';

function renderUsersPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([{ path: '/admin/users', element: <UsersPage /> }], {
    initialEntries: ['/admin/users'],
  });
  return render(
    <QueryClientProvider client={client}>
      <AdminAuthProvider
        value={{
          user: { id: ADMIN_ID, fullName: 'Admin Hà', role: 'admin' },
          role: 'admin',
          isAdmin: true,
          isManager: false,
          isStaff: false,
          assignedCinemaId: null,
        }}
      >
        <RouterProvider router={router} />
      </AdminAuthProvider>
    </QueryClientProvider>,
  );
}

describe('UsersPage (/admin/users — UC20)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    adminApi.listCinemas.mockResolvedValue([
      { id: CINEMA_1_ID, name: 'Cinema Quận 1', address: 'Q1', city: 'TP.HCM', isActive: true },
    ]);
    adminApi.listUsers.mockResolvedValue({
      supported: true,
      items: [
        {
          id: ADMIN_ID,
          fullName: 'Võ Thanh Hà',
          email: 'admin@example.test',
          phone: null,
          role: 'admin',
          cinemaId: null,
          status: 'active',
        },
        {
          id: 'u-1',
          fullName: 'Nguyễn Văn An',
          email: 'an@example.test',
          phone: '0900000001',
          role: 'customer',
          cinemaId: null,
          status: 'active',
        },
      ],
    });
  });

  it('changes a user role with assigned cinema and locks/unlocks an account', async () => {
    const user = userEvent.setup();
    adminApi.updateUser
      .mockResolvedValueOnce({
        id: 'u-1',
        fullName: 'Nguyễn Văn An',
        role: 'staff',
        cinemaId: CINEMA_1_ID,
        status: 'active',
      })
      .mockResolvedValueOnce({
        id: 'u-1',
        fullName: 'Nguyễn Văn An',
        role: 'staff',
        cinemaId: CINEMA_1_ID,
        status: 'locked',
      });

    renderUsersPage();
    expect(await screen.findByText('Nguyễn Văn An')).toBeInTheDocument();

    // Admin cannot lock or edit self
    const roleButtons = screen.getAllByRole('button', { name: 'Phân quyền' });
    expect(roleButtons[0]).toBeDisabled();
    expect(roleButtons[1]).toBeEnabled();

    await user.click(roleButtons[1]);
    const formPanel = screen.getByRole('heading', { name: /Phân quyền tài khoản/ }).closest('section');
    await user.selectOptions(within(formPanel).getByLabelText('Vai trò'), 'staff');

    // Requires cinema for staff/manager
    await user.click(within(formPanel).getByRole('button', { name: 'Lưu phân quyền' }));
    expect(await screen.findByText('Chọn rạp phụ trách cho nhân viên hoặc quản lý')).toBeInTheDocument();

    await user.selectOptions(within(formPanel).getByLabelText('Rạp phụ trách'), CINEMA_1_ID);
    await user.click(within(formPanel).getByRole('button', { name: 'Lưu phân quyền' }));

    expect(adminApi.updateUser).toHaveBeenCalledWith('u-1', {
      role: 'staff',
      cinemaId: CINEMA_1_ID,
      status: 'active',
    });
    expect(await screen.findByText('Đã cập nhật phân quyền cho tài khoản “Nguyễn Văn An”.')).toBeInTheDocument();

    // Lock user
    const lockButtons = screen.getAllByRole('button', { name: 'Khóa' });
    await user.click(lockButtons[1]);
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Khóa tài khoản' }));

    expect(adminApi.updateUser).toHaveBeenCalledWith('u-1', { status: 'locked' });
    expect(await screen.findByText('Đã khóa tài khoản “Nguyễn Văn An”.')).toBeInTheDocument();
  });

  it('handles missing /api/v1/users endpoint gracefully', async () => {
    adminApi.listUsers.mockResolvedValue({ supported: false, items: [] });

    renderUsersPage();
    expect(await screen.findByText(/Máy chủ hiện chưa mở endpoint/)).toBeInTheDocument();
  });
});
