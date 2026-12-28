import { test, expect, Page } from '@playwright/test';
import {
  createTenantOwnerSession,
  createTenantMemberSession,
  createNoTenantSession,
  clearAuthCookies,
} from './fixtures/auth-setup';
import {
  mockTenantApi,
  mockInvitationApi,
  createMockTenantInfo,
} from './fixtures/api-mock';

test.describe('Tenant Dashboard', () => {
  test.describe('Authenticated Tenant Owner', () => {
    test.beforeEach(async ({ page }) => {
      await createTenantOwnerSession(page.context(), {
        tenantId: 'test-tenant-123',
      });
    });

    test('should display tenant information', async ({ page }: { page: Page }) => {
      await mockTenantApi(page, {
        tenantInfo: createMockTenantInfo({
          id: 'test-tenant-123',
          name: 'My Workspace',
          member_count: 5,
        }),
      });

      await page.goto('/admin/tenant');

      await expect(page.getByRole('heading', { name: /tenant dashboard/i })).toBeVisible();
      await expect(page.getByText(/workspace id/i)).toBeVisible();
      // Use more specific selector to avoid matching multiple elements (header + main content)
      await expect(page.locator('[class*="infoValue"]').filter({ hasText: 'test-tenant-123' })).toBeVisible();
      // Use exact match for "Members" label to avoid matching other elements
      await expect(page.locator('[class*="infoLabel"]').filter({ hasText: 'Members' })).toBeVisible();
      await expect(page.locator('[class*="infoValue"]').filter({ hasText: '5' })).toBeVisible();
    });

    test('should display workspace name when available', async ({ page }: { page: Page }) => {
      await mockTenantApi(page, {
        tenantInfo: createMockTenantInfo({
          id: 'test-tenant-123',
          name: 'Enterprise Workspace',
          member_count: 10,
        }),
      });

      await page.goto('/admin/tenant');

      await expect(page.getByText('Enterprise Workspace')).toBeVisible();
    });

    test('should show invitation button only for owners', async ({ page }: { page: Page }) => {
      await mockTenantApi(page);

      await page.goto('/admin/tenant');

      // Tenant owner should see the manage invitations card
      await expect(page.getByText(/manage invitations/i)).toBeVisible();
      await expect(page.getByText(/invite new members/i)).toBeVisible();
    });

    test('should navigate to invitations page and stay signed in', async ({ page }: { page: Page }) => {
      await mockTenantApi(page);
      await mockInvitationApi(page);

      await page.goto('/admin/tenant');
      await page.getByText('Manage Invitations').click();

      await expect(page).toHaveURL('/admin/invitations/');
      // The admin layout renders the page only for a signed-in user, and the
      // page renders this heading only for a tenant owner.
      await expect(page.getByRole('heading', { name: 'Manage Invitations' })).toBeVisible();
    });

    test('should navigate to dashboard', async ({ page }: { page: Page }) => {
      await mockTenantApi(page);

      await page.goto('/admin/tenant');
      await page.locator('[class*="actionCard"]').filter({ hasText: 'Access the control panel' }).click();

      await expect(page).toHaveURL('/dashboard/');
    });

    test('should logout successfully', async ({ page }: { page: Page }) => {
      await mockTenantApi(page);

      await page.goto('/admin/tenant');

      // Click logout button
      await page.click('button:has-text("Logout")');

      // Should redirect to login page
      await expect(page).toHaveURL('/auth/webauthn/');

      // JWT cookie should be cleared
      const cookies = await page.context().cookies();
      const jwtCookie = cookies.find((c) => c.name === 'jwt');
      expect(jwtCookie).toBeUndefined();
    });

    test('should handle missing tenant info gracefully', async ({ page }: { page: Page }) => {
      await mockTenantApi(page, {
        fetchError: { error: 'Failed to fetch tenant information', status: 500 },
      });

      await page.goto('/admin/tenant');

      // Should show error notification
      await expect(page.getByText(/failed to fetch tenant/i)).toBeVisible();

      // Should still display tenant ID from JWT (use specific selector to avoid matching header)
      await expect(page.locator('[class*="infoValue"]').filter({ hasText: 'test-tenant-123' })).toBeVisible();
    });

    test('should display workspace header with tenant name', async ({ page }: { page: Page }) => {
      await mockTenantApi(page, {
        tenantInfo: createMockTenantInfo({
          id: 'test-tenant-123',
          name: 'Acme Corp',
        }),
      });

      await page.goto('/admin/tenant');

      // The header names the workspace from the session's tenant ID
      await expect(page.locator('header')).toContainText('Workspace:test-tenant-123');
    });

    test('should show management section with action cards', async ({ page }: { page: Page }) => {
      await mockTenantApi(page);

      await page.goto('/admin/tenant');

      // Should show management section
      await expect(page.getByRole('heading', { name: /management/i })).toBeVisible();

      // Should show action cards
      await expect(page.getByText(/manage invitations/i)).toBeVisible();
      await expect(page.getByText(/view members/i)).toBeVisible();
      await expect(page.getByText('Access the control panel')).toBeVisible();
    });
  });

  test.describe('Authenticated Tenant Member', () => {
    test.beforeEach(async ({ page }) => {
      await createTenantMemberSession(page.context(), {
        tenantId: 'member-tenant-456',
      });
    });

    test('should not show invitation button for non-owners', async ({ page }: { page: Page }) => {
      await mockTenantApi(page);

      await page.goto('/admin/tenant');

      // Once the cards are shown, a non-owner has no manage invitations card
      await expect(page.getByText('View Members')).toBeVisible();
      await expect(page.getByText(/manage invitations/i)).toHaveCount(0);
    });

    test('should display tenant information for members', async ({ page }: { page: Page }) => {
      await mockTenantApi(page, {
        tenantInfo: createMockTenantInfo({
          id: 'member-tenant-456',
          name: 'Team Workspace',
          member_count: 3,
        }),
      });

      await page.goto('/admin/tenant');

      await expect(page.getByRole('heading', { name: /tenant dashboard/i })).toBeVisible();
      // Use specific selector to avoid matching header
      await expect(page.locator('[class*="infoValue"]').filter({ hasText: 'member-tenant-456' })).toBeVisible();
    });

    test('should still show dashboard navigation for members', async ({ page }: { page: Page }) => {
      await mockTenantApi(page);

      await page.goto('/admin/tenant');

      // Dashboard card should be visible for all authenticated users
      await expect(page.getByText('Access the control panel')).toBeVisible();
    });

    test('should allow members to logout', async ({ page }: { page: Page }) => {
      await mockTenantApi(page);

      await page.goto('/admin/tenant');

      await page.click('button:has-text("Logout")');

      await expect(page).toHaveURL('/auth/webauthn/');
    });
  });

  test.describe('User Without Tenant', () => {
    test.beforeEach(async ({ page }) => {
      await createNoTenantSession(page.context());
    });

    test('should handle user without tenant', async ({ page }: { page: Page }) => {
      await mockTenantApi(page, {
        fetchError: { error: 'No tenant found', status: 404 },
      });

      await page.goto('/admin/tenant');

      // Page should load without crashing
      await expect(page.getByRole('heading', { name: /tenant dashboard/i })).toBeVisible();

      // Should show N/A or empty state for tenant info
      await expect(page.getByText('N/A')).toBeVisible();
    });
  });

  test.describe('Unauthenticated Access', () => {
    test('should redirect to login when not authenticated', async ({ page }) => {
      await page.goto('/admin/tenant');

      await expect(page).toHaveURL('/auth/webauthn/');
    });

    test('should redirect to login with expired session', async ({ page }) => {
      // Create session then clear it
      await createTenantOwnerSession(page.context());
      await clearAuthCookies(page.context());

      await page.goto('/admin/tenant');

      // Should be redirected to login
      await expect(page).toHaveURL('/auth/webauthn/');
    });
  });

  test.describe('Loading States', () => {
    test('should show loading state while fetching tenant info', async ({ page }) => {
      await createTenantOwnerSession(page.context());

      // Delay the API response to see loading state
      await page.route('**/api/v1/tenant', async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 500));
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(createMockTenantInfo()),
        });
      });

      await page.goto('/admin/tenant');

      // Loading state should be visible initially
      await expect(page.getByText(/loading/i)).toBeVisible();

      // Then content should appear
      await expect(page.getByRole('heading', { name: /tenant dashboard/i })).toBeVisible();
    });
  });

  test.describe('Error Handling', () => {
    test.beforeEach(async ({ page }) => {
      await createTenantOwnerSession(page.context(), {
        tenantId: 'error-tenant-789',
      });
    });

    test('should display error when API returns 500', async ({ page }) => {
      await mockTenantApi(page, {
        fetchError: { error: 'Internal server error', status: 500 },
      });

      await page.goto('/admin/tenant');

      // Error should be displayed
      await expect(page.getByText(/failed to fetch tenant/i)).toBeVisible();

      // Fallback tenant ID from JWT should still be shown (use specific selector)
      await expect(page.locator('[class*="infoValue"]').filter({ hasText: 'error-tenant-789' })).toBeVisible();
    });

    test('should display error when network fails', async ({ page }) => {
      await page.route('**/api/v1/tenant', async (route) => {
        await route.abort('failed');
      });

      await page.goto('/admin/tenant');

      // Should show some form of error or fallback (use specific selector)
      await expect(page.locator('[class*="infoValue"]').filter({ hasText: 'error-tenant-789' })).toBeVisible();
    });
  });

  test.describe('Navigation', () => {
    test.beforeEach(async ({ page }) => {
      await createTenantOwnerSession(page.context());
      await mockTenantApi(page);
    });

    test('should navigate between tenant pages correctly', async ({ page }) => {
      await mockInvitationApi(page);

      await page.goto('/admin/tenant');
      await page.getByText('Manage Invitations').click();
      await expect(page).toHaveURL('/admin/invitations/');

      await page.getByRole('button', { name: 'Back to Dashboard' }).click();

      await expect(page).toHaveURL('/admin/tenant/');
      await expect(page.getByRole('heading', { name: /tenant dashboard/i })).toBeVisible();
    });

  });

  test.describe('Responsive Layout', () => {
    test('should display correctly on mobile viewport', async ({ page }) => {
      await createTenantOwnerSession(page.context());
      await mockTenantApi(page);

      // Set mobile viewport
      await page.setViewportSize({ width: 375, height: 667 });

      await page.goto('/admin/tenant');

      // Content should be visible on mobile
      await expect(page.getByRole('heading', { name: /tenant dashboard/i })).toBeVisible();
      await expect(page.getByRole('button', { name: /logout/i })).toBeVisible();
    });

    test('should display correctly on tablet viewport', async ({ page }) => {
      await createTenantOwnerSession(page.context());
      await mockTenantApi(page);

      // Set tablet viewport
      await page.setViewportSize({ width: 768, height: 1024 });

      await page.goto('/admin/tenant');

      // All elements should be visible
      await expect(page.getByRole('heading', { name: /tenant dashboard/i })).toBeVisible();
      await expect(page.getByText(/manage invitations/i)).toBeVisible();
    });
  });
});
