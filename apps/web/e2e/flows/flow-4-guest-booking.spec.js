import { test, expect } from '@playwright/test';
import { API_BASE_URL, WEB_BASE_URL } from '../helpers/auth.js';

test.describe('Flow 4 — Guest Checkout, QR Ticket, Lookup & Cancel', () => {
  test('guest books a ticket, receives QR result, looks up by code, and cancels it', async ({ page, request }) => {
    const guestEmail = `guest.${Date.now().toString(36)}+e2e@example.test`;

    // Find an on-sale showtime at least 3 hours in the future so cancellation is allowed.
    const showtimesRes = await request.get(`${API_BASE_URL}/showtimes?status=on_sale&pageSize=50`, {
      headers: { Origin: WEB_BASE_URL },
    });
    expect(showtimesRes.ok()).toBe(true);
    const showtimesJson = await showtimesRes.json();
    const minStart = Date.now() + 3 * 60 * 60 * 1000;
    const cancellableShowtime = (showtimesJson.data || []).find(
      (s) => Date.parse(s.startTime) > minStart,
    );
    expect(cancellableShowtime).toBeTruthy();

    // 1. Open movie detail from catalog and navigate to that cancellable showtime
    await page.goto(`/movies/${cancellableShowtime.movie.id}`);
    await page.goto(`/booking/${cancellableShowtime.id}/seats`);
    await page.waitForURL(/\/booking\/.+\/seats$/);

    // 2. Select first available seat -> Checkout
    const availableSeat = page
      .getByRole('group', { name: 'Sơ đồ chọn ghế' })
      .locator('button[aria-label^="Ghế "]:not([disabled])')
      .first();
    await expect(availableSeat).toBeVisible();
    await availableSeat.click();
    await page.getByRole('button', { name: 'Đặt vé', exact: true }).click();
    await page.waitForURL(/\/checkout/);

    // 3. Guest checkout -> Payment -> Result
    await page.getByLabel('Họ và tên').fill('Khách Vãng Lai E2E');
    await page.getByLabel('Email nhận vé').fill(guestEmail);
    await page.getByLabel('Số điện thoại').fill('0909888777');
    await page.getByRole('button', { name: 'Tiếp tục thanh toán' }).click();

    await page.waitForURL(/\/payment/);
    await expect(page.getByText('Hệ thống đã trả kết quả.')).toBeVisible({ timeout: 20000 });
    await page.getByRole('button', { name: 'Xem kết quả đặt vé' }).click();

    await page.waitForURL(/\/bookings\/.+\/result$/);
    await expect(page.getByRole('heading', { name: 'Chỗ ngồi đã sẵn sàng' })).toBeVisible();
    const bookingCode = (await page.locator('.result-code').textContent())?.trim() || '';
    expect(bookingCode.length).toBeGreaterThanOrEqual(4);
    await expect(page.locator('img[alt^="Mã QR ghế "]').first()).toBeVisible();

    // 4. Lookup by booking code + email on /lookup
    await page.goto('/lookup');
    await page.locator('#reference').fill(bookingCode);
    await page.locator('#lookup-email').fill(guestEmail);
    await page.getByRole('button', { name: 'Tra cứu vé ngay' }).click();

    await expect(page.getByText(bookingCode)).toBeVisible();
    await expect(page.getByText('Đã xác nhận')).toBeVisible();

    // 5. Cancel ticket and verify cancelled status
    page.once('dialog', (dialog) => dialog.accept());
    const cancelResPromise = page.waitForResponse(
      (res) => res.url().includes('/cancel') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Hủy vé' }).click();
    const cancelRes = await cancelResPromise;
    expect(cancelRes.ok()).toBe(true);
    await expect(page.getByText('Đã hủy')).toBeVisible();
  });
});
