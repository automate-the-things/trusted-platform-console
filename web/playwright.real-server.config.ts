import { defineConfig, devices } from '@playwright/test';
import path from 'path';

/**
 * Playwright against a real platform daemon (#2034, epic #1665).
 *
 * `npm run e2e:real-server` (the second half of `npm run e2e`, which `make
 * e2e` runs) builds web/dist and runs this config. global-setup.ts starts the
 * pinned server release (scripts/core-pins.sh, unpacked into CORE_SERVER_DIR;
 * PLATFORMD_BIN overrides it) on the TPM simulator with a throwaway data
 * directory and this console copied into its home; the specs in
 * e2e/real-server/ drive the console it serves, same origin, logging in through real WebAuthn
 * ceremonies with Chromium's virtual authenticator. Nothing is mocked.
 *
 * Chromium only: the virtual authenticator is a CDP feature.
 * E2E_PORT moves the daemon off 18443.
 */
const port = Number(process.env.E2E_PORT || 18443);
const jsonReport = path.join(__dirname, 'test-results', 'e2e-real-server.json');

export default defineConfig({
  testDir: './e2e/real-server',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  // One daemon, one worker: specs share its state.
  workers: 1,
  // The JSON report is what scripts/check-e2e-ran.mjs counts.
  reporter: process.env.CI
    ? [['github'], ['list'], ['json', { outputFile: jsonReport }]]
    : [['list'], ['json', { outputFile: jsonReport }]],
  outputDir: path.join(__dirname, 'test-results', 'real-server'),

  globalSetup: path.join(__dirname, 'e2e', 'real-server', 'global-setup.ts'),
  globalTeardown: path.join(__dirname, 'e2e', 'real-server', 'global-teardown.ts'),

  use: {
    baseURL: `https://localhost:${port}`,
    ignoreHTTPSErrors: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    navigationTimeout: 60000,
  },

  timeout: 60000,
  expect: {
    timeout: 15000,
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], ignoreHTTPSErrors: true },
    },
  ],
});
