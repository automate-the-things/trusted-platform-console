# Desktop GUI: engineering

> **Status: NORMATIVE** · Scope: the desktop front end in `cmd/platformctl/frontend/` · Last verified: 2026-12-27
> Conflicts with this document are defects. Fix them here first.
> † marks a statement about the Go half or the daemon that the source in this repository cannot confirm.

Paths are relative to `cmd/platformctl/frontend/`. The front end is written in Svelte 5 and TypeScript and built by Vite.

## Work on it

| Command, in the directory | Does |
|---|---|
| `npm run dev` | Serves the page with Vite. The bindings are absent, so connecting fails |
| `npm run lint` | `svelte-check --threshold warning`, which reports errors and warnings |
| `npm run typecheck` | `svelte-check` with its default threshold |
| `npm run check` | The same as `typecheck` |
| `npm test` | Runs the vitest suite |
| `npm run build` | Writes the static files to `dist/` |
| `npm run preview` | Serves `dist/` with Vite |

The root targets run the same scripts: see [Standalone build](../standalone-build/engineering.md). The unit has no ESLint and no end-to-end suite.

## Structure

`src/main.ts` mounts `src/App.svelte`, which chooses the screen:

| State | Screen |
|---|---|
| Not connected | `ConnectionWizard` |
| Connected, `nav` is `Identity` | `Identity` |
| Connected, any other value | `Dashboard`, which shows BMC, Registry, EAB Credentials, the dashboard, or a notice for an item without a view |

## Bindings

`src/lib/wails.ts` declares `window.go.main` and one getter per binding. The Go half in go-trusted-platform implements them †.

| Binding | Functions |
|---|---|
| `ConnectionBinding` | `Connect(protocol, address, tlsOpts)`, `Disconnect`, `IsConnected`, `GetVersion` |
| `DaemonBinding` | `GetVersion`, `GetStatus`, `GetHealth`, `ListServices`, `StartService`, `StopService`, `RestartService`, `GetServiceStatus` |
| `BMCBinding` | `PowerOn`, `PowerOff`, `PowerReset`, `PowerCycle`, `PowerStatus`, `GetBootDevice`, `SetBootDevice`, `MountISO`, `UnmountISO`, `VirtualMediaStatus`, `GetSensors`, `GetSystemInfo`, `Provision`, `ProvisionStatus`, `GetWebCertificate` |
| `IDevIDBinding` | `HasIDevID`, `HasIAK`, `GetDeviceAttributes`, `GenerateIAK`, `InstallIDevIDCertificate`, `CreateIAKCSR`, `InstallIAKCertificate`, `DeleteIAKCertificate`, `CreateLDevID`, `FlushTransientContexts`, `ActivateCredential` |
| `InvitationBinding` | `GetInvitation`, `GetInvitationByToken`, `AcceptInvitation` |
| `EABBinding` | `ListCredentials`, `GetCredential`, `GetCredentialByKeyID`, `CreateCredential`, `ValidateCredential`, `RevokeCredential`, `DeleteCredential`, `MarkCredentialUsed`, `GetCredentialQRCode`, `GetEnrollmentURL`, `CleanupExpiredCredentials`, `Capabilities` |
| `RegistryBinding` | `List`, `Inspect`, `Delete`, `Status` |

To add a binding, declare its interface and getter in `wails.ts`, add it to `Window.go.main`, and add its name to the fakes and to `GO_BOUND_BINDINGS` in `App.test.ts`.

### Encodings

The front end expects these encodings †:

| Binding | Encoding |
|---|---|
| BMC, IDevID, Invitation, Registry | Protobuf JSON: camelCase names. A field that is false, zero or empty is absent, so read it with a default |
| EAB | Go JSON: snake_case names, a numeric status, and timestamps as `{seconds, nanos}` |

Byte fields of `IDevIDBinding` are base64 strings, both ways.

## State

Each store in `src/stores/` is one shared object, in memory only.

| Store | Holds | Behaviour |
|---|---|---|
| `connection` | Status (`disconnected`, `connecting`, `connected`, `error`), protocol, address, client version, error | `connect`, `disconnect`, and `checkConnection`, which nothing calls |
| `daemon` | Version, status, health, services, loading, error | `refresh` runs four calls together, and one failure fails the refresh. A service start, stop or restart that succeeds refreshes |
| `nav` | The selected menu item, `Dashboard` at start | Kept across a disconnect |
| `theme` | Dark or light, dark at start | `toggle` sets `data-theme` on the document |

## Errors

- A binding rejects its promise when the Go call fails †. The connection form shows the message of a failed `Connect`. The views show the message of a failed call, except a failed service start, stop or restart, which shows nothing. A failed `Disconnect` also shows nothing.
- Outside the Wails window `window.go` is undefined, so every getter throws a `TypeError`.
- The EAB view enables its controls from `Capabilities`, which says whether the connection serves EAB, not what the daemon allows per operation †. The daemon can still refuse a call, and the view shows that error.
- Destructive actions in the BMC, Identity, Registry and EAB views ask for confirmation. Stopping and restarting a service do not.

## Configuration and persistence

There are no environment variables and no configuration file. Nothing is written to disk or to browser storage. The default address of each protocol is in `src/views/ConnectionWizard.svelte`.

## Tests

The suite runs in jsdom with `@testing-library/svelte`. Tests are named `src/**/*.test.ts` and replace `window.go` with fakes, so no daemon is needed.

`App.test.ts` checks the binding names of its fakes against `GO_BOUND_BINDINGS`, a list of the names the Go half binds †. The list includes `CABinding`, which `wails.ts` does not declare and no view uses. No test here checks the list, a signature or an encoding against the Go code.

## Observability

The front end writes no logs and sends no metrics. A view shows the errors of its own calls, except as described under [Errors](#errors).
