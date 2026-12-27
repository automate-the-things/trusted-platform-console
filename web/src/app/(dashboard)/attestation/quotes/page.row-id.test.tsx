import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ok, stubControlPlane, withControlPlane } from '@/test/control-plane-fetch';
import QuotesPage from './page';

// The host's quote and the quote of a VM whose ID is "host" are two rows with
// two row IDs.

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/attestation/quotes',
}));

const LIST_PATH = 'GET /api/v1/attestation/manifests';
const CAPS_PATH = 'GET /api/v1/capabilities';

const caps = ok({
  capabilities: [
    { op: LIST_PATH, kind: 'route', enabled: true },
    { op: 'POST /api/v1/attestation/quote', kind: 'route', enabled: true },
    { op: 'POST /api/v1/attestation/quote/verify', kind: 'route', enabled: true },
  ],
  total: 3,
  enabled: 3,
});

const now = new Date().toISOString();
const listed = ok({
  manifests: [
    {
      id: 'm-1',
      hostId: 'lab-node-1',
      timestamp: now,
      host: {
        timestamp: now,
        hashAlgorithm: 'SHA256',
        pcrs: [{ index: 0, value: 'AAAA', algorithm: 'SHA256' }],
      },
      vms: [
        {
          vmId: 'host',
          hostId: 'lab-node-1',
          timestamp: now,
          hashAlgorithm: 'SHA256',
          pcrs: [{ index: 0, value: 'BBBB', algorithm: 'SHA256' }],
        },
      ],
    },
  ],
});

describe('QuotesPage row IDs', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('keeps the host quote and the quote of a VM named "host" apart', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    stubControlPlane({ [CAPS_PATH]: caps, [LIST_PATH]: listed });
    render(withControlPlane(<QuotesPage />));

    expect(await screen.findByText('VM: host')).toBeTruthy();
    expect(screen.getAllByText('lab-node-1').length).toBeGreaterThan(0);
    const duplicateKey = errors.mock.calls.some((args) =>
      args.some((a) => typeof a === 'string' && a.includes('same key'))
    );
    expect(duplicateKey).toBe(false);
  });
});
