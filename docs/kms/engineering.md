# Key management: engineering

> **Status: NORMATIVE** · Scope: the key management routes, SDK calls and limits in `web/src` · Last verified: 2026-12-23
> Conflicts with this document are defects. Fix them here first.

Pages are under `web/src/app/(dashboard)/kms/`, components under `web/src/components/features/kms/`. Gating, dynamic routes and sign-in are common to all features: see [web/README.md](../../web/README.md).

## Routes and calls

| Route | SDK call | Gate |
|---|---|---|
| `/kms` | `listKeys` | `GET /api/v1/kms/keys` |
| | `generateKey` | `POST /api/v1/kms/keys` |
| | `rotateKey` with `retainOldVersion: true` | `POST /api/v1/kms/keys/{name}/rotate` |
| | `exportKey` | `POST /api/v1/kms/keys/{name}/export` |
| | `deleteKey` | `DELETE /api/v1/kms/keys/{name}` |
| `/kms/[id]` | `getKey` | `GET /api/v1/kms/keys/{name}` |
| | `encrypt`, `decrypt`, `sign`, `verify` | `POST /api/v1/kms/encrypt/{name}`, and the same for `decrypt`, `sign`, `verify` |
| | `deleteKey` | as above |
| `/kms/encrypt` | none | static "Coming Soon" card |

## Invariants

- Rotate, export and the cryptographic operations are offered only on an active key. The key page treats every status except `DISABLED` as active.
- Sign and verify are offered only for an asymmetric key.

## Known limits

- `/kms/[id]` does not call `rotateKey`. Its rotate control only shows a notice.
- `/kms/[id]` passes a rotation count of 0, a single version row and an empty usage history.
- Both pages replace a missing creation time with the current time.
- An algorithm that the list does not know is labelled AES-256.
- The generate form always requests encrypt and decrypt usage, also for ECDSA keys. It does not send the metadata the user typed.

## Tests

Unit tests of the gates sit beside the pages. The browser test is `web/e2e/kms.spec.ts`. See [web/docs/testing.md](../../web/docs/testing.md).
