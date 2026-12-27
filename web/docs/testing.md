# Web console: testing

> **Status: NORMATIVE** · Scope: the unit and browser tests of `web/` · Last verified: 2026-12-27
> Conflicts with this document are defects. Fix them here first.

`web/` pins a release of `trusted-platform-sdk`, so the console installs from a clean checkout. From the repository root, `make deps` installs it, and `make lint`, `make typecheck` and `make test` lint, type-check and run the unit tests of `web/` together with the other units. `make e2e` runs the mocked browser suite, then builds the console and runs the real-server suite against the pinned platform server (`scripts/core-pins.sh`). After each suite, `scripts/check-e2e-ran.mjs` reads its JSON report under `test-results/` and fails when no test ran; a skipped test did not run. See [web/README.md](../README.md#build).

## Suites

| Suite | Tool and configuration | Location | Needs |
|---|---|---|---|
| Unit | Vitest, `web/vitest.config.ts` | `web/src/**/*.test.ts(x)` | nothing |
| Mocked browser | Playwright, `web/playwright.config.ts` | `web/e2e/`, except `real-server/` | nothing; the API is mocked |
| Real server | Playwright, `web/playwright.real-server.config.ts` | `web/e2e/real-server/` | the pinned server release in `CORE_SERVER_DIR`, and `web/dist`; the server has its own TPM simulator |
| Integration | Playwright, `test/integration/web/playwright.config.ts` | `test/integration/web/` | a running server, in `BACKEND_URL` |

## Run the tests

In `web/`:

```bash
npm test                      # unit tests
npm run e2e                   # mocked suite, build, real-server suite
npm run e2e:mocked            # mocked browser suite
npm run test:e2e:ui           # the same, interactive
npm run test:e2e:headed       # the same, visible browser
npx playwright test e2e/iam.spec.ts --project=chromium
npx playwright test -c playwright.real-server.config.ts
```

In `test/integration/web/`, with its own `node_modules`. It has no lock file yet, so install with `npm install` there, not `npm ci`:

```bash
BACKEND_URL=https://localhost:18443 npm run e2e
```

Do not add browsers or packages by hand in CI. The toolchain image has the system libraries, and `make e2e` installs the pinned browsers.

## Unit tests

Vitest runs in jsdom on an `https://localhost/` origin, so the `Secure` session cookie is kept. The setup file `web/src/test/setup.ts` gives Testing Library's async queries 5 seconds; a test times out after 10 seconds. A test sits beside the file that it tests.

Some tests in `web/src/lib/` check the whole console: `capability-gate-coverage.test.ts`, the `feature-files-*.test.ts` files and `browser-spec-files.test.ts` check that controls are gated, `compute-gated-ops.test.ts` checks that every operation a compute page gates on is a route the server serves, and that server operations are covered by unit tests and browser specs. When you add a control that calls the server, expect to update them.

## Mocked browser suite

- It starts the Next.js development server itself, on `http://localhost:3000`, and reuses one that runs already unless `CI` is set.
- It uses one worker, a test timeout of 60 seconds and an `expect` timeout of 10 seconds.
- Locally it runs Chromium only, with no retries. With `CI` set it runs all five browser projects, with two retries.

`web/e2e/api-routes-regression.spec.ts` reads `BACKEND_URL` and `E2E_SESSION_COOKIE`. Without `E2E_SESSION_COOKIE` it skips the pages that need a session.

Use the fixtures in `web/e2e/fixtures/`:

| File | Purpose |
|---|---|
| `auth-setup.ts` | Sessions, for example `createTenantOwnerSession`, `createTenantMemberSession`, `createNoTenantSession` |
| `capabilities-mock.ts` | `offerServedCapabilities(context)`: every route the pinned server serves, from `routes.golden`. `mockCapabilities(page, ops)`: exactly the operations `ops`, for one page |
| `api-mock.ts` | API answers, for example `mockAllApis`, `mockTenantApi`, `mockInvitationApi` |
| `dashboard-api-mocks.ts`, `device-api-mock.ts` | Answers for the dashboard and device pages |
| `static-export.ts` | `openDetailPage` and `servePlaceholderPages`: open a dynamic route's page with a real ID, as the exported site serves it |
| `webauthn-mock.ts` | Passkey registration and login |

The session fixtures of `auth-setup.ts` call `offerServedCapabilities`, so a signed-in page sees every route the pinned server serves. A spec narrows that with `mockCapabilities`. The capability gate fails closed: a page whose capabilities are not mocked finds every gated control disabled.

## Real server suite

The global setup starts the pinned server release with a TPM simulator, in a run directory of its own, and copies `web/dist` into the server's `home` first: the released server has no console built in. It fails when the binary or `web/dist/index.html` is missing, and with the end of the server's log when the server does not start. The fixtures sign in through WebAuthn. The server serves the console, so the tests use one origin. The suite runs in Chromium with one worker and no retries, a test timeout of 60 seconds and an `expect` timeout of 15 seconds.

| Variable | Purpose | Default |
|---|---|---|
| `PLATFORMD_BIN` | The daemon binary | the one `*/bin/platformd` or `platformd` in `CORE_SERVER_DIR` |
| `CORE_SERVER_DIR` | Where the server release is unpacked; `make e2e` sets it to `.core/server` | unset |
| `E2E_PORT` | The port on `localhost` | `18443` |
| `E2E_KEEP_DATA` | Keep the daemon's data after the run | unset |
| `E2E_READY_TIMEOUT_MS` | How long to wait for the daemon | `240000` |

The daemon's source is not in this repository. The suite is ES modules (`e2e/real-server/package.json` sets `"type": "module"`), so it imports the SDK's `dist/esm` build: the package's CommonJS build fails to load ([pending upstream releases](../../docs/standalone-build/engineering.md#pending-upstream-releases)). `platformd.test.yaml` follows the configuration format of the pinned release. The readiness probe trusts only the authorities the daemon writes to `trusted-data/tls/ca-bundle.crt` in its data directory. Every spec signs in through Chromium, so the suite needs a Chromium that starts on the host (`npx playwright install --with-deps chromium`). On the released server, which is not built with the `e2e_seed` tag, `attestation-manifests`, `attestation-manifest-reads` and `attestation-verify` fail: their seeded manifests are not loaded. Without Go, `swtpm` or a container engine, as in the toolchain image, the live container specs skip and the vTPM specs skip or record a `gap`.

## Integration suite

| Variable | Purpose | Default |
|---|---|---|
| `BACKEND_URL` | The running server; the global setup fails without it, or when its `/health/ready` is not 200 | unset |
| `FRONTEND_URL` | The console to test; the global setup fails when it cannot be reached | `BACKEND_URL`: the server serves the console |
| `BACKEND_CA_FILE` | A PEM file of the authority that issued the certificates of `BACKEND_URL` and `FRONTEND_URL`; the global setup trusts only it, and stops when it cannot be read | unset: the system's trust store decides |
| `E2E_ADMIN_JWT` | The session token of an administrator, issued by the server. Tests that need an administrator are skipped without it | unset |
| `HEADED` | `1` or `true`: show the browser | unset |

It uses two workers and one retry, or one worker and two retries with `CI` set. `npm run e2e` writes the JSON report `test-results/e2e-integration.json` and checks it with `scripts/check-e2e-ran.mjs`. No root target runs this suite yet: it becomes a test unit when its first lock file is committed.

## Write a browser test

- Find elements by role or label, or by `data-testid` where the page has one.
- Wait for a visible result, not for a time.
- Cover the refused case: the SDK reports a refusal without throwing, so check that the page shows it.
- Cover the case where the server does not offer the operation.
