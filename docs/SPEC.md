# trusted-platform-console: project specification

> **Status: NORMATIVE** · Scope: trusted-platform-console · Last verified: 2026-12-23
> Conflicts with this document are defects. Fix them here first.

## Purpose

trusted-platform-console holds the graphical user interfaces of [go-trusted-platform](https://github.com/automate-the-things/go-trusted-platform): the web console and the front end of the desktop app.
It is a presentation layer. The platform does the work, and the console shows its state and sends the operator's requests.
Platform administrators, tenant owners and device operators use it. go-trusted-platform supplies the APIs and the desktop shell.

## Boundaries

- Owns the web console in `web/`, with its unit tests and end-to-end suites.
- Owns the desktop front end in `cmd/platformctl/frontend/`. The desktop shell and its Go bindings belong to go-trusted-platform.
- Never implements a platform capability. A missing server or SDK call is added in go-trusted-platform first.
- Never depends on a source checkout of go-trusted-platform, only on its published SDK packages and server releases.
- Never implements cryptography, and never stores a private key or other secret in the browser. Browser-native ceremonies such as WebAuthn use the browser's own functions.
- Never decides an attestation result. It shows the verdict that the platform stored.

## Features

| Feature | Status | Requirements | Detail |
|---|---|---|---|
| standalone-build | in progress | The repository builds, lints, type-checks, tests and releases on its own, in the pinned web toolchain image, with a green CI Gate. No unit that runs depends on a path outside the repository. The web unit builds, tests and releases against one exact release of the platform's JavaScript SDK ([#1](../../../issues/1)). Existing code that has no unit test gets one ([#16](../../../issues/16)). The end-to-end specs run against a released platform server, seed their state through the SDK and assert on what the server returns; none of them imports a mock of the API ([#21](../../../issues/21), [#22](../../../issues/22)). | [docs/standalone-build/](standalone-build/) |
| desktop | in progress | The front end connects to a platform daemon and shows its status. It offers views for device identity, BMC control, the container registry, EAB credentials and invitation details. An area that has no view says so. The front end builds, tests and releases from this repository ([#1](../../../issues/1)). | [docs/desktop/](desktop/) |
| attestation | in progress | The console lists manifests, quotes, event logs, device reports, verdicts and callers, and starts a collection. The verify page shows only a verdict that the platform stored, never one worked out in the browser. An unknown PCR baseline source shows its raw name, never a wrong label ([#7](../../../issues/7)). | [docs/attestation/](attestation/) |
| ca | in progress | An operator lists, issues, renews, revokes and downloads certificates, and reads the CA bundle and the revocation list. An operator manages EAB credentials. The console gains a CA overview, a CSR signing page and a certificate verify page ([#8](../../../issues/8), wiring [#15](../../../issues/15)). The verify page shows the server's verdict on a submitted certificate, or an error and no verdict when the request fails. A refused CSR shows the server's reason. | [docs/ca/](ca/) |
| devices | in progress | An operator manages devices, profiles and templates, finds a device by serial number or MAC address, and follows a provisioning session. The console covers IDevID, IAK, vTPM bundle and BMC operations. A failed request shows an error, not an empty list ([#14](../../../issues/14)). The IDevID list shows the node's certificate when one is installed ([#25](../../../issues/25)). The IDevID detail page shows the key and certificate data that the server returns, with or without an installed certificate ([#24](../../../issues/24)). | [docs/devices/](devices/) |
| tpm | in progress | An operator reads TPM status, keys, PCRs, the event log and lockout state, and verifies a quote. An operator seals and unseals data and manages NV RAM. The lockout, seal and NV RAM pages report errors clearly. Text in any language that is sealed, or written to an NV index that can hold it, reads back unchanged ([#13](../../../issues/13)). | [docs/tpm/](tpm/) |
| kms | in progress | An operator lists, generates, rotates, exports and deletes keys. Rotation works from the key list, not yet from a key's page, and the separate encrypt page offers no working action yet. A key's page encrypts, decrypts, signs and verifies with that key. Text encrypted there decrypts to the same text, and a signature made there verifies for the same data. The pages release with the web unit ([#1](../../../issues/1)). | [docs/kms/](kms/) |
| iam | in progress | An administrator manages users, roles, groups, policies and apps, and checks permissions. A user signs in and manages their own security factors, WebAuthn included. An administrator edits a group's name and description, and the group's page then shows the saved values ([#11](../../../issues/11), wiring [#15](../../../issues/15)). A list that fails to load shows an error, not an empty list. A form that the server refuses shows the reason and keeps the typed text ([#14](../../../issues/14)). A bulk action acts only on the rows that the operator ticked, also after the list changes ([#28](../../../issues/28)). | [docs/iam/](iam/) |
| tenants | in progress | A tenant owner sees the tenant, its members, invitations and quotas. A platform administrator lists, creates and deletes tenants, opens a tenant's detail and edits it ([#9](../../../issues/9)). After an edit, the detail page shows the values that the server returns, and a refused edit shows the server's reason. A tenant owner has a lifecycle page ([#10](../../../issues/10)). The members page shows each member's role by its name, custom roles included ([#27](../../../issues/27)). Shared wiring is in [#15](../../../issues/15). | [docs/tenants/](tenants/) |
| networking | in progress | An operator manages SDN bridges, ports, flows, VLANs, zones and overlays, and DNS zones. The console also covers IPAM, the gateway, proxy, VPN, PXE, NTP and switches. A bridge has a detail page that shows the state of its ports ([#12](../../../issues/12), wiring [#15](../../../issues/15)). A bulk action acts only on the rows that the operator ticked, also after the list changes ([#28](../../../issues/28)). | [docs/networking/](networking/) |
| compute | in progress | An operator lists virtual machines and containers, controls them and opens their detail. The console covers snapshots, migrations, images and the container registry. A list that fails to load shows an error, not an empty list. A form sends every value that it asks for, or rejects it with a message ([#14](../../../issues/14)). | [docs/compute/](compute/) |
| platform-operations | in progress | The dashboard summarizes the platform. An operator reads health, services, metrics, events and logs, and reads and reloads the configuration. The events page shows entries made from the health answer, because it has no event source yet. A service that the server does not enable is shown as not enabled. The pages release with the web unit ([#1](../../../issues/1)). | [docs/platform-operations/](platform-operations/) |
| storage | in progress | An operator manages object storage buckets and objects, key-value entries and vector collections, and creates backups. Backup restore and delete, vector search, vector collection delete and time series stay disabled until the server offers them. A text value in any language reads back unchanged after an edit, and a value that is not text cannot be edited as text ([#26](../../../issues/26)). A bulk action acts only on the rows that the operator ticked, also after the list changes ([#28](../../../issues/28)). The pages release with the web unit ([#1](../../../issues/1)). | [docs/storage/](storage/) |
| docs-match-main | in progress | Every document states what main does today: each command, path, setting and security claim matches the source. A document that is wrong is corrected or removed ([#17](../../../issues/17)). | none |
| console-package | planned | The release job builds and tests the console once and publishes the bundle as a versioned OCI artifact on ghcr.io, in the one release form of the four consoles. The artifact carries its checksum and is readable without a credential. The release is signed by one release statement (handbook `software/conventions/sbom-and-licences.md` §1, `gui-projects.md` §5), which names the artifact, the archive and every other asset by digest and carries the build provenance. Its signature is the hybrid pair the cryptographic agility contract gives release statements (go-xkms `docs/crypto-agility/engineering.md`): a classical and an ML-DSA signature in one DSSE envelope, with the algorithms named inside what is signed. A consumer checks it with `xkmsctl release verify` and requires both signatures. cosign also signs the artifact, for registries and tools outside the stack; that signature is classical, is shown as classical, and is never enough alone. go-trusted-platform pins its version, digest and signer and embeds nothing else ([#54](../../../issues/54)). Acceptance: the release statement verifies against this console's release key, and is refused with one of its two signatures missing or under another key; the cosign signature verifies for the release workflow's identity and for no other; the archive in the artifact is byte for byte the asset of the GitHub release. | none |
| sbom | planned | Every release carries a signed CycloneDX JSON SBOM for each artifact, listing every resolved dependency with its version and licence. Every pull request checks the licences of all resolved dependencies against `docs/licence-allowlist`, and a licence that is not on it fails the check. | none |

## Interfaces

- Web console: a browser application, built from [web/](../web/).
- Desktop front end: static files for the desktop shell in go-trusted-platform, built from [cmd/platformctl/frontend/](../cmd/platformctl/frontend/).
- Release assets: one `<unit>-<version>.tar.gz` with its `.sha256` for each unit that is not skipped, from [release.yml](../.github/workflows/release.yml).
- Consumed: the platform's JavaScript SDK and server release. [docs/standalone-build/engineering.md](standalone-build/engineering.md#pending-upstream-releases) lists what is pending.
- The repository exposes no SDK, no command-line tool and no API of its own.

## Release criteria

No release-candidate milestone is open, so no milestone criteria are set.

- CI conforms to the common CI standard: lint, type check, unit tests, build and end-to-end tests all run in the pinned toolchain image.
- TLS conforms to the common TLS standard: every TLS connection is TLS 1.3, and no setting selects a version.
