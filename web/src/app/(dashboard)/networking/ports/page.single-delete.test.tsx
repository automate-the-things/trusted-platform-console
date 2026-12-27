import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

// #2033: every op served; the gates are tested in page.capability-gate.test.tsx.
vi.mock('@/hooks/use-capabilities', () => ({
  useCapabilities: () => ({ loading: false, error: undefined, capability: () => ({ enabled: true }) }),
}));

import { ok, refused, stubControlPlane, withControlPlane, type Answer } from '@/test/control-plane-fetch';

// The ports page's row Delete asks the operator first, sends one DELETE
// through the real SDK client, reports a delete the server refused as an
// error (never "Port Deleted") and reads the list again whatever the outcome.

type Row = Record<string, unknown> & { id: string };
type Column = { id?: string; accessorKey?: string; cell?: (ctx: { row: { getValue: (k: string) => unknown; original: Row } }) => ReactNode };

vi.mock('@/components/ui/data-table', () => ({
  createSelectColumn: () => ({ id: 'select' }),
  DataTable: ({ columns, data }: { columns: Column[]; data: Row[] }) => (
    <div>
      {data.map((r) => (
        <div key={r.id} data-testid={`row-${r.id}`}>
          {columns
            .filter((c) => c.cell)
            .map((c, i) => (
              <div key={i} data-col={c.accessorKey ?? c.id}>
                {c.cell!({ row: { getValue: (k) => r[k], original: r } })}
              </div>
            ))}
        </div>
      ))}
    </div>
  ),
}));

vi.mock('@/components/ui/data-table-row-actions', () => ({
  DataTableRowActions: ({ row, actions }: { row: Row; actions: { label: string; onClick: (r: Row) => void }[] }) => (
    <div>
      {actions.map((a) => (
        <button key={a.label} onClick={() => a.onClick(row)}>
          {a.label}
        </button>
      ))}
    </div>
  ),
}));

import PortsPage from './page';

const PORTS_PATH = '/api/v1/sdn/bridges/br-int/ports';

function routes(p2Delete: Answer): Record<string, Answer> {
  return {
    'GET /api/v1/sdn/bridges': ok({ bridges: [{ id: 'br-int' }] }),
    [`GET ${PORTS_PATH}`]: ok({
      ports: [
        { id: 'p1', config: { name: 'eth0' }, status: 'PORT_STATUS_UP' },
        { id: 'p2', config: { name: 'eth1' }, status: 'PORT_STATUS_DOWN' },
      ],
    }),
    [`DELETE ${PORTS_PATH}/p2`]: p2Delete,
  };
}

function deletes(sent: { method: string; path: string }[]): string[] {
  return sent.filter((r) => r.method === 'DELETE').map((r) => r.path);
}

function portListReads(sent: { method: string; path: string }[]): number {
  return sent.filter((r) => r.method === 'GET' && r.path === PORTS_PATH).length;
}

function toasts(): string[] {
  return screen.queryAllByTestId('toast').map((t) => t.textContent ?? '');
}

// deleteEth1 clicks Delete in eth1's row menu and returns how often the
// port list had been read before the click.
async function deleteEth1(sent: { method: string; path: string }[]): Promise<number> {
  render(withControlPlane(<PortsPage />));
  const row = await screen.findByTestId('row-p2');
  await screen.findByText('eth1');
  const before = portListReads(sent);
  await act(async () => {
    fireEvent.click(within(row).getByText('Delete'));
  });
  return before;
}

describe('SDNPortsPage single delete', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('asks first and sends no request when cancelled', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const sent = stubControlPlane(routes(ok({})));
    const before = await deleteEth1(sent);

    expect(confirm).toHaveBeenCalledWith('Are you sure you want to delete port eth1?');
    expect(deletes(sent)).toEqual([]);
    expect(toasts()).toEqual([]);
    expect(portListReads(sent)).toBe(before);
  });

  it('sends one DELETE once confirmed and reads the list again', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const sent = stubControlPlane(routes(ok({})));
    const before = await deleteEth1(sent);

    await waitFor(() => expect(toasts()).toEqual(['Port Deleted: Port eth1 has been deleted']));
    expect(deletes(sent)).toEqual([`${PORTS_PATH}/p2`]);
    await waitFor(() => expect(portListReads(sent)).toBeGreaterThan(before));
  });

  it('reports a delete the server refused, never Port Deleted, and reads the list again', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const sent = stubControlPlane(routes(refused(404, 'port not found')));
    const before = await deleteEth1(sent);

    await waitFor(() => expect(toasts()).toHaveLength(1));
    expect(toasts()[0]).toMatch(/^Error deleting port: /);
    expect(toasts()[0]).not.toMatch(/Deleted/);
    await waitFor(() => expect(portListReads(sent)).toBeGreaterThan(before));
  });
});
