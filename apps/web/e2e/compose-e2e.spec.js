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

  test('blocks unauthenticated and customer access to /admin/*', async ({ page }) => {
    await page.goto('/admin/reports');
    await page.waitForURL(/\/login/);

    await page.getByLabel('Email').fill('an@example.test');
    await page.getByLabel('Mật khẩu', { exact: true }).fill('Cinema@123');
    await page.getByRole('button', { name: 'Đăng nhập' }).click();
    await page.waitForURL(/\/admin\/reports/);

    await expect(page.getByRole('heading', { name: 'Không có quyền truy cập' })).toBeVisible();
  });

  test('admin navigates dashboard, /admin/reports (KPI + Recharts), and /admin/bookings', async ({ page }) => {
    test.setTimeout(90_000);
    const apiFailures = [];
    let refresh401Count = 0;

    page.on('response', (response) => {
      const url = response.url();
      const status = response.status();
      if (url.includes('/auth/refresh') && status === 401) {
        refresh401Count += 1;
        return;
      }
      if (url.includes('/api/v1/reports/revenue') && status >= 400) {
        apiFailures.push(`${status} ${url}`);
      }
    });

    // 1. Login as admin
    await page.goto('/login');
    await page.getByLabel('Email').fill('admin@example.test');
    await page.getByLabel('Mật khẩu', { exact: true }).fill('Cinema@123');
    await page.getByRole('button', { name: 'Đăng nhập' }).click();
    await page.waitForURL(/\/admin/);

    const nav = page.getByRole('navigation', { name: 'Mục quản trị' });
    await expect(nav.getByRole('link', { name: 'Báo cáo' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Đơn đặt vé' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Người dùng' })).toBeVisible();

    // 2. Navigate to /admin/reports and verify 200 response, KPIs, filters, and Recharts
    const revenueResponsePromise = page.waitForResponse(
      (res) => res.url().includes('/api/v1/reports/revenue') && res.request().method() === 'GET',
    );
    await nav.getByRole('link', { name: 'Báo cáo' }).click();
    await page.waitForURL(/\/admin\/reports/);
    const revenueResponse = await revenueResponsePromise;
    expect(revenueResponse.status()).toBe(200);

    const kpiRegion = page.getByRole('region', { name: 'Chỉ số tổng quan' });
    await expect(kpiRegion.getByText('Tổng doanh thu')).toBeVisible();
    await expect(kpiRegion.getByText('Số vé bán ra')).toBeVisible();
    await expect(kpiRegion.getByText('Tỷ lệ lấp đầy')).toBeVisible();
    await expect(kpiRegion.getByText('Số suất chiếu')).toBeVisible();

    await expect(page.getByLabel('Từ ngày')).toBeVisible();
    await expect(page.getByLabel('Đến ngày')).toBeVisible();

    const chartsRegion = page.getByRole('region', { name: 'Biểu đồ doanh thu' });
    await expect(chartsRegion.getByRole('heading', { name: 'Doanh thu theo ngày' })).toBeVisible();
    await expect(chartsRegion.getByRole('heading', { name: 'Doanh thu theo phim' })).toBeVisible();
    await expect(chartsRegion.locator('.recharts-responsive-container')).toHaveCount(3);

    // Filter by cinema triggers a fresh 200 revenue query
    const filteredPromise = page.waitForResponse(
      (res) =>
        res.url().includes('/api/v1/reports/revenue') &&
        res.url().includes('cinemaId=') &&
        res.request().method() === 'GET',
    );
    await page.getByLabel('Lọc báo cáo theo rạp').selectOption({ index: 1 });
    expect((await filteredPromise).status()).toBe(200);
    expect(apiFailures).toEqual([]);
    expect(refresh401Count).toBeLessThanOrEqual(2);

    // 3. Navigate to /admin/bookings, verify page load, quick lookup CB3P5S9V, and safe cancel dialog
    await nav.getByRole('link', { name: 'Đơn đặt vé' }).click();
    await page.waitForURL(/\/admin\/bookings/);

    await expect(page.getByRole('heading', { name: 'Quản lý đơn đặt vé' })).toBeVisible();
    await expect(page.getByRole('table')).toBeVisible();

    await page.getByLabel('Mã đặt chỗ', { exact: true }).fill('CB3P5S9V');
    await page.getByLabel('Email khách hàng', { exact: true }).fill('mai@example.test');
    await page.getByRole('button', { name: 'Tra cứu đơn vé' }).click();

    await expect(page.getByText('Đã tìm thấy đơn đặt vé #CB3P5S9V.')).toBeVisible();
    const detailPanel = page.getByRole('region', { name: 'Chi tiết đơn đặt vé' });
    await expect(detailPanel.getByText('Đã xác nhận')).toBeVisible();
    await expect(detailPanel.getByText(/\bE01\b/)).toBeVisible();

    // Open cancel dialog and dismiss without mutating seeded data
    const cancelBtn = detailPanel.getByRole('button', { name: 'Hủy đơn đặt vé' });
    if (await cancelBtn.isVisible()) {
      await cancelBtn.click();
      const dialog = page.getByRole('alertdialog');
      await expect(dialog).toBeVisible();
      await dialog.getByRole('button', { name: 'Hủy', exact: true }).click();
      await expect(dialog).toBeHidden();
    }
  });
});