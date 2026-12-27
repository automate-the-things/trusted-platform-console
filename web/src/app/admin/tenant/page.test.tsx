import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import TenantPage from './page';

// One router for every render: the page's effect depends on it.
const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
}));
vi.mock('@/hooks/use-logout', () => ({
  useLogout: () => () => {},
}));

function b64url(value: unknown): string {
  return btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function signIn(claims: Record<string, unknown>) {
  document.cookie = `jwt=${b64url({ alg: 'none' })}.${b64url(claims)}.sig; path=/`;
}

function answer(status: number, body: unknown) {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  document.cookie = 'jwt=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
  cleanup();
  router.push.mockClear();
  vi.unstubAllGlobals();
});

describe('tenant page', () => {
  it('sends a visitor without a token to sign in', async () => {
    const fetchMock = answer(200, {});
    render(<TenantPage />);

    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/auth/webauthn'));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows the workspace and offers invitations to its owner', async () => {
    signIn({ sub: 'u-1', email: 'owner@example.com', tenant_id: 't-1', is_tenant_owner: true });
    answer(200, { name: 'Acme', member_count: 3 });
    render(<TenantPage />);

    expect(screen.getByText('Loading tenant information...')).toBeTruthy();
    expect(await screen.findByText('Acme')).toBeTruthy();
    expect(screen.getByText('t-1')).toBeTruthy();
    expect(screen.getByText('3')).toBeTruthy();
    expect(screen.getByText('Manage Invitations')).toBeTruthy();
  });

  it('keeps the invitations from a member who does not own the workspace', async () => {
    signIn({ sub: 'u-2', email: 'member@example.com', tenant_id: 't-1', is_tenant_owner: false });
    answer(200, { name: 'Acme', member_count: 3 });
    render(<TenantPage />);

    expect(await screen.findByText('Acme')).toBeTruthy();
    expect(screen.queryByText('Manage Invitations')).toBeNull();
  });

  it('shows the error and still the workspace ID when the read is refused', async () => {
    signIn({ sub: 'u-1', email: 'owner@example.com', tenant_id: 't-1', is_tenant_owner: true });
    answer(500, {});
    render(<TenantPage />);

    expect(await screen.findByText('Failed to fetch tenant information')).toBeTruthy();
    expect(screen.getByText('t-1')).toBeTruthy();
  });

  it('does not navigate from View Members, which is coming soon', async () => {
    signIn({ sub: 'u-1', email: 'owner@example.com', tenant_id: 't-1', is_tenant_owner: true });
    answer(200, { name: 'Acme', member_count: 3 });
    render(<TenantPage />);

    const members = await screen.findByText('View Members');
    expect(screen.getByText('Coming Soon')).toBeTruthy();
    fireEvent.click(members);
    expect(router.push).not.toHaveBeenCalled();

    // The card beside it still opens its page.
    fireEvent.click(screen.getByText('Dashboard'));
    expect(router.push).toHaveBeenCalledWith('/dashboard');
  });

  it('shows an empty workspace without a read when the token has no tenant', async () => {
    signIn({ sub: 'u-3', email: 'solo@example.com' });
    const fetchMock = answer(200, {});
    render(<TenantPage />);

    expect(await screen.findByText('Workspace Information')).toBeTruthy();
    expect(screen.getByText('N/A')).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
