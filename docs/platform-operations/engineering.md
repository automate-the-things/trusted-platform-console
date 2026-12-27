# Platform operations: engineering

> **Status: NORMATIVE** · Scope: the dashboard and platform routes, their calls and limits in `web/src` · Last verified: 2026-12-27
> Conflicts with this document are defects. Fix them here first.

Pages are `web/src/app/(dashboard)/dashboard/` and `web/src/app/(dashboard)/platform/`. Components are in `web/src/components/features/platform/`. Gating and sign-in are common to all features: see [web/README.md](../../web/README.md).

## Routes and calls

Gates are relative to `/api/v1`.

| Route | Call | Gate |
|---|---|---|
| `/dashboard` | `listUsers`, `listDevices`, `listCertificates` | `GET /iam/tenants/{tenant}/users`, `/devices`, `/ca/certificates` |
| | `getHealth`, `getMetrics`, `getTenant` | `GET /platform/health`, `/platform/metrics`, `/tenants/{id}` |
| `/platform/health` | `getHealth`, `getMetrics`, `getSystemInfo` | `GET /platform/health`, `/platform/metrics`, `/platform/system` |
| | `getVersion`, `listEntityTypes`, the three probe paths | none |
| | shutdown, sent through the SDK's `ApiClient` | `POST /platform/shutdown` |
| `/platform/services` | `getHealth` | `GET /platform/health` |
| | `listServices`, `getServiceStatus` | none |
| | start, stop and restart, sent through the SDK's `ApiClient` | `POST /platform/services/{service}/start`, `/stop`, `/restart` |
| `/platform/config` | `getConfig` | none |
| | `reloadConfig`, `updateConfigSection` | `POST /platform/config/reload`, `PUT /platform/config/sections/{section}` |
| | raw requests to `/api/v1/platform/config/snapshots`, its `/{id}` and `/{id}/rollback` | none |
| `/platform/events` | `getHealth` | `GET /platform/health` |
| `/platform/metrics` | `getMetrics`, `getSystemInfo`, `getHealth` | as `/platform/health` |
| `/platform/logs` | raw requests, and a server-sent event stream | `GET /platform/logs`, `/platform/logs/services`, `/platform/logs/stream` |

The probes are `/platform/status`, `/platform/liveness` and `/platform/readiness`, read through the SDK's `ApiClient` by `web/src/hooks/use-platform-probes.ts`.

## Invariants

- A dashboard card whose read is not offered shows the reason, never a zero.
- Each probe has its own row: a refused probe does not hide the others.
- Stop, restart, shutdown, rollback and snapshot deletion ask for confirmation.
- Service control shows the server's refusal word for word.
- When the server reports that it hid secrets, the configuration page shows how many keys it redacted. It does not name them.

## Known limits

- A v0.2.99-alpha server does not serve the start, stop and restart routes, so their controls are disabled as "not offered by this server". The SDK of that release has no method for them.
- `/platform/events` has no event source. It turns each service of the health answer into one entry; "live" repeats that read every 5 seconds. Only the severities success and error and the category service occur.
- The time range on `/platform/metrics` is not used by any call.
- `/platform/health` has no disk size and shows the disk percentage on a scale of 100 GB.
- The **Network** card of `/dashboard` shows the overall platform health.
- `/platform/logs` reads 200 entries and keeps at most 500 while it streams.

## Tests

Unit tests sit beside the pages and components. Browser tests are `web/e2e/platform.spec.ts` and `web/e2e/dashboard.spec.ts`, and the `platform-*` and `dashboard*` specs in `web/e2e/real-server/`. See [web/docs/testing.md](../../web/docs/testing.md).
