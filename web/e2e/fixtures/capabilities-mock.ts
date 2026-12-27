import fs from 'fs';
import path from 'path';
import type { BrowserContext, Page, Route } from '@playwright/test';

/**
 * Every route the server of the pinned release serves, one `METHOD /path`
 * per line of routes.golden (the copy src/test/fixtures/server-routes holds
 * and `make check-standalone` keeps equal to the release's).
 */
export const SERVED_OPS: readonly string[] = fs
  .readFileSync(path.join(__dirname, '..', '..', 'src', 'test', 'fixtures', 'server-routes', 'routes.golden'), 'utf8')
  .split('\n')
  .map((l) => l.trim())
  .filter((l) => l !== '');

function listing(route: Route, ops: readonly string[]): Promise<void> {
  return route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      capabilities: ops.map((op) => ({ op, kind: 'route', enabled: true })),
      total: ops.length,
      enabled: ops.length,
    }),
  });
}

/**
 * Answers GET /api/v1/capabilities, for every page of a signed-in context,
 * with what the released server offers: SERVED_OPS. The session fixtures
 * call it, since the server lists capabilities only to an authenticated
 * caller. A spec's mockCapabilities on the page takes precedence.
 */
export async function offerServedCapabilities(context: BrowserContext): Promise<void> {
  await context.route('**/api/v1/capabilities*', (route: Route) => listing(route, SERVED_OPS));
}

/**
 * Routes GET /api/v1/capabilities to a listing that offers exactly `ops`.
 *
 * The dashboard pages gate their reads and controls on the server's
 * capabilities and fail closed (#2033): a page that reads no capabilities
 * shows its "not enabled on this server" state. Each op is the
 * `routes.golden` form the page gates on, `METHOD /api/v1/path` with the mux
 * variable names. It overrides offerServedCapabilities for this page.
 */
export async function mockCapabilities(page: Page, ops: readonly string[]): Promise<void> {
  await page.route('**/api/v1/capabilities*', (route: Route) => listing(route, ops));
}

/** Every op the CA pages (certificates, bundle, CRL, EAB) gate on. */
export const CA_OPS = [
  'GET /api/v1/ca/certificates',
  'POST /api/v1/ca/certificates',
  'GET /api/v1/ca/certificates/{serial}',
  'DELETE /api/v1/ca/certificates/{serial}',
  'POST /api/v1/ca/certificates/{serial}/renew',
  'GET /api/v1/ca/bundle',
  'GET /api/v1/ca/crl',
  'GET /api/v1/eab/credentials',
  'POST /api/v1/eab/credentials',
  'GET /api/v1/eab/credentials/{id:[0-9]+}',
  'POST /api/v1/eab/credentials/{id:[0-9]+}/revoke',
  'DELETE /api/v1/eab/credentials/{id:[0-9]+}',
  'GET /api/v1/eab/credentials/key/{key}',
  'POST /api/v1/eab/credentials/validate',
  'GET /api/v1/eab/credentials/{id:[0-9]+}/qrcode',
  'GET /api/v1/eab/credentials/{id:[0-9]+}/url',
  'POST /api/v1/eab/credentials/{id:[0-9]+}/used',
  'POST /api/v1/eab/credentials/cleanup',
] as const;

/**
 * Every op the storage pages (KV, objects, vector, time series, backup) gate
 * on. The time-series query, aggregate and delete ops and the not-served
 * backup, object and vector writes are not served by the real daemon yet;
 * the mocked server offers them so the specs reach the controls they drive.
 */
export const STORAGE_OPS = [
  'GET /api/v1/quicbaas/kv',
  'POST /api/v1/quicbaas/kv',
  'DELETE /api/v1/quicbaas/kv/{key}',
  'GET /api/v1/quicbaas/storage/buckets',
  'POST /api/v1/quicbaas/storage/buckets',
  'DELETE /api/v1/quicbaas/storage/buckets/{name}',
  'GET /api/v1/quicbaas/storage/buckets/{name}/objects',
  'POST /api/v1/quicbaas/storage/buckets/{name}/objects',
  'DELETE /api/v1/quicbaas/storage/buckets/{name}/objects/{object:.*}',
  'GET /api/v1/quicbaas/vector/namespaces',
  'POST /api/v1/quicbaas/vector/namespaces',
  'DELETE /api/v1/quicbaas/vector/namespaces/{name}',
  'POST /api/v1/quicbaas/vector/search',
  'POST /api/v1/quicbaas/timeseries/query',
  'POST /api/v1/quicbaas/timeseries/aggregate',
  'POST /api/v1/quicbaas/timeseries/delete',
  'GET /api/v1/quicbaas/backups',
  'POST /api/v1/quicbaas/backups',
  'POST /api/v1/quicbaas/backups/{backup_id}/restore',
  'DELETE /api/v1/quicbaas/backups/{backup_id}',
] as const;
