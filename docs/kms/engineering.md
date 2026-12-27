# Key management: engineering

> **Status: NORMATIVE** · Scope: the key management routes, SDK calls and limits in `web/src` · Last verified: 2026-12-27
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
| | none: the rotate control only shows a notice | `POST /api/v1/kms/keys/{name}/rotate` |
| | `deleteKey` | as above |
| `/kms/encrypt` | none | static "Coming Soon" card |

## Invariants

- The list treats a key as active only when its status is `ENABLED`, in any letter case. Every other status shows as disabled.
- The list offers rotate and export only on an active key. It offers delete on every key.
- The key page treats every status except `DISABLED` as active. It shows Rotate, Delete and the cryptographic operations only on an active key.
- Sign and verify are offered only for an asymmetric key.

## Known limits

- `/kms/[id]` does not call `rotateKey`. Its rotate control only shows a notice.
- `/kms/[id]` passes a rotation count of 0, a single version row and an empty usage history.
- Both pages replace a missing creation time, or the Go zero time, with the current time.
- An algorithm that the list does not know is labelled AES-256. The key page shows the algorithm as the server sends it.
- The list counts as symmetric only the AES, ChaCha20-Poly1305 and HMAC algorithms in its own table. The key page counts as symmetric any algorithm whose name contains `AES` or `HMAC`.
- Export downloads `key_export.json` only when the response carries wrapped key material. It shows no success message.
- Delete on `/kms/[id]` reports "Key disabled successfully" and reloads the key. It does not return to the list.
- The generate form always requests encrypt and decrypt usage, also for ECDSA keys. It does not send the metadata the user typed.

## Tests

Unit tests of the gates sit beside the pages. The browser test is `web/e2e/kms.spec.ts`. See [web/docs/testing.md](../../web/docs/testing.md).
