import { test, expect } from '@playwright/test';
import { API_BASE_URL, SEEDED_ACCOUNTS, WEB_BASE_URL, loginViaUi } from '../helpers/auth.js';
import { waitForEmail } from '../helpers/mailpit.js';

const SEEDED_MOVIE_TITLE = 'Chị chị em em 3';

test.describe('Flow 3 — Customer Booking, Payment & Mailpit QR Email', () => {
  let customerToken = '';
  let bookingId = '';

  test.afterAll(async ({ request }) => {
    if (customerToken && bookingId) {
      await request.post(`${API_BASE_URL}/bookings/${bookingId}/cancel`, {
        headers: {
          Origin: WEB_BASE_URL,
          Authorization: `Bearer ${customerToken}`,
        },
      }).catch(() => {});
    }
  });

  test('customer searches movie, selects showtime/seat/combo, pays, and receives QR email in Mailpit', async ({ page }) => {
    const startedAt = Date.now();

    const loginResPromise = page.waitForResponse(
      (res) => res.url().endsWith('/auth/login') && res.request().method() === 'POST',
    );
    await loginViaUi(page, { ...SEEDED_ACCOUNTS.customer, expectPath: '/profile' });
    const loginRes = await loginResPromise;
    const loginJson = await loginRes.json();
    customerToken = loginJson?.data?.accessToken || '';

    // 1. Search movie on /movies
    await page.goto('/movies');
    const searchInput = page.getByPlaceholder(/Tìm phim/i);
    await searchInput.fill(SEEDED_MOVIE_TITLE);
    const movieHeading = page.locator('.poster-catalog').getByRole('heading', { name: SEEDED_MOVIE_TITLE });
    await expect(movieHeading).toBeVisible();
    await movieHeading.click();

    // 2. Movie detail: click first available showtime link (/booking/:id/seats)
    await page.waitForURL(/\/movies\/.+/);
    const firstShowtimeLink = page.locator('a[href*="/booking/"][href$="/seats"]').first();
    await expect(firstShowtimeLink).toBeVisible();
    await firstShowtimeLink.click();
    await page.waitForURL(/\/booking\/.+\/seats$/);

    // 3. Pick first available seat + 1 combo, then hold ("Đặt vé")
    const availableSeat = page
      .getByRole('group', { name: 'Sơ đồ chọn ghế' })
      .locator('button[aria-label^="Ghế "]:not([disabled])')
      .first();
    await expect(availableSeat).toBeVisible();
    await availableSeat.click();

    const addComboBtn = page.locator('.combo-grid button[aria-label^="Thêm "]').first();
    if (await addComboBtn.count()) {
      await addComboBtn.click();
    }

    await page.getByRole('button', { name: 'Đặt vé', exact: true }).click();
    await page.waitForURL(/\/checkout/);

    // 4. Checkout (fill contact info if blank and continue to payment)
    const nameInput = page.getByLabel('Họ và tên');
    if (!(await nameInput.inputValue())) {
      await nameInput.fill('Nguyễn Văn An');
    }
    const emailInput = page.getByLabel('Email nhận vé');
    if (!(await emailInput.inputValue())) {
      await emailInput.fill(SEEDED_ACCOUNTS.customer.email);
    }
    const phoneInput = page.getByLabel('Số điện thoại');
    if (!(await phoneInput.inputValue())) {
      await phoneInput.fill('0901234567');
    }
    await page.getByRole('button', { name: 'Tiếp tục thanh toán' }).click();

    // 5. Payment page -> Result page
    await page.waitForURL(/\/payment/);
    await expect(page.getByText('Hệ thống đã trả kết quả.')).toBeVisible({ timeout: 20000 });
    await page.getByRole('button', { name: 'Xem kết quả đặt vé' }).click();

    await page.waitForURL(/\/bookings\/(.+)\/result$/);
    const match = page.url().match(/\/bookings\/([^/]+)\/result$/);
    bookingId = match ? match[1] : '';

    await expect(page.getByRole('heading', { name: 'Chỗ ngồi đã sẵn sàng' })).toBeVisible();
    const bookingCode = (await page.locator('.result-code').textContent())?.trim() || '';
    expect(bookingCode.length).toBeGreaterThanOrEqual(4);
    await expect(page.locator('img[alt^="Mã QR ghế "]').first()).toBeVisible();

    // 6. Confirm QR ticket email arrived in Mailpit
    const email = await waitForEmail({
      to: SEEDED_ACCOUNTS.customer.email,
      textIncludes: bookingCode,
      afterTimestamp: startedAt,
      timeoutMs: 25000,
    });
    expect(email.text + email.html).toContain(bookingCode);
  });
});
