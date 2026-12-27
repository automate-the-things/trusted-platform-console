import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { lost, ok, refused, stubControlPlane, withControlPlane, type Answer } from '@/test/control-plane-fetch';
import ContainersPage from './page';

// #14: a failed container read is an error with Retry, never an empty list
// with zero counters.

vi.mock('next/navigation', () => ({
  useParams: () => ({}),
  usePathname: () => '/compute/containers',
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const LIST_PATH = '/api/v1/compute/containers';
const LIST_OP = `GET ${LIST_PATH}`;

function renderList(answer: Answer) {
  const sent = stubControlPlane({
    'GET /api/v1/capabilities': ok({
      capabilities: [{ op: LIST_OP, kind: 'route', enabled: true }],
      total: 1,
      enabled: 1,
    }),
    [LIST_OP]: answer,
  });
  render(withControlPlane(<ContainersPage />));
  return sent;
}

describe('ContainersPage list states', () => {
  for (const [name, answer] of [
    ['refused', refused(403, 'permission denied')],
    ['thrown', lost()],
  ] as const) {
    it(`shows a ${name} read as an error with Retry, without an empty list or counters`, async () => {
      const sent = renderList(answer);

      const alert = await screen.findByTestId('container-list-error', {}, { timeout: 10000 });
      if (name === 'refused') expect(alert.textContent).toContain('permission denied');
      expect(screen.queryByText('No containers found')).toBeNull();
      expect(screen.queryByText('Total')).toBeNull();

      const reads = () => sent.filter((r) => r.method === 'GET' && r.path === LIST_PATH).length;
      const before = reads();
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
      });
      await waitFor(() => expect(reads()).toBeGreaterThan(before));
    }, 15000);
  }

  it('lists the containers of a good read', async () => {
    renderList(ok({ containers: [{ id: 'ct-1', state: 'CONTAINER_STATE_RUNNING', config: { name: 'api-1' } }] }));

    await waitFor(() => expect(screen.getByRole('link', { name: 'api-1' })).toBeTruthy());
    expect(screen.queryByTestId('container-list-error')).toBeNull();
  });
});
