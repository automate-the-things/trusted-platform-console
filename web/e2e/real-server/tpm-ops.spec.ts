import type { Locator, Page, Response } from '@playwright/test';
import type { PlatformClient } from 'trusted-platform-sdk';
import { expect, test } from './fixtures';
import { unwrapPayload } from './fixtures/wire';
import { OWNER_AUTH_ENV } from './global-setup';

/**
 * TPM operations against the real platformd on the TPM simulator (#2069,
 * epic #1665): GetEventLog, ExtendPCR,
 * MakeCredential, ActivateCredential and GetRandom, with GetAK filling the
 * AK name the credential flow needs; Quote with VerifyQuote (#2068) on
 * /tpm/quote, which quotes with the platform AK; and non-ASCII text sealed
 * and unsealed, and written to an NV index and read back.
 *
 * No page.route mocks: every assertion compares the page with what the
 * server answered the page itself, or with a read through the SDK. Each
 * control first asserts its capability gate against the server's own
 * listing; a control the server does not offer must be disabled with the
 * reason, and a click on it must send nothing.
 *
 * The spec extends PCR 16 (a debug PCR) only, never the platform PCR 23.
 * It defines one NV index, NV_INDEX, and tries to remove it; the pinned
 * server refuses the removal (see the NV round trip), and every run starts
 * on a freshly cleared simulator TPM.
 */

const PCR_INDEX = 16;
const NV_INDEX = 0x1500013;
const NV_SIZE = 64;
/** Text of one to four UTF-8 bytes a character, shorter than NV_SIZE. */
const TEXT = 'Grüße, 世界 🔐';

interface ServerCapability {
  enabled: boolean;
  reason?: string;
}

/** The server's own answer for op, or undefined when it does not list it. */
async function serverCapability(sdk: PlatformClient, op: string): Promise<ServerCapability | undefined> {
  const listing = await sdk.capabilities.list();
  expect(listing.success, `capabilities listing failed: ${JSON.stringify(listing.error)}`).toBeTruthy();
  return listing.data?.capabilities.find((c) => c.op === op);
}

/**
 * Asserts the gate of control against the server's listing and returns
 * whether the control is offered. An op the server does not list, or lists
 * disabled, must leave the control disabled with a reason.
 */
async function assertGate(sdk: PlatformClient, control: Locator, op: string): Promise<boolean> {
  const cap = await serverCapability(sdk, op);
  const enabled = cap?.enabled === true;
  await expect(control).toHaveAttribute('data-capability-enabled', enabled ? 'true' : 'false');
  if (!enabled) {
    await expect(control).toBeDisabled();
    if (cap?.reason) {
      await expect(control).toHaveAttribute('title', cap.reason);
    } else {
      await expect(control).toHaveAttribute('title', /.+/);
    }
  }
  return enabled;
}

/** Records every request the page sends under /api/v1/tpm/. */
function tpmRequests(page: Page): string[] {
  const sent: string[] = [];
  page.on('request', (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith('/api/v1/tpm/')) sent.push(`${r.method()} ${path}`);
  });
  return sent;
}

/** Waits for the page's own request of method to a path matching path. */
function apiResponse(page: Page, method: string, path: RegExp): Promise<Response> {
  return page.waitForResponse((r) => r.request().method() === method && path.test(new URL(r.url()).pathname));
}

/** A clicked control the server does not offer sends no request. */
async function assertWithheld(page: Page, control: Locator, sent: string[], route: string): Promise<void> {
  await control.click({ force: true });
  await page.waitForLoadState('networkidle');
  expect(sent).not.toContain(route);
}

/** The PCR value of index in the SHA256 bank, read through the SDK. */
async function pcrValue(sdk: PlatformClient, index: number): Promise<string | undefined> {
  const resp = await sdk.tpm.getPCRs({ indices: [index], bank: 'SHA256' });
  expect(resp.success, `getPCRs failed: ${JSON.stringify(resp.error)}`).toBeTruthy();
  return resp.data?.pcrValues.find((p) => p.index === index)?.value;
}

test.describe('TPM operations access', () => {
  test('redirects the credential page to login when not authenticated', async ({ page }) => {
    await page.goto('/tpm/credential');
    await expect(page).toHaveURL(/\/auth\/webauthn/);
  });
});

test.describe('TPM event log', () => {
  test("shows what the server's GET /tpm/eventlog answered", async ({ adminPage }) => {
    const answered = apiResponse(adminPage, 'GET', /^\/api\/v1\/tpm\/eventlog$/);
    await adminPage.goto('/tpm/eventlog');
    const resp = await answered;
    await expect(adminPage.getByRole('heading', { name: 'TPM Event Log' })).toBeVisible();

    if (resp.ok()) {
      const log = unwrapPayload<{ eventCount?: number; entries?: unknown[] }>(await resp.json());
      const total = log.eventCount || (log.entries ?? []).length;
      const card = adminPage.locator('div').filter({ has: adminPage.getByText('Total Events', { exact: true }) });
      await expect(card.getByText(String(total), { exact: true }).first()).toBeVisible();
    } else {
      await expect(adminPage.getByText('Error', { exact: true }).first()).toBeVisible();
    }
  });
});

test.describe('TPM PCR extend', () => {
  test(`extends PCR ${PCR_INDEX} through the confirm`, async ({ adminPage, sdk }) => {
    const sent = tpmRequests(adminPage);
    await adminPage.goto('/tpm/pcrs');
    await adminPage.getByLabel('PCR index').fill(String(PCR_INDEX));
    await adminPage.getByLabel('Data').fill('real-server e2e measurement');

    const extend = adminPage.getByRole('button', { name: 'Extend PCR', exact: true });
    if (!(await assertGate(sdk, extend, 'POST /api/v1/tpm/pcrs/extend'))) {
      await assertWithheld(adminPage, extend, sent, 'POST /api/v1/tpm/pcrs/extend');
      return;
    }

    const before = await pcrValue(sdk, PCR_INDEX);
    await extend.click();
    await expect(adminPage.getByText(`Extend PCR ${PCR_INDEX}?`)).toBeVisible();
    const answered = apiResponse(adminPage, 'POST', /^\/api\/v1\/tpm\/pcrs\/extend$/);
    await adminPage.getByRole('button', { name: 'Confirm' }).click();
    const resp = await answered;

    expect(resp.ok(), `extend answered ${resp.status()}`).toBeTruthy();
    expect(resp.request().postDataJSON()).toMatchObject({
      index: PCR_INDEX,
      hashAlg: 'sha256',
      data: btoa('real-server e2e measurement'),
    });
    const after = await pcrValue(sdk, PCR_INDEX);
    expect(after).toBeDefined();
    expect(after).not.toBe(before);
  });

  test('a cancelled extend sends nothing and leaves the PCR unchanged', async ({ adminPage, sdk }) => {
    const sent = tpmRequests(adminPage);
    await adminPage.goto('/tpm/pcrs');
    await adminPage.getByLabel('PCR index').fill(String(PCR_INDEX));
    await adminPage.getByLabel('Data', { exact: true }).fill('real-server e2e cancelled');

    const extend = adminPage.getByRole('button', { name: 'Extend PCR', exact: true });
    if (!(await assertGate(sdk, extend, 'POST /api/v1/tpm/pcrs/extend'))) {
      await assertWithheld(adminPage, extend, sent, 'POST /api/v1/tpm/pcrs/extend');
      return;
    }

    const before = await pcrValue(sdk, PCR_INDEX);
    await extend.click();
    const dialog = adminPage.getByRole('dialog');
    await expect(dialog.getByText(`Extend PCR ${PCR_INDEX}?`)).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
    await adminPage.waitForLoadState('networkidle');

    expect(sent).not.toContain('POST /api/v1/tpm/pcrs/extend');
    expect(await pcrValue(sdk, PCR_INDEX)).toBe(before);
  });

  test('links the credential page from the TPM nav', async ({ adminPage }) => {
    await adminPage.goto('/tpm/pcrs');
    const link = adminPage.getByRole('link', { name: 'Credential / Random' });
    await expect(link).toHaveAttribute('href', /^\/tpm\/credential\/?$/);
  });
});

test.describe('TPM credential and random', () => {
  test('makes and activates a credential to the platform AK', async ({ adminPage, sdk }) => {
    const sent = tpmRequests(adminPage);
    await adminPage.goto('/tpm/credential');

    const useAK = adminPage.getByRole('button', { name: 'Use platform AK' });
    if (!(await assertGate(sdk, useAK, 'GET /api/v1/tpm/ak'))) {
      await assertWithheld(adminPage, useAK, sent, 'GET /api/v1/tpm/ak');
      return;
    }

    const ak = await sdk.tpm.getAK();
    expect(ak.success, `getAK failed: ${JSON.stringify(ak.error)}`).toBeTruthy();
    const akName = ak.data?.name;
    expect(akName, 'GetAK carries the AK name').toBeTruthy();

    await useAK.click();
    await expect(adminPage.getByLabel('AK name (base64)')).toHaveValue(akName as string);
    await adminPage.getByLabel('Secret (optional)').fill('real-server e2e secret');

    const make = adminPage.getByRole('button', { name: 'Make Credential', exact: true });
    if (!(await assertGate(sdk, make, 'POST /api/v1/tpm/make-credential'))) {
      await assertWithheld(adminPage, make, sent, 'POST /api/v1/tpm/make-credential');
      return;
    }
    const madeResp = apiResponse(adminPage, 'POST', /^\/api\/v1\/tpm\/make-credential$/);
    await make.click();
    expect((await madeResp).ok(), 'make-credential answered 2xx').toBeTruthy();
    const wrapped = adminPage.getByTestId('wrapped-secret');
    await expect(wrapped).toBeVisible();
    const madeSecret = (await wrapped.textContent()) ?? '';
    expect(madeSecret).not.toBe('');
    await expect(adminPage.getByLabel('Credential blob (base64)')).toHaveValue(/.+/);
    await expect(adminPage.getByLabel('Encrypted secret (base64)')).toHaveValue(/.+/);

    const activate = adminPage.getByRole('button', { name: 'Activate Credential', exact: true });
    if (!(await assertGate(sdk, activate, 'POST /api/v1/tpm/activate-credential'))) {
      await assertWithheld(adminPage, activate, sent, 'POST /api/v1/tpm/activate-credential');
      return;
    }
    await activate.click();
    await expect(adminPage.getByText('Activate this credential?')).toBeVisible();
    const activated = apiResponse(adminPage, 'POST', /^\/api\/v1\/tpm\/activate-credential$/);
    await adminPage.getByRole('button', { name: 'Confirm' }).click();
    expect((await activated).ok(), 'activate-credential answered 2xx').toBeTruthy();

    await expect(adminPage.getByTestId('activated-secret')).toHaveText(madeSecret);
  });

  test('draws 16 random bytes', async ({ adminPage, sdk }) => {
    const sent = tpmRequests(adminPage);
    await adminPage.goto('/tpm/credential');
    await adminPage.getByLabel('Number of bytes').fill('16');

    const random = adminPage.getByRole('button', { name: 'Get Random', exact: true });
    if (!(await assertGate(sdk, random, 'POST /api/v1/tpm/random'))) {
      await assertWithheld(adminPage, random, sent, 'POST /api/v1/tpm/random');
      return;
    }

    const answered = apiResponse(adminPage, 'POST', /^\/api\/v1\/tpm\/random$/);
    await random.click();
    const resp = await answered;
    expect(resp.ok(), `random answered ${resp.status()}`).toBeTruthy();
    expect(resp.request().postDataJSON()).toMatchObject({ numBytes: 16 });

    // The page shows the bytes as hex: 16 bytes are 32 hex digits.
    await expect(adminPage.getByTestId('random-bytes')).toHaveText(/^[0-9a-f]{32}$/);
  });

  // #2068: Certify has the IAK certify the platform SRK at its persistent
  // handle. The harness TPM is provisioned with an IAK (platformd.test.yaml
  // tpm.iak), so the server certifies it and the page shows the signed
  // TPMS_ATTEST (pkg/api/daemon TestTPMSimulator_CertifySSRK).
  test('certifies the platform SRK by its handle', async ({ adminPage, sdk }) => {
    const sent = tpmRequests(adminPage);
    await adminPage.goto('/tpm/credential');

    const srk = await sdk.tpm.getSRK();
    expect(srk.success, `getSRK failed: ${JSON.stringify(srk.error)}`).toBeTruthy();
    const handle = srk.data?.handle;
    expect(handle, 'GetSRK carries the SRK handle').toBeTruthy();
    await adminPage.getByLabel('Key handle').fill(`0x${(handle as number).toString(16)}`);
    await adminPage.getByLabel('Nonce (optional)').fill('e2e-certify');

    const certify = adminPage.getByRole('button', { name: 'Certify', exact: true });
    if (!(await assertGate(sdk, certify, 'POST /api/v1/tpm/certify'))) {
      await assertWithheld(adminPage, certify, sent, 'POST /api/v1/tpm/certify');
      return;
    }

    const answered = apiResponse(adminPage, 'POST', /^\/api\/v1\/tpm\/certify$/);
    await certify.click();
    const resp = await answered;
    expect(resp.request().postDataJSON()).toMatchObject({ keyHandle: handle });
    expect(resp.ok(), `Certify refused: ${resp.status()} ${await resp.text()}`).toBeTruthy();
    await expect(adminPage.getByTestId('certify-info')).toHaveText(/^[0-9a-f]+$/);
    await expect(adminPage.getByTestId('certify-signature')).toHaveText(/^[0-9a-f]+$/);
    await expect(adminPage.getByText('Certify failed')).toHaveCount(0);
  });
});

test.describe('TPM quote', () => {
  test('quotes the golden PCRs with the platform AK and verifies the quote', async ({ adminPage, sdk }) => {
    const sent = tpmRequests(adminPage);
    await adminPage.goto('/tpm/quote');

    const quote = adminPage.getByRole('button', { name: 'Generate Quote', exact: true });
    if (!(await assertGate(sdk, quote, 'POST /api/v1/tpm/quote'))) {
      await assertWithheld(adminPage, quote, sent, 'POST /api/v1/tpm/quote');
      return;
    }

    const quoted = apiResponse(adminPage, 'POST', /^\/api\/v1\/tpm\/quote$/);
    await quote.click();
    const quoteResp = await quoted;
    expect(quoteResp.ok(), `quote answered ${quoteResp.status()}`).toBeTruthy();
    expect(quoteResp.request().postDataJSON()).toHaveProperty('nonce');
    // The page fills the verify panel from the quote it got.
    await expect(adminPage.getByLabel('Attestation', { exact: true })).not.toHaveValue('');
    await expect(adminPage.getByLabel('Signature', { exact: true })).not.toHaveValue('');

    const verify = adminPage.getByRole('button', { name: 'Verify Quote', exact: true });
    if (!(await assertGate(sdk, verify, 'POST /api/v1/tpm/quote/verify'))) {
      await assertWithheld(adminPage, verify, sent, 'POST /api/v1/tpm/quote/verify');
      return;
    }
    const verified = apiResponse(adminPage, 'POST', /^\/api\/v1\/tpm\/quote\/verify$/);
    await verify.click();
    const verifyResp = await verified;
    expect(verifyResp.ok(), `verify answered ${verifyResp.status()}`).toBeTruthy();
    await expect(adminPage.getByText('VERIFIED', { exact: true })).toBeVisible();
  });
});

test.describe('TPM text round trip', () => {
  test('unseals the non-ASCII text it sealed', async ({ adminPage, sdk }) => {
    const sent = tpmRequests(adminPage);
    const cn = `e2e-text-${Date.now()}`;
    await adminPage.goto('/tpm/seal');
    await adminPage.getByLabel('Common Name').fill(cn);
    await adminPage.getByLabel('Data to Seal').fill(TEXT);

    const seal = adminPage.getByRole('button', { name: 'Seal Data', exact: true });
    if (!(await assertGate(sdk, seal, 'POST /api/v1/tpm/seal'))) {
      await assertWithheld(adminPage, seal, sent, 'POST /api/v1/tpm/seal');
      return;
    }
    const sealed = apiResponse(adminPage, 'POST', /^\/api\/v1\/tpm\/seal$/);
    await seal.click();
    const sealResp = await sealed;
    expect(sealResp.ok(), `seal answered ${sealResp.status()}`).toBeTruthy();
    expect(sealResp.request().postDataJSON()).toMatchObject({ cn, data: Buffer.from(TEXT).toString('base64') });

    await adminPage.getByRole('tab', { name: 'Unseal Data' }).click();
    await adminPage.getByLabel('Common Name').fill(cn);
    const unseal = adminPage.getByRole('button', { name: 'Unseal Data', exact: true });
    if (!(await assertGate(sdk, unseal, 'POST /api/v1/tpm/unseal'))) {
      await assertWithheld(adminPage, unseal, sent, 'POST /api/v1/tpm/unseal');
      return;
    }
    const unsealed = apiResponse(adminPage, 'POST', /^\/api\/v1\/tpm\/unseal$/);
    await unseal.click();
    const unsealResp = await unsealed;
    expect(unsealResp.ok(), `unseal answered ${unsealResp.status()}`).toBeTruthy();
    await expect(adminPage.getByRole('tabpanel').locator('textarea')).toHaveValue(TEXT);
  });

  test('reads back the non-ASCII text it wrote to an NV index', async ({ adminPage, sdk }) => {
    const defineOp = 'POST /api/v1/tpm/nvram';
    const readOp = 'GET /api/v1/tpm/nvram/{index}';
    const writeOp = 'PUT /api/v1/tpm/nvram/{index}';
    const undefineOp = 'DELETE /api/v1/tpm/nvram/{index}';
    const indexPath = new RegExp(`^/api/v1/tpm/nvram/${NV_INDEX}$`);
    // A withheld icon button is named by its reason, so controls are found by op.
    const control = (within: Locator, op: string) => within.locator(`[data-capability-op="${op}"]`);
    const listed = async () => {
      const info = await sdk.tpm.getInfo();
      expect(info.success, `getInfo failed: ${JSON.stringify(info.error)}`).toBeTruthy();
      return (info.data?.nvIndexes ?? []).some((ix) => ix.handle === NV_INDEX);
    };

    const sent = tpmRequests(adminPage);
    await adminPage.goto('/tpm/nvram');
    const define = adminPage.getByRole('button', { name: 'Define Index' });
    if (!(await assertGate(sdk, define, defineOp))) {
      await assertWithheld(adminPage, define, sent, defineOp);
      return;
    }
    // Without Undefine the test could not remove the index it defines.
    expect((await serverCapability(sdk, undefineOp))?.enabled, `${undefineOp} is offered`).toBe(true);
    expect(await listed(), `NV index ${NV_INDEX} is free`).toBe(false);

    const dialog = adminPage.getByRole('dialog');
    const row = adminPage.getByRole('row').filter({ hasText: '0x01500013' });
    try {
      await define.click();
      await dialog.getByLabel(/^Handle/).fill('0x1500013');
      await dialog.getByLabel('Size (bytes)').fill(String(NV_SIZE));
      // `--init` set the owner-hierarchy auth to this run's SO PIN (global-setup.ts).
      const ownerAuth = process.env[OWNER_AUTH_ENV];
      expect(ownerAuth, `${OWNER_AUTH_ENV} is set by global setup`).toBeTruthy();
      await dialog.getByLabel('Owner-hierarchy password (if locked)').fill(ownerAuth!);
      const defined = apiResponse(adminPage, 'POST', /^\/api\/v1\/tpm\/nvram$/);
      await control(dialog, defineOp).click();
      const defineResp = await defined;
      expect(defineResp.ok(), `define answered ${defineResp.status()}`).toBeTruthy();
      await expect(row).toBeVisible();

      const openWrite = control(row, writeOp);
      if (!(await assertGate(sdk, openWrite, writeOp))) {
        await assertWithheld(adminPage, openWrite, sent, `PUT /api/v1/tpm/nvram/${NV_INDEX}`);
        return;
      }
      await openWrite.click();
      await dialog.getByLabel('Data (UTF-8 text)').fill(TEXT);
      const written = apiResponse(adminPage, 'PUT', indexPath);
      await control(dialog, writeOp).click();
      const writeResp = await written;
      expect(writeResp.ok(), `write answered ${writeResp.status()}`).toBeTruthy();
      expect(writeResp.request().postDataJSON()).toMatchObject({ data: Buffer.from(TEXT).toString('base64') });
      await expect(dialog).toBeHidden();

      const openRead = control(row, readOp);
      if (!(await assertGate(sdk, openRead, readOp))) {
        await assertWithheld(adminPage, openRead, sent, `GET /api/v1/tpm/nvram/${NV_INDEX}`);
        return;
      }
      await openRead.click();
      const read = apiResponse(adminPage, 'GET', indexPath);
      await control(dialog, readOp).click();
      const readResp = await read;
      expect(readResp.ok(), `read answered ${readResp.status()}`).toBeTruthy();
      // The page shows the text alone, whatever the rest of the index holds.
      await expect(dialog.getByText(TEXT, { exact: true })).toBeVisible();
      await dialog.getByRole('button', { name: 'Close' }).first().click();
      await expect(dialog).toBeHidden();

      // TPM2_NV_UndefineSpace needs the owner auth as well, but the SDK
      // sends no body with undefineNVRAM (its password field is dropped), so
      // the server tries the empty owner password and the TPM refuses. That
      // refusal is this step's result on 0.2.99-alpha: any other answer fails.
      const undefine = control(row, undefineOp);
      expect(await assertGate(sdk, undefine, undefineOp)).toBe(true);
      adminPage.once('dialog', (d) => d.accept());
      const removed = apiResponse(adminPage, 'DELETE', indexPath);
      await undefine.click();
      const removeResp = await removed;
      const refusal = 'TPM_RC_BAD_AUTH (session 1)';
      expect(removeResp.status(), `undefine answered ${removeResp.status()}`).toBe(403);
      expect(await removeResp.text()).toContain(refusal);
      test.info().annotations.push({
        type: 'server refusal',
        description: `undefine of an owner-authorized NV index answers 403 ${refusal}: the SDK sends no owner auth on undefine`,
      });
      await expect(adminPage.getByText('Undefine failed', { exact: true })).toBeVisible();
      await expect(adminPage.getByText(refusal, { exact: false }).first()).toBeVisible();
      await expect(adminPage.getByText('NV index undefined', { exact: true })).toHaveCount(0);
      await expect(row).toBeVisible();
      expect(await listed()).toBe(true);
    } finally {
      // A step above may leave the index: try to remove it through the SDK
      // (refused on 0.2.99-alpha, as above; the next run's --init clears it).
      if (await listed()) await sdk.tpm.undefineNVRAM({ index: NV_INDEX });
    }
  });
});
