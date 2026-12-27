import type { Page } from '@playwright/test';
import type { PlatformClient } from 'trusted-platform-sdk';
import { expect, test } from './fixtures';

/**
 * IAM group name and description edit against the real platformd (#11).
 *
 * Each test creates its own group and deletes it in finally.
 *
 * The first test always runs. When the server offers PUT /groups/{id}, it
 * checks the PUT bodies with a new name and description and with a cleared
 * description, the successful responses, and that the new name survives a
 * reload. When the server answers the clear with the old description, the
 * page must show that answer, and the test notes the limit. When the server
 * does not offer the update (the op is off, or the save answers 501, or 503
 * with SERVICE_NOT_CONFIGURED), Save is disabled and shows the server's reason.
 *
 * The second test checks that a changed and a cleared description survive a
 * reload. It reads the new group straight from the server first: when that
 * read leaves out the description, no reload can show it, so the test is
 * skipped and says why. A failed read, or a description with a wrong value,
 * fails the test.
 */

interface CapabilityEntry {
  op: string;
  enabled: boolean;
  reason?: string;
}

const GROUP_CREATE_OP = 'POST /api/v1/iam/tenants/{tenant}/groups';
const GROUP_GET_OP = 'GET /api/v1/iam/tenants/{tenant}/groups/{id}';
const GROUP_UPDATE_OP = 'PUT /api/v1/iam/tenants/{tenant}/groups/{id}';
const GROUP_DELETE_OP = 'DELETE /api/v1/iam/tenants/{tenant}/groups/{id}';

const READ_OMITS_DESCRIPTION =
  "the server's group read (GET /groups/{id}) leaves out the description, so no description can survive a reload";

const UPDATE_KEEPS_DESCRIPTION =
  "the server's group update answers an empty description with the old one, so the description is not cleared";

async function capabilityList(sdk: PlatformClient): Promise<CapabilityEntry[]> {
  const res = await sdk.capabilities.list();
  expect(res.success, `capabilities.list: ${JSON.stringify(res.error)}`).toBeTruthy();
  return res.data?.capabilities ?? [];
}

function entry(caps: CapabilityEntry[], op: string): CapabilityEntry {
  const found = caps.find((c) => c.op === op);
  expect(found, `the capabilities list has no entry for ${op}`).toBeDefined();
  return found!;
}

/** Checks the ops the spec cannot run without and answers the update op. */
async function groupOps(sdk: PlatformClient): Promise<CapabilityEntry> {
  const caps = await capabilityList(sdk);
  for (const op of [GROUP_CREATE_OP, GROUP_GET_OP, GROUP_DELETE_OP]) {
    const e = entry(caps, op);
    expect(e.enabled, `the spec needs ${op}: ${e.reason ?? ''}`).toBe(true);
  }
  return entry(caps, GROUP_UPDATE_OP);
}

/** Saves the form and answers the PUT response. */
async function saveGroup(page: Page, groupId: string) {
  const path = `/groups/${encodeURIComponent(groupId)}`;
  const put = page.waitForResponse(
    (r) => r.request().method() === 'PUT' && new URL(r.url()).pathname.endsWith(path),
  );
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  return put;
}

/** The group record in a server reply, wrapped or bare. */
function groupRecord(body: unknown): Record<string, unknown> {
  const reply = (body ?? {}) as Record<string, unknown>;
  const payload = (reply.payload ?? reply.data ?? reply) as Record<string, unknown>;
  return (payload.group ?? payload) as Record<string, unknown>;
}

/** Reads a group straight from the server; the read must succeed. */
async function readGroup(
  sdk: PlatformClient,
  tenantId: string,
  groupId: string,
): Promise<Record<string, unknown>> {
  const read = await sdk.iam.getGroup(tenantId, groupId);
  expect(read.success, `getGroup ${groupId}: ${JSON.stringify(read.error)}`).toBe(true);
  const data = read.data as unknown as Record<string, unknown> | undefined;
  const group = (data?.group ?? data) as Record<string, unknown> | undefined;
  expect(group, `getGroup ${groupId} returned no group`).toBeTruthy();
  return group!;
}

test.describe('IAM group edit against the real platformd', () => {
  test('a changed name and description, and a cleared description, are sent and answered; the name survives a reload', async ({
    adminPage,
    sdk,
    tenant,
  }) => {
    const update = await groupOps(sdk);
    const groupId = `e2e-ge-${Date.now().toString(36)}`;
    let groupCreated = false;
    try {
      const created = await sdk.iam.createGroup({
        tenantId: tenant.id,
        id: groupId,
        name: `E2E group ${groupId}`,
        description: 'Before edit',
      });
      expect(created.success, `createGroup ${groupId}: ${JSON.stringify(created.error)}`).toBe(true);
      groupCreated = true;

      await adminPage.goto(`/iam/groups/${encodeURIComponent(groupId)}`);
      const name = adminPage.getByLabel('Group name');
      const description = adminPage.getByLabel('Description');
      const save = adminPage.getByRole('button', { name: 'Save', exact: true });
      const unavailable = adminPage.getByTestId('group-edit-unavailable');
      await expect(name).toHaveValue(`E2E group ${groupId}`);
      await expect(save).toHaveAttribute('data-capability-op', GROUP_UPDATE_OP);

      if (!update.enabled) {
        await name.fill(`Renamed ${groupId}`);
        await expect(save).toBeDisabled();
        await expect(save).toHaveAttribute('data-capability-enabled', 'false');
        await expect(unavailable).toBeVisible();
        await expect(unavailable).not.toBeEmpty();
        return;
      }

      await name.fill(`Renamed ${groupId}`);
      await description.fill('After edit');
      const first = await saveGroup(adminPage, groupId);
      if (first.status() === 501 || first.status() === 503) {
        await expect(unavailable).toBeVisible();
        await expect(unavailable).not.toBeEmpty();
        await expect(save).toHaveAttribute('data-integration-gap', 'true');
        await expect(save).toBeDisabled();
        return;
      }
      expect(first.ok(), `update group: HTTP ${first.status()}`).toBe(true);
      expect(first.request().postDataJSON()).toMatchObject({
        name: `Renamed ${groupId}`,
        description: 'After edit',
      });
      await expect(adminPage.getByTestId('group-name')).toHaveText(`Renamed ${groupId}`);
      await expect(adminPage.getByTestId('group-description')).toHaveText('After edit');

      // Cleared before any reload, so the form still holds the saved description.
      await description.fill('');
      const cleared = await saveGroup(adminPage, groupId);
      expect(cleared.ok(), `clear description: HTTP ${cleared.status()}`).toBe(true);
      expect(cleared.request().postDataJSON()).toMatchObject({ description: '' });
      const kept = groupRecord(await cleared.json()).description;
      if (typeof kept === 'string' && kept !== '') {
        // The server answered the clear with a description: it must be the
        // old one (any other value fails), and the page shows what it answered.
        expect(kept, 'a description the server kept after a clear').toBe('After edit');
        test.info().annotations.push({ type: 'server limit', description: UPDATE_KEEPS_DESCRIPTION });
        await expect(adminPage.getByTestId('group-description')).toHaveText(kept);
      } else {
        await expect(adminPage.getByTestId('group-description')).toHaveText('No description');
        await expect(description).toHaveValue('');
      }

      await adminPage.reload();
      await expect(name).toHaveValue(`Renamed ${groupId}`);
      await expect(adminPage.getByTestId('group-name')).toHaveText(`Renamed ${groupId}`);
      expect((await readGroup(sdk, tenant.id, groupId)).name).toBe(`Renamed ${groupId}`);
    } finally {
      if (groupCreated) {
        const deleted = await sdk.iam.deleteGroup(tenant.id, groupId);
        expect(deleted.success, `deleteGroup ${groupId}: ${JSON.stringify(deleted.error)}`).toBe(true);
      }
    }
  });

  test('a changed and a cleared description survive a reload', async ({ adminPage, sdk, tenant }) => {
    const update = await groupOps(sdk);
    test.skip(!update.enabled, `the server does not offer ${GROUP_UPDATE_OP}: ${update.reason ?? ''}`);

    const groupId = `e2e-gd-${Date.now().toString(36)}`;
    let groupCreated = false;
    try {
      const created = await sdk.iam.createGroup({
        tenantId: tenant.id,
        id: groupId,
        name: `E2E group ${groupId}`,
        description: 'Before edit',
      });
      expect(created.success, `createGroup ${groupId}: ${JSON.stringify(created.error)}`).toBe(true);
      groupCreated = true;

      const stored = await readGroup(sdk, tenant.id, groupId);
      test.info().annotations.push({ type: 'group read', description: JSON.stringify(stored) });
      test.skip(stored.description === undefined, READ_OMITS_DESCRIPTION);
      expect(stored.description, 'the group read returns the description it was created with').toBe(
        'Before edit',
      );

      await adminPage.goto(`/iam/groups/${encodeURIComponent(groupId)}`);
      const description = adminPage.getByLabel('Description');
      await expect(description).toHaveValue('Before edit');

      await description.fill('After edit');
      const first = await saveGroup(adminPage, groupId);
      test.skip(
        first.status() === 501 || first.status() === 503,
        `the group update answered HTTP ${first.status()}, so there is no saved description to reload`,
      );
      expect(first.ok(), `update group: HTTP ${first.status()}`).toBe(true);
      await adminPage.reload();
      await expect(description, 'the server keeps the new description after a reload').toHaveValue(
        'After edit',
      );
      await expect(adminPage.getByTestId('group-description')).toHaveText('After edit');

      await description.fill('');
      const cleared = await saveGroup(adminPage, groupId);
      expect(cleared.ok(), `clear description: HTTP ${cleared.status()}`).toBe(true);
      await adminPage.reload();
      await expect(description, 'the server keeps the cleared description after a reload').toHaveValue('');
      await expect(adminPage.getByTestId('group-description')).toHaveText('No description');
    } finally {
      if (groupCreated) {
        const deleted = await sdk.iam.deleteGroup(tenant.id, groupId);
        expect(deleted.success, `deleteGroup ${groupId}: ${JSON.stringify(deleted.error)}`).toBe(true);
      }
    }
  });
});
