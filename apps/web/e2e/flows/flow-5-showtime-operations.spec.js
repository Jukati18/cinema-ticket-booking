import { test, expect } from '@playwright/test';
import { API_BASE_URL, SEEDED_ACCOUNTS, WEB_BASE_URL, loginViaUi } from '../helpers/auth.js';
import { apiRequest, cleanupEntities, uniqueTag } from '../helpers/cleanup.js';

function vietnamDateAndTime(offsetMinutes) {
  const target = new Date(Date.now() + offsetMinutes * 60 * 1000);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(target);
  const get = (type) => parts.find((p) => p.type === type)?.value || '';
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    clock: `${get('hour')}:${get('minute')}`,
  };
}

test.describe('Flow 5 — Showtime Operations (Manager Lifecycle & Staff QR Check-in)', () => {
  const created = { screens: [], showtimes: [] };
  let managerToken = '';

  test.afterAll(async ({ request }) => {
    await cleanupEntities(request, managerToken, created);
  });

  test('manager opens sales, staff checks in QR (2nd scan blocked), manager transitions started -> completed', async ({
    browser,
    request,
  }) => {
    test.setTimeout(60000);
    const managerContext = await browser.newContext();
    const staffContext = await browser.newContext();
    const guestContext = await browser.newContext();

    const managerPage = await managerContext.newPage();
    const staffPage = await staffContext.newPage();
    const guestPage = await guestContext.newPage();

    try {
      // 1. Manager logs in
      const loginResPromise = managerPage.waitForResponse(
        (res) => res.url().endsWith('/auth/login') && res.request().method() === 'POST',
      );
      await loginViaUi(managerPage, { ...SEEDED_ACCOUNTS.manager, expectPath: '/admin' });
      const loginRes = await loginResPromise;
      const loginJson = await loginRes.json();
      managerToken = loginJson?.data?.accessToken || '';

      // 2. Manager creates an isolated room in assigned cinema so showtime never collides
      const roomName = uniqueTag('OpsRoom');
      await managerPage.getByRole('link', { name: 'Phòng chiếu' }).click();
      await managerPage.waitForURL(/\/admin\/rooms$/);

      await managerPage.getByRole('button', { name: 'Thêm phòng chiếu' }).click();
      await managerPage.getByLabel('Tên phòng chiếu').fill(roomName);
      await managerPage.getByLabel('Số hàng ghế').fill('3');
      await managerPage.getByLabel('Số cột ghế').fill('4');
      await managerPage.getByRole('button', { name: /Tạo lại lưới/ }).click();

      const createRoomPromise = managerPage.waitForResponse(
        (res) => res.url().endsWith('/api/v1/screens') && res.request().method() === 'POST',
      );
      await managerPage.getByRole('button', { name: 'Tạo phòng chiếu' }).click();
      const createRoomRes = await createRoomPromise;
      expect(createRoomRes.status()).toBe(201);
      const roomJson = await createRoomRes.json();
      created.screens.push(roomJson.data.id);

      // 3. Manager creates a draft showtime starting in +15 minutes (inside check-in window AND > now)
      await managerPage.getByRole('link', { name: 'Suất chiếu' }).click();
      await managerPage.waitForURL(/\/admin\/showtimes$/);

      await managerPage.getByRole('button', { name: 'Thêm suất chiếu' }).click();
      const showtimeForm = managerPage.locator('form.admin-form');
      await showtimeForm.getByLabel('Phòng chiếu').selectOption(roomJson.data.id);
      await showtimeForm.getByLabel('Định dạng').selectOption('2D');
      const { date, clock } = vietnamDateAndTime(15);
      await showtimeForm.getByLabel('Ngày chiếu').fill(date);
      await showtimeForm.getByLabel('Giờ bắt đầu').fill(clock);

      const createShowtimePromise = managerPage.waitForResponse(
        (res) => res.url().endsWith('/api/v1/showtimes') && res.request().method() === 'POST',
      );
      await showtimeForm.getByRole('button', { name: 'Tạo suất chiếu' }).click();
      const createShowtimeRes = await createShowtimePromise;
      expect(createShowtimeRes.status()).toBe(201);
      const showtimeJson = await createShowtimeRes.json();
      const showtimeId = showtimeJson.data.id;
      created.showtimes.push(showtimeId);

      // Filter showtimes by our room so the row is immediately visible
      await managerPage.getByLabel('Lọc suất chiếu theo phòng').selectOption(roomJson.data.id);
      const showtimeRow = managerPage.locator('tbody tr').filter({ hasText: roomName });
      await expect(showtimeRow).toBeVisible();

      const transitionShowtime = async (actionLabel, expectedStatusText) => {
        await showtimeRow.getByRole('button', { name: actionLabel }).click();
        const resPromise = managerPage.waitForResponse(
          (res) =>
            new URL(res.url()).pathname.endsWith(`/api/v1/showtimes/${showtimeId}`) &&
            res.request().method() === 'PATCH',
        );
        const alertDialog = managerPage.getByRole('alertdialog');
        await alertDialog.getByRole('button', { name: actionLabel }).click();
        const res = await resPromise;
        expect(res.ok()).toBe(true);
        await expect(alertDialog).toBeHidden();
        await expect(showtimeRow.getByText(expectedStatusText)).toBeVisible();
      };

      // 4. Manager transitions showtime: scheduled -> on_sale ("Mở bán vé")
      await transitionShowtime('Mở bán vé', 'Đang mở bán');

      // 5. Guest books a seat on this showtime to obtain a valid QR ticket token
      await guestPage.goto(`/booking/${showtimeId}/seats`);
      await guestPage
        .getByRole('group', { name: 'Sơ đồ chọn ghế' })
        .locator('button[aria-label^="Ghế "]:not([disabled])')
        .first()
        .click();
      await guestPage.getByRole('button', { name: 'Đặt vé', exact: true }).click();
      await guestPage.waitForURL(/\/checkout/);

      const guestEmail = `checkin.${Date.now().toString(36)}+e2e@example.test`;
      await guestPage.getByLabel('Họ và tên').fill('Khách Check-in E2E');
      await guestPage.getByLabel('Email nhận vé').fill(guestEmail);
      await guestPage.getByLabel('Số điện thoại').fill('0908111222');
      await guestPage.getByRole('button', { name: 'Tiếp tục thanh toán' }).click();

      await guestPage.waitForURL(/\/payment/);
      await expect(guestPage.getByText('Hệ thống đã trả kết quả.')).toBeVisible({ timeout: 20000 });
      await guestPage.getByRole('button', { name: 'Xem kết quả đặt vé' }).click();
      await guestPage.waitForURL(/\/bookings\/.+\/result$/);
      await expect(guestPage.getByRole('heading', { name: 'Chỗ ngồi đã sẵn sàng' })).toBeVisible();
      const bookingId = guestPage.url().match(/\/bookings\/([^/]+)\/result$/)?.[1];
      expect(bookingId).toBeTruthy();

      const guestToken = await guestPage.evaluate(
        (id) => sessionStorage.getItem(`cinevibe.guest-hold.${id}`),
        bookingId,
      );
      expect(guestToken).toBeTruthy();

      const bookingRes = await request.get(`${API_BASE_URL}/bookings/${bookingId}`, {
        headers: { Origin: WEB_BASE_URL, 'X-Booking-Token': guestToken },
      });
      expect(bookingRes.ok()).toBe(true);
      const bookingJson = await bookingRes.json();
      const qrToken = bookingJson?.data?.tickets?.[0]?.qrToken;
      expect(qrToken).toBeTruthy();

      // 6. Staff logs in -> /admin/check-in -> 1st scan succeeds, 2nd scan is blocked
      await loginViaUi(staffPage, { ...SEEDED_ACCOUNTS.staff, expectPath: '/admin' });
      await staffPage.getByRole('link', { name: 'Check-in vé' }).click();
      await staffPage.waitForURL(/\/admin\/check-in$/);

      const qrInput = staffPage.getByLabel('Mã QR / Mã vé');
      await qrInput.fill(qrToken);
      await staffPage.getByRole('button', { name: 'Kiểm tra & Xác nhận check-in' }).click();
      await expect(staffPage.getByText('Hợp lệ · Đã check-in')).toBeVisible();

      // Second scan must be blocked
      await qrInput.fill(qrToken);
      await staffPage.getByRole('button', { name: 'Kiểm tra & Xác nhận check-in' }).click();
      await expect(staffPage.getByRole('alert')).toContainText('Đã sử dụng');

      // 7. Manager transitions showtime: on_sale -> started -> completed
      await transitionShowtime('Bắt đầu chiếu', 'Đang chiếu');
      await transitionShowtime('Hoàn thành', 'Đã hoàn thành');

      // Clean up showtime before room cleanup (completed showtime may not be deletable, handled gracefully)
      await apiRequest(request, managerToken, 'DELETE', `/showtimes/${showtimeId}`).catch(() => {});
    } finally {
      await managerContext.close();
      await staffContext.close();
      await guestContext.close();
    }
  });
});
