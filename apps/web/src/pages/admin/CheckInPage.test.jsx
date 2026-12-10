import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';

vi.mock('@/lib/admin-api', () => ({
  adminApi: {
    listCinemas: vi.fn(),
    checkInTicket: vi.fn(),
  },
}));

import { adminApi } from '@/lib/admin-api';
import { ApiError } from '@/lib/http';
import { AdminAuthProvider } from '@/features/admin/auth-context';
import { Component as CheckInPage } from './CheckInPage';

const CINEMA_1_ID = '11111111-1111-4111-8111-111111111111';

function renderCheckInPage(auth = { role: 'staff', isAdmin: false, isManager: false, isStaff: true, assignedCinemaId: CINEMA_1_ID }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([{ path: '/admin/check-in', element: <CheckInPage /> }], {
    initialEntries: ['/admin/check-in'],
  });
  return render(
    <QueryClientProvider client={client}>
      <AdminAuthProvider value={auth}>
        <RouterProvider router={router} />
      </AdminAuthProvider>
    </QueryClientProvider>,
  );
}

describe('CheckInPage (/admin/check-in — SCRUM-43)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    adminApi.listCinemas.mockResolvedValue([
      { id: CINEMA_1_ID, name: 'Cinema Quận 1', address: 'Q1', city: 'TP.HCM', isActive: true },
    ]);
  });

  it('validates QR token input and confirms check-in for a valid ticket', async () => {
    const user = userEvent.setup();
    adminApi.checkInTicket.mockResolvedValue({
      ticketId: 't-1',
      bookingCode: 'CB7K3M9P',
      seatLabel: 'B01',
      status: 'used',
      checkedInAt: '2026-12-20T12:05:00.000Z',
    });

    renderCheckInPage();

    await user.click(screen.getByRole('button', { name: 'Kiểm tra & Xác nhận check-in' }));
    expect(await screen.findByText('Nhập mã QR hoặc mã vé để kiểm tra')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Mã QR / Mã vé'), 'tk_valid_token_123');
    await user.click(screen.getByRole('button', { name: 'Kiểm tra & Xác nhận check-in' }));

    expect(adminApi.checkInTicket).toHaveBeenCalledWith('tk_valid_token_123');
    expect(await screen.findByText('Hợp lệ · Đã check-in')).toBeInTheDocument();
    expect(screen.getAllByText('CB7K3M9P').length).toBeGreaterThan(0);
    expect(screen.getAllByText('B01').length).toBeGreaterThan(0);
  });

  it('reports already-used, unpaid, wrong-window, and wrong-cinema ticket states', async () => {
    const user = userEvent.setup();
    renderCheckInPage();

    const cases = [
      {
        token: 'tk_used',
        error: new ApiError('TICKET_ALREADY_USED', 'Already used', {}, { status: 422 }),
        expectedBadge: 'Đã sử dụng / Đã hủy',
        expectedMessage: 'Vé này đã được check-in trước đó hoặc đã bị hủy.',
      },
      {
        token: 'tk_unpaid',
        error: new ApiError('TICKET_NOT_ELIGIBLE', 'Not confirmed', {}, { status: 422 }),
        expectedBadge: 'Chưa thanh toán',
        expectedMessage: 'Đơn đặt vé chưa thanh toán hoặc chưa được xác nhận, không thể check-in.',
      },
      {
        token: 'tk_closed',
        error: new ApiError('CHECK_IN_WINDOW_CLOSED', 'Outside window', {}, { status: 422 }),
        expectedBadge: 'Ngoài khung giờ',
        expectedMessage: 'Chưa tới khung giờ check-in hoặc suất chiếu đã kết thúc (check-in mở trước giờ chiếu 30 phút).',
      },
      {
        token: 'tk_other_cinema',
        error: new ApiError('NOT_FOUND', 'Not found', {}, { status: 404 }),
        expectedBadge: 'Không tìm thấy / Sai rạp',
        expectedMessage: 'Không tìm thấy vé hợp lệ hoặc vé thuộc rạp khác ngoài phạm vi phụ trách.',
      },
    ];

    for (const item of cases) {
      adminApi.checkInTicket.mockRejectedValueOnce(item.error);
      const input = screen.getByLabelText('Mã QR / Mã vé');
      await user.clear(input);
      await user.type(input, item.token);
      await user.click(screen.getByRole('button', { name: 'Kiểm tra & Xác nhận check-in' }));

      expect(await screen.findByText(item.expectedBadge)).toBeInTheDocument();
      expect(screen.getByText(item.expectedMessage)).toBeInTheDocument();
    }
  });
});
