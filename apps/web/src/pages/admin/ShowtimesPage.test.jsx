import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';

vi.mock('@/lib/admin-api', () => ({
  adminApi: {
    listCinemas: vi.fn(),
    listScreens: vi.fn(),
    listMovies: vi.fn(),
    listShowtimes: vi.fn(),
    createShowtime: vi.fn(),
    updateShowtime: vi.fn(),
    deleteShowtime: vi.fn(),
  },
}));

import { adminApi } from '@/lib/admin-api';
import { ApiError } from '@/lib/http';
import { AdminAuthProvider } from '@/features/admin/auth-context';
import { Component as ShowtimesPage } from './ShowtimesPage';

const CINEMA_1_ID = '11111111-1111-4111-8111-111111111111';
const ROOM_1_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const MOVIE_1_ID = '33333333-3333-4333-8333-333333333333';

function makeShowtime(id, status) {
  return {
    id,
    movie: { id: MOVIE_1_ID, title: 'Bí mật thành phố', durationMinutes: 110 },
    cinema: { id: CINEMA_1_ID, name: 'Cinema Quận 1' },
    auditorium: { id: ROOM_1_ID, name: 'Phòng 01' },
    format: '2D',
    startTime: '2026-12-20T12:00:00.000Z',
    endTime: '2026-12-20T13:50:00.000Z',
    status,
  };
}

function renderShowtimesPage(auth = { role: 'manager', isAdmin: false, isManager: true, assignedCinemaId: CINEMA_1_ID }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([{ path: '/admin/showtimes', element: <ShowtimesPage /> }], {
    initialEntries: ['/admin/showtimes'],
  });
  return render(
    <QueryClientProvider client={client}>
      <AdminAuthProvider value={auth}>
        <RouterProvider router={router} />
      </AdminAuthProvider>
    </QueryClientProvider>,
  );
}

describe('ShowtimesPage (/admin/showtimes — UC16, UC17)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    adminApi.listCinemas.mockResolvedValue([
      { id: CINEMA_1_ID, name: 'Cinema Quận 1', address: 'Q1', city: 'TP.HCM', isActive: true },
    ]);
    adminApi.listScreens.mockResolvedValue([
      { id: ROOM_1_ID, cinemaId: CINEMA_1_ID, cinemaName: 'Cinema Quận 1', name: 'Phòng 01', isActive: true, totalSeats: 10 },
    ]);
    adminApi.listMovies.mockResolvedValue([
      { id: MOVIE_1_ID, title: 'Bí mật thành phố', durationMinutes: 110, genres: [] },
    ]);
  });

  it('displays server overlap error (409 SHOWTIME_OVERLAP) when creating a conflicting showtime', async () => {
    const user = userEvent.setup();
    adminApi.listShowtimes.mockResolvedValue([]);
    adminApi.createShowtime.mockRejectedValue(
      new ApiError('SHOWTIME_OVERLAP', 'Showtime overlaps', {}, { status: 409 }),
    );

    renderShowtimesPage();
    expect(await screen.findByText('Không có suất chiếu nào phù hợp bộ lọc.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Thêm suất chiếu' }));
    await user.click(screen.getByRole('button', { name: 'Tạo suất chiếu' }));

    expect(
      await screen.findByText('Suất chiếu bị trùng khung giờ với một suất khác trong cùng phòng chiếu.'),
    ).toBeInTheDocument();
  });

  it('requires confirmation and enforces strict forward-only lifecycle transitions (UC17-AC01, AC02)', async () => {
    const user = userEvent.setup();
    adminApi.listShowtimes.mockResolvedValue([
      makeShowtime('st-draft', 'scheduled'),
      makeShowtime('st-done', 'completed'),
    ]);
    adminApi.updateShowtime.mockResolvedValue(makeShowtime('st-draft', 'on_sale'));

    renderShowtimesPage();
    const table = await screen.findByRole('table');
    expect(within(table).getByText('Bản nháp (Chờ mở bán)')).toBeInTheDocument();
    expect(within(table).getByText('Đã hoàn thành')).toBeInTheDocument();
    expect(within(table).getByText('Đã chốt vòng đời')).toBeInTheDocument();

    // Cancel confirmation keeps state untouched
    await user.click(screen.getByRole('button', { name: 'Mở bán vé' }));
    const firstDialog = await screen.findByRole('alertdialog');
    await user.click(within(firstDialog).getByRole('button', { name: 'Hủy' }));
    expect(adminApi.updateShowtime).not.toHaveBeenCalled();

    // Confirm transition scheduled -> on_sale
    await user.click(screen.getByRole('button', { name: 'Mở bán vé' }));
    const confirmDialog = await screen.findByRole('alertdialog');
    await user.click(within(confirmDialog).getByRole('button', { name: 'Mở bán vé' }));

    expect(adminApi.updateShowtime).toHaveBeenCalledWith('st-draft', { status: 'on_sale' });
    expect(await screen.findByText(/Đã chuyển suất chiếu “Bí mật thành phố” sang trạng thái Đang mở bán/)).toBeInTheDocument();
  });

  it('shows clear prerequisite error when opening sales without seats or pricing (UC17-AC04)', async () => {
    const user = userEvent.setup();
    adminApi.listShowtimes.mockResolvedValue([makeShowtime('st-draft', 'scheduled')]);
    adminApi.updateShowtime.mockRejectedValue(
      new ApiError('CONFLICT', 'Showtime lacks active seats or ticket pricing to open sales', {}, { status: 409 }),
    );

    renderShowtimesPage();
    const table = await screen.findByRole('table');
    expect(within(table).getByText('Bản nháp (Chờ mở bán)')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Mở bán vé' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Mở bán vé' }));

    expect(
      await screen.findByText('Không thể mở bán suất chiếu vì phòng chiếu chưa có ghế hoạt động hoặc chưa cấu hình giá vé cho định dạng này.'),
    ).toBeInTheDocument();
  });
});
