import { Suspense } from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '@/contexts/AuthContext';
import { ok, stubControlPlane, withControlPlane } from '@/test/control-plane-fetch';

// #16: the route wrapper names the static-export placeholder and renders the
// real detail view; the detail view's own behaviour is tested beside it.

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: '0a1b2c3d' }),
  usePathname: () => '/ca/certificates/0a1b2c3d',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

import Page, { generateStaticParams } from './page';

function jwtFor(payload: Record<string, unknown>): string {
  const b64 = (o: Record<string, unknown>) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b64({ alg: 'none', typ: 'JWT' })}.${b64(payload)}.sig`;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.cookie = 'jwt=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
});

describe('generateStaticParams', () => {
  it('returns the one placeholder entry the static export needs', () => {
    expect(generateStaticParams()).toEqual([{ id: '__placeholder__' }]);
  });
});

describe('Page', () => {
  it('renders the detail view, which asks the server what it offers and withholds what it does not', async () => {
    document.cookie = `jwt=${jwtFor({ sub: 'user-7', email: 'op@example.com', tenant_id: 'tenant-42', exp: Math.floor(Date.now() / 1000) + 3600 })}; path=/`;
    const sent = stubControlPlane({ 'GET /api/v1/capabilities': ok({ capabilities: [], total: 0, enabled: 0 }) });

    await act(async () => {
      render(
        withControlPlane(
          <AuthProvider>
            <Suspense fallback={null}>
              <Page params={Promise.resolve({ id: '0a1b2c3d' })} />
            </Suspense>
          </AuthProvider>,
        ),
      );
    });

    // The view names the reason in a notice, or on the gated control it disables.
    await waitFor(() => {
      const withheld = [...screen.queryAllByText(/not offered by this server/), ...screen.queryAllByTitle(/not offered by this server/)];
      expect(withheld.length).toBeGreaterThan(0);
    });
    expect(sent.some((r) => r.method === 'GET' && r.path === '/api/v1/capabilities')).toBe(true);
  });
});
