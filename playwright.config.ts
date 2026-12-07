import { defineConfig, devices } from '@playwright/test';

/**
 * E2E tests run against the production build (`dist/`), served by a tiny static
 * server started inside each test (tests/e2e/staticServer.ts). Tests that verify
 * offline behaviour *stop that server* before reloading, so passing them proves
 * the app is served by the service worker and not by the network.
 *
 * PW_CHANNEL=chrome uses a locally installed Google Chrome instead of the
 * Playwright-managed browser (useful where `playwright install` is not possible).
 */
const channel = process.env.PW_CHANNEL;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120_000,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    ...devices['Desktop Chrome'],
    ...(channel ? { channel } : {}),
    locale: 'pt-BR',
    launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] },
    trace: 'retain-on-failure',
  },
});
