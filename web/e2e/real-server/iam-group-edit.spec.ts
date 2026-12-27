import type { Page } from '@playwright/test';
import type { PlatformClient } from 'trusted-platform-sdk';
import { expect, test } from './fixtures';

/**
 * IAM group name and description edit against the real platformd (#11).
 *
 * The spec creates its own group and deletes it in finally. When the server
 * offers PUT /groups/{id}, a new name and description survive a reload, and
 * so does a cleared description. When it does not (the op is off, or the
 * save answers 501, or 503 with SERVICE_NOT_CONFIGURED), Save is disabled
 * and shows the server's reason.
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

/** Saves the form and answers the PUT response. */
async function saveGroup(page: Page, groupId: string) {
  const path = `/groups/${encodeURIComponent(groupId)}`;
  const put = page.waitForResponse(
    (r) => r.request().method() === 'PUT' && new URL(r.url()).pathname.endsWith(path),
  );
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  return put;
}

test.describe('IAM group edit against the real platformd', () => {
  test('a changed name and description, and a cleared description, survive a reload', async ({
    adminPage,
    sdk,
    tenant,
  }) => {
    const caps = await capabilityList(sdk);
    for (const op of [GROUP_CREATE_OP, GROUP_GET_OP, GROUP_DELETE_OP]) {
      const e = entry(caps, op);
      expect(e.enabled, `the spec needs ${op}: ${e.reason ?? ''}`).toBe(true);
    }
    const update = entry(caps, GROUP_UPDATE_OP);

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
      await expect(adminPage.getByTestId('group-name')).toHaveText(`Renamed ${groupId}`);
      await expect(adminPage.getByTestId('group-description')).toHaveText('After edit');

      await adminPage.reload();
      await expect(name).toHaveValue(`Renamed ${groupId}`);
      await expect(description).toHaveValue('After edit');

      await description.fill('');
      const cleared = await saveGroup(adminPage, groupId);
      expect(cleared.ok(), `clear description: HTTP ${cleared.status()}`).toBe(true);
      expect(cleared.request().postDataJSON()).toMatchObject({ description: '' });
      await adminPage.reload();
      await expect(name).toHaveValue(`Renamed ${groupId}`);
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
