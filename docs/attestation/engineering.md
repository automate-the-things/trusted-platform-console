# Attestation: engineering

> **Status: NORMATIVE** · Scope: the attestation routes, SDK calls and limits in `web/src` · Last verified: 2026-12-27
> Conflicts with this document are defects. Fix them here first.

Pages are under `web/src/app/(dashboard)/attestation/`, components under `web/src/components/features/attestation/`. Gating, dynamic routes and sign-in are common to all features: see [web/README.md](../../web/README.md). The design is in [architecture.md](architecture.md).

## Routes and calls

Gates are relative to `/api/v1`.

| Route | SDK call | Gate |
|---|---|---|
| `/attestation` | `listDeviceReports` | none |
| | `listManifests` | `GET /attestation/manifests` |
| | `buildManifest` | `POST /attestation/manifests/build` |
| `/attestation/[id]` | `getManifest` | `GET /attestation/manifests/{id}` |
| | `verifyManifest` | `POST /attestation/manifests/verify` |
| | `deleteManifest` | `DELETE /attestation/manifests/{id}` |
| `/attestation/manifests` | `listManifests`, `deleteManifest` | as above |
| `/attestation/quotes` | `listManifests` | as above |
| | `getQuote` | `POST /attestation/quote` |
| | `verifyQuote` | `POST /attestation/quote/verify` |
| `/attestation/verify` | `listManifests`, `verifyManifest` | as above |
| `/attestation/eventlogs` | `listManifests` | as above |
| `/attestation/collect` | `collectHostAttestation` | `POST /attestation/host` |
| | `collectVMAttestation` | `POST /attestation/vm/{id}` |
| | `collectContainerAttestation` | `POST /attestation/container/{id}` |
| `/attestation/callers` | `describeCallers` | `GET /attestation/callers` |
| `/attestation/verdicts` | `pollDeviceVerdicts` | `GET /attestation/verdicts` |

`ManifestVerifyButton` calls `getManifest` first when it is not given a manifest.

Three cards from the same component folder render on `/devices/[id]`:

| Card | Shown when | SDK call | Gate |
|---|---|---|---|
| Device report | always | `getDeviceReport`, `refreshDeviceReport` | none |
| Attestation certificate | the device has `tpm` or `attestCert` | `recordAttestCert` | `POST /devices/{id:[0-9]+}/attest-cert/record` |
| Verify attestation | the device has `tpm` | `issueAttestationChallenge`, `attestDevice` | `POST /devices/{id}/attest/challenge`, `POST /devices/{id}/attest` |

## Invariants

- Fleet counts come from device reports (`summarizeReports`, `fleetAttestationProblems`, `fleetReportsState`), never from manifests.
- `refreshDeviceReport` only queues a collection. An accepted request is not a new report.
- The challenge card drops its challenge after every attempt. A second attempt needs a new one.
- `pollDeviceVerdicts` is called with `waitMs: 0`: once when the page opens, then only when the user asks.
- A resynchronization polls without a cursor and warns that earlier verdicts may be missing.

## Error semantics

| Answer | Shown as |
|---|---|
| 404 on a device report | "Never collected" |
| 503 on a device report | "Reporting not configured" |
| Any other failure of a device report | "Unavailable" |
| 429 on the verdict poll, with a "missed verdicts" message | "Verdicts were missed", with **Resynchronize** |
| Any other failure of the verdict poll | "Could not read the device verdicts". After missed verdicts, **Resynchronize** stays |
| 503 on the report list | "Attestation reporting is not configured on this node: no device is being verified." The cards still render, and their counts are not a result |
| Any other failure of the report list | "Device verdicts unavailable". The cards still render, and their counts are not a result |

## Known limits

- `/attestation/eventlogs` turns manifest PCR values into rows. It reads no event log.
- The event log on `/attestation/[id]` is one entry built from the quote.
- Manifest status (archived after 30 days, else draft when unsigned, else active) and quote expiry (7 days) are computed in the browser.
- **Create Manifest** on `/attestation/manifests` and the row icons on `/attestation/quotes` and `/attestation/eventlogs` have no handler.
- `/attestation`, `/attestation/verdicts`, `/attestation/callers` and `/attestation/collect` have no sidebar entry. The last three are linked from `/attestation`.

## Tests

Unit tests sit beside the pages and components as `*.test.tsx`. Browser tests:

- `web/e2e/attestation-reports.spec.ts`, `web/e2e/tpm-attestation.spec.ts` and `web/e2e/attest-cert-record.spec.ts`
- against a real server, in `web/e2e/real-server/`: `attestation-*.spec.ts`, `device-attestation.spec.ts` and `attest-cert-record.spec.ts`

See [web/docs/testing.md](../../web/docs/testing.md).
