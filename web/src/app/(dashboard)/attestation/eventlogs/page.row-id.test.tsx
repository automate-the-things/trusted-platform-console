import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ok, stubControlPlane, withControlPlane } from '@/test/control-plane-fetch';
import EventLogsPage from './page';

// Each event log row has its own row ID: a PCR index reported in two banks,
// and a VM whose ID reads like the host's part of an ID, are rows of their own.

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => '/attestation/eventlogs',
}));

const LIST_PATH = 'GET /api/v1/attestation/manifests';
const CAPS_PATH = 'GET /api/v1/capabilities';

const caps = ok({
  capabilities: [{ op: LIST_PATH, kind: 'route', enabled: true }],
  total: 1,
  enabled: 1,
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
        pcrs: [
          { index: 0, value: 'AAAA', algorithm: 'SHA1' },
          { index: 0, value: 'BBBB', algorithm: 'SHA256' },
        ],
      },
      vms: [
        {
          vmId: 'host',
          hostId: 'lab-node-1',
          timestamp: now,
          pcrs: [{ index: 0, value: 'CCCC', algorithm: 'SHA1' }],
        },
      ],
    },
  ],
});

describe('EventLogsPage row IDs', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('gives every PCR of every bank and device a row ID of its own', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    stubControlPlane({ [CAPS_PATH]: caps, [LIST_PATH]: listed });
    render(withControlPlane(<EventLogsPage />));

    expect(await screen.findByText('VM: host')).toBeTruthy();
    expect(screen.getAllByText('lab-node-1')).toHaveLength(2);
    const duplicateKey = errors.mock.calls.some((args) =>
      args.some((a) => typeof a === 'string' && a.includes('same key'))
    );
    expect(duplicateKey).toBe(false);
  });
});
