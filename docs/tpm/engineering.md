# TPM: engineering

> **Status: NORMATIVE** · Scope: the TPM and vTPM runtime routes, SDK calls and limits in `web/src` · Last verified: 2026-12-27
> Conflicts with this document are defects. Fix them here first.

Pages are under `web/src/app/(dashboard)/tpm/`. SDK access is through hooks such as `useTPM()`, `useTPMOps()` (`web/src/hooks/use-tpm-ops.ts`) and the hook in `web/src/hooks/use-vtpm-runtime.ts`. Gating, dynamic routes and sign-in are common to all features: see [web/README.md](../../web/README.md).

## Routes and calls

Gates are relative to `/api/v1`.

| Route | SDK call | Gate |
|---|---|---|
| `/tpm/status` | `getInfo` | `GET /tpm/info` |
| | `getEK`, `getSRK`, `getIAKInfo`, `getIDevIDInfo` | `GET /tpm/ek`, `/tpm/srk`, `/idevid/iak`, `/idevid/info` |
| `/tpm/keys` | the same four key reads, with a second `getSRK` for the platform storage root key, and the certificate reads | the same four, and `GET /tpm/ek/certificate`, `/idevid/iak/certificate`, `/idevid/certificate` |
| `/tpm/pcrs` | `getPCRs` | none |
| | `extendPCR` | `POST /tpm/pcrs/extend` |
| `/tpm/eventlog` | `getEventLog` | `GET /tpm/eventlog` |
| `/tpm/quote` | `quote`, `verifyQuote` | `POST /tpm/quote`, `POST /tpm/quote/verify` |
| `/tpm/lockout` | `getInfo` | `GET /tpm/info` |
| `/tpm/nvram` | `getInfo` | `GET /tpm/info` |
| | `defineNVRAM` | `POST /tpm/nvram` |
| | `readNVRAM`, `writeNVRAM`, `undefineNVRAM` | `GET`, `PUT`, `DELETE /tpm/nvram/{index}` |
| `/tpm/seal` | `seal`, `unseal` | `POST /tpm/seal`, `POST /tpm/unseal` |
| `/tpm/credential` | `getAK`, `makeCredential`, `activateCredential`, `getRandom`, `certify` | `GET /tpm/ak`, `POST /tpm/make-credential`, `/tpm/activate-credential`, `/tpm/random`, `/tpm/certify` |
| `/tpm/admin` | `getCapabilities`, `getPlatformAttributes` | `GET /tpm/capabilities`, `GET /tpm/platform` |
| | `provision`, `clear` | `POST /tpm/provision`, `POST /tpm/clear` |
| | `createEK`, `deleteEK`, `importEKCertificate` | `POST`, `DELETE /tpm/ek`, `POST /tpm/ek/certificate` |
| | `createSRK`, `deleteSRK` | `POST`, `DELETE /tpm/srk` |
| | `getAK`, `createAK` | `GET`, `POST /tpm/ak` |
| `/tpm/vtpm/[id]` | `getBundleState`, `readBundlePCR` | `GET /vtpm/bundles/{id}/state`, `/pcrs` |
| | `startBundle`, `stopBundle`, `quoteBundle`, `sealBundle`, `unsealBundle`, `extendBundlePCR` | `POST /vtpm/bundles/{id}/start`, `/stop`, `/quote`, `/seal`, `/unseal`, `/pcrs/extend` |

## Handles

The console fixes two handles. All others come from the server or the user.

| Key | Handle | Used by |
|---|---|---|
| Platform storage root key | `0x81000002` | The second `getSRK` on `/tpm/keys` |
| Attestation key (IAK) | `0x81010002` | `quote` on `/tpm/quote` |

## Invariants

- `checkQuoteBinding` refuses a quote on `/tpm/quote` whose qualifying data is not SHA-256 of the nonce followed by the channel binding.
- `unseal` takes the common name and the PCR indices. It takes no sealed blob.
- Reads on `/tpm/admin` go through `useLatestRead`, so an answer that arrives after a newer read is dropped.
- A change of bundle resets the vTPM panel.
- These actions ask for confirmation: extend a PCR, clear, create or delete the EK or SRK, import the EK certificate, undefine an NV index, activate a credential and stop a vTPM.
- These do not: provision, create the AK, and define or write an NV index.

## Error semantics

- `/tpm/quote` reads the `error` of each response and shows its message. How the SDK reports a refusal is in [web/README.md](../../web/README.md).
- `/tpm/nvram` checks `success` and `error` of each read, define, write and undefine. A refusal shows the server's message, and the dialog stays open with its input.
- `/tpm/nvram` and `/tpm/seal` encode text as UTF-8. `web/src/lib/base64-text.ts` decodes strictly: bytes that are not UTF-8 are shown as hex, never replaced. For an NV index it leaves out trailing `0xFF` bytes, then trailing `0x00` bytes.
- `/tpm/status` shows a key as absent only for a `404` or an answer without the key. The status decides, or the code `NOT_FOUND` when there is no status. A key read that fails for another reason, or that the server does not offer, shows as unknown. The same holds for provisioning, and for a failure limit the server did not send.
- `/tpm/pcrs` shows values only for the chosen bank. While that bank loads or when its read fails, it shows no values of another bank.
- `/tpm/pcrs`, `/tpm/keys`, `/tpm/quote` and `/tpm/nvram` report a copy only after the browser accepted it, and show a message when it refused.
- `/tpm/keys` leaves out a key that is not offered or that cannot be read. It shows its "not enabled" notice only when none of the four key reads is offered.

## PCR descriptions

`web/src/lib/pcr-descriptions.ts` holds the one description of each PCR from 0 to 23. The PCR, event log, quote and seal pages read it.

## Known limits

- `/tpm/nvram` writes only the bytes of the text, from the start of the index. What the server leaves in the rest of the index is not verified: after a shorter text replaces a longer one, bytes of the longer one can remain.
- The unseal form has no PCR list. It uses the selection from the **Seal Data** tab.
- `/tpm/eventlog` does not parse the log. It shows every entry when the server sends parsed ones.
- The page offers no delete for the AK, and `/tpm/lockout` offers no reset.
- The sidebar opens `/tpm/vtpm/__placeholder__`, which renders with an empty bundle ID.

## Tests

Unit tests sit beside the pages. Browser tests:

- `web/e2e/tpm-ops.spec.ts`, `web/e2e/tpm-attestation.spec.ts` and `web/e2e/vtpm-runtime.spec.ts`
- against a real server, in `web/e2e/real-server/`: `tpm-ops.spec.ts`, `tpm-admin.spec.ts` and `vtpm-runtime.spec.ts`

See [web/docs/testing.md](../../web/docs/testing.md).
