import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';

vi.mock('@/lib/admin-api', () => ({
  adminApi: {
    listCinemas: vi.fn(),
    listBookings: vi.fn(),
    getBookingDetail: vi.fn(),
    lookupBooking: vi.fn(),
    cancelBooking: vi.fn(),
  },
}));

import { adminApi } from '@/lib/admin-api';
import { ApiError } from '@/lib/http';
import { AdminAuthProvider } from '@/features/admin/auth-context';
import { Component as BookingsPage } from './BookingsPage';

const CINEMA_1_ID = '11111111-1111-4111-8111-111111111111';

function renderBookingsPage(
  auth = { role: 'admin', isAdmin: true, isManager: false, isStaff: false, assignedCinemaId: null },
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([{ path: '/admin/bookings', element: <BookingsPage /> }], {
    initialEntries: ['/admin/bookings'],
  });
  return render(
    <QueryClientProvider client={client}>
      <AdminAuthProvider value={auth}>
        <RouterProvider router={router} />
      </AdminAuthProvider>
    </QueryClientProvider>,
  );
}

const SAMPLE_BOOKING = {
  id: 'bk-1',
  bookingCode: 'CB7K3M9P',
  status: 'confirmed',
  totalAmount: 245000,
  refundStatus: 'none',
  refundedAmount: 0,
  showtime: {
    movieTitle: 'Bí mật thành phố',
    cinemaId: CINEMA_1_ID,
    cinemaName: 'Cinema Quận 1',
    auditoriumName: 'Phòng 01',
    startTime: '2026-12-20T12:00:00.000Z',
  },
  contact: { fullName: 'Nguyễn Văn An', email: 'an@example.test', phone: '0900000001' },
  seats: [{ label: 'B01' }, { label: 'B02' }],
};

describe('BookingsPage (/admin/bookings — SCRUM-57)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    adminApi.listCinemas.mockResolvedValue([
      { id: CINEMA_1_ID, name: 'Cinema Quận 1', address: 'Q1', city: 'TP.HCM', isActive: true },
    ]);
  });

  it('lists bookings, opens detail panel, and cancels a confirmed booking with confirmation', async () => {
    const user = userEvent.setup();
    adminApi.listBookings.mockResolvedValue({
      supported: true,
      items: [SAMPLE_BOOKING],
    });
    adminApi.getBookingDetail.mockResolvedValue(SAMPLE_BOOKING);
    adminApi.cancelBooking.mockResolvedValue({
      ...SAMPLE_BOOKING,
      status: 'cancelled',
      refundStatus: 'succeeded',
      refundedAmount: 245000,
    });

    renderBookingsPage();

    const table = await screen.findByRole('table');
    expect(within(table).getByText('CB7K3M9P')).toBeInTheDocument();
    expect(within(table).getByText('Đã xác nhận')).toBeInTheDocument();

    await user.click(within(table).getByRole('button', { name: 'Chi tiết' }));
    const detailPanel = await screen.findByRole('region', { name: 'Chi tiết đơn đặt vé' });
    expect(within(detailPanel).getByText('B01, B02')).toBeInTheDocument();
    expect(adminApi.getBookingDetail).not.toHaveBeenCalled();

    await user.click(within(table).getByRole('button', { name: 'Hủy vé' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Xác nhận hủy vé' }));

    expect(adminApi.cancelBooking).toHaveBeenCalledWith('bk-1');
    expect(await screen.findByText('Đã hủy đơn đặt vé #CB7K3M9P.')).toBeInTheDocument();
  });

  it('supports quick lookup and locks cinema filter for manager', async () => {
    const user = userEvent.setup();
    adminApi.listBookings.mockResolvedValue({ supported: true, items: [] });
    adminApi.lookupBooking.mockResolvedValue({
      bookingCode: 'CB998877',
      status: 'confirmed',
      totalAmount: 150000,
      refundStatus: 'none',
      refundedAmount: 0,
      showtime: { movieTitle: 'Mùa hè đáng nhớ', cinemaName: 'Cinema Quận 1', auditoriumName: 'Phòng 02' },
      contact: { fullName: 'N*** V** A*', email: 'g***@example.test' },
      seats: [{ label: 'A01' }],
    });

    renderBookingsPage({
      role: 'manager',
      isAdmin: false,
      isManager: true,
      isStaff: false,
      assignedCinemaId: CINEMA_1_ID,
    });

    expect(await screen.findByText('Không có đơn đặt vé nào phù hợp bộ lọc.')).toBeInTheDocument();
    expect(screen.getByLabelText('Lọc đặt vé theo rạp')).toBeDisabled();

    await user.type(screen.getByLabelText('Mã đặt chỗ'), 'cb998877');
    await user.type(screen.getByLabelText('Email khách hàng'), 'guest@example.test');
    await user.click(screen.getByRole('button', { name: 'Tra cứu đơn vé' }));

    expect(adminApi.lookupBooking).toHaveBeenCalledWith({
      bookingCode: 'cb998877',
      email: 'guest@example.test',
    });
    expect(await screen.findByText('Đã tìm thấy đơn đặt vé #CB998877.')).toBeInTheDocument();
    const detailPanel = screen.getByRole('region', { name: 'Chi tiết đơn đặt vé' });
    expect(within(detailPanel).getByText('Mùa hè đáng nhớ')).toBeInTheDocument();
  });

  it('displays CANCELLATION_NOT_ALLOWED error when cancelling fails policy check', async () => {
    const user = userEvent.setup();
    adminApi.listBookings.mockResolvedValue({ supported: true, items: [SAMPLE_BOOKING] });
    adminApi.cancelBooking.mockRejectedValue(
      new ApiError('CANCELLATION_NOT_ALLOWED', 'Too close to startTime', {}, { status: 422 }),
    );

    renderBookingsPage();

    const table = await screen.findByRole('table');
    await user.click(within(table).getByRole('button', { name: 'Hủy vé' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Xác nhận hủy vé' }));

    expect(
      await screen.findByText('Không thể hủy đơn đặt vé này (vé đã sử dụng, đã hủy hoặc sát giờ chiếu).'),
    ).toBeInTheDocument();
  });
});
