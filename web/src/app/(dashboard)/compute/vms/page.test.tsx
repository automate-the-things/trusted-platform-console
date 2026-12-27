import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { lost, ok, refused, stubControlPlane, withControlPlane, type Answer } from '@/test/control-plane-fetch';
import VMsPage from './page';

// #2044: the VM list's Create VM button sits behind the server's capability gate.

vi.mock('next/navigation', () => ({
  useParams: () => ({}),
  usePathname: () => '/compute/vms',
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const CREATE_OP = 'POST /api/v1/compute/vms';
const REASON = 'not-configured: compute';

const LIST_OP = 'GET /api/v1/compute/vms';
const LIST_REASON = 'not-configured: compute list';

describe('VMsPage ListVMs read gate', () => {
  it('sends no ListVMs read and shows the reason when ListVMs is off', async () => {
    const sent = stubControlPlane({
      'GET /api/v1/capabilities': ok({
        capabilities: [
          { op: LIST_OP, kind: 'route', enabled: false, reason: LIST_REASON },
          { op: CREATE_OP, kind: 'route', enabled: true },
        ],
        total: 2,
        enabled: 1,
      }),
      'GET /api/v1/compute/vms': ok({ vms: [] }),
    });
    render(withControlPlane(<VMsPage />));

    await waitFor(() => expect(screen.getByText(LIST_REASON)).toBeTruthy());
    expect(screen.queryByTestId('vm-table')).toBeNull();
    await new Promise((r) => setTimeout(r, 50));
    expect(sent.some((r) => r.method === 'GET' && r.path === '/api/v1/compute/vms')).toBe(false);
  });

  it('reads ListVMs when it is on', async () => {
    const sent = stubControlPlane({
      'GET /api/v1/capabilities': ok({
        capabilities: [{ op: LIST_OP, kind: 'route', enabled: true }],
        total: 1,
        enabled: 1,
      }),
      'GET /api/v1/compute/vms': ok({ vms: [] }),
    });
    render(withControlPlane(<VMsPage />));

    await waitFor(() => expect(screen.getByTestId('vm-table')).toBeTruthy());
    expect(sent.some((r) => r.method === 'GET' && r.path === '/api/v1/compute/vms')).toBe(true);
  });
});

describe('VMsPage Create VM', () => {
  it('disables Create VM when CreateVM is off', async () => {
    stubControlPlane({
      'GET /api/v1/capabilities': ok({
        capabilities: [{ op: CREATE_OP, kind: 'route', enabled: false, reason: REASON }],
        total: 1,
        enabled: 0,
      }),
      'GET /api/v1/compute/vms': ok({ vms: [] }),
    });
    render(withControlPlane(<VMsPage />));

    await waitFor(() => {
      const create = screen.getByRole('button', { name: /Create VM/ }) as HTMLButtonElement;
      expect(create.getAttribute('data-capability-op')).toBe(CREATE_OP);
      expect(create.getAttribute('data-capability-enabled')).toBe('false');
      expect(create.disabled).toBe(true);
      expect(create.title).toBe(REASON);
    });
  });
});

// #14: a failed read is an error with Retry, never an empty list with zero
// counters, and a paused machine is counted as suspended.
describe('VMsPage list states', () => {
  function renderList(answer: Answer) {
    const sent = stubControlPlane({
      'GET /api/v1/capabilities': ok({
        capabilities: [{ op: LIST_OP, kind: 'route', enabled: true }],
        total: 1,
        enabled: 1,
      }),
      [LIST_OP]: answer,
    });
    render(withControlPlane(<VMsPage />));
    return sent;
  }

  for (const [name, answer] of [
    ['refused', refused(403, 'permission denied')],
    ['thrown', lost()],
  ] as const) {
    it(`shows a ${name} read as an error with Retry, without an empty list or counters`, async () => {
      const sent = renderList(answer);

      const alert = await screen.findByTestId('vm-list-error', {}, { timeout: 10000 });
      if (name === 'refused') expect(alert.textContent).toContain('permission denied');
      expect(screen.queryByTestId('vm-table-empty')).toBeNull();
      expect(screen.queryByText('No virtual machines found')).toBeNull();
      expect(screen.queryByText('Total VMs')).toBeNull();

      const reads = () => sent.filter((r) => r.method === 'GET' && r.path === LIST_OP.slice(4)).length;
      const before = reads();
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
      });
      await waitFor(() => expect(reads()).toBeGreaterThan(before));
    }, 15000);
  }

  it('counts a paused machine as suspended', async () => {
    renderList(ok({ vms: [{ id: 'vm-p', state: 'VM_STATE_PAUSED', config: { name: 'paused-1' } }] }));

    await waitFor(() => expect(screen.getByTestId('vm-count-suspended').textContent).toBe('1'));
    expect(screen.getByTestId('vm-row').textContent).toContain('suspended');
  });
});
