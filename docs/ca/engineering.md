# Certificate authority: engineering

> **Status: NORMATIVE** · Scope: the certificate authority routes, SDK calls and limits in `web/src` · Last verified: 2026-12-27
> Conflicts with this document are defects. Fix them here first.

Pages are under `web/src/app/(dashboard)/ca/`, components under `web/src/components/features/ca/`. Gating, dynamic routes and sign-in are common to all features: see [web/README.md](../../web/README.md).

## Routes and calls

| Route | SDK call | Gate |
|---|---|---|
| `/ca/certificates` | `listCertificates` | `GET /api/v1/ca/certificates` |
| | `issueCertificate` | `POST /api/v1/ca/certificates` |
| | `renewCertificate` | `POST /api/v1/ca/certificates/{serial}/renew` |
| | `revokeCertificate` | `DELETE /api/v1/ca/certificates/{serial}` |
| | `downloadCertificatePEM` | none |
| `/ca/certificates/[id]` | `getCertificate` | `GET /api/v1/ca/certificates/{serial}` |
| | `revokeCertificate` | `DELETE /api/v1/ca/certificates/{serial}` |
| `/ca/bundle` | `getBundle` | `GET /api/v1/ca/bundle` |
| `/ca/crl` | `getCRL` | `GET /api/v1/ca/crl` |
| `/ca/eab` | see below | see below |
| `/ca/requests` | none | always shows the not-enabled notice |

The `[id]` segment is the certificate serial.

`/ca/eab` uses the hooks `useEAB` and `useEABList`:

| Hook function | Gate |
|---|---|
| `useEABList` | `GET /api/v1/eab/credentials` |
| `create` | `POST /api/v1/eab/credentials` |
| `get` | `GET /api/v1/eab/credentials/{id:[0-9]+}` |
| `getByKeyId` | `GET /api/v1/eab/credentials/key/{key}` |
| `deleteCredential` | `DELETE /api/v1/eab/credentials/{id:[0-9]+}` |
| `revoke` | `POST /api/v1/eab/credentials/{id:[0-9]+}/revoke` |
| `markUsed` | `POST /api/v1/eab/credentials/{id:[0-9]+}/used` |
| `getQRCode` | `GET /api/v1/eab/credentials/{id:[0-9]+}/qrcode` |
| `getEnrollmentURL` | `GET /api/v1/eab/credentials/{id:[0-9]+}/url` |
| `validate` | `POST /api/v1/eab/credentials/validate` |
| `cleanupExpired` | `POST /api/v1/eab/credentials/cleanup` |

## Invariants

- The HMAC key of an EAB credential is shown once, on creation.
- The detail page accepts only these reasons before it sends a revocation: `UNSPECIFIED`, `KEY_COMPROMISE`, `CA_COMPROMISE`, `AFFILIATION_CHANGED`, `SUPERSEDED`, `CESSATION_OF_OPERATION`, `CERTIFICATE_HOLD`, `REMOVE_FROM_CRL`, `PRIVILEGE_WITHDRAWN`, `AA_COMPROMISE`.
- The PEM and DER files of the revocation list are built in the browser from the one `getCRL` answer.

## Known limits

- The list infers the certificate type: a certificate whose subject common name equals its issuer is root, a certificate with the server's CA flag or the issuer of another listed certificate is intermediate, anything else is leaf.
- The issue form's root and intermediate types send the same request, with `is_ca` true.
- The detail page labels every CA certificate "intermediate" and always passes an empty public key, extension list and chain, so the chain card never shows.
- The issue form splits the subject on commas, so a value that contains a comma is cut.
- The list page asks for a revocation reason but always sends `UNSPECIFIED`.
- The list page uses the browser's own prompt, confirm and alert boxes. The detail page uses the browser's prompt for the reason, and `/ca/eab` uses the browser's confirm before each revoke, mark used, delete and clean-up.
- `web/src/components/features/ca/csr-viewer.tsx` is used by no page.

## Tests

Unit tests sit beside the pages. Browser tests are `web/e2e/ca.spec.ts`, `web/e2e/real-server/ca-port.spec.ts` and `web/e2e/real-server/eab.spec.ts`. See [web/docs/testing.md](../../web/docs/testing.md).
