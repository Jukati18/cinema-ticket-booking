import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';

vi.mock('@/lib/admin-api', () => ({
  adminApi: {
    listCinemas: vi.fn(),
    listMovies: vi.fn(),
    getRevenueReport: vi.fn(),
  },
}));

import { adminApi } from '@/lib/admin-api';
import { AdminAuthProvider } from '@/features/admin/auth-context';
import { Component as ReportsPage } from './ReportsPage';

const CINEMA_1_ID = '11111111-1111-4111-8111-111111111111';
const MOVIE_1_ID = '33333333-3333-4333-8333-333333333333';

function renderReportsPage(auth = { role: 'admin', isAdmin: true, isManager: false, isStaff: false, assignedCinemaId: null }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([{ path: '/admin/reports', element: <ReportsPage /> }], {
    initialEntries: ['/admin/reports'],
  });
  return render(
    <QueryClientProvider client={client}>
      <AdminAuthProvider value={auth}>
        <RouterProvider router={router} />
      </AdminAuthProvider>
    </QueryClientProvider>,
  );
}

describe('ReportsPage (/admin/reports — UC21)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    adminApi.listCinemas.mockResolvedValue([
      { id: CINEMA_1_ID, name: 'Cinema Quận 1', address: 'Q1', city: 'TP.HCM', isActive: true },
    ]);
    adminApi.listMovies.mockResolvedValue([
      { id: MOVIE_1_ID, title: 'Bí mật thành phố', durationMinutes: 110, genres: [] },
    ]);
  });

  it('renders KPI summary and breakdown rows and refetches on filter change', async () => {
    const user = userEvent.setup();
    adminApi.getRevenueReport.mockResolvedValue({
      supported: true,
      totalRevenueAmount: 1900000,
      ticketsSold: 20,
      totalCapacity: 40,
      occupancyRate: 50,
      byDay: [
        { date: '2026-12-10', revenueAmount: 1900000, ticketsSold: 20 },
      ],
      byMovie: [
        { movieId: MOVIE_1_ID, movieTitle: 'Bí mật thành phố', revenueAmount: 1900000, ticketsSold: 20 },
      ],
      byCinema: [
        { cinemaId: CINEMA_1_ID, cinemaName: 'Cinema Quận 1', occupancyRate: 50 },
      ],
      items: [
        {
          id: 'st-1',
          movieTitle: 'Bí mật thành phố',
          cinemaName: 'Cinema Quận 1',
          roomName: 'Phòng 01',
          startTime: '2026-12-10T12:00:00.000Z',
          ticketsSold: 20,
          capacity: 40,
          occupancyRate: 50,
          revenueAmount: 1900000,
        },
      ],
    });

    renderReportsPage();

    const kpiRegion = await screen.findByRole('region', { name: 'Chỉ số tổng quan' });
    expect(within(kpiRegion).getByText(/1\.900\.000/)).toBeInTheDocument();
    expect(within(kpiRegion).getByText('20 vé')).toBeInTheDocument();
    expect(within(kpiRegion).getByText('50%')).toBeInTheDocument();

    const chartsRegion = screen.getByRole('region', { name: 'Biểu đồ doanh thu' });
    expect(within(chartsRegion).getByRole('heading', { name: 'Doanh thu theo ngày' })).toBeInTheDocument();
    expect(within(chartsRegion).getByRole('heading', { name: 'Doanh thu theo phim' })).toBeInTheDocument();
    expect(within(chartsRegion).getByRole('heading', { name: 'Tỷ lệ lấp đầy theo rạp' })).toBeInTheDocument();

    const table = screen.getByRole('table');
    expect(within(table).getByText('Bí mật thành phố')).toBeInTheDocument();
    expect(within(table).getByText('20/40')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Lọc báo cáo theo rạp'), CINEMA_1_ID);
    await user.selectOptions(screen.getByLabelText('Lọc báo cáo theo phim'), MOVIE_1_ID);

    expect(adminApi.getRevenueReport).toHaveBeenLastCalledWith(
      expect.objectContaining({
        cinemaId: CINEMA_1_ID,
        movieId: MOVIE_1_ID,
      }),
      expect.any(AbortSignal),
    );
  });

  it('locks cinema filter for manager and scopes revenue request to assignedCinemaId', async () => {
    adminApi.getRevenueReport.mockResolvedValue({
      supported: true,
      totalRevenueAmount: 0,
      ticketsSold: 0,
      totalCapacity: 0,
      occupancyRate: 0,
      items: [],
    });

    renderReportsPage({
      role: 'manager',
      isAdmin: false,
      isManager: true,
      isStaff: false,
      assignedCinemaId: CINEMA_1_ID,
    });

    const kpiRegion = await screen.findByRole('region', { name: 'Chỉ số tổng quan' });
    expect(within(kpiRegion).getByText('0 vé')).toBeInTheDocument();
    expect(screen.getByLabelText('Lọc báo cáo theo rạp')).toBeDisabled();
    expect(adminApi.getRevenueReport).toHaveBeenCalledWith(
      expect.objectContaining({ cinemaId: CINEMA_1_ID }),
      expect.any(AbortSignal),
    );
  });
});
