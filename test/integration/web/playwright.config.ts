/**
 * Playwright configuration for the integration suite: the console against a
 * running platform server, nothing mocked but what a spec mocks itself.
 *
 * The suite is given its server: BACKEND_URL is the server's base URL, and
 * FRONTEND_URL the console's, by default the same, since the released server
 * serves the console from its home directory (issue #1). global-setup.ts
 * fails before any test when either cannot be reached: the suite never runs
 * without a server. Starting the pinned release from CORE_SERVER_DIR, as the
 * real-server suite in web/ does, is not wired here yet.
 *
 * Run from this directory, with this directory's own node_modules:
 *   npm run e2e                  the suite, then scripts/check-e2e-ran.mjs
 *   HEADED=1 npx playwright test  with a visible browser
 *
 * See https://playwright.dev/docs/test-configuration
 */

import { defineConfig, devices } from '@playwright/test';
import path from 'path';

const integrationTestDir = __dirname;
const isCI = !!process.env.CI;
const isHeaded = process.env.HEADED === '1' || process.env.HEADED === 'true';
const jsonReport = path.join(integrationTestDir, 'test-results', 'e2e-integration.json');

export default defineConfig({
  testDir: integrationTestDir,
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 1,
  workers: isCI ? 1 : 2,
  // The JSON report is what scripts/check-e2e-ran.mjs counts (`npm run e2e`).
  reporter: isCI
    ? [['github'], ['json', { outputFile: jsonReport }], ['html', { outputFolder: path.join(integrationTestDir, 'playwright-report'), open: 'never' }]]
    : [['list'], ['json', { outputFile: jsonReport }], ['html', { outputFolder: path.join(integrationTestDir, 'playwright-report'), open: 'never' }]],

  use: {
    // The console: FRONTEND_URL, else the server that serves it.
    baseURL: process.env.FRONTEND_URL || process.env.BACKEND_URL,
    headless: !isHeaded,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'on-first-retry',
    // The server's certificate is self-signed.
    ignoreHTTPSErrors: true,
    extraHTTPHeaders: {
      'Accept': 'application/json',
    },
  },

  timeout: 60000,
  expect: {
    timeout: 10000,
  },

  // Chromium only: the WebAuthn virtual authenticator is a CDP feature.
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], ignoreHTTPSErrors: true },
    },
  ],

  globalSetup: path.join(integrationTestDir, 'global-setup.ts'),
  globalTeardown: path.join(integrationTestDir, 'global-teardown.ts'),

  outputDir: path.join(integrationTestDir, 'test-results'),
});
