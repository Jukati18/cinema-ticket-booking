import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';

vi.mock('@/lib/admin-api', () => ({
  adminApi: {
    listCinemas: vi.fn(),
    listScreens: vi.fn(),
    getScreen: vi.fn(),
    createScreen: vi.fn(),
    updateScreen: vi.fn(),
    updateScreenSeats: vi.fn(),
    deleteScreen: vi.fn(),
  },
}));

import { adminApi } from '@/lib/admin-api';
import { AdminAuthProvider } from '@/features/admin/auth-context';
import { Component as RoomsPage } from './RoomsPage';

const CINEMA_1_ID = '11111111-1111-4111-8111-111111111111';
const ROOM_1_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function renderRoomsPage(auth = { role: 'admin', isAdmin: true, isManager: false, assignedCinemaId: null }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([{ path: '/admin/rooms', element: <RoomsPage /> }], {
    initialEntries: ['/admin/rooms'],
  });
  return render(
    <QueryClientProvider client={client}>
      <AdminAuthProvider value={auth}>
        <RouterProvider router={router} />
      </AdminAuthProvider>
    </QueryClientProvider>,
  );
}

describe('RoomsPage (/admin/rooms)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    adminApi.listCinemas.mockResolvedValue([
      { id: CINEMA_1_ID, name: 'Cinema Quận 1', address: 'Q1', city: 'TP.HCM', isActive: true },
    ]);
    adminApi.listScreens.mockResolvedValue([
      { id: ROOM_1_ID, cinemaId: CINEMA_1_ID, cinemaName: 'Cinema Quận 1', name: 'Phòng 01', isActive: true, totalSeats: 2 },
    ]);
  });

  it('creates a new room with customized seat types and maintenance state', async () => {
    const user = userEvent.setup();
    adminApi.createScreen.mockResolvedValue({
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      cinemaId: CINEMA_1_ID,
      cinemaName: 'Cinema Quận 1',
      name: 'Phòng IMAX',
      isActive: true,
      seats: [{}, {}],
    });

    renderRoomsPage();
    expect(await screen.findByText('Phòng 01')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Thêm phòng chiếu' }));
    await user.type(screen.getByLabelText('Tên phòng chiếu'), 'Phòng IMAX');

    const rowsInput = screen.getByLabelText('Số hàng ghế');
    const colsInput = screen.getByLabelText('Số cột ghế');
    await user.clear(rowsInput);
    await user.type(rowsInput, '1');
    await user.clear(colsInput);
    await user.type(colsInput, '2');
    await user.click(screen.getByRole('button', { name: /Tạo lại lưới/i }));

    // Toggle A01 to VIP and A02 to maintenance
    await user.click(screen.getByRole('button', { name: 'Đặt VIP' }));
    await user.click(screen.getByRole('button', { name: /Ghế A01/i }));

    await user.click(screen.getByRole('button', { name: 'Bật/Tắt bảo trì' }));
    await user.click(screen.getByRole('button', { name: /Ghế A02/i }));

    await user.click(screen.getByRole('button', { name: 'Tạo phòng chiếu' }));

    expect(adminApi.createScreen).toHaveBeenCalledWith({
      cinemaId: CINEMA_1_ID,
      name: 'Phòng IMAX',
      isActive: true,
      seats: [
        { rowLabel: 'A', seatNumber: '01', rowPosition: 1, columnPosition: 1, type: 'vip', isActive: true },
        { rowLabel: 'A', seatNumber: '02', rowPosition: 1, columnPosition: 2, type: 'standard', isActive: false },
      ],
    });
  });

  it('loads and saves visual seat map changes for an existing room', async () => {
    const user = userEvent.setup();
    adminApi.getScreen.mockResolvedValue({
      id: ROOM_1_ID,
      cinemaId: CINEMA_1_ID,
      cinemaName: 'Cinema Quận 1',
      name: 'Phòng 01',
      isActive: true,
      totalSeats: 2,
      seats: [
        { id: 's1', label: 'A01', rowLabel: 'A', seatNumber: '01', rowPosition: 1, columnPosition: 1, type: 'standard', isActive: true },
        { id: 's2', label: 'A02', rowLabel: 'A', seatNumber: '02', rowPosition: 1, columnPosition: 2, type: 'vip', isActive: true },
      ],
    });
    adminApi.updateScreenSeats.mockResolvedValue({ id: ROOM_1_ID, name: 'Phòng 01' });

    renderRoomsPage();
    expect(await screen.findByText('Phòng 01')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Sơ đồ ghế' }));
    const configPanel = await screen.findByRole('region', { name: 'Lưới cấu hình sơ đồ ghế' });
    expect(within(configPanel).getByRole('button', { name: /Ghế A01/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Đặt Ghế đôi' }));
    await user.click(within(configPanel).getByRole('button', { name: /Ghế A01/i }));
    await user.click(screen.getByRole('button', { name: 'Lưu sơ đồ ghế' }));

    expect(adminApi.updateScreenSeats).toHaveBeenCalledWith(ROOM_1_ID, [
      expect.objectContaining({ id: 's1', type: 'couple', isActive: true }),
      expect.objectContaining({ id: 's2', type: 'vip', isActive: true }),
    ]);
    expect(await screen.findByText('Đã lưu sơ đồ ghế phòng “Phòng 01”.')).toBeInTheDocument();
  });
});
