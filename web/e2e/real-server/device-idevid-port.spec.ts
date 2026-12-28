import fs from 'node:fs';
import type { Page, Response } from '@playwright/test';
import { test, expect } from './fixtures';

/**
 * The Device IDevID cases of the mocked web/e2e/devices.spec.ts, against the
 * real-server harness (#2035, epic #1665).
 *
 * The page (web/src/app/(dashboard)/devices/idevid/page.tsx) reads
 * GET /api/v1/idevid, the daemon's own IDevID info
 * (pkg/webservice/v1/rest/idevid/handlers.go GetIDevIDInfo; 503 when the
 * service is not configured) in the envelope, `payload.keyInfo`, and renders
 * one row when that key has a certificate installed (an `idevids` list is
 * read as the rows). GET /api/v1/idevid/expiring
 * always answers `{count: 0}`. So every case here
 * reads the answer the page got and asserts what the page renders for it: the
 * error toast when the read fails, the rows the answer carries, the empty
 * state when it carries none. A case that needs a certificate row the server
 * does not serve is a `// gap:` line for the route audit.
 *
 * Nothing here changes the daemon's own IDevID (no generate, delete, CSR,
 * install or revoke): other specs share the daemon. The issue dialog is
 * driven up to the validation the form does itself; the devices it offers
 * are the tenant's devices the server lists, seeded through the SDK under
 * unique names and deleted in afterEach.
 */

const LIST_PATH = '/api/v1/idevid';
const EXPIRING_PATH = '/api/v1/idevid/expiring';

interface ListAnswer {
  ok: boolean;
  status: number;
  body: ListBody & { payload?: ListBody } | null;
}

interface ListBody {
  idevids?: unknown;
  keyInfo?: { hasCertificate?: boolean; certificateInfo?: CertInfo };
}

/** The fields of the IDevID certificate the list row shows. */
interface CertInfo {
  subjectCn?: string;
  serialNumber?: string;
  issuedAt?: string;
  expiresAt?: string;
}

/** The answer of the SDK's IDevID info read. */
interface InfoAnswer {
  success?: boolean;
  data?: { keyInfo?: { hasCertificate?: boolean; certificateInfo?: CertInfo } };
}

/** The row's device cell: the list shows the node's own IDevID. */
const ROW_DEVICE = 'This node';

function isGet(r: Response, pathname: string): boolean {
  return r.request().method() === 'GET' && new URL(r.url()).pathname === pathname;
}

async function jsonOf(r: Response): Promise<Record<string, unknown> | null> {
  return (await r.json().catch(() => null)) as Record<string, unknown> | null;
}

/**
 * The rows the page renders for the list answer: an `idevids` list, else one
 * row for the daemon's IDevID when it has a certificate, else none.
 */
function rowsOf(answer: ListAnswer): number {
  if (!answer.ok || !answer.body) return 0;
  const data = answer.body.payload ?? answer.body;
  if (Array.isArray(data.idevids)) return data.idevids.length;
  return data.keyInfo?.hasCertificate && data.keyInfo.certificateInfo ? 1 : 0;
}

/** The certificate of the one row, when the list answer has one. */
function certOf(answer: ListAnswer): CertInfo | undefined {
  if (rowsOf(answer) !== 1) return undefined;
  const data = answer.body?.payload ?? answer.body;
  return data?.keyInfo?.certificateInfo;
}

/** The status the page gives a certificate: from its expiry, none when that is not a date. */
function statusOf(cert: CertInfo): 'active' | 'expired' | undefined {
  const expiry = cert.expiresAt ? Date.parse(cert.expiresAt) : NaN;
  if (Number.isNaN(expiry)) return undefined;
  return expiry < Date.now() ? 'expired' : 'active';
}

/**
 * The certificate the server reports for its own IDevID, read through the
 * SDK. The pinned server starts with one installed, and no spec removes it.
 */
function serverCert(info: InfoAnswer): CertInfo {
  expect(info.success).toBe(true);
  const key = info.data?.keyInfo;
  expect(key?.hasCertificate, 'the server reports a certificate on its IDevID').toBe(true);
  const cert = key?.certificateInfo;
  expect(cert, 'the server reports the certificate it has').toBeTruthy();
  return cert ?? {};
}

/**
 * Asserts the rows the page shows once a filter is set. The page filters the
 * rows it read and does not read the list again.
 */
async function expectFilteredRows(page: Page, rows: number): Promise<void> {
  if (rows === 0) {
    await expect(page.getByRole('cell', { name: 'No IDevID certificate matches the filters' })).toBeVisible();
  } else {
    await expect(page.locator('tbody tr')).toHaveCount(rows);
    await expect(page.getByRole('cell', { name: ROW_DEVICE, exact: true })).toBeVisible();
  }
}

/** Records every list read the page sends from now on. */
function watchListReads(page: Page): string[] {
  const reads: string[] = [];
  page.on('request', (req) => {
    if (req.method() === 'GET' && new URL(req.url()).pathname === LIST_PATH) reads.push(req.url());
  });
  return reads;
}

/** Opens the menu of the node's row; resolves on the menu. */
async function openRowMenu(page: Page) {
  const row = page.locator('tbody tr').filter({ has: page.getByRole('cell', { name: ROW_DEVICE, exact: true }) });
  await row.getByRole('button', { name: `Actions for ${ROW_DEVICE}` }).click();
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('menuitem', { name: 'View Details' })).toBeVisible();
  return menu;
}

/** Asserts what the page renders for the list answer the server gave. */
async function expectListState(page: Page, answer: ListAnswer): Promise<void> {
  await expect(page.getByText('Loading certificates...')).toBeHidden();
  if (!answer.ok) {
    // The page throws on !response.ok and toasts its own message.
    await expect(page.getByText('Failed to fetch IDevID certificates').first()).toBeVisible();
  }
  const rows = rowsOf(answer);
  if (rows === 0) {
    await expect(page.getByRole('cell', { name: 'No IDevID certificates found' })).toBeVisible();
  } else {
    await expect(page.locator('tbody tr')).toHaveCount(rows);
  }
}

/** Opens the IDevID page, reads the two answers the page got, asserts the state it renders. */
async function openIDevID(page: Page): Promise<ListAnswer> {
  const listP = page.waitForResponse((r) => isGet(r, LIST_PATH));
  const expiringP = page.waitForResponse((r) => isGet(r, EXPIRING_PATH));
  await page.goto('/devices/idevid');
  const [list, expiring] = await Promise.all([listP, expiringP]);
  const answer: ListAnswer = { ok: list.ok(), status: list.status(), body: await jsonOf(list) };

  // The page reads `data.count` of the expiring answer and shows the banner when it is > 0.
  const expBody = await jsonOf(expiring);
  const count = expiring.ok() ? Number(expBody?.count ?? 0) : 0;
  const banner = page.getByText('Certificates Expiring Soon');
  if (count > 0) {
    await expect(banner).toBeVisible();
  } else {
    await expect(banner).toBeHidden();
  }

  await expectListState(page, answer);
  return answer;
}

/** The status (first) and expiration (second) filter selects of the filter bar. */
function filterSelect(page: Page, which: 'status' | 'expiration') {
  return page.getByRole('combobox').nth(which === 'status' ? 0 : 1);
}

/** Opens the issue dialog; resolves on the dialog. */
async function openIssueDialog(page: Page) {
  await page.getByRole('button', { name: 'Issue IDevID' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Issue IDevID Certificate' })).toBeVisible();
  return dialog;
}

/** Records every request the page sends that would change the daemon's IDevID. */
function watchIssueRequests(page: Page): string[] {
  const sent: string[] = [];
  page.on('request', (req) => {
    const p = new URL(req.url()).pathname;
    if (req.method() !== 'GET' && p.startsWith(LIST_PATH)) sent.push(`${req.method()} ${p}`);
  });
  return sent;
}

test.describe('Device IDevID, real server', () => {
  test.describe('IDevID Certificate List', () => {
    test('should display IDevID page with table structure', async ({ adminPage: page }) => {
      await openIDevID(page);
      await expect(page.getByRole('heading', { name: 'IDevID Certificates' })).toBeVisible();
      for (const h of ['Device', 'Subject', 'Serial Number', 'Status', 'Issued', 'Expires', 'Actions']) {
        await expect(page.getByRole('columnheader', { name: h, exact: true })).toBeVisible();
      }
    });

    test('should show empty state when no certificates', async ({ adminPage: page }) => {
      const answer = await openIDevID(page);
      // The server's list read is the daemon's IDevID info: it carries no `idevids` list.
      expect(Array.isArray(answer.body?.idevids)).toBe(false);
      expect(Array.isArray(answer.body?.payload?.idevids)).toBe(false);
      // So the list is empty unless the daemon's own IDevID has a certificate,
      // which is then its one row.
      expect(rowsOf(answer)).toBeLessThanOrEqual(1);
      if (rowsOf(answer) === 0) {
        await expect(page.getByRole('cell', { name: 'No IDevID certificates found' })).toBeVisible();
      } else {
        await expect(page.getByRole('cell', { name: 'This node', exact: true })).toBeVisible();
        await expect(page.getByRole('cell', { name: 'No IDevID certificates found' })).toHaveCount(0);
      }
    });

    test('should display Issue IDevID button', async ({ adminPage: page }) => {
      await openIDevID(page);
      await expect(page.getByRole('button', { name: 'Issue IDevID' })).toBeEnabled();
    });

    test('should display filter controls', async ({ adminPage: page }) => {
      await openIDevID(page);
      await expect(page.getByPlaceholder('Search certificates...')).toBeVisible();
      await expect(filterSelect(page, 'status')).toHaveText(/All statuses/);
      await expect(filterSelect(page, 'expiration')).toHaveText(/All certificates/);
      await expect(page.getByRole('button', { name: 'Clear filters' })).toHaveCount(0);
    });
  });

  test.describe('IDevID Filtering UI', () => {
    test('should allow typing in search field', async ({ adminPage: page }) => {
      const answer = await openIDevID(page);
      const reads = watchListReads(page);
      const search = 'e2e-idev-search';
      await page.getByPlaceholder('Search certificates...').fill(search);
      await expect(page.getByPlaceholder('Search certificates...')).toHaveValue(search);
      // The search looks in the row's device, subject and serial number.
      const cert = certOf(answer);
      const fields = cert ? [ROW_DEVICE, cert.subjectCn ?? '', cert.serialNumber ?? ''] : [];
      await expectFilteredRows(page, fields.some((f) => f.toLowerCase().includes(search)) ? 1 : 0);
      await expect(page.getByRole('button', { name: 'Clear filters' })).toBeVisible();
      expect(reads).toEqual([]);
    });

    test('should open status filter dropdown', async ({ adminPage: page }) => {
      await openIDevID(page);
      await filterSelect(page, 'status').click();
      for (const o of ['All statuses', 'Active', 'Revoked', 'Expired', 'Pending']) {
        await expect(page.getByRole('option', { name: o, exact: true })).toBeVisible();
      }
    });

    test('should open expiration filter dropdown', async ({ adminPage: page }) => {
      await openIDevID(page);
      await filterSelect(page, 'expiration').click();
      for (const o of ['All certificates', 'Expiring in 7 days', 'Expiring in 30 days', 'Expiring in 90 days']) {
        await expect(page.getByRole('option', { name: o, exact: true })).toBeVisible();
      }
    });

    test('should show clear filters button when filter is applied', async ({ adminPage: page }) => {
      const answer = await openIDevID(page);
      await expect(page.getByRole('button', { name: 'Clear filters' })).toHaveCount(0);
      const reads = watchListReads(page);
      await filterSelect(page, 'status').click();
      await page.getByRole('option', { name: 'Active', exact: true }).click();
      await expect(filterSelect(page, 'status')).toHaveText(/Active/);
      const cert = certOf(answer);
      await expectFilteredRows(page, cert && statusOf(cert) === 'active' ? 1 : 0);
      await page.getByRole('button', { name: 'Clear filters' }).click();
      await expect(page.getByRole('button', { name: 'Clear filters' })).toHaveCount(0);
      await expect(filterSelect(page, 'status')).toHaveText(/All statuses/);
      await expectListState(page, answer);
      expect(reads).toEqual([]);
    });
  });

  test.describe('Issue IDevID Certificate', () => {
    let seeded: string[] = [];

    test.afterEach(async ({ sdk }) => {
      for (const id of seeded) await sdk.device.deleteDevice(id).catch(() => undefined);
      seeded = [];
    });

    test('should open issue IDevID dialog', async ({ adminPage: page }) => {
      await openIDevID(page);
      const dialog = await openIssueDialog(page);
      await expect(dialog.getByText('Issue a new device identity certificate for a registered device')).toBeVisible();
    });

    test('should display issue form with all fields', async ({ adminPage: page }) => {
      await openIDevID(page);
      const dialog = await openIssueDialog(page);
      for (const l of ['Device', 'Certificate Subject', 'Validity Period (Days)', 'Key Algorithm', 'Key Size (bits)']) {
        await expect(dialog.getByText(l, { exact: true })).toBeVisible();
      }
      await expect(dialog.getByPlaceholder('CN=device-name,O=Organization')).toBeVisible();
      await expect(dialog.getByRole('spinbutton')).toHaveValue('365');
      await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeVisible();
      await expect(dialog.getByRole('button', { name: 'Issue Certificate' })).toBeVisible();
    });

    test('should validate device selection is required', async ({ adminPage: page }) => {
      await openIDevID(page);
      const sent = watchIssueRequests(page);
      const dialog = await openIssueDialog(page);
      await dialog.getByRole('button', { name: 'Issue Certificate' }).click();
      await expect(dialog.getByText('Device is required')).toBeVisible();
      // The form refuses before any request reaches the server.
      expect(sent).toEqual([]);
    });

    test('should validate subject is required', async ({ adminPage: page, sdk }) => {
      const serial = `e2e-idev-${Date.now()}-1`;
      const created = await sdk.device.createDevice({ device: { serial, model: serial } });
      expect(created.success).toBe(true);
      const id = String((created.data as { id?: string | number } | undefined)?.id ?? '');
      expect(id).not.toBe('');
      seeded.push(id);

      await openIDevID(page);
      const sent = watchIssueRequests(page);
      const dialog = await openIssueDialog(page);
      await dialog.getByRole('combobox').first().click();
      // The form offers the tenant's devices the server lists, by serial.
      await page.getByRole('option', { name: serial, exact: true }).click();
      const subject = dialog.getByPlaceholder('CN=device-name,O=Organization');
      await expect(subject).toHaveValue(`CN=${serial}`);
      await subject.fill('');
      await dialog.getByRole('button', { name: 'Issue Certificate' }).click();
      await expect(dialog.getByText('Subject is required')).toBeVisible();
      await expect(dialog.getByText('Device is required')).toHaveCount(0);
      expect(sent).toEqual([]);
    });

    test('should show RSA key algorithm as default', async ({ adminPage: page }) => {
      await openIDevID(page);
      const dialog = await openIssueDialog(page);
      await expect(dialog.getByRole('combobox').nth(1)).toHaveText(/RSA/);
      await expect(dialog.getByText('Key Size (bits)', { exact: true })).toBeVisible();
      await expect(dialog.getByRole('combobox').nth(2)).toHaveText(/2048 bits/);
    });

    test('should switch to ECC algorithm and show curve options', async ({ adminPage: page }) => {
      await openIDevID(page);
      const dialog = await openIssueDialog(page);
      await dialog.getByRole('combobox').nth(1).click();
      await page.getByRole('option', { name: 'ECC (Elliptic Curve)' }).click();
      await expect(dialog.getByText('Curve', { exact: true })).toBeVisible();
      await expect(dialog.getByText('Key Size (bits)', { exact: true })).toHaveCount(0);
      await dialog.getByRole('combobox').nth(2).click();
      for (const o of ['P-256 (NIST)', 'P-384 (NIST)', 'P-521 (NIST)']) {
        await expect(page.getByRole('option', { name: o })).toBeVisible();
      }
    });

    test('should close dialog on escape key', async ({ adminPage: page }) => {
      await openIDevID(page);
      await openIssueDialog(page);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    });

    // gap: should issue certificate successfully: the form's submit generates the daemon's own IDevID key (POST /api/v1/idevid/generate) and a CSR; the daemon is shared by every real-server spec, so the harness cannot issue without changing state other specs read, and the list shows only that one IDevID, not a per-device certificate
  });

  test.describe('IDevID Certificate Actions', () => {
    // These cases only read the node's own IDevID certificate: none confirms a
    // renew or a revoke, so the certificate other specs read stays installed.
    test('should open actions menu', async ({ adminPage: page, sdk }) => {
      const cert = serverCert(await sdk.idevid.getIDevIDInfo());
      await openIDevID(page);
      const menu = await openRowMenu(page);
      await expect(menu.getByText('Actions', { exact: true })).toBeVisible();
      await expect(menu.getByRole('menuitem', { name: 'Download Certificate' })).toBeVisible();
      // Renew and revoke are offered for an active certificate only.
      const active = statusOf(cert) === 'active' ? 1 : 0;
      await expect(menu.getByRole('menuitem', { name: 'Renew Certificate' })).toHaveCount(active);
      await expect(menu.getByRole('menuitem', { name: 'Revoke Certificate' })).toHaveCount(active);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('menu')).toHaveCount(0);
    });

    test('should navigate to certificate details', async ({ adminPage: page, sdk }) => {
      const cert = serverCert(await sdk.idevid.getIDevIDInfo());
      await openIDevID(page);
      const menu = await openRowMenu(page);
      await menu.getByRole('menuitem', { name: 'View Details' }).click();
      await expect(page).toHaveURL(/\/devices\/idevid\/idevid\/?$/);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(cert.subjectCn || 'IDevID');
      await expect(page.getByText('Certificate Information')).toBeVisible();
      const serial = page.locator('dt', { hasText: 'Serial Number' }).locator('xpath=..').locator('dd');
      await expect(serial).toHaveText(cert.serialNumber || '—');
    });

    test('should download certificate', async ({ adminPage: page, sdk }) => {
      const answer = await sdk.idevid.getIDevIDCertificate();
      expect(answer.success).toBe(true);
      const pem = answer.data?.certificate?.pem;
      expect(pem, 'the server answers the certificate PEM').toBeTruthy();
      await openIDevID(page);
      const menu = await openRowMenu(page);
      const download = page.waitForEvent('download');
      await menu.getByRole('menuitem', { name: 'Download Certificate' }).click();
      const file = await download;
      expect(file.suggestedFilename()).toBe(`${ROW_DEVICE}-idevid.pem`);
      expect(await fs.promises.readFile(await file.path(), 'utf8')).toBe(pem);
      await expect(page.getByText('Certificate downloaded successfully').first()).toBeVisible();
    });

    // gap: should renew certificate: needs an active certificate row; renew deletes and regenerates the daemon's own IDevID, which other specs share
    // gap: should revoke certificate with confirmation: needs an active certificate row; revoke deletes the daemon's own IDevID certificate, which other specs share

    test('should cancel revoke when dialog is dismissed', async ({ adminPage: page, sdk }) => {
      const before = serverCert(await sdk.idevid.getIDevIDInfo());
      expect(statusOf(before), 'the pinned certificate is active, so the row offers revoke').toBe('active');
      await openIDevID(page);
      const sent = watchIssueRequests(page);
      const asked: string[] = [];
      page.once('dialog', async (dialog) => {
        asked.push(`${dialog.type()}: ${dialog.message()}`);
        await dialog.dismiss();
      });
      const menu = await openRowMenu(page);
      await menu.getByRole('menuitem', { name: 'Revoke Certificate' }).click();
      await expect.poll(() => asked).toEqual([
        `confirm: Are you sure you want to revoke the certificate for ${ROW_DEVICE}? This action cannot be undone.`,
      ]);
      await expect(page.getByRole('cell', { name: ROW_DEVICE, exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: `Actions for ${ROW_DEVICE}` })).toBeEnabled();
      // Nothing was sent, and the server still has the same certificate.
      expect(sent).toEqual([]);
      const after = serverCert(await sdk.idevid.getIDevIDInfo());
      expect(after.serialNumber).toBe(before.serialNumber);
    });

    // gap: should not show renew/revoke for non-active certificates: needs a revoked or expired certificate row; the one row is the daemon's own IDevID, whose pinned certificate is active; only one past its expiry would make it non-active
  });

  test.describe('IDevID Error States', () => {
    test('should show empty state when no certificates exist', async ({ adminPage: page, sdk }) => {
      // The list is the daemon's own IDevID: empty unless it has a certificate installed.
      const has = await sdk.idevid.hasIDevID();
      const info = await sdk.idevid.getIDevIDInfo();
      expect(typeof has.success).toBe('boolean');
      expect(typeof info.success).toBe('boolean');
      const answer = await openIDevID(page);
      const key = info.success ? info.data?.keyInfo : undefined;
      if (answer.ok && info.success) {
        expect(rowsOf(answer)).toBe(key?.hasCertificate && key.certificateInfo ? 1 : 0);
      }
      await expect(page.locator('tbody tr')).toHaveCount(1);
      if (rowsOf(answer) === 0) {
        await expect(page.getByRole('cell', { name: 'No IDevID certificates found' })).toBeVisible();
      } else {
        await expect(page.getByRole('cell', { name: 'This node', exact: true })).toBeVisible();
      }
    });

    // gap: should handle revoke certificate error: needs a certificate row to revoke from, and an injected revoke failure the real server does not produce on demand
    // gap: should handle download certificate error: needs a certificate row to download from, and an injected download failure the real server does not produce on demand
  });

  test.describe('IDevID Access Control', () => {
    // gap: should allow tenant members to view IDevID page: the harness signs in only its admin (tenant owner); it cannot create a tenant-member session

    test('should redirect unauthenticated users to login', async ({ page }) => {
      await page.goto('/devices/idevid');
      await expect(page).toHaveURL(/\/auth\/webauthn/);
    });
  });

  test.describe('IDevID Table Display', () => {
    // One case for three mocked cases that read the same row:
    // should display certificate subject,
    // should display serial number in monospace font,
    // should display formatted dates.
    test('should display the subject, serial number and dates of the certificate', async ({ adminPage: page, sdk }) => {
      const cert = serverCert(await sdk.idevid.getIDevIDInfo());
      const answer = await openIDevID(page);
      expect(rowsOf(answer)).toBe(1);
      const cells = page.locator('tbody tr').getByRole('cell');
      await expect(cells.nth(0)).toHaveText(ROW_DEVICE);
      await expect(cells.nth(1)).toHaveText(cert.subjectCn ?? '');
      const serial = cells.nth(2).locator('code');
      await expect(serial).toHaveText(cert.serialNumber ?? '');
      await expect(serial).toHaveCSS('font-family', /monospace/);
      await expect(cells.nth(3)).toHaveText(statusOf(cert) === 'active' ? 'Active' : 'Expired');
      // The dates as the page formats them, in the browser's own time zone.
      expect(Number.isNaN(Date.parse(cert.issuedAt ?? ''))).toBe(false);
      expect(Number.isNaN(Date.parse(cert.expiresAt ?? ''))).toBe(false);
      const [issued, expires] = await page.evaluate(
        (dates) =>
          dates.map((d) => new Date(d).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })),
        [cert.issuedAt ?? '', cert.expiresAt ?? ''],
      );
      await expect(cells.nth(4)).toHaveText(issued);
      await expect(cells.nth(5)).toHaveText(expires);
    });

    // gap: should display multiple certificates: the daemon has one IDevID per host, so the page shows at most one row
  });
});
