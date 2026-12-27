import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ok, stubControlPlane, withControlPlane } from '@/test/control-plane-fetch';
import VMDetailPage from './vm-detail-client';

// An address with no VM ID reads no VM and says why.

vi.mock('next/navigation', () => ({
  useParams: () => ({}),
  usePathname: () => '/compute/vms',
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('VMDetailPage without a VM ID', () => {
  it('says the address holds no VM ID and sends no VM read', async () => {
    const sent = stubControlPlane({
      'GET /api/v1/capabilities': ok({ capabilities: [], total: 0, enabled: 0 }),
    });
    render(withControlPlane(<VMDetailPage />));
    expect(await screen.findByText(/No VM ID in the address/)).toBeTruthy();
    expect(sent.filter((r) => r.path.startsWith('/api/v1/compute/'))).toEqual([]);
  });
});
