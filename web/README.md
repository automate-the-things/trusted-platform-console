# Web console

> **Status: NORMATIVE** · Scope: the web console unit in `web/`: how it is built, and what all its pages have in common · Last verified: 2026-12-27
> Conflicts with this document are defects. Fix them here first.

The web console is a Next.js 16 and React 19 application. It is exported as static files and served next to the platform's API.

## Build

The console imports `trusted-platform-sdk`, which [go-trusted-platform](https://github.com/automate-the-things/go-trusted-platform/releases) publishes as a release asset. `web/package.json` pins one release by its URL, so a clean checkout installs, tests and builds `web/`. [The SDK pin](../docs/standalone-build/engineering.md#the-sdk-pin) says how to take a new release. `make lint` does not pass yet ([open failures](../docs/standalone-build/engineering.md#open-failures-in-the-web-unit)).

The versions are pinned in the repository: Node 26.15.0 and npm 11.21.3. Run the root targets with these versions installed or in the toolchain image. Each target runs in every unit of the repository, and `web/` is one of them:

| Target | Purpose |
|---|---|
| `make deps` | Install the locked dependencies |
| `make lint`, `make typecheck` | Check the source |
| `make test` | Run the unit tests |
| `make build` | Build the static files into `web/dist/` |
| `make e2e` | Run the mocked browser tests, then build and run the real-server tests against the pinned platform server |
| `make dist VERSION=<version>` | Build, then pack `web/dist/` as `build/trusted-platform-console-web-<version>.tar.gz` with its `.sha256` |
| `make lock` | Update the lockfiles. Do not change them in another way |

The scripts in `web/package.json` do the work: `dev`, `build`, `lint`, `typecheck`, `test` and `e2e`, which runs `e2e:mocked` and `e2e:real-server`. Tests are described in [docs/testing.md](docs/testing.md).

### Environment variables

| Variable | Read by | Default |
|---|---|---|
| `API_URL` | `src/app/providers.tsx`, only when it runs on the server side | `https://localhost:8443/api` |
| `VERCEL_URL`, `HOSTNAME`, `PORT` | `src/utils/getBaseUrl.ts`, only when it runs on the server side. The sign-in pages, the `app/admin/` pages and the factor code use it for their raw requests | `localhost`, no port |
| `ANALYZE` | `next.config.mjs`: the value `true` turns on the bundle report | unset |

In the browser the console calls `/api` on its own origin. The registry pages also call `/v2` there, for manifests and tags.

## Structure

| Path under `web/src` | Content |
|---|---|
| `app/(dashboard)/` | The pages that need a session |
| `app/auth/`, `app/logout/` | Sign-in and sign-out |
| `app/admin/` | Two older tenant pages: invitations and the tenant dashboard |
| `app/protected/` | An older test page that needs the `jwt` cookie |
| `components/features/` | Components of one feature |
| `components/layout/` | The sidebar and header |
| `components/ui/` | Shared controls, such as buttons, dialogs and the data table |
| `components/security/` | The sign-in factor list and the wizard that adds a factor |
| `hooks/` | Hooks for data access; import them from `@/hooks` |
| `contexts/`, `lib/`, `types/`, `utils/` | Shared state and helpers |
| `test/` | The setup and fixtures of the unit tests |

## Common behaviour

### Access to the platform

Pages call the platform through the SDK: a service hook such as `useTPM()`, wrapped by `useApi` for reads and `useMutation` for writes. Some pages still send raw requests.

The SDK reports an HTTP refusal as a response with `success: false`. It does not throw. Code that awaits an SDK call itself must check the response before it reports success.

### Capability gate

The server publishes the operations that it offers. `web/src/hooks/use-capabilities.ts` reads the list (`GET /api/v1/capabilities`) once for each client. A failed read is not kept: the next hook that mounts reads it again.

- `<Gated op="METHOD /api/v1/path">` disables its control when the operation is not on the list. It never hides the control. The control's `title` gives the reason.
- A page can pass `unavailableReason` when the server lists the operation but cannot serve it. The control is then disabled with that reason.
- The gate fails closed. The reasons are "checking server capabilities", "server capabilities unavailable" and "not offered by this server".
- A page whose main read is not offered shows that it is not enabled on this server, and does not send the read.

The gate says what the server offers, not what the user may do. The server still decides each request.

### Dynamic routes

A static export cannot know the IDs that exist. A route such as `/iam/users/[id]` is exported once, with the ID `__placeholder__`. The page reads the real ID with `resolveDynamicId` from `web/src/utils/dynamic-route.ts`. A new dynamic route must do the same.

### Session

Pages under `app/(dashboard)/` need a session. A visitor without one is sent to `/auth/webauthn`. `storeSession` in `web/src/utils/session.ts` keeps the session in a cookie named `jwt`, and the refresh token, if there is one, in a cookie named `refresh`. A session without a refresh token removes the `refresh` cookie. Both have `Secure` and `SameSite=Strict`, and the expiry that the server gives, if any. Registration on `/auth/webauthn` does not use `storeSession`: it writes the `jwt` cookie itself, with an expiry of seven days.

## License

Copyright (c) 2025 Jeremy Hahn / Automate The Things, LLC

GNU Affero General Public License, version 3 (AGPL-3.0). See [LICENSE](../LICENSE).
