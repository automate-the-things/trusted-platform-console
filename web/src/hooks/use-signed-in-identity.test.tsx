import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '@/contexts/AuthContext';

import { useSignedInIdentity } from './use-signed-in-identity';

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/dashboard' }));

function b64url(value: unknown): string {
  return btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function signIn() {
  const claims = { sub: 'u-1', email: 'owner@example.com', tenant_id: 't-1', exp: Math.floor(Date.now() / 1000) + 3600 };
  document.cookie = `jwt=${b64url({ alg: 'none' })}.${b64url(claims)}.sig; path=/`;
}

afterEach(() => {
  cleanup();
  document.cookie = 'jwt=; path=/; max-age=-1';
});

describe('useSignedInIdentity', () => {
  it("shows the token's email, tenant and initial", async () => {
    signIn();
    const { result } = renderHook(() => useSignedInIdentity(), { wrapper: AuthProvider });
    await waitFor(() =>
      expect(result.current).toEqual({ email: 'owner@example.com', tenantId: 't-1', initial: 'O' }),
    );
  });

  it('is null inside the provider when nobody is signed in', () => {
    const { result } = renderHook(() => useSignedInIdentity(), { wrapper: AuthProvider });
    expect(result.current).toBeNull();
  });

  it('is null outside the provider', () => {
    signIn();
    const { result } = renderHook(() => useSignedInIdentity());
    expect(result.current).toBeNull();
  });
});
