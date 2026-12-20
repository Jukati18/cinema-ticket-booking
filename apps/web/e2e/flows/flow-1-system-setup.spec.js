import { test, expect } from '@playwright/test';
import { SEEDED_ACCOUNTS, loginViaUi } from '../helpers/auth.js';
import { cleanupEntities, uniqueTag } from '../helpers/cleanup.js';

test.describe('Flow 1 — System Setup (Admin CRUD)', () => {
  const created = {
    showtimes: [],
    combos: [],
    pricingRules: [],
    movies: [],
    genres: [],
    screens: [],
    cinemas: [],
  };
  let adminToken = '';

  test.afterAll(async ({ request }) => {
    await cleanupEntities(request, adminToken, created);
  });

  test('admin creates cinema, room/seats, genre/movie, pricing/combo, and showtime', async ({ page }) => {
    test.setTimeout(60000);
    const cinemaName = uniqueTag('Cinema');
    const roomName = uniqueTag('Room');
    const genreName = uniqueTag('Genre');
    const movieTitle = uniqueTag('Movie');
    const comboName = uniqueTag('Combo');

    const loginResPromise = page.waitForResponse(
      (res) => res.url().endsWith('/auth/login') && res.request().method() === 'POST',
    );
    await loginViaUi(page, { ...SEEDED_ACCOUNTS.admin, expectPath: '/admin' });
    const loginRes = await loginResPromise;
    const loginJson = await loginRes.json();
    adminToken = loginJson?.data?.accessToken || '';

    // 1. Create Cinema (/admin/cinemas)
    await page.getByRole('link', { name: 'Rạp chiếu' }).click();
    await page.waitForURL(/\/admin\/cinemas$/);

    await page.getByRole('button', { name: 'Thêm rạp' }).click();
    const cinemaForm = page.locator('form.admin-form');
    await cinemaForm.getByLabel('Tên rạp').fill(cinemaName);
    await cinemaForm.getByLabel('Thành phố').fill('TP. Hồ Chí Minh');
    await cinemaForm.getByLabel('Địa chỉ').fill('123 Đường E2E, Quận 1');

    const createCinemaResPromise = page.waitForResponse(
      (res) => res.url().endsWith('/api/v1/cinemas') && res.request().method() === 'POST',
    );
    await cinemaForm.getByRole('button', { name: 'Thêm rạp' }).click();
    const createCinemaRes = await createCinemaResPromise;
    expect(createCinemaRes.status()).toBe(201);
    const cinemaJson = await createCinemaRes.json();
    created.cinemas.push(cinemaJson.data.id);
    await expect(page.getByText(cinemaName, { exact: true })).toBeVisible();

    // 2. Create Room & configure seat grid (/admin/rooms)
    await page.getByRole('link', { name: 'Phòng chiếu' }).click();
    await page.waitForURL(/\/admin\/rooms$/);

    await page.getByRole('button', { name: 'Thêm phòng chiếu' }).click();
    const roomForm = page.locator('form.admin-form');
    await roomForm.getByLabel('Rạp chiếu').selectOption(cinemaJson.data.id);
    await roomForm.getByLabel('Tên phòng chiếu').fill(roomName);
    await roomForm.getByLabel('Số hàng ghế').fill('4');
    await roomForm.getByLabel('Số cột ghế').fill('6');
    await roomForm.getByRole('button', { name: /Tạo lại lưới/ }).click();

    const createRoomResPromise = page.waitForResponse(
      (res) => res.url().endsWith('/api/v1/screens') && res.request().method() === 'POST',
    );
    await roomForm.getByRole('button', { name: 'Tạo phòng chiếu' }).click();
    const createRoomRes = await createRoomResPromise;
    expect(createRoomRes.status()).toBe(201);
    const roomJson = await createRoomRes.json();
    created.screens.push(roomJson.data.id);
    await expect(page.getByRole('status')).toContainText(roomName);
    await page.getByPlaceholder(/Tìm theo tên phòng/i).fill(roomName);
    await expect(page.getByText(roomName, { exact: true })).toBeVisible();

    // 3. Create Genre & Movie (/admin/movies)
    await page.getByRole('link', { name: 'Phim & Thể loại' }).click();
    await page.waitForURL(/\/admin\/movies$/);

    await page.getByRole('button', { name: 'Quản lý thể loại' }).click();
    const genreSection = page.getByRole('region', { name: 'Quản lý thể loại' });
    await genreSection.getByLabel('Tên thể loại').fill(genreName);

    const createGenreResPromise = page.waitForResponse(
      (res) => res.url().endsWith('/api/v1/genres') && res.request().method() === 'POST',
    );
    await genreSection.getByRole('button', { name: 'Thêm thể loại' }).click();
    const createGenreRes = await createGenreResPromise;
    expect(createGenreRes.status()).toBe(201);
    const genreJson = await createGenreRes.json();
    created.genres.push(genreJson.data.id);
    await expect(genreSection.getByText(genreName, { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Thêm phim' }).click();
    const movieForm = page.locator('form.admin-form');
    await movieForm.getByLabel('Tên phim').fill(movieTitle);
    await movieForm.getByLabel('Thời lượng (phút)').fill('115');
    await movieForm.getByLabel('Tóm tắt nội dung').fill('Phim kiểm thử E2E SCRUM-58.');
    await movieForm.getByRole('checkbox', { name: genreName }).check();

    const createMovieResPromise = page.waitForResponse(
      (res) => res.url().endsWith('/api/v1/movies') && res.request().method() === 'POST',
    );
    await movieForm.getByRole('button', { name: 'Thêm phim' }).click();
    const createMovieRes = await createMovieResPromise;
    expect(createMovieRes.status()).toBe(201);
    const movieJson = await createMovieRes.json();
    created.movies.push(movieJson.data.id);
    await page.getByPlaceholder(/Tìm theo tên phim/i).fill(movieTitle);
    await expect(page.locator('tbody').getByText(movieTitle, { exact: true })).toBeVisible();

    // 4. Upsert Pricing Rule & Create Combo (/admin/pricing)
    await page.getByRole('link', { name: 'Giá vé & Combo' }).click();
    await page.waitForURL(/\/admin\/pricing$/);

    await page.getByRole('button', { name: 'Thêm / Cập nhật giá vé' }).click();
    const priceForm = page.locator('form.admin-form');
    await priceForm.getByLabel('Định dạng chiếu').selectOption('IMAX');
    await priceForm.getByLabel('Loại ghế').selectOption('couple');
    await priceForm.getByLabel('Giá vé (VND)').fill('220000');

    const savePriceResPromise = page.waitForResponse(
      (res) => res.url().includes('/api/v1/ticket-prices') && res.request().method() === 'PUT',
    );
    await priceForm.getByRole('button', { name: 'Lưu quy tắc giá' }).click();
    const savePriceRes = await savePriceResPromise;
    expect(savePriceRes.ok()).toBe(true);

    await page.getByRole('tab', { name: 'Combo bắp nước' }).click();
    await page.getByRole('button', { name: 'Thêm combo' }).click();
    const comboForm = page.locator('form.admin-form');
    await comboForm.getByLabel('Tên combo').fill(comboName);
    await comboForm.getByLabel('Giá bán (VND)').fill('99000');
    await comboForm.getByLabel('Mô tả').fill('Combo E2E SCRUM-58');

    const createComboResPromise = page.waitForResponse(
      (res) => res.url().endsWith('/api/v1/combos') && res.request().method() === 'POST',
    );
    await comboForm.getByRole('button', { name: 'Thêm combo' }).click();
    const createComboRes = await createComboResPromise;
    expect(createComboRes.status()).toBe(201);
    const comboJson = await createComboRes.json();
    created.combos.push(comboJson.data.id);
    await expect(page.getByText(comboName, { exact: true })).toBeVisible();

    // 5. Create Showtime (/admin/showtimes)
    await page.getByRole('link', { name: 'Suất chiếu' }).click();
    await page.waitForURL(/\/admin\/showtimes$/);

    await page.getByRole('button', { name: 'Thêm suất chiếu' }).click();
    const showtimeForm = page.locator('form.admin-form');
    await showtimeForm.getByLabel('Rạp chiếu').selectOption(cinemaJson.data.id);
    await showtimeForm.getByLabel('Phòng chiếu').selectOption(roomJson.data.id);
    await showtimeForm.getByLabel('Phim').selectOption(movieJson.data.id);
    await showtimeForm.getByLabel('Định dạng').selectOption('2D');

    // Use a future date (+3 days) so it never collides with today's time
    const futureDate = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    await showtimeForm.getByLabel('Ngày chiếu').fill(futureDate);
    await showtimeForm.getByLabel('Giờ bắt đầu').fill('20:30');

    const createShowtimeResPromise = page.waitForResponse(
      (res) => res.url().endsWith('/api/v1/showtimes') && res.request().method() === 'POST',
    );
    await showtimeForm.getByRole('button', { name: 'Tạo suất chiếu' }).click();
    const createShowtimeRes = await createShowtimeResPromise;
    expect(createShowtimeRes.status()).toBe(201);
    const showtimeJson = await createShowtimeRes.json();
    created.showtimes.push(showtimeJson.data.id);

    await page.getByLabel('Lọc suất chiếu theo rạp').selectOption(cinemaJson.data.id);
    const roomFilter = page.getByLabel('Lọc suất chiếu theo phòng');
    await expect(roomFilter.locator(`option[value="${roomJson.data.id}"]`)).toHaveCount(1);
    await roomFilter.selectOption(roomJson.data.id);
    await page.getByPlaceholder(/Tìm theo tên phim/i).fill(movieTitle);
    await expect(page.locator('tbody').getByText(movieTitle, { exact: true })).toBeVisible();
  });
});
