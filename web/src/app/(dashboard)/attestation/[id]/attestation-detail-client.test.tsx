import { Suspense } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ok, stubControlPlane, withControlPlane, type Answer } from '@/test/control-plane-fetch';
import AttestationDetailPage from './attestation-detail-client';

// The manifest detail reads GetManifest through the real SDK client only
// when the server's capabilities listing offers the op (#2038); when the op
// is off the manifest is not fetched and the server's reason is shown.

const { push } = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  usePathname: () => '/attestation/m-1',
}));

const GET_OP = 'GET /api/v1/attestation/manifests/{id}';
const GET_PATH = 'GET /api/v1/attestation/manifests/m-1';
const CAPS_PATH = 'GET /api/v1/capabilities';
const OFF_REASON = 'not-configured: attestation';

function caps(off = false): Answer {
  const capabilities = [
    off
      ? { op: GET_OP, kind: 'route', enabled: false, reason: OFF_REASON }
      : { op: GET_OP, kind: 'route', enabled: true },
  ];
  return ok({ capabilities, total: capabilities.length, enabled: off ? 0 : 1 });
}

const manifest = ok({
  manifest: { id: 'm-1', hostId: 'lab-node-1', timestamp: '2026-08-31T00:00:00Z', signature: 'c2ln' },
});

async function renderPage() {
  await act(async () => {
    render(
      withControlPlane(
        <Suspense fallback={<p>suspended</p>}>
          <AttestationDetailPage params={Promise.resolve({ id: 'm-1' })} />
        </Suspense>,
      ),
    );
  });
}

describe('AttestationDetailPage capability gate', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    push.mockReset();
  });

  it('shows the manifest from GetManifest when the server offers it', async () => {
    const sent = stubControlPlane({ [CAPS_PATH]: caps(), [GET_PATH]: manifest });
    await renderPage();

    expect(await screen.findByRole('heading', { name: 'lab-node-1' })).toBeTruthy();
    expect(sent.some((r) => r.method === 'GET' && r.path === '/api/v1/attestation/manifests/m-1')).toBe(true);
  });

  it('names the icon-only back button and returns to the attestation list', async () => {
    stubControlPlane({ [CAPS_PATH]: caps(), [GET_PATH]: manifest });
    await renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Back to attestations' }));
    expect(push).toHaveBeenCalledWith('/attestation');
  });

  it("does not fetch the manifest and shows the server's reason when the op is off", async () => {
    const sent = stubControlPlane({ [CAPS_PATH]: caps(true), [GET_PATH]: manifest });
    await renderPage();

    expect(await screen.findByText(OFF_REASON)).toBeTruthy();
    await waitFor(() => expect(sent.some((r) => r.path === '/api/v1/capabilities')).toBe(true));
    expect(sent.some((r) => r.path === '/api/v1/attestation/manifests/m-1')).toBe(false);
    expect(screen.queryByText('Attestation not found')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'lab-node-1' })).toBeNull();
  });
});
