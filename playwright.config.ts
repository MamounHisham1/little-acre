import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

const waitlistDb = join(tmpdir(), 'little-acre-waitlist-e2e.db');

// Local runs use the system Chromium (/usr/sbin/chromium), overridable through
// PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH (CONTRACTS.md section 12). CI leaves both
// alone and uses the Chromium installed by `npx playwright install chromium`.
const systemChromium = '/usr/sbin/chromium';
const executablePath =
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ??
  (existsSync(systemChromium) ? systemChromium : undefined);

// Software WebGL flags: the laptop and CI both render without a real GPU.
const launchArgs = [
  '--use-gl=angle',
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--disable-gpu',
  '--disable-gpu-sandbox',
  '--no-sandbox',
];

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120000,
  expect: { timeout: 15000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    viewport: { width: 640, height: 390 },
    launchOptions: { executablePath, args: launchArgs },
  },
  webServer: [
    {
      // The end-to-end specs run against production builds (CONTRACTS.md section 12).
      command: 'pnpm run build && pnpm run preview --port 4173 --strictPort',
      url: 'http://localhost:4173/',
      reuseExistingServer: !process.env.CI,
      timeout: 240000,
      // The demo's API calls go to a relative address, which the specs intercept.
      env: { VITE_TEST_BALANCE: '1', VITE_API_BASE_URL: '/api' },
    },
    {
      // The landing page talks to a real waitlist service, with a throwaway database
      // that starts empty on every run.
      command: `rm -f ${waitlistDb} && node services/waitlist/server.js`,
      url: 'http://localhost:8787/api/health',
      reuseExistingServer: false,
      timeout: 60000,
      env: {
        PORT: '8787',
        ADMIN_TOKEN: 'test-token',
        SELF_EMAILS: 'me@example.com',
        ALLOWED_ORIGINS: 'http://localhost:4174',
        WAITLIST_DB_PATH: waitlistDb,
      },
    },
    {
      command: 'pnpm run site:build && pnpm run site:preview --port 4174 --strictPort',
      url: 'http://localhost:4174/',
      reuseExistingServer: !process.env.CI,
      timeout: 240000,
      env: { VITE_API_BASE_URL: 'http://localhost:8787' },
    },
  ],
});
