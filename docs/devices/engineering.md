# Devices: engineering

> **Status: NORMATIVE** · Scope: the device, provisioning, vTPM bundle, device identity and BMC routes, SDK calls and limits in `web/src` · Last verified: 2026-12-27
> Conflicts with this document are defects. Fix them here first.

Pages are under `web/src/app/(dashboard)/devices/` and `web/src/app/(dashboard)/provisioning/`, components under `web/src/components/features/devices/`, `web/src/components/features/bmc/` and `web/src/components/features/attestation/`. Gating, dynamic routes and sign-in are common to all features: see [web/README.md](../../web/README.md).

## Routes and calls

Gates are relative to `/api/v1`.

### Devices and lookup

| Route | SDK call | Gate |
|---|---|---|
| `/devices` | `listDevices` | `GET /devices` |
| | `listDeviceReports`, `refreshDeviceReport` | none |
| | `createDevice` | `POST /devices` |
| | `countDevices` | `GET /devices/count` |
| | `findDeviceBySerial` | `GET /devices/serial/{serial}` |
| `/devices/[id]` | `getDevice`, `updateDevice`, `deleteDevice` | `GET`, `PUT`, `DELETE /devices/{id:[0-9]+}` |
| | `enableDevice`, `disableDevice` | `POST /devices/{id:[0-9]+}/enable`, `/disable` |
| | `activateDevice` | `POST /device/activate-json` |
| | `getDeviceReport`, `refreshDeviceReport` | none |
| | `recordAttestCert` | `POST /devices/{id:[0-9]+}/attest-cert/record` |
| | `issueAttestationChallenge` | `POST /devices/{id}/attest/challenge` |
| | `attestDevice` | `POST /devices/{id}/attest` |
| `/devices/lookup` | `countDevices`, `findDeviceBySerial` | as on `/devices` |
| | `countProfiles` | `GET /device/profiles/count` |
| | `findProfileBySerial` | `GET /device/profiles/serial/{serial}` |
| | `findProfileByMACAddress` | `GET /device/profiles/mac/{mac}` |
| | `findMatchingProfile` | `POST /device/profiles/match` |
| | `findConfigForDevice` | `GET /device/profiles/find-config` |

### Profiles, templates and provisioning

| Route | SDK call | Gate |
|---|---|---|
| `/devices/profiles` | `listProfiles`, `createProfile` | `GET`, `POST /device/profiles` |
| | `updateProfile`, `deleteProfile` | `PUT`, `DELETE /device/profiles/{id:[0-9]+}` |
| | `assignProfileToDevice`, `unassignProfileFromDevice` | `POST /device/profiles/{id:[0-9]+}/assign`, `/unassign` |
| `/devices/templates` | `useDeviceTemplates` | `GET`, `POST /device/templates` |
| `/devices/templates/[id]` and `/edit` | `getTemplate`, `updateTemplate`, `deleteTemplate` | `GET`, `PUT`, `DELETE /device/templates/{id:[0-9]+}` |
| `/devices/templates/[id]/create-profile` | `createProfileFromTemplate` | on the template page's button: `POST /device/templates/{id:[0-9]+}/create-profile` |
| | `fulfillProvisioningSession`, when opened for a session | `POST /provisioning/sessions/{sessionID}/fulfill` |
| `/provisioning/sessions` | `useProvisioningSessions` | `GET /provisioning/sessions` |
| `/provisioning/sessions/[sessionId]` | `getProvisioningSession` | `GET /provisioning/sessions/{sessionID}` |
| | `createProfileFromTemplate` or `createProfile`, then `fulfillProvisioningSession` | `POST /provisioning/sessions/{sessionID}/fulfill` |

### vTPM bundles

| Route | SDK call | Gate |
|---|---|---|
| `/devices/vtpm` | `listBundles`, `createBundle` | `GET`, `POST /vtpm/bundles` |
| | `importBundle` | `POST /vtpm/bundles/import`; the button is hidden, not disabled |
| `/devices/vtpm/[id]` | `getBundle` | `GET /vtpm/bundles/{id}` |
| | `validateBundle` | `POST /vtpm/bundles/{id}/validate` |
| | `getBundlePath`, `getTPMSocketPath`, `getNVRAMPath` | `GET /vtpm/bundles/{id}/path`, `/tpm-socket`, `/nvram` |
| | `deleteBundle` | `DELETE /vtpm/bundles/{id}`, on this page and in the list |
| `/devices/vtpm/templates` | `listTemplates`, `createTemplate` | `GET`, `POST /vtpm/templates` |
| | `getTemplate`, `deleteTemplate` | `GET`, `DELETE /vtpm/templates/{id}` |
| | `cloneTemplate` | `POST /vtpm/templates/{id}/clone` |

### Device identity

| Route | Call | Gate |
|---|---|---|
| `/devices/idevid` | `fetch` of `/api/v1/idevid` and `/api/v1/idevid/expiring`, outside the SDK | `GET /idevid` |
| `/devices/idevid/[id]` | `getIDevIDInfo` | `GET /idevid/info` |
| `/devices/idevid/iak` | `hasIAK` | `GET /idevid/iak/exists` |
| | `getIAKInfo`, `deleteIAK` | `GET`, `DELETE /idevid/iak` |
| | `generateIAK`, `createIAKCSR` | `POST /idevid/iak/generate`, `/csr` |
| | `installIAKCertificate`, `deleteIAKCertificate` | `POST`, `DELETE /idevid/iak/certificate` |
| `/devices/idevid/identity` | `hasIDevID`, `getDeviceAttributes`, `installIDevIDCertificate`, `flushTransientContexts`, `activateCredential`, `createLDevID` | `/idevid/exists`, `/attributes`, `/certificate`, `/flush`, `/activate-credential`, `/ldevid` |

### BMC

The gate of `/devices/bmc` is `GET /bmc/{profileID:[0-9]+}/system-info`. The calls are on `client.bmc`, by hook in `web/src/hooks/`:

| Hook file | SDK calls |
|---|---|
| `use-bmc-status.ts` | `getSystemInfo`, `getPowerStatus`, `getSensors`, `getProvisionStatus`, `provision`, `getWebCertificate`, `replaceWebCertificate`, `restoreFactoryCert`, `enrollBMC` |
| `use-bmc-power.ts` | `powerAction` |
| `use-bmc-boot-media.ts` | `getBootDevice`, `setBootDevice`, `getVirtualMediaStatus`, `mountISO`, `unmountISO` |
| `use-bmc-users.ts` | `listUsers`, `createUser`, `deleteUser`, `enableUser`, `disableUser`, `setUserPassword`, `setUserPrivilege` |

## Failed reads, Retry and refresh

A failed read is never shown as an empty answer. The SDK reports a refusal as a response with `success: false` and does not throw. A lost connection throws. The pages handle both the same way: they show the server's message with a **Retry** button, and they keep anything already read.

- `/devices`: a failed list shows the message with Retry and never says "No devices found". If a later read fails, the rows already read stay under the error. A successful empty answer says "No devices found".
- `/devices/[id]`: "Device not found" appears only for a not-found answer (`isNotFound` in `web/src/lib/not-found.ts`). Any other failure shows the message with Retry.
- The device table: a failed delete shows the server's message and keeps the row. **Refresh attestation** is gated on its operation and shows the reason when it is not offered.
- Find by serial shows a failed device count. On `/devices/lookup` the serial search works when either the device or the profile search is offered, and sends only the offered one.
- `/devices/profiles`: after a failed refresh, the last good rows stay, with the error and Retry above them.
- Create from template, without a session: an answer without a profile ID is an error. **Create Profile** is gated on the create operation.
- `/provisioning/sessions`: a failed refresh keeps the rows and any open Assign dialog, with the error above them. The dialog reads templates only when they are offered. It says why when they are not, and shows a failed read with Retry.
- `/devices/vtpm`: a failed list shows the message with Retry and never says "No vTPM instances found". If a later read fails, the rows already read stay under the error. The list reads 100 bundles a page by offset until a short page, the answer's total, or a page with no new bundles. A bundle without a creation date shows **Unknown**. The state filter offers only **Active**, the one state the list gives.
- The vTPM table: a failed delete shows the server's message and keeps the row. The row menu offers **View Details**, **Seal Data** (active bundles) and **Delete**; it has no Suspend, Resume or Migrate.
- `/devices/vtpm/[id]`: "vTPM not found" appears only for a not-found answer. Any other failure shows the message with Retry. A refused validation shows the server's message. **Delete** is gated on its operation and shows the reason when it is not offered. The page has no Reset.
- The IDevID form: a failed device list shows the message in the Device field. A refused key generation shows the server's message, no success, and sends no CSR request. The form sends the chosen key as a `DeviceKeyAlgorithm`: RSA 2048 and 3072 as `RSA_2048` and `RSA_3072`, ECC P-256 and P-384 as `ECDSA_P256` and `ECDSA_P384`. Changing the key type resets the size to that type's default (RSA 2048, ECC P-256), so no size from the other type is sent.
- `/devices/idevid/iak`: a refresh reads the key info only when the fresh presence answer says the IAK exists. When Delete or Refresh finds the key gone, the page asks for no key info and shows no error.
- `/provisioning/sessions/[sessionId]`: "Session Not Found" appears only for a not-found answer. Any other failure shows the message with Retry. The template picker behaves like the Assign dialog. The page re-reads the session every 10 seconds until the device is provisioned, and the timer stops when the page closes. The form takes the device's identifiers from the first read only, so a refresh does not replace what the operator typed. After a refused completion, a retry completes with the profile already created and does not create another. "Device Provisioned" stays even if a later read fails.
- The BMC cards: a call that throws is handled as a refusal (`settled` in `web/src/lib/settled.ts` turns it into a failed answer, or the handler catches it). The card shows the reason and its controls work again. The power card toasts the failed action and enables its buttons; the system card shows the failed read in place of its value and keeps the other; the sensors card shows the failed read and enables **Refresh**; the boot and media card toasts a failed first read or boot device change, as it already did for **Mount ISO** and **Unmount**.
- The BMC provision card reads the status only when the server offers `GET /bmc/{profileID:[0-9]+}/provision`; otherwise it shows the reason and sends nothing. "No provision" appears only for a not-found answer (`isNotFound`); any other failure says the status could not be read, with the reason. A failed or thrown **Provision** is toasted and enables the button again. Each status read and each Provision reply takes a new generation, so a status read that answers after the Provision reply is dropped and the card keeps showing the provision in progress.

Each handler behind a gated control also checks the capability, because a disabled menu item or button can still run its handler.

## Invariants

- A BMC change is sent once. The console does not retry it.
- New BMC users are created on channel 1.
- A revoked device has no enable or disable transition.
- `updateTemplate` sends the template's configuration and match rules back unchanged. `updateProfile` sends the whole profile, with only the name and model changed.
- The attestation card forgets a challenge after every verify, whatever the result.
- The session list and the session page refresh every 10 seconds. The session page stops once the device is provisioned.

## Known limits

- `/devices` reads 100 devices a page. **Previous page** and **Next page** reach the rest. Filters apply in the browser to the page on screen. `/devices/vtpm` reads every bundle, 100 a page.
- The SDK device has no type, so the type filter offers only physical devices.
- Three places navigate to `/devices/profiles/<id>`: the profile list, the create-profile page and the session page. No such route exists.
- `/devices/idevid/[id]` ignores the ID and reads the node's own identity. Its **Verify Chain** button calls no SDK method.
- `createBundle` receives only the VM name, as `hostname`. The other form fields are not sent.
- The bundle list sets every state to `active`, so the state filter offers only **Active**.
- Seal and unseal on the bundle pages call no SDK method.
- The IDevID form's device and validity fields are not sent: `GenerateIDevIDRequest.config` and `CreateIDevIDCSRRequest.template` have no field for them.
- `/devices/[id]` does not read attestation records or certificates. Its attestation history and certificates tabs say so; they do not claim there are none.

## Tests

Unit tests sit beside the pages, components and hooks. Browser tests are `web/e2e/devices.spec.ts` and, in `web/e2e/real-server/`:

- `devices.spec.ts`, `devices-port.spec.ts` and `device-*.spec.ts`;
- `provisioning-sessions.spec.ts`;
- `idevid-iak.spec.ts` and `idevid-identity.spec.ts`;
- `vtpm-bundle-detail.spec.ts`, `vtpm-bundle-import.spec.ts` and `vtpm-templates.spec.ts`;
- `bmc.spec.ts`.

See [web/docs/testing.md](../../web/docs/testing.md).
