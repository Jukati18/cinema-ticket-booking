import { ApiError, createRequester, request } from './http';

const accountRequest = createRequester(undefined, undefined, '');
const listeners = new Set();
let session;
let pendingRefresh;
let pendingLogout;

function setSession(value) {
  session = value;
  listeners.forEach(listener => listener());
}

export const accountSession = {
  getSnapshot: () => session,
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

export function refreshAccount() {
  if (pendingLogout) return pendingLogout.then(() => { throw new ApiError('UNAUTHENTICATED'); });
  if (!pendingRefresh) {
    pendingRefresh = accountRequest('/auth/refresh', { method: 'POST', credentials: 'include' })
      .then(({ data }) => { setSession(data); return data; })
      .catch(error => {
        if ([401, 403].includes(error.status)) setSession(null);
        throw error;
      })
      .finally(() => { pendingRefresh = undefined; });
  }
  return pendingRefresh;
}

export async function accountAccessToken({ optional = false } = {}) {
  if (session?.accessToken) return session.accessToken;
  if (session === null && optional) return undefined;
  try {
    return (await refreshAccount()).accessToken;
  } catch (error) {
    if (optional && [401, 403].includes(error.status)) return undefined;
    throw error;
  }
}

export async function authenticatedRequest(send, path, options = {}) {
  const token = await accountAccessToken();
  if (!token) throw new ApiError('UNAUTHENTICATED');
  const call = accessToken => send(path, {
    ...options,
    headers: { ...options.headers, Authorization: 'Bearer ' + accessToken },
  });
  try {
    return await call(token);
  } catch (error) {
    if (error.status !== 401 || options.signal?.aborted) throw error;
    const renewed = session?.accessToken && session.accessToken !== token
      ? session
      : await refreshAccount();
    return call(renewed.accessToken);
  }
}

function post(path, input) {
  return accountRequest(path, { method: 'POST', credentials: 'include', body: JSON.stringify(input) });
}

export const accountApi = {
  verifyEmail(token) {
    return post('/auth/verify-email', { token });
  },
  async register(input) {
    return (await post('/auth/register', input)).data;
  },
  async login(input) {
    if (pendingRefresh) await pendingRefresh.catch(() => {});
    const { data } = await post('/auth/login', input);
    setSession(data);
    return data.user;
  },
  logout() {
    if (!pendingLogout) {
      pendingLogout = Promise.resolve(pendingRefresh).catch(() => {})
        .then(() => accountRequest('/auth/logout', { method: 'POST', credentials: 'include' }))
        .then(() => setSession(null))
        .finally(() => { pendingLogout = undefined; });
    }
    return pendingLogout;
  },
  async getProfile(signal) {
    return (await authenticatedRequest(accountRequest, '/me', { signal })).data.user;
  },
  async updateProfile(input) {
    const { data } = await authenticatedRequest(accountRequest, '/me', { method: 'PATCH', body: JSON.stringify(input) });
    if (session) setSession({ ...session, user: data.user });
    return data.user;
  },
  async cancelBooking(bookingId, idempotencyKey) {
    const { data } = await authenticatedRequest(request, '/bookings/' + encodeURIComponent(bookingId) + '/cancellation', {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
    });
    return data;
  },
  getHistory(page, signal) {
    return authenticatedRequest(request, '/me/bookings?page=' + page + '&pageSize=10', { signal });
  },
};
