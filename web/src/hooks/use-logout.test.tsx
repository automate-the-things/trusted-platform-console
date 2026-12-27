import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider, useOptionalAuth } from '@/contexts/AuthContext';
import { getCookie } from '@/utils/cookie';

import { useLogout } from './use-logout';

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/dashboard' }));

function b64url(value: unknown): string {
  return btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function signIn() {
  const claims = { sub: 'u-1', email: 'owner@example.com', tenant_id: 't-1', exp: Math.floor(Date.now() / 1000) + 3600 };
  document.cookie = `jwt=${b64url({ alg: 'none' })}.${b64url(claims)}.sig; path=/`;
}

const SESSION_COOKIES = ['jwt', 'refresh', 'uid'];
const sessionCookies = () => SESSION_COOKIES.filter((name) => getCookie(name) !== null);

beforeEach(() => {
  signIn();
  document.cookie = 'refresh=r; path=/';
  document.cookie = 'uid=u-1; path=/';
  document.cookie = 'theme=dark; path=/';
});

afterEach(() => {
  cleanup();
  for (const name of [...SESSION_COOKIES, 'theme']) document.cookie = `${name}=; path=/; max-age=-1`;
  router.push.mockClear();
  router.replace.mockClear();
});

const useBoth = () => ({ logout: useLogout(), auth: useOptionalAuth() });

describe('useLogout', () => {
  it('outside the provider clears the session cookies alone and goes to sign in', () => {
    const { result } = renderHook(useBoth);
    expect(result.current.auth).toBeNull();
    expect(sessionCookies()).toEqual(SESSION_COOKIES);

    act(() => result.current.logout());

    expect(sessionCookies()).toEqual([]);
    expect(getCookie('theme')).toBe('dark');
    expect(router.replace).toHaveBeenCalledWith('/auth/webauthn');
  });

  it('inside the provider also drops the signed-in user', async () => {
    const { result } = renderHook(useBoth, { wrapper: AuthProvider });
    await waitFor(() => expect(result.current.auth?.user?.email).toBe('owner@example.com'));

    act(() => result.current.logout());

    expect(result.current.auth?.user).toBeNull();
    expect(sessionCookies()).toEqual([]);
    expect(router.replace).toHaveBeenCalledWith('/auth/webauthn');
  });
});
