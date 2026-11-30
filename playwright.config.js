import { defineConfig } from '@playwright/test';

const port = 4178;
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './tests/frontend',
  fullyParallel: true,
  workers: 2,
  reporter: 'list',
  projects: (process.env.COACH_TEST_BROWSER ? [process.env.COACH_TEST_BROWSER] : ['chromium', 'firefox', 'webkit'])
    .map(browserName => ({
      name: browserName,
      use: { browserName, ...(browserName === 'chromium' && process.env.COACH_TEST_CHANNEL
        ? { channel: process.env.COACH_TEST_CHANNEL } : {}) },
    })),
  use: { baseURL, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  webServer: {
    command: `npm run build && npm run preview -- --host 127.0.0.1 --port ${port} --strictPort`,
    url: baseURL,
    reuseExistingServer: false,
  },
});
