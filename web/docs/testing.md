# Web console: testing

> **Status: NORMATIVE** · Scope: the unit and browser tests of `web/` · Last verified: 2026-12-27
> Conflicts with this document are defects. Fix them here first.

`web/` pins a release of `trusted-platform-sdk`, so the console installs from a clean checkout. From the repository root, `make deps` installs it, and `make lint`, `make typecheck` and `make test` lint, type-check and run the unit tests of `web/` together with the other units. `make e2e` runs the mocked browser suite. See [web/README.md](../README.md#build).

## Suites

| Suite | Tool and configuration | Location | Needs |
|---|---|---|---|
| Unit | Vitest, `web/vitest.config.ts` | `web/src/**/*.test.ts(x)` | nothing |
| Mocked browser | Playwright, `web/playwright.config.ts` | `web/e2e/`, except `real-server/` | nothing; the API is mocked |
| Real server | Playwright, `web/playwright.real-server.config.ts` | `web/e2e/real-server/` | the platform daemon, built with the console embedded (`WITH_WEB=1`) and the `e2e_seed` tag; it has its own TPM simulator |
| Integration | Playwright, `web/playwright.integration.config.ts` | `test/integration/web/` | a running server |

## Run the tests

In `web/`:

```bash
npm test                      # unit tests
npm run e2e                   # mocked browser suite
npm run test:e2e:ui           # the same, interactive
npm run test:e2e:headed       # the same, visible browser
npx playwright test e2e/iam.spec.ts --project=chromium
npx playwright test -c playwright.real-server.config.ts
npx playwright test -c playwright.integration.config.ts
```

Do not add browsers or packages by hand in CI. The toolchain image has the system libraries, and `make e2e` installs the pinned browsers.

## Unit tests

Vitest runs in jsdom with the setup file `web/src/test/setup.ts`. A test sits beside the file that it tests.

Some tests in `web/src/lib/` check the whole console: `capability-gate-coverage.test.ts`, the `feature-files-*.test.ts` files and `browser-spec-files.test.ts` check that controls are gated and that server operations are covered by unit tests and browser specs. When you add a control that calls the server, expect to update them.

## Mocked browser suite

- It starts the Next.js development server itself.
- It uses one worker, a test timeout of 60 seconds and an `expect` timeout of 10 seconds.
- Locally it runs Chromium only. With `CI` set it runs all five browser projects.

`web/e2e/api-routes-regression.spec.ts` reads `BACKEND_URL` and `E2E_SESSION_COOKIE`. Without `E2E_SESSION_COOKIE` it skips the pages that need a session.

Use the fixtures in `web/e2e/fixtures/`:

| File | Purpose |
|---|---|
| `auth-setup.ts` | Sessions, for example `createTenantOwnerSession`, `createTenantMemberSession`, `createNoTenantSession` |
| `capabilities-mock.ts` | `mockCapabilities(page, ops)`: the operations that the server offers |
| `api-mock.ts` | API answers, for example `mockAllApis`, `mockTenantApi`, `mockInvitationApi` |
| `dashboard-api-mocks.ts`, `device-api-mock.ts` | Answers for the dashboard and device pages |
| `webauthn-mock.ts` | Passkey registration and login |

The capability gate fails closed. A test that does not mock the capabilities finds every gated control disabled.

## Real server suite

The global setup starts the daemon with a TPM simulator. The fixtures sign in through WebAuthn. The daemon serves the console itself, so the tests use one origin. The suite runs in Chromium with one worker and no retries.

| Variable | Purpose | Default |
|---|---|---|
| `PLATFORMD_BIN` | The daemon binary | `bin/platformd` under the repository root |
| `E2E_PORT` | The port on `localhost` | `18443` |
| `E2E_KEEP_DATA` | Keep the daemon's data after the run | unset |
| `E2E_READY_TIMEOUT_MS` | How long to wait for the daemon | `240000` |

The daemon's source is not in this repository.

## Integration suite

| Variable | Purpose | Default |
|---|---|---|
| `FRONTEND_URL` | The console to test | `http://localhost:3000` |
| `BACKEND_URL` | The server that the global setup uses | `https://localhost:8443` |
| `E2E_ADMIN_JWT` | The session token of an administrator, issued by the server. Tests that need an administrator are skipped without it | unset |
| `NO_WEB_SERVER` | Any value: do not start a development server. None is started either when `FRONTEND_URL` does not contain `localhost` | unset |
| `HEADED` | `1` or `true`: show the browser | unset |

It uses two workers and one retry, or one worker and two retries with `CI` set. Results go to `web/playwright.log`.

## Write a browser test

- Find elements by role or label, or by `data-testid` where the page has one.
- Wait for a visible result, not for a time.
- Cover the refused case: the SDK reports a refusal without throwing, so check that the page shows it.
- Cover the case where the server does not offer the operation.
