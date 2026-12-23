import { defineConfig, devices } from '@playwright/test';
import { Constants } from './src/constants.js';
import { resolvePort } from './src/port.js';

const { Issuer, Timeout, Viewport } = Constants;

const port = await resolvePort();
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: './src/specs',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  timeout: Timeout.Test,
  expect: { timeout: Timeout.Expect },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    ...devices['Desktop Chrome'],
    viewport: Viewport.Desktop,
    baseURL,
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      name: 'issuer',
      command: `trap : TERM; ${Issuer.Compose} up; ${Issuer.Compose} down`,
      url: Issuer.ConfigUrl,
      reuseExistingServer: true,
      gracefulShutdown: { signal: 'SIGTERM', timeout: Timeout.Stop },
      timeout: Timeout.Start,
    },
    {
      name: 'worker',
      command: 'pnpm worker',
      env: { WRANGLER_HIDE_BANNER: 'true' },
      url: `${baseURL}/health`,
      reuseExistingServer: false,
      gracefulShutdown: { signal: 'SIGTERM', timeout: Timeout.Stop },
      timeout: Timeout.Start,
    },
  ],
});
