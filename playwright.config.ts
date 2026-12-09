// SPDX-License-Identifier: AGPL-3.0-or-later
// Browser tests for the built site. They run against the real build, served
// the way a static host would serve it:
//   pnpm build && pnpm e2e
import { defineConfig, devices } from '@playwright/test';

// Each checkout that runs the tests at the same time as another needs a port of its own, or it would
// be handed the other one's server and test the wrong build. Set USETHISKIT_TEST_PORT to choose one.
const PORT = Number(process.env.USETHISKIT_TEST_PORT) || 4180;

export default defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'test-results/e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  workers: 4,
  reporter: [['list'], ['json', { outputFile: 'test-results/e2e.json' }]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'retain-on-failure',
    acceptDownloads: true,
  },
  webServer: {
    command: 'node scripts/serve.mjs',
    env: { PORT: String(PORT) },
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: true,
    timeout: 30_000,
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    // Playwright's own Firefox build does not start on the owner's PC. The installed Firefox is used instead.
    { name: 'firefox', use: { ...devices['Desktop Firefox'], channel: 'moz-firefox' } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'iphone', use: { ...devices['iPhone 15'] } },
    { name: 'android', use: { ...devices['Pixel 7'] } },
  ],
});
