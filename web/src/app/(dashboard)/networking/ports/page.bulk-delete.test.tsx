import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

// #2033: every op served; the gates are tested in page.capability-gate.test.tsx.
vi.mock('@/hooks/use-capabilities', () => ({
  useCapabilities: () => ({ loading: false, error: undefined, capability: () => ({ enabled: true }) }),
}));

import { ok, refused, stubControlPlane, withControlPlane, type Answer } from '@/test/control-plane-fetch';

// The ports page's bulk Delete asks the operator first, sends one DELETE per
// selected port through the real SDK client, counts a port the server refused
// as not deleted, and reads the list again whatever the outcome.

type Row = Record<string, unknown> & { id: string };
type Column = { id?: string; accessorKey?: string; cell?: (ctx: { row: { getValue: (k: string) => unknown; original: Row } }) => ReactNode };
type Action = { label: string; onClick: (rows: Row[]) => void };

// Every row counts as selected: the bulk button hands the action all rows.
vi.mock('@/components/ui/data-table', () => ({
  createSelectColumn: () => ({ id: 'select' }),
  DataTable: ({ columns, data, bulkActions }: { columns: Column[]; data: Row[]; bulkActions: Action[] }) => (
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
      {bulkActions.map((a) => (
        <button key={a.label} onClick={() => a.onClick(data)}>
          bulk-{a.label}
        </button>
      ))}
    </div>
  ),
}));

vi.mock('@/components/ui/data-table-row-actions', () => ({
  DataTableRowActions: () => null,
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
    [`DELETE ${PORTS_PATH}/p1`]: ok({}),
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

async function bulkDelete(): Promise<void> {
  render(withControlPlane(<PortsPage />));
  await screen.findByText('eth1');
  await act(async () => {
    fireEvent.click(screen.getByText('bulk-Delete'));
  });
}

describe('SDNPortsPage bulk delete', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('asks first and sends no request when cancelled', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const sent = stubControlPlane(routes(ok({})));
    await bulkDelete();

    expect(confirm).toHaveBeenCalledWith('Are you sure you want to delete 2 port(s)?');
    expect(deletes(sent)).toEqual([]);
    expect(toasts()).toEqual([]);
  });

  it('sends one DELETE per selected port once confirmed', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const sent = stubControlPlane(routes(ok({})));
    await bulkDelete();

    await waitFor(() => expect(toasts()).toEqual(['Ports Deleted: 2 ports have been deleted']));
    expect(deletes(sent).sort()).toEqual([`${PORTS_PATH}/p1`, `${PORTS_PATH}/p2`]);
  });

  it('reports a port the server refused and reads the list again', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const sent = stubControlPlane(routes(refused(404, 'port not found')));
    render(withControlPlane(<PortsPage />));
    await screen.findByText('eth1');
    const before = portListReads(sent);

    await act(async () => {
      fireEvent.click(screen.getByText('bulk-Delete'));
    });

    await waitFor(() => expect(toasts()).toHaveLength(1));
    expect(toasts()[0]).toMatch(/^Error deleting ports: 1 of 2 ports were not deleted: /);
    await waitFor(() => expect(portListReads(sent)).toBeGreaterThan(before));
  });
});
