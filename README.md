# trusted-platform-console

The web console and the desktop GUI of [go-trusted-platform](https://github.com/automate-the-things/go-trusted-platform), for the people who operate a platform and for the tenants who use it.

| Path | What |
|---|---|
| `web/` | The web console (Next.js), its unit tests and its two Playwright suites: mocked, and against the pinned platform server |
| `test/integration/web/` | A further Playwright suite, given a running platform server |
| `cmd/platformctl/frontend/` | The front end of the desktop GUI (Svelte, Vite) |
| `build/`, `scripts/` | The build targets, the toolchain image and the tool pins |
| `docs/` | The specification and the feature documentation |

The three source directories have the same paths in go-trusted-platform, so a change written there applies here unchanged. The Go half of the desktop GUI, a Wails application, is in go-trusted-platform.

## Status

Alpha, with no release yet. The desktop front end and the web console build here on their own, the web console against the released JavaScript SDK of go-trusted-platform. The web console does not pass `make lint` yet ([open failures](docs/standalone-build/engineering.md#open-failures-in-the-web-unit)). `make e2e` runs the mocked suite and the real-server suite against the go-trusted-platform server of the SDK's release, 0.2.99-alpha ([the server pin](docs/standalone-build/engineering.md#the-server-pin)). The integration suite is not wired in yet ([pending upstream releases](docs/standalone-build/engineering.md#pending-upstream-releases)).

## Features

[docs/SPEC.md](docs/SPEC.md) is the specification. The desktop GUI connects to a platform daemon, shows its status, and has views for device identity, BMC control, the container registry, EAB credentials and invitations.

The web console has pages for:

- **Keys:** list, generate, rotate, export and delete keys, and use one to encrypt, decrypt, sign and verify.
- **Certificates:** list, issue, renew, revoke and download certificates; certificate requests, the CRL, EAB credentials and the CA bundle.
- **Attestation:** manifests, quotes, event logs, collection, verification, callers and stored verdicts.
- **Devices and TPM:** devices, profiles, templates, lookup, BMC, IDevID, vTPMs and provisioning sessions; TPM status, keys, PCRs, quotes, the event log, NV storage, sealing, credentials, lockout and administration.
- **Users and tenants:** users, roles, groups, policies, permissions, applications, tokens and tenants; tenant members, invitations and quotas; the account's security settings.
- **Networking:** switches and bridges, ports, VLANs, overlays, IPAM, DNS, NTP, PXE, the proxy, zones, policies, flows, SDN, VPN and the gateway.
- **Compute:** virtual machines, containers, images, snapshots, migrations and the registry.
- **Storage:** object buckets, key-value entries, time series, vector collections and backups.
- **Platform operations:** health, services, metrics, logs, events and configuration.

## Install

There is no release to install yet, so build from source. You need Docker with BuildKit, `make` and `git`. The toolchain image holds the pinned Node, npm and the libraries the Playwright browsers need.

```sh
git clone https://github.com/automate-the-things/trusted-platform-console.git
cd trusted-platform-console
make docker-build-toolchain
```

## Quick start

Install, type-check, test and build both front ends, the desktop GUI and the web console, in the toolchain image:

```sh
IN_IMAGE_NETWORK=bridge scripts/in-toolchain-image.sh "$(make -s toolchain-image)" \
  make deps typecheck test build
```

`make lint` is left out because it fails on the web console for now ([open failures](docs/standalone-build/engineering.md#open-failures-in-the-web-unit)), and the first target that fails ends the command.

The script copies the checkout into a container and removes the container when the command ends, so the build output stays inside it. [Toolchain image](docs/standalone-build/engineering.md#toolchain-image) shows how to get the release files out.

## Configuration

Both variables are optional and are read by `make docker-build-toolchain`. They reach the image build as secrets and are not stored in the image.

| Variable | Purpose | Default | Required |
|---|---|---|---|
| `APT_PROXY` | Proxy for the Ubuntu package downloads | none: the public archive | no |
| `NPM_REGISTRY` | npm registry used during the image build | none: the public registry | no |

## Documentation

| Document | For |
|---|---|
| [docs/SPEC.md](docs/SPEC.md) | The specification |
| [docs/standalone-build/engineering.md](docs/standalone-build/engineering.md) | Contributors: build, checks, releases |
| [docs/desktop/user.md](docs/desktop/user.md) | Users of the desktop GUI |
| [docs/desktop/engineering.md](docs/desktop/engineering.md) | Contributors to the desktop front end |
| Web console: [identity and access](docs/iam/user.md), [keys](docs/kms/user.md), [platform operations](docs/platform-operations/user.md), [storage](docs/storage/user.md), [TPM](docs/tpm/user.md) | Users of the web console |
| Web console: [attestation](docs/attestation/engineering.md) and its [design](docs/attestation/architecture.md), [certificate authority](docs/ca/engineering.md), [compute](docs/compute/engineering.md), [devices](docs/devices/engineering.md), [identity and access](docs/iam/engineering.md), [keys](docs/kms/engineering.md), [networking](docs/networking/engineering.md), [platform operations](docs/platform-operations/engineering.md), [storage](docs/storage/engineering.md), [tenants](docs/tenants/engineering.md), [TPM](docs/tpm/engineering.md) | Contributors to the web console |

## Development

With the Node and npm versions of `scripts/tool-pins.sh` installed, run the targets directly:

```sh
make deps typecheck test build
```

In the toolchain image, give the script every target in one command, because installed packages do not survive to the next one. [Standalone build](docs/standalone-build/engineering.md) lists every target, the pins, the workflows and the release files.

## Provenance

Imported from go-trusted-platform at commit `e3db832c0173a6e9253e3f961a20678068c06a52`. The history of these files before the import is in that repository.

## License

GNU Affero General Public License, version 3 (AGPL-3.0). See [LICENSE](LICENSE).
