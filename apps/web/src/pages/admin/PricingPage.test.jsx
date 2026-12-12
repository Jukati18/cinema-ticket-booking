import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router';

vi.mock('@/lib/admin-api', () => ({
  adminApi: {
    listTicketPrices: vi.fn(),
    upsertTicketPrices: vi.fn(),
    updateTicketPrice: vi.fn(),
    listCombos: vi.fn(),
    createCombo: vi.fn(),
    updateCombo: vi.fn(),
    deleteCombo: vi.fn(),
  },
}));

import { adminApi } from '@/lib/admin-api';
import { ApiError } from '@/lib/http';
import { AdminAuthProvider } from '@/features/admin/auth-context';
import { Component as PricingPage } from './PricingPage';

function renderPricingPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([{ path: '/admin/pricing', element: <PricingPage /> }], {
    initialEntries: ['/admin/pricing'],
  });
  return render(
    <QueryClientProvider client={client}>
      <AdminAuthProvider value={{ role: 'admin', isAdmin: true, isManager: false, isStaff: false, assignedCinemaId: null }}>
        <RouterProvider router={router} />
      </AdminAuthProvider>
    </QueryClientProvider>,
  );
}

describe('PricingPage (/admin/pricing — UC15)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    adminApi.listTicketPrices.mockResolvedValue([
      { id: 'tp-1', format: '2D', seatType: 'standard', priceAmount: 75000, isActive: true },
      { id: 'tp-2', format: 'IMAX', seatType: 'vip', priceAmount: 170000, isActive: false },
    ]);
    adminApi.listCombos.mockResolvedValue([
      { id: 'cb-1', name: 'Combo đơn', description: '1 bắp + 1 nước', priceAmount: 55000, isActive: true },
    ]);
  });

  it('lists ticket price rules, upserts a rule, and toggles active status', async () => {
    const user = userEvent.setup();
    adminApi.upsertTicketPrices.mockResolvedValue([
      { id: 'tp-3', format: '3D', seatType: 'vip', priceAmount: 130000, isActive: true },
    ]);
    adminApi.updateTicketPrice.mockResolvedValue({
      id: 'tp-1',
      format: '2D',
      seatType: 'standard',
      priceAmount: 75000,
      isActive: false,
    });

    renderPricingPage();

    const table = await screen.findByRole('table');
    expect(within(table).getByText('Ghế thường')).toBeInTheDocument();
    expect(within(table).getByText('Ngừng áp dụng')).toBeInTheDocument();

    // Upsert new price rule
    await user.click(screen.getByRole('button', { name: 'Thêm / Cập nhật giá vé' }));
    await user.selectOptions(screen.getByLabelText('Định dạng chiếu'), '3D');
    await user.selectOptions(screen.getByLabelText('Loại ghế'), 'vip');
    await user.type(screen.getByLabelText('Giá vé (VND)'), '130000');
    await user.click(screen.getByRole('button', { name: 'Lưu quy tắc giá' }));

    expect(adminApi.upsertTicketPrices).toHaveBeenCalledWith([
      { format: '3D', seatType: 'vip', priceAmount: 130000, isActive: true },
    ]);
    expect(await screen.findByText('Đã lưu quy tắc giá vé 3D · Ghế VIP.')).toBeInTheDocument();

    // Toggle first price rule off
    const toggleButtons = screen.getAllByRole('button', { name: 'Tắt' });
    await user.click(toggleButtons[0]);
    expect(adminApi.updateTicketPrice).toHaveBeenCalledWith('tp-1', { isActive: false });
  });

  it('creates combos and handles 409 CONFLICT when deleting an ordered combo', async () => {
    const user = userEvent.setup();
    adminApi.createCombo.mockResolvedValue({
      id: 'cb-2',
      name: 'Combo đôi',
      description: '1 bắp lớn + 2 nước',
      priceAmount: 85000,
      isActive: true,
    });
    adminApi.deleteCombo.mockRejectedValue(
      new ApiError('CONFLICT', 'Cannot delete combo that has already been ordered', {}, { status: 409 }),
    );

    renderPricingPage();

    await user.click(screen.getByRole('tab', { name: 'Combo bắp nước' }));
    expect(await screen.findByText('Combo đơn')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Thêm combo' }));
    const formPanel = screen.getByRole('heading', { name: 'Thêm combo mới' }).closest('section');
    await user.type(screen.getByLabelText('Tên combo'), 'Combo đôi');
    await user.type(screen.getByLabelText('Giá bán (VND)'), '85000');
    await user.type(screen.getByLabelText('Mô tả combo'), '1 bắp lớn + 2 nước');
    await user.click(within(formPanel).getByRole('button', { name: 'Thêm combo' }));

    expect(adminApi.createCombo).toHaveBeenCalledWith({
      name: 'Combo đôi',
      description: '1 bắp lớn + 2 nước',
      priceAmount: 85000,
      isActive: true,
    });
    expect(await screen.findByText('Đã thêm combo “Combo đôi”.')).toBeInTheDocument();

    const deleteButtons = screen.getAllByRole('button', { name: 'Xóa' });
    await user.click(deleteButtons[0]);
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Xóa combo' }));

    expect(
      await screen.findByText('Không thể xóa combo đã có trong đơn đặt vé. Hãy chuyển sang Ngừng bán.'),
    ).toBeInTheDocument();
  });
});
