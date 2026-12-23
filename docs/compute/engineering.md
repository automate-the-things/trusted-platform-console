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

The snapshots page reads the snapshots of each VM separately. When the server refuses one of these reads, that VM is shown without snapshots and there is no error.

## Known limits

- `VMForm` collects a description and an operating system type that `createVM` is not given. It has no network field, so `networks` is always empty. The disk path is fixed to `/data/<name>.qcow2`, and storage is rounded up to whole GB.
- `ContainerForm` splits the command at spaces.
- Snapshots always include memory and disk.
- A prepared receiver exists only in the page's state.
- `/compute/snapshots/[snapshotId]` needs the `vm` query parameter.
- `/compute/images` cannot upload and does not use the SDK.

## Tests

Unit tests sit beside the pages and components. Browser tests are in `web/e2e/`. See [web/docs/testing.md](../../web/docs/testing.md).
