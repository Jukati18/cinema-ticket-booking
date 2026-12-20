export const WEB_BASE_URL = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:5173';
export const API_BASE_URL = process.env.PLAYWRIGHT_API_URL || 'http://localhost:3001/api/v1';
export const AUTH_BASE_URL = process.env.PLAYWRIGHT_AUTH_URL || 'http://localhost:3001/auth';

export const SEEDED_ACCOUNTS = {
  admin: { email: 'admin@example.test', password: 'Cinema@123' },
  manager: { email: 'manager@example.test', password: 'Cinema@123' },
  staff: { email: 'staff@example.test', password: 'Cinema@123' },
  customer: { email: 'an@example.test', password: 'Cinema@123' },
};

/**
 * Log in via the `/login` UI form and optionally assert destination path.
 */
export async function loginViaUi(page, { email, password, expectPath = '/' }) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Mật khẩu', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  if (expectPath) {
    const regex = expectPath instanceof RegExp ? expectPath : new RegExp(`${expectPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
    await page.waitForURL(regex);
  }
}

/**
 * Log in directly against `/api/v1/auth/login` with Origin header matching WEB_BASE_URL.
 * Useful for setup/cleanup without consuming extra UI navigations.
 */
export async function loginViaApi(request, { email, password }) {
  const res = await request.post(`${AUTH_BASE_URL}/login`, {
    headers: {
      Origin: WEB_BASE_URL,
      'Content-Type': 'application/json',
    },
    data: { email, password },
  });
  if (!res.ok()) {
    const body = await res.text();
    throw new Error(`API login failed for ${email}: ${res.status()} ${body}`);
  }
  const payload = await res.json();
  return {
    accessToken: payload.data.accessToken,
    user: payload.data.user,
  };
}
