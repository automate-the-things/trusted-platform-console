# Devices: engineering

> **Status: NORMATIVE** · Scope: the device, provisioning, vTPM bundle, device identity and BMC routes, SDK calls and limits in `web/src` · Last verified: 2026-12-23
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
| | `deleteBundle` | none on this page; gated in the list |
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

## Invariants

- A BMC change is sent once. The console does not retry it.
- New BMC users are created on channel 1.
- A revoked device has no enable or disable transition.
- `updateTemplate` sends the template's configuration and match rules back unchanged. `updateProfile` sends the whole profile, with only the name and model changed.
- The attestation card forgets a challenge after every verify, whatever the result.
- The session list refreshes every 10 seconds.

## Known limits

- `/devices` reads one page of 100 devices and filters it in the browser. `/devices/vtpm` reads 100 bundles.
- Three places navigate to `/devices/profiles/<id>`: the profile list, the create-profile page and the session page. No such route exists.
- `/devices/idevid` filters the rows it read in the browser: `GET /idevid` takes no filter, and a filter change reads nothing again.
- `/devices/idevid/[id]` ignores the ID and reads the node's own identity. Its **Verify Chain** button calls no SDK method.
- `createBundle` receives only the VM name, as `hostname`. The other form fields are not sent.
- The bundle list sets every state to `active`, so **Resume** never appears.
- Suspend, reset, seal and unseal on the bundle pages call no SDK method. Migrate only opens the bundle's page.
- The attestation history and certificates tabs of `/devices/[id]` are always empty.

## Tests

Unit tests sit beside the pages, components and hooks. Browser tests are `web/e2e/devices.spec.ts` and, in `web/e2e/real-server/`:

- `devices.spec.ts`, `devices-port.spec.ts` and `device-*.spec.ts`;
- `provisioning-sessions.spec.ts`;
- `idevid-iak.spec.ts` and `idevid-identity.spec.ts`;
- `vtpm-bundle-detail.spec.ts`, `vtpm-bundle-import.spec.ts` and `vtpm-templates.spec.ts`;
- `bmc.spec.ts`.

See [web/docs/testing.md](../../web/docs/testing.md).
