# Storage: engineering

> **Status: NORMATIVE** · Scope: the storage routes, their calls and limits in `web/src` · Last verified: 2026-12-27
> Conflicts with this document are defects. Fix them here first.

Pages are under `web/src/app/(dashboard)/storage/`. Gating and sign-in are common to all features: see [web/README.md](../../web/README.md).

## Routes and calls

Services are fields of the SDK client, or the hooks `useQuicBaaSKV()` and `useQuicBaaSVector()`. Gates are relative to `/api/v1/quicbaas`.

| Route | Call | Gate |
|---|---|---|
| `/storage/objects` | `quicBaaSObjectStorageAdmin`: `listBuckets`, `createBucket`, `deleteBucket` | `GET`, `POST /storage/buckets`; `DELETE /storage/buckets/{name}` |
| | `quicBaaSObjectStorage`: `listObjects`, `putObject` | `GET`, `POST /storage/buckets/{name}/objects` |
| | `deleteObject`, `getObject` | `DELETE /storage/buckets/{name}/objects/{object:.*}` for delete |
| `/storage/kv` | `list`, `put`, `delete` | `GET`, `POST /kv`; `DELETE /kv/{key}` |
| `/storage/timeseries` | `quicBaaSTimeSeries`: `query`, `aggregate`, `deleteRange` | `POST /timeseries/query`, `/aggregate`, `/delete` |
| `/storage/vector` | `listNamespaces`, `createNamespace` | `GET`, `POST /vector/namespaces` |
| | `deleteNamespace`, `search` | `DELETE /vector/namespaces/{name}`, `POST /vector/search` |
| `/storage/backup` | `quicBaaSBackup`: `list`, `create` | `GET`, `POST /backups` |
| | `restore`, `delete` | `POST /backups/{backup_id}/restore`, `DELETE /backups/{backup_id}` |

## Invariants

- A list that the server does not offer is never read, and the page shows the reason in its place. `getObject` has no gate.
- Deleting asks for confirmation. `deleteNamespace` is called with `force: true`, so it also deletes a collection that has vectors.
- Object content travels as base64 in the request or response body.

## Known limits

- Comments in the pages say that the server has no route yet for backup restore and delete, for vector search and collection deletion, and for any time series call. These controls stay disabled until the capability list has the route. When neither `query` nor `aggregate` is offered, `/storage/timeseries` shows a not-enabled notice in place of the whole page.
- Limits per read: 100 objects, 100 key-value entries, 100 collections, 1000 data points. There is no paging beyond them. The query form always sets an aggregation, so it calls `aggregate` and never reaches `query` with its 1000-point limit.
- `/storage/kv` encodes a binary value as base64 a second time. Its edit form loads a placeholder for a binary entry.
- The time series table holds only the metrics queried in the open page.
- Totals on `/storage/objects` cover the loaded objects.
- The backup page has a notice in place of schedules.

## Tests

Unit tests sit beside the pages. Browser tests are in `web/e2e/storage.spec.ts`. See [web/docs/testing.md](../../web/docs/testing.md).
