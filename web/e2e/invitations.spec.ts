import { test, expect, type Page, type Request } from '@playwright/test';
import {
  createTenantOwnerSession,
  createTenantMemberSession,
} from './fixtures/auth-setup';
import {
  mockInvitationApi,
  mockTenantApi,
  createMockInvitation,
} from './fixtures/api-mock';

/** The list and create endpoint, with or without the trailing slash. */
const isInvitationsUrl = (url: URL) => /\/api\/v1\/invitations\/?$/.test(url.pathname);

const isCreate = (request: Request) =>
  request.method() === 'POST' && isInvitationsUrl(new URL(request.url()));

/** Records every invitation POST the page sends. */
function recordCreates(page: Page): Request[] {
  const sent: Request[] = [];
  page.on('request', (request) => {
    if (isCreate(request)) sent.push(request);
  });
  return sent;
}

/** Lets the page finish the click's handler before the test reads what it sent. */
async function settle(page: Page) {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
}

const invitationItem = (page: Page, email: string) =>
  page.locator('[class*="invitationItem"]').filter({ hasText: email });

const roleBadge = (page: Page, email: string) =>
  invitationItem(page, email).locator('[class*="role"]');

test.describe('Invitations Management', () => {
  test.describe('Tenant Owner Access', () => {
    test.beforeEach(async ({ page }) => {
      // Set up authenticated session as tenant owner
      await createTenantOwnerSession(page.context());
    });

    test('should display invitation form for tenant owners', async ({ page }) => {
      await mockInvitationApi(page);
      await mockTenantApi(page);

      await page.goto('/admin/invitations');

      await expect(page.getByRole('heading', { name: /manage invitations/i })).toBeVisible();
      await expect(page.locator('label[for="email"]')).toBeVisible();
      await expect(page.locator('label[for="role"]')).toBeVisible();
      await expect(page.getByRole('button', { name: /create invitation/i })).toBeVisible();
    });

    test('should display existing invitations in the list', async ({ page }) => {
      const existingInvitations = [
        createMockInvitation({ id: 'inv-1', email: 'owner1@example.com', role: 'owner' }),
        createMockInvitation({ id: 'inv-2', email: 'admin1@example.com', role: 'admin' }),
        createMockInvitation({ id: 'inv-3', email: 'member1@example.com', role: 'member' }),
      ];

      await mockInvitationApi(page, { initialInvitations: existingInvitations });
      await mockTenantApi(page);

      await page.goto('/admin/invitations');

      // Each invitation is listed with its own role
      await expect(roleBadge(page, 'owner1@example.com')).toHaveText('owner');
      await expect(roleBadge(page, 'admin1@example.com')).toHaveText('admin');
      await expect(roleBadge(page, 'member1@example.com')).toHaveText('member');
    });

    test('should create a new invitation', async ({ page }) => {
      await mockInvitationApi(page, { initialInvitations: [] });
      await mockTenantApi(page);

      await page.goto('/admin/invitations');
      await expect(page.getByText('No pending invitations')).toBeVisible();

      await page.fill('#email', 'newuser@example.com');
      await page.selectOption('#role', 'member');

      const created = page.waitForRequest(isCreate);
      await page.click('button:has-text("Create Invitation")');

      expect((await created).postDataJSON()).toEqual({ email: 'newuser@example.com', role: 'member' });
      await expect(page.getByText('Invitation created successfully!')).toBeVisible();

      // The new invitation replaces the empty list
      await expect(roleBadge(page, 'newuser@example.com')).toHaveText('member');
      await expect(page.getByText('No pending invitations')).toHaveCount(0);
    });

    test('should create invitation with admin role', async ({ page }) => {
      await mockInvitationApi(page);
      await mockTenantApi(page);

      await page.goto('/admin/invitations');

      await page.fill('#email', 'admin@example.com');
      await page.selectOption('#role', 'admin');

      const created = page.waitForRequest(isCreate);
      await page.click('button:has-text("Create Invitation")');

      expect((await created).postDataJSON()).toEqual({ email: 'admin@example.com', role: 'admin' });
      await expect(roleBadge(page, 'admin@example.com')).toHaveText('admin');
    });

    test('should copy invitation link to clipboard', async ({ page, context }) => {
      // Grant clipboard permissions
      await context.grantPermissions(['clipboard-read', 'clipboard-write']);

      const existingInvitation = createMockInvitation({
        id: 'inv-copy-test',
        email: 'copy@example.com',
        token: 'test-token-12345',
      });

      await mockInvitationApi(page, { initialInvitations: [existingInvitation] });
      await mockTenantApi(page);

      await page.goto('/admin/invitations');

      // Wait for invitation to appear
      await expect(page.getByText('copy@example.com')).toBeVisible();

      // Click copy button
      await page.click('button:has-text("Copy Link")');

      // Should show success notification
      await expect(page.getByText(/copied to clipboard/i)).toBeVisible();

      // Verify clipboard content
      const clipboardText = await page.evaluate(() => navigator.clipboard.readText());
      expect(clipboardText).toContain('test-token-12345');
      expect(clipboardText).toContain('/auth/webauthn?invitation=');
    });

    test('should revoke an invitation', async ({ page }) => {
      const invitations = [
        createMockInvitation({ id: 'inv-keep-1', email: 'keep1@example.com' }),
        createMockInvitation({ id: 'inv-remove', email: 'remove@example.com' }),
        createMockInvitation({ id: 'inv-keep-2', email: 'keep2@example.com' }),
      ];

      await mockInvitationApi(page, { initialInvitations: invitations });
      await mockTenantApi(page);

      await page.goto('/admin/invitations');
      page.on('dialog', (dialog) => dialog.accept());

      const revoked = page.waitForRequest((request) => request.method() === 'DELETE');
      await invitationItem(page, 'remove@example.com').getByRole('button', { name: 'Revoke' }).click();

      expect(new URL((await revoked).url()).pathname).toMatch(/\/api\/v1\/invitations\/inv-remove\/?$/);
      await expect(page.getByText('Invitation revoked successfully')).toBeVisible();

      // Only the revoked invitation leaves the list
      await expect(invitationItem(page, 'remove@example.com')).toHaveCount(0);
      await expect(invitationItem(page, 'keep1@example.com')).toBeVisible();
      await expect(invitationItem(page, 'keep2@example.com')).toBeVisible();
    });

    test('should handle API error when fetching invitations', async ({ page }) => {
      await mockInvitationApi(page, {
        fetchError: { error: 'Invitation store is unavailable', status: 500 },
      });
      await mockTenantApi(page);

      await page.goto('/admin/invitations');

      // The page shows the server's own reason, not its fallback text
      await expect(page.getByText('Invitation store is unavailable')).toBeVisible();
    });

    test('should handle API error when creating invitation', async ({ page }) => {
      await mockInvitationApi(page, {
        createError: { error: 'Email already invited', status: 409 },
      });
      await mockTenantApi(page);

      await page.goto('/admin/invitations');

      await page.fill('#email', 'duplicate@example.com');
      await page.click('button:has-text("Create Invitation")');

      // The page shows the server's own reason
      await expect(page.getByText('Email already invited')).toBeVisible();
      await expect(invitationItem(page, 'duplicate@example.com')).toHaveCount(0);
    });

    test('should handle API error when revoking invitation', async ({ page }) => {
      const existingInvitation = createMockInvitation({
        id: 'inv-error-test',
        email: 'error@example.com',
      });

      await mockInvitationApi(page, {
        initialInvitations: [existingInvitation],
        revokeError: { error: 'Invitation was already accepted', status: 500 },
      });
      await mockTenantApi(page);

      await page.goto('/admin/invitations');

      page.on('dialog', (dialog) => dialog.accept());

      await page.click('button:has-text("Revoke")');

      // The page shows the server's own reason, not its fallback text
      await expect(page.getByText('Invitation was already accepted')).toBeVisible();
    });

    test('should require email input before creating invitation', async ({ page }) => {
      await mockInvitationApi(page);
      await mockTenantApi(page);
      const creates = recordCreates(page);

      await page.goto('/admin/invitations');

      const emailInput = page.locator('#email');
      await expect(emailInput).toHaveValue('');
      await page.getByRole('button', { name: /create invitation/i }).click();
      await settle(page);

      // The page sends nothing and the browser refuses the empty field
      expect(creates).toHaveLength(0);
      expect(await emailInput.evaluate((el: HTMLInputElement) => el.validity.valueMissing)).toBe(true);
    });

    test('should navigate back to dashboard', async ({ page }) => {
      await mockInvitationApi(page);
      await mockTenantApi(page);

      await page.goto('/admin/invitations');

      await expect(page.getByRole('heading', { name: /manage invitations/i })).toBeVisible();
      await page.getByRole('button', { name: 'Back to Dashboard' }).click();

      await expect(page).toHaveURL(/\/admin\/tenant/);
    });
  });

  test.describe('Non-Owner Access', () => {
    test.beforeEach(async ({ page }) => {
      // Set up authenticated session as tenant member (not owner)
      await createTenantMemberSession(page.context());
      await mockInvitationApi(page);
      await mockTenantApi(page);
    });

    test('should display access denied and no invitation form for non-owners', async ({ page }) => {
      await page.goto('/admin/invitations');

      await expect(page.getByRole('heading', { name: /access denied/i })).toBeVisible();
      await expect(page.getByText(/only tenant owners can manage invitations/i)).toBeVisible();

      // The page has decided: no form is offered
      await expect(page.locator('#email')).toHaveCount(0);
      await expect(page.getByRole('button', { name: /create invitation/i })).toHaveCount(0);
    });

    test('should navigate back to dashboard from access denied page', async ({ page }) => {
      await page.goto('/admin/invitations');

      await expect(page.getByRole('heading', { name: /access denied/i })).toBeVisible();
      await page.getByRole('button', { name: 'Back to Dashboard' }).click();

      await expect(page).toHaveURL(/\/admin\/tenant/);
    });
  });

  test.describe('Unauthenticated Access', () => {
    test('should redirect to login when not authenticated', async ({ page }) => {
      await page.goto('/admin/invitations');

      // Should be redirected to login
      await expect(page).toHaveURL(/\/auth\/webauthn/);
    });
  });

  test.describe('Form Validation', () => {
    test.beforeEach(async ({ page }) => {
      await createTenantOwnerSession(page.context());
      await mockInvitationApi(page);
      await mockTenantApi(page);
    });

    test('should validate email format', async ({ page }) => {
      const creates = recordCreates(page);
      await page.goto('/admin/invitations');

      const emailInput = page.locator('#email');
      await emailInput.fill('invalid-email');
      await page.getByRole('button', { name: /create invitation/i }).click();
      await settle(page);

      // The page sends nothing and the browser refuses the malformed address
      expect(creates).toHaveLength(0);
      expect(await emailInput.evaluate((el: HTMLInputElement) => el.validity.typeMismatch)).toBe(true);
    });

    test('should clear form after successful submission', async ({ page }) => {
      await page.goto('/admin/invitations');

      await page.fill('#email', 'test@example.com');
      await page.selectOption('#role', 'admin');

      await page.click('button:has-text("Create Invitation")');

      // Wait for success
      await expect(page.getByText(/invitation created successfully/i)).toBeVisible();

      // Form should be cleared
      await expect(page.locator('#email')).toHaveValue('');
      await expect(page.locator('#role')).toHaveValue('member');
    });

    test('should disable button during submission', async ({ page }) => {
      // Hold the create call open until the test releases it
      let release!: () => void;
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route(isInvitationsUrl, async (route, request) => {
        if (request.method() !== 'POST') {
          await route.fallback();
          return;
        }
        await released;
        const now = Date.now();
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({
            code: 201,
            success: true,
            payload: {
              invitation: {
                id: 'inv-held',
                email: 'test@example.com',
                role: 'member',
                token: 'token-held',
                expiresAt: new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString(),
                createdAt: new Date(now).toISOString(),
              },
            },
          }),
        });
      });

      await page.goto('/admin/invitations');
      await page.fill('#email', 'test@example.com');

      const button = page.locator('form button[type="submit"]');
      const created = page.waitForRequest(isCreate);
      await button.click();
      await created;

      // While the call is open the button is locked
      await expect(button).toBeDisabled();
      await expect(button).toHaveText('Creating...');

      release();

      await expect(page.getByText('Invitation created successfully!')).toBeVisible();
      await expect(button).toBeEnabled();
      await expect(button).toHaveText('Create Invitation');
    });
  });
});
