# trusted-platform-console: roadmap

> **Status: REFERENCE** · Scope: the order of the features in [docs/SPEC.md](docs/SPEC.md) · Last verified: 2026-12-27

## Mission

Give administrators, tenant owners and device operators a graphical interface to the Trusted Platform.
Build, test and release the web console and its screens from this repository alone, and the desktop front end until it moves to go-trusted-platform.
Use only the platform's published SDK packages and server releases.

## Milestones

One milestone is open: "Dev complete". It holds the open row issues that this roadmap names.

## Complete

No feature is shipped.

## Now

- **standalone-build** — the web unit builds, tests and releases here — [#1](../../issues/1) — open
- **standalone-build** — unit tests for existing code that has none — [#16](../../issues/16) — open
- **standalone-build** — the end-to-end specs run against a released platform server — [#21](../../issues/21), [#22](../../issues/22) — blocked: [#1](../../issues/1)
- **docs-match-main** — the documents match the source — [#17](../../issues/17) — open
- **desktop** — the front end releases from this repository — [#1](../../issues/1) — open
- **attestation** — the verify page shows only stored verdicts; PCR baseline labels are guarded — [#7](../../issues/7) — blocked: needs an accepted plan
- **tpm** — clear errors and intact text on the lockout, seal and NV RAM pages — [#13](../../issues/13) — open
- **devices** — error-state and form fixes — [#14](../../issues/14) — open
- **devices** — the IDevID list and detail pages show the server's data — [#24](../../issues/24), [#25](../../issues/25) — blocked: [#1](../../issues/1)
- **iam** — edit a group's name and description; error-state and form fixes — [#11](../../issues/11), [#14](../../issues/14) — open
- **iam**, **networking**, **storage** — bulk actions act only on the ticked rows — [#28](../../issues/28) — blocked: [#1](../../issues/1)
- **compute** — error-state and form fixes — [#14](../../issues/14) — open

## Next

- **ca** — overview, CSR signing and certificate verify pages — [#8](../../issues/8), wiring [#15](../../issues/15) — blocked: needs an accepted plan; SDK v0.2.40-alpha has the CSR signing call, for code signing only
- **tenants** — tenant detail and edit for platform administrators; the tenant list is done — [#9](../../issues/9), wiring [#15](../../issues/15) — blocked: needs an accepted plan; detail and edit need the SDK calls `iam.getTenant` and `iam.updateTenant`, which cannot be checked here until [#1](../../issues/1) pins the SDK
- **tenants** — lifecycle page for the tenant owner — [#10](../../issues/10) — blocked: needs an accepted plan
- **tenants** — the members page shows custom roles — [#27](../../issues/27) — blocked: [#1](../../issues/1)
- **networking** — SDN bridge detail with port state — [#12](../../issues/12), wiring [#15](../../issues/15) — open
- **kms** — the key pages release with the web unit — [#1](../../issues/1) — open
- **platform-operations** — the dashboard and platform pages release with the web unit — [#1](../../issues/1) — open
- **storage** — the storage pages release with the web unit — [#1](../../issues/1) — open
- **storage** — key-value entries keep their value through an edit — [#26](../../issues/26) — blocked: [#1](../../issues/1)

## Later

- **sbom** — signed SBOM for each release artifact, and a licence check on every pull request — no issue yet — open
- **console-kit** — tables, dialogs, form fields and theme from the shared kit — [#58](../../issues/58) — blocked: a first release of the kit
- **sign-in** — sign-in through the shared packages, with no token in the browser's storage — [#61](../../issues/61) — blocked: go-qrdb [#3196](https://github.com/automate-the-things/go-qrdb/issues/3196), go-xkms [#4053](https://github.com/automate-the-things/go-xkms/issues/4053)
- **svelte-console** — the web console in Svelte 5: shell, sign-in and mounted screens first, then the platform's own pages group by group — [#62](../../issues/62) — blocked: [#1](../../issues/1), `console-kit`, `sign-in`
- **screen-composition** — the screens of the three lower consoles mounted — [#59](../../issues/59) — blocked: `svelte-console`, the lower consoles' screens packages, and go-trusted-platform [#4044](https://github.com/automate-the-things/go-trusted-platform/issues/4044)
- **screen-packages** — the platform's own screens as a package — [#60](../../issues/60) — blocked: `svelte-console`, `console-package`
- **screens-for-the-client-app** — the released screens in the desktop app of `platformctl` — [#57](../../issues/57) — blocked: `screen-packages`
- **desktop**, **browser-only** — the desktop front end moves to go-trusted-platform, and the console serves a browser only — [#56](../../issues/56) — blocked: `console-package`, go-trusted-platform [#4062](https://github.com/automate-the-things/go-trusted-platform/issues/4062)

## Future

No feature is listed.

## Dependencies

- Upstream, go-trusted-platform JavaScript SDK `trusted-platform-sdk`: pinned none; released as a tarball on go-trusted-platform's releases. The web unit adopts it in [#1](../../issues/1).
- Upstream, go-trusted-platform server release: pinned none; released as binaries on go-trusted-platform's releases. The end-to-end suites adopt it in [#1](../../issues/1).
- Upstream, the `console-kit` repository, the screens packages of qrdb-console, xkms-console and quicbaas-console, and the sign-in packages of go-qrdb and go-xkms: pinned none; each needs its first release.
- Downstream, go-trusted-platform: its server embeds the released web console in a build under the tag `webui`. Its desktop shell takes the released desktop front end until that front end has moved there, and the released screens after that.
- Standards watch: no draft standard is pinned here.
