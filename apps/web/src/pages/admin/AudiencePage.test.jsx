import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';

vi.mock('@/lib/admin-api', () => ({
  adminApi: {
    listCinemas: vi.fn(),
    listShowtimes: vi.fn(),
    getShowtimeAudience: vi.fn(),
  },
}));

import { adminApi } from '@/lib/admin-api';
import { AdminAuthProvider } from '@/features/admin/auth-context';
import { Component as AudiencePage } from './AudiencePage';

const CINEMA_1_ID = '11111111-1111-4111-8111-111111111111';
const SHOWTIME_1_ID = '55555555-5555-4555-8555-555555555555';

function renderAudiencePage(auth = { role: 'staff', isAdmin: false, isManager: false, isStaff: true, assignedCinemaId: CINEMA_1_ID }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([{ path: '/admin/audience', element: <AudiencePage /> }], {
    initialEntries: ['/admin/audience'],
  });
  return render(
    <QueryClientProvider client={client}>
      <AdminAuthProvider value={auth}>
        <RouterProvider router={router} />
      </AdminAuthProvider>
    </QueryClientProvider>,
  );
}

describe('AudiencePage (/admin/audience — SCRUM-43)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    adminApi.listCinemas.mockResolvedValue([
      { id: CINEMA_1_ID, name: 'Cinema Quận 1', address: 'Q1', city: 'TP.HCM', isActive: true },
    ]);
    adminApi.listShowtimes.mockResolvedValue([
      {
        id: SHOWTIME_1_ID,
        movie: { id: '33333333-3333-4333-8333-333333333333', title: 'Bí mật thành phố', durationMinutes: 110 },
        cinema: { id: CINEMA_1_ID, name: 'Cinema Quận 1' },
        auditorium: { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', name: 'Phòng 01' },
        format: '2D',
        startTime: '2026-12-20T12:00:00.000Z',
        endTime: '2026-12-20T13:50:00.000Z',
        status: 'on_sale',
      },
    ]);
  });

  it('displays audience list with booking codes and check-in statuses when supported', async () => {
    const customerName = 'Nguyễn Văn An <em>khách mời</em>';
    adminApi.getShowtimeAudience.mockResolvedValue({
      supported: true,
      audience: [
        {
          ticketId: 't-1',
          seatCode: 'B01',
          seatType: 'vip',
          bookingCode: 'CB7K3M9P',
          customerName,
          maskedPhone: '090****001',
          checkInStatus: 'used',
          checkedInAt: '2026-12-20T11:45:00.000Z',
        },
        {
          ticketId: 't-2',
          seatCode: 'B02',
          seatType: 'vip',
          bookingCode: 'CB7K3M9P',
          customerName: 'Nguyễn Văn An',
          maskedPhone: '090****001',
          checkInStatus: 'issued',
          checkedInAt: null,
        },
      ],
    });

    renderAudiencePage();

    const table = await screen.findByRole('table');
    expect(within(table).getByText('B01')).toBeInTheDocument();
    expect(within(table).getByText(customerName)).toBeInTheDocument();
    expect(within(table).getByText('B02')).toBeInTheDocument();
    expect(within(table).getAllByText('CB7K3M9P')).toHaveLength(2);
    expect(within(table).getByText('Đã check-in')).toBeInTheDocument();
    expect(within(table).getByText('Chưa check-in')).toBeInTheDocument();
  });

  it('falls back cleanly to seat map statuses when /audience endpoint is unavailable', async () => {
    adminApi.getShowtimeAudience.mockResolvedValue({
      supported: false,
      seats: [
        { id: 's1', label: 'A01', type: 'standard', status: 'booked' },
        { id: 's2', label: 'A02', type: 'standard', status: 'available' },
      ],
    });

    renderAudiencePage();

    const table = await screen.findByRole('table');
    expect(within(table).getByText('A01')).toBeInTheDocument();
    expect(within(table).getByText('Đã đặt')).toBeInTheDocument();
    expect(within(table).getByText('Còn trống')).toBeInTheDocument();
    expect(screen.getByText(/Máy chủ hiện cung cấp dữ liệu ghế trực tiếp của suất chiếu/)).toBeInTheDocument();
  });
});
