import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './e2e',
  use: { baseURL: 'http://127.0.0.1:5173', headless: true },
  webServer: {
    command: 'npm run dev -- --mode test --host 127.0.0.1 --strictPort',
    url: 'http://127.0.0.1:5173',
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
