import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => vi.unstubAllGlobals());

const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

it('shares a cookie refresh when concurrent requests hit an expired access token', async () => {
  const fetch = vi.fn(async (url, options) => {
    if (url.endsWith('/auth/login')) return json({ data: { accessToken: 'old', user: { id: 'customer' } } });
    if (url.endsWith('/auth/refresh')) {
      expect(options.credentials).toBe('include');
      return json({ data: { accessToken: 'new', user: { id: 'customer' } } });
    }
    if (options.headers.Authorization === 'Bearer old') return json({ error: { code: 'TOKEN_EXPIRED' } }, 401);
    expect(options.headers.Authorization).toBe('Bearer new');
    if (url.endsWith('/me')) return json({ data: { user: { id: 'customer' } } });
    if (url.includes('/api/v1/me/bookings?')) return json({ data: [], meta: { page: 1 } });
    throw new Error('Unexpected URL: ' + url);
  });
  vi.stubGlobal('fetch', fetch);
  const { accountApi } = await import('./account-api');

  await accountApi.login({ email: 'customer@example.test', password: 'test-password' });
  const [profile, history] = await Promise.all([accountApi.getProfile(), accountApi.getHistory(1)]);
  expect(profile.id).toBe('customer');
  expect(history.meta.page).toBe(1);
  expect(fetch.mock.calls.filter(([url]) => url.endsWith('/auth/refresh'))).toHaveLength(1);
});
