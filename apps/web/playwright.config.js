import { defineConfig } from '@playwright/test';

// When PLAYWRIGHT_BASE_URL is set, tests run against a real Docker Compose stack
// (no Vite mock server). Otherwise the default mock mode is used.
const composeBaseURL = process.env.PLAYWRIGHT_BASE_URL;
const reuseExistingServer = process.env.PW_REUSE_SERVER === 'true';

export default defineConfig({
  testDir: './e2e',
  // Keep Docker Compose E2E specs out of the default (mock) run,
  // and keep mock specs out of the real-stack Compose run.
  testMatch: composeBaseURL ? ['**/compose-e2e.spec.js', '**/flows/**/*.spec.js'] : undefined,
  testIgnore: composeBaseURL ? undefined : ['**/compose-e2e.spec.js', '**/flows/**'],
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: composeBaseURL || 'http://127.0.0.1:5173',
    headless: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  // Only start the Vite mock server when no external base URL is provided.
  webServer: composeBaseURL
    ? undefined
    : {
        command: 'npm run dev -- --mode test --host 127.0.0.1 --strictPort',
        url: 'http://127.0.0.1:5173',
        reuseExistingServer,
      },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
