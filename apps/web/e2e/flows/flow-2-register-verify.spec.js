import { test, expect } from '@playwright/test';
import { loginViaUi } from '../helpers/auth.js';
import { extractVerificationLink, waitForEmail } from '../helpers/mailpit.js';

test.describe('Flow 2 — Register, Email Verify via Mailpit, Login & History', () => {
  test('registers a new account, verifies via Mailpit link, logs in, and opens booking history', async ({ page }) => {
    const uniqueSuffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const email = `scrum58.${uniqueSuffix}+e2e@example.test`;
    const password = 'CinemaE2E@123';
    const fullName = `E2E-SCRUM58-${uniqueSuffix}`;
    const startedAt = Date.now();

    // 1. Register on /register
    await page.goto('/register');
    await page.getByLabel('Họ và tên').fill(fullName);
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Mật khẩu', { exact: true }).fill(password);

    const registerResPromise = page.waitForResponse(
      (res) => res.url().endsWith('/auth/register') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Đăng ký' }).click();
    const registerRes = await registerResPromise;
    expect(registerRes.ok()).toBe(true);
    await page.waitForURL(/\/verify-email/);

    // 2. Fetch verification email from Mailpit & open the link
    const verificationMail = await waitForEmail({
      to: email,
      afterTimestamp: startedAt,
      timeoutMs: 25000,
    });
    const verificationUrl = extractVerificationLink(verificationMail);

    await page.goto(verificationUrl);
    const verifyResPromise = page.waitForResponse(
      (res) => res.url().endsWith('/auth/verify-email') && res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Xác thực email' }).click();
    const verifyRes = await verifyResPromise;
    expect(verifyRes.ok()).toBe(true);
    await expect(page.getByRole('heading', { name: 'Đã xác thực email' })).toBeVisible();

    // 3. Log in with the newly verified account -> /profile
    await loginViaUi(page, { email, password, expectPath: '/profile' });
    await expect(page.getByText(email)).toBeVisible();

    // 4. Open /booking-history and verify empty state loads cleanly
    await page.goto('/booking-history');
    await page.waitForURL(/\/booking-history$/);
    await expect(page.getByRole('heading', { name: 'Lịch sử đặt vé' })).toBeVisible();
    await expect(page.getByText('Chưa có vé trong lịch sử.')).toBeVisible();
  });
});
