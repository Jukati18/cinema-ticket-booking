import { test, expect } from '@playwright/test';

// E2E against the real Docker Compose stack (isMock = false).
// Run with PLAYWRIGHT_BASE_URL=http://localhost:5173 (see playwright.config.js).
// Do NOT use mock-only buttons here ("Tiếp tục với X ghế", "Thanh toán giả lập",
// "Mô phỏng thanh toán thành công"): they only exist when isMock = true.

const API_ORIGIN = process.env.PLAYWRIGHT_API_URL || 'http://localhost:3001';
const MOVIE_ID = '11111111-1111-4111-8111-111111111101';
const MOVIE_TITLE = 'Hành trình giữa các vì sao';

// Find an on_sale showtime that still has a free standard seat, using the public API.
// Kept to a few requests because the API has a global rate limit.
async function findBookableSeat(request) {
  const list = await request.get(`${API_ORIGIN}/api/v1/showtimes?pageSize=10`);
  expect(list.ok()).toBeTruthy();
  const { data: showtimes } = await list.json();

  for (const show of showtimes) {
    if (show.status && show.status !== 'on_sale') continue;
    const res = await request.get(`${API_ORIGIN}/api/v1/showtimes/${show.id}/seats`);
    if (!res.ok()) continue;
    const { data } = await res.json();
    const seat = data.seats.find((s) => s.type === 'standard' && s.status === 'available');
    if (seat) return { showtimeId: show.id, seat };
  }
  throw new Error('No on_sale showtime with an available standard seat was found');
}

test.describe('Docker Compose E2E', () => {
  test('catalog shows the seeded movie', async ({ page }) => {
    await page.goto('/movies');
    await expect(
      page.locator('.poster-catalog').getByRole('heading', { name: MOVIE_TITLE }),
    ).toBeVisible();
  });

  test('SSR share page has Open Graph title and a link back to the SPA', async ({ page }) => {
    await page.goto(`${API_ORIGIN}/share/movies/${MOVIE_ID}`);
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
      'content',
      new RegExp(MOVIE_TITLE),
    );
    await expect(page.locator(`a[href*="/movies/${MOVIE_ID}"]`).first()).toHaveAttribute(
      'href',
      new RegExp(`/movies/${MOVIE_ID}(?:[?#].*)?$`),
    );
  });

  test('Swagger UI loads', async ({ page }) => {
    await page.goto(`${API_ORIGIN}/docs/`);
    await expect(page.locator('.swagger-ui').first()).toBeVisible({ timeout: 15_000 });
  });

  test('guest books a seat end to end', async ({ page, request }) => {
    test.setTimeout(90_000);
    const { showtimeId, seat } = await findBookableSeat(request);
    const seatLabel = seat.label ?? seat.id;

    // SeatsPage: pick one available seat on the SeatMap, then hold it with "Đặt vé".
    await page.goto(`/booking/${showtimeId}/seats`);
    await page.getByRole('button', { name: new RegExp(`^Ghế ${seatLabel}\\b`) }).click();
    await page.getByRole('button', { name: 'Đặt vé', exact: true }).click();

    // CheckoutPage: guest contact details, then continue to payment.
    await page.waitForURL(/\/booking\/[^/]+\/checkout\?hold=/);
    await page.getByLabel('Họ và tên').fill('E2E Guest');
    await page.getByLabel('Email nhận vé').fill('e2e.guest@example.com');
    await page.getByLabel('Số điện thoại').fill('0909999999');
    await page.getByRole('button', { name: 'Tiếp tục thanh toán' }).click();

    // PaymentPage: the payment service confirms through the signed webhook (~2s).
    await page.waitForURL(/\/bookings\/[^/]+\/payment/);
    await expect(
      page.getByRole('status').filter({ hasText: 'Hệ thống đã trả kết quả.' }),
    ).toBeVisible({ timeout: 30_000 });
    await page.getByRole('button', { name: 'Xem kết quả đặt vé' }).click();

    // ResultPage: confirmed booking with an 8-character reference.
    await expect(page.getByRole('heading', { name: 'Chỗ ngồi đã sẵn sàng' })).toBeVisible();
    await expect(page.locator('.result-code')).toHaveText(/^[A-Z0-9]{8}$/);
  });
});