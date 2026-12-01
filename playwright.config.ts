import { defineConfig, devices } from '@playwright/test';
import dotenv from 'dotenv';
import fs from 'node:fs';
dotenv.config({ path: '.env.test', override: true, quiet: true });
const chrome = fs.existsSync('/Applications/Google Chrome.app');
export default defineConfig({
  testDir: './tests/e2e',
  timeout: 150000,
  expect: { timeout: 20000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:2007',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    ...(chrome ? { channel: 'chrome' } : {}),
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 1000 } },
    },
  ],
  webServer: {
    command: 'node node_modules/next/dist/bin/next dev --webpack --hostname 127.0.0.1 -p 2007',
    url: 'http://localhost:2007/api/health',
    reuseExistingServer: true,
    timeout: 120000,
    env: {
      ...(process.env as Record<string, string>),
      NEXT_DIST_DIR: '.next-test',
      NODE_ENV: 'development',
      MOCK_PAYMENT_ENABLED: 'true',
      APP_URL: 'http://localhost:2007',
    },
  },
});
