# trusted-platform-console: roadmap

> **Status: REFERENCE** · Scope: the order of the features in [docs/SPEC.md](docs/SPEC.md) · Last verified: 2026-12-27

## Mission

Give administrators, tenant owners and device operators a graphical interface to the Trusted Platform.
Build, test and release the web console and the desktop front end from this repository alone.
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

- **console-package** — the bundle as a signed, versioned artifact that go-trusted-platform embeds — [#54](../../issues/54) — blocked: [#1](../../issues/1), and the shared release template (handbook [#363](https://github.com/automate-the-things/handbook/issues/363))
- **sbom** — signed SBOM for each release artifact, and a licence check on every pull request — no issue yet — open

## Future

No feature is listed.

## Dependencies

- Upstream, go-trusted-platform JavaScript SDK `trusted-platform-sdk`: pinned none; released as a tarball on go-trusted-platform's releases. The web unit adopts it in [#1](../../issues/1).
- Upstream, go-trusted-platform server release: pinned none; released as binaries on go-trusted-platform's releases. The end-to-end suites adopt it in [#1](../../issues/1).
- Downstream, go-trusted-platform: its desktop shell and its server need released front ends to use in place of their own copies.
- Standards watch: no draft standard is pinned here.
