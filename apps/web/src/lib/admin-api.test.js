import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { accountApi } from './account-api';
import { adminApi } from './admin-api';

const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

beforeEach(async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({
    data: { accessToken: 'test-token', user: { id: 'admin', role: 'admin' } },
  })));
  await accountApi.login({ email: 'admin@example.test', password: 'test-password' });
});

afterEach(() => vi.unstubAllGlobals());

it('reads every user page and sends a status-only update', async () => {
  const first = { id: 'first', role: 'staff', cinemaId: 'cinema-1', status: 'active' };
  const second = { id: 'second', role: 'customer', cinemaId: null, status: 'active' };
  const locked = { ...first, status: 'locked' };
  const fetch = vi.fn()
    .mockResolvedValueOnce(json({ data: [first], meta: { totalPages: 2 } }))
    .mockResolvedValueOnce(json({ data: [second], meta: { totalPages: 2 } }))
    .mockResolvedValueOnce(json({ data: locked }));
  vi.stubGlobal('fetch', fetch);

  await expect(adminApi.listUsers()).resolves.toEqual({ supported: true, items: [first, second] });
  await expect(adminApi.updateUser(first.id, { status: 'locked' })).resolves.toEqual(locked);
  expect(fetch).toHaveBeenNthCalledWith(2, expect.stringMatching(/\/users\?page=2&pageSize=100$/), expect.anything());
  expect(fetch).toHaveBeenNthCalledWith(3, expect.stringMatching(/\/users\/first$/), expect.objectContaining({
    method: 'PATCH',
    body: JSON.stringify({ status: 'locked' }),
  }));
});

it('passes audience and revenue responses to the pages', async () => {
  const audience = [{
    ticketId: 'ticket-1',
    seatCode: 'A01',
    seatType: 'couple',
    bookingCode: 'CB7K3M9P',
    customerName: 'Khách đặt vé',
    maskedPhone: '090****567',
    checkInStatus: 'used',
    checkedInAt: '2026-12-13T10:00:00.000Z',
  }];
  const report = {
    totalRevenueAmount: 120000,
    ticketsSold: 1,
    totalCapacity: 2,
    occupancyRate: 100,
    items: [{ id: 'showtime-1', startTime: '2026-12-13T10:30:00.000Z' }],
    byDay: [{ date: '2026-12-13' }],
    byMovie: [{ movieId: 'movie-1' }],
    byCinema: [{ cinemaId: 'cinema-1' }],
  };
  const fetch = vi.fn()
    .mockResolvedValueOnce(json({ data: { audience } }))
    .mockResolvedValueOnce(json({ data: report }));
  vi.stubGlobal('fetch', fetch);

  await expect(adminApi.getShowtimeAudience('showtime-1')).resolves.toEqual({ supported: true, audience });
  await expect(adminApi.getRevenueReport({ fromDate: '2026-12-13', cinemaId: 'cinema-1' }))
    .resolves.toEqual({ supported: true, ...report });
  expect(fetch).toHaveBeenNthCalledWith(2, expect.stringMatching(/\/reports\/revenue\?fromDate=2026-12-13&cinemaId=cinema-1$/), expect.anything());
});

it.each([
  ['audience', () => adminApi.getShowtimeAudience('showtime-1')],
  ['revenue', () => adminApi.getRevenueReport({ cinemaId: 'cinema-1' })],
])('propagates a %s 404 without fetching fallback data', async (_name, load) => {
  const fetch = vi.fn().mockResolvedValue(json({ error: { code: 'NOT_FOUND' } }, 404));
  vi.stubGlobal('fetch', fetch);

  await expect(load()).rejects.toMatchObject({ status: 404, code: 'NOT_FOUND' });
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('sends only id, type and isActive for each seat when updating screen seats', async () => {
  const screen = { id: 'screen-1', seats: [] };
  const fetch = vi.fn().mockResolvedValueOnce(json({ data: screen }));
  vi.stubGlobal('fetch', fetch);

  await expect(adminApi.updateScreenSeats('screen-1', [
    { id: 'seat-1', rowLabel: 'A', seatNumber: 1, rowPosition: 1, columnPosition: 1, type: 'vip', isActive: true },
    { id: 'seat-2', rowLabel: 'A', seatNumber: 2, rowPosition: 1, columnPosition: 2, type: 'standard' },
  ])).resolves.toEqual(screen);
  expect(fetch).toHaveBeenCalledWith(expect.stringMatching(/\/screens\/screen-1\/seats$/), expect.objectContaining({
    method: 'PUT',
    body: JSON.stringify({
      seats: [
        { id: 'seat-1', type: 'vip', isActive: true },
        { id: 'seat-2', type: 'standard', isActive: false },
      ],
    }),
  }));
});

it('passes includeInactive=true for admin catalogs and omits unsupported date param on listBookings', async () => {
  const fetch = vi.fn().mockImplementation(async () => json({ data: [], meta: { totalPages: 1 } }));
  vi.stubGlobal('fetch', fetch);

  await adminApi.listCinemas();
  await adminApi.listScreens('cinema-1');
  await adminApi.listMovies();
  await adminApi.listCombos();
  await adminApi.listBookings({ cinemaId: 'cinema-1', status: 'confirmed', q: 'CB7K' });

  expect(fetch.mock.calls[0][0]).toMatch(/\/cinemas\?includeInactive=true&page=1&pageSize=100$/);
  expect(fetch.mock.calls[1][0]).toMatch(/\/screens\?cinemaId=cinema-1&includeInactive=true&page=1&pageSize=100$/);
  expect(fetch.mock.calls[2][0]).toMatch(/\/movies\?includeInactive=true&page=1&pageSize=100$/);
  expect(fetch.mock.calls[3][0]).toMatch(/\/combos\?includeInactive=true&page=1&pageSize=100$/);
  expect(fetch.mock.calls[4][0]).toMatch(/\/bookings\?cinemaId=cinema-1&status=confirmed&q=CB7K&page=1&pageSize=100$/);
});
