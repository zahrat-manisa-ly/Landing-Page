import { defineConfig, devices } from '@playwright/test';

const liveApiBaseUrl = process.env.LIVE_API_BASE_URL;
const storageMode = process.env.LIVE_AUTH_ACCESS_TOKEN_STORAGE ?? 'memory';
const authenticatedAccountRun = process.env.LIVE_ACCOUNT_READ_ONLY === '1';

if (!liveApiBaseUrl) {
  throw new Error('LIVE_API_BASE_URL is required for live backend tests.');
}
if (storageMode !== 'memory' && storageMode !== 'local') {
  throw new Error('LIVE_AUTH_ACCESS_TOKEN_STORAGE must be memory or local.');
}

export default defineConfig({
  testDir: './tests/live',
  fullyParallel: false,
  workers: 1,
  forbidOnly: true,
  retries: 0,
  expect: { timeout: 10000 },
  reporter: authenticatedAccountRun
    ? [['dot']]
    : [['list'], ['html', { open: 'never', outputFolder: 'playwright-report-live' }]],
  use: {
    baseURL: 'http://localhost:4321',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'live-chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 1100 } },
    },
  ],
  webServer: {
    command: 'npm run dev -- --port 4321',
    url: 'http://localhost:4321/en/',
    reuseExistingServer: false,
    env: {
      PUBLIC_API_BASE_URL: liveApiBaseUrl,
      PUBLIC_AUTH_ACCESS_TOKEN_STORAGE: storageMode,
      PUBLIC_DEFAULT_CURRENCY: 'USD',
    },
  },
});
