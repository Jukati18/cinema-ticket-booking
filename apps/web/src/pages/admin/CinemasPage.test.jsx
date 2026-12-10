import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';

vi.mock('@/lib/admin-api', () => ({
  adminApi: {
    listCinemas: vi.fn(),
    createCinema: vi.fn(),
    updateCinema: vi.fn(),
    deleteCinema: vi.fn(),
  },
}));

import { adminApi } from '@/lib/admin-api';
import { ApiError } from '@/lib/http';
import { AdminAuthProvider } from '@/features/admin/auth-context';
import { Component as CinemasPage } from './CinemasPage';

const CINEMA_1_ID = '11111111-1111-4111-8111-111111111111';
const CINEMA_2_ID = '22222222-2222-4222-8222-222222222222';

function renderCinemasPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([{ path: '/admin/cinemas', element: <CinemasPage /> }], {
    initialEntries: ['/admin/cinemas'],
  });
  return render(
    <QueryClientProvider client={client}>
      <AdminAuthProvider
        value={{ user: { id: 'a1', role: 'admin' }, role: 'admin', isAdmin: true, isManager: false, cinemaId: null }}
      >
        <RouterProvider router={router} />
      </AdminAuthProvider>
    </QueryClientProvider>,
  );
}

describe('CinemasPage (/admin/cinemas)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    adminApi.listCinemas.mockResolvedValue([
      { id: CINEMA_1_ID, name: 'Cinema Quận 1', address: '123 Lê Lợi', city: 'TP. Hồ Chí Minh', isActive: true },
      { id: CINEMA_2_ID, name: 'Cinema Hải Châu', address: '45 Bạch Đằng', city: 'Đà Nẵng', isActive: true },
    ]);
  });

  it('validates and creates a new cinema via API', async () => {
    const user = userEvent.setup();
    adminApi.createCinema.mockResolvedValue({
      id: '33333333-3333-4333-8333-333333333333',
      name: 'Cinema Cầu Giấy',
      address: '88 Xuân Thủy',
      city: 'Hà Nội',
      isActive: true,
    });

    renderCinemasPage();
    expect(await screen.findByText('Cinema Quận 1')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Thêm rạp' }));
    const formPanel = screen.getByRole('heading', { name: 'Thêm rạp chiếu' }).closest('section');
    await user.click(within(formPanel).getByRole('button', { name: 'Thêm rạp' }));
    expect(await screen.findByText('Tên rạp tối thiểu 2 ký tự')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Tên rạp'), 'Cinema Cầu Giấy');
    await user.type(screen.getByLabelText('Thành phố'), 'Hà Nội');
    await user.type(screen.getByLabelText('Địa chỉ'), '88 Xuân Thủy');
    await user.click(within(formPanel).getByRole('button', { name: 'Thêm rạp' }));

    expect(adminApi.createCinema).toHaveBeenCalledWith({
      name: 'Cinema Cầu Giấy',
      address: '88 Xuân Thủy',
      city: 'Hà Nội',
      isActive: true,
    });
    expect(await screen.findByText('Đã thêm rạp “Cinema Cầu Giấy”.')).toBeInTheDocument();
  });

  it('shows conflict error when deleting a cinema that still has screening rooms', async () => {
    const user = userEvent.setup();
    adminApi.deleteCinema.mockRejectedValue(
      new ApiError('CONFLICT', 'Cannot delete cinema while screens are attached to it', {}, { status: 409 }),
    );

    renderCinemasPage();
    expect(await screen.findByText('Cinema Quận 1')).toBeInTheDocument();

    const deleteButtons = screen.getAllByRole('button', { name: 'Xóa' });
    await user.click(deleteButtons[0]);

    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Xóa rạp' }));

    expect(
      await screen.findByText('Không thể xóa rạp đang có phòng chiếu. Vui lòng xóa hoặc ngừng hoạt động các phòng trước.'),
    ).toBeInTheDocument();
  });
});
