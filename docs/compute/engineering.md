# Compute: engineering

> **Status: NORMATIVE** · Scope: the compute, image and registry routes, their calls and limits in `web/src` · Last verified: 2026-12-23
> Conflicts with this document are defects. Fix them here first.

Pages are under `web/src/app/(dashboard)/compute/`, components under `web/src/components/features/compute/`. Gating, dynamic routes and sign-in are common to all features: see [web/README.md](../../web/README.md).

## Routes and calls

Gates are relative to `/api/v1` unless they start with `/v2`.

| Route | Call | Gate |
|---|---|---|
| `/compute/vms` | `listVMs`, `createVM` | `GET`, `POST /compute/vms` |
| | `startVM`, `stopVM`, `rebootVM`, `deleteVM` | `POST /compute/vms/{id}/start`, `/stop`, `/reboot`; `DELETE /compute/vms/{id}` |
| `/compute/vms/[id]` | `getVM`, `listSnapshots`, `suspendVM`, `resumeVM` | `GET /compute/vms/{id}`, `GET /compute/vms/{id}/snapshots`; `POST /compute/vms/{id}/suspend`, `/resume` |
| | `getVMMetrics` | `GET /compute/vms/{id}/metrics` for the refresh button; the first read is not gated |
| | `attestVM`, `verifyVMAttestation` | `POST /compute/vms/{id}/attest`, `/attest/verify` |
| | `attachDisk` | `POST /compute/vms/{id}/disks` |
| | `resizeDisk`, `detachDisk` | `PATCH`, `DELETE /compute/vms/{id}/disks/{diskId}` |
| | `migrateVM` | `POST /compute/vms/{id}/migrate` |
| `/compute/containers` | `listContainers`, `createContainer` | `GET`, `POST /compute/containers` |
| | `startContainer`, `stopContainer`, `deleteContainer` | `POST /compute/containers/{id}/start`, `/stop`; `DELETE /compute/containers/{id}` |
| `/compute/containers/[id]` | `getContainer`, `getContainerMetrics` | `GET /compute/containers/{id}`, `/metrics` |
| | `execContainer`, `attestContainer` | `POST /compute/containers/{id}/exec`, `/attest` |
| `/compute/snapshots` | `listVMs`, `listSnapshots`, `createSnapshot` | `GET /compute/vms`; `GET`, `POST /compute/vms/{id}/snapshots` |
| | `restoreSnapshot`, `deleteSnapshot` | `POST /compute/vms/{id}/snapshots/{snapshotId}/restore`, `DELETE /compute/vms/{id}/snapshots/{snapshotId}` |
| `/compute/snapshots/[snapshotId]` | `getSnapshot` | `GET /compute/vms/{id}/snapshots/{snapshotId}` |
| `/compute/migrations` | `prepareMigration`, `finalizeMigration` | `POST /compute/migrations/prepare`, `/compute/migrations/{receiverId}/finalize` |
| `/compute/images` | raw requests to `/api/v1/compute/images` | `GET /compute/images`, `DELETE /compute/images/{repository:.+}` |
| `/compute/registry` | `listImages`, `inspectImage`, `getStatus` | `GET /compute/images`, `/compute/images/{repository:.+}`, `/compute/images/status` |
| | `listTags`, `deleteManifest` | `GET /v2/{name:.+}/tags/list`, `DELETE /v2/{name:.+}/manifests/{reference}` |

The registry calls are in `web/src/hooks/use-registry.ts`, the migration calls in `web/src/hooks/use-vm-migration.ts`.

## Invariants

- `useVMMigration` sends `migrateVM` with a two-hour timeout and without retry, so a slow migration is never started twice.
- The **Migrate** button is disabled for a VM that has a vTPM.
- The boot disk cannot be detached.
- A manifest can be deleted only when the registry reports that it is writable.

## Error semantics

A structured 503 means that the service is not configured on this node. The VM, container and snapshot pages show it as a state, not as a failure. The migrations, images and registry pages show it as an error.

The snapshots page reads the snapshots of each VM separately. When one of these reads is refused or throws, an "Error loading snapshots" alert names that VM and the snapshots of the other VMs stay listed.

## Questions, error states and form values

The SDK answers a refusal with `success: false` and `error`; a lost connection throws. Every page below treats both as a failed read or a failed action. A node without compute answers "not configured", which the pages show as information, not as an error.

Questions before an action that interrupts a workload, in the same dialog that Delete uses on that table or page:

- The VM list and the VM page ask before **Stop**, **Reboot** and **Delete** (list) and before **Stop**, **Reboot** and **Suspend** (page).
- The container list asks before **Stop** and **Delete**.
- The snapshots page asks before **Restore** and **Delete**. The restore question says what is replaced, from the snapshot's own `memorySnapshot` and `diskSnapshot` flags; a snapshot with neither flag gets a question that makes no claim about it.
- **Detach** on a VM disk asks with a second click (**Confirm detach**).

Error states:

- The VM and container lists show a refused or thrown read as an error in the list, not as an empty list.
- The VM page keeps the machine it last read when a later refresh fails, and says above it that the state shown may be old.
- The container page shows "Compute is not configured on this node" in each card when compute is not set up, so no card stays on "Loading…".
- The images page shows only the error after a failed first read, without the text that no images were pushed.
- The snapshots page names a VM whose snapshot read failed and keeps the others. When the VM list becomes empty, no old snapshot rows stay. With no VMs at all it says that there are no virtual machines.
- The snapshot page shows a failed read other than "not found" or "not configured" in an error card that stays, with **Retry**.
- A paused VM is shown as suspended. The VM and container tables read the server's creation time correctly and show "not reported" when it is missing, never an invalid date.

Form values:

- **Create VM** sends the description, the vCPUs, the memory in MB and the storage in whole GB as typed. It has no operating system control, because `createVM` has no field for it.
- **Create container** splits the command as a shell would: quotes and backslashes keep an argument whole, and an open quote is refused with a message. It sends whole CPUs: CPU shares below 1024 leave `maxCpus` out and the form says that no CPU limit is sent; zero shares are refused with a message.
- Number inputs whose bounds the form checks itself carry `step="any"` and no `min`/`max`, so the browser never blocks a press without a message.
- **Resize** on a VM disk with a size that is not a whole number of GB above zero, and **Attach** with a blank path or such a size, show a message and make no call.
- **Start migration** says that the migration to the host started while the call is open, and "Migration finished" after it returns. A refused or thrown call shows only "Migration failed".

## Known limits

- `VMForm` has no network field, so `networks` is always empty. The disk path is fixed to `/data/<name>.qcow2`.
- `ContainerForm` cannot send a fraction of a CPU: the server's field is a whole number.
- Snapshots always include memory and disk.
- A prepared receiver exists only in the page's state.
- `/compute/snapshots/[snapshotId]` needs the `vm` query parameter.
- `/compute/images` cannot upload and does not use the SDK.

## Tests

Unit tests sit beside the pages and components. Browser tests are in `web/e2e/`. See [web/docs/testing.md](../../web/docs/testing.md).
