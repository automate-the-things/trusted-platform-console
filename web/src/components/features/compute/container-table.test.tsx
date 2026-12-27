import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ok, stubControlPlane, withControlPlane } from '@/test/control-plane-fetch';
import type { Container } from '@/types/infrastructure';
import { ContainerTable } from './container-table';

// #14: Stop and Delete interrupt a running workload, so the container list
// asks first, as the VM list's Delete does, and a missing creation time is
// not shown as the current time.

// Plain elements so every menu item renders without opening the menu.
vi.mock('@/components/ui/dropdown-menu', () => {
  const Plain = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    DropdownMenu: Plain,
    DropdownMenuContent: Plain,
    DropdownMenuLabel: Plain,
    DropdownMenuSeparator: Plain,
    DropdownMenuTrigger: Plain,
    DropdownMenuItem: ({ children, ...p }: { children?: ReactNode } & Record<string, unknown>) => (
      <button type="button" role="menuitem" {...p}>
        {children}
      </button>
    ),
  };
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const OPS = [
  'POST /api/v1/compute/containers/{id}/start',
  'POST /api/v1/compute/containers/{id}/stop',
  'DELETE /api/v1/compute/containers/{id}',
];

const caps = ok({
  capabilities: OPS.map((op) => ({ op, kind: 'route', enabled: true })),
  total: OPS.length,
  enabled: OPS.length,
});

const running: Container = {
  id: 'ct-1',
  name: 'api-1',
  image: 'registry.example/api:1',
  status: 'running',
  ports: [],
  createdAt: '2026-11-01T00:00:00Z',
};

function item(name: string): HTMLButtonElement {
  return screen.getByRole('menuitem', { name }) as HTMLButtonElement;
}

describe('ContainerTable Stop and Delete confirm', () => {
  const routes = {
    Stop: { method: 'POST', path: '/api/v1/compute/containers/ct-1/stop' },
    Delete: { method: 'DELETE', path: '/api/v1/compute/containers/ct-1' },
  } as const;

  async function click(name: keyof typeof routes, answer: boolean) {
    const confirm = vi.fn(() => answer);
    vi.stubGlobal('confirm', confirm);
    const { method, path } = routes[name];
    const sent = stubControlPlane({
      'GET /api/v1/capabilities': caps,
      [`${method} ${path}`]: ok({}),
    });
    render(withControlPlane(<ContainerTable containers={[running]} onRefresh={vi.fn()} />));
    await waitFor(() => expect(item(name).disabled).toBe(false));
    await act(async () => {
      fireEvent.click(item(name));
    });
    const calls = () => sent.filter((r) => r.method === method && r.path === path).length;
    return { confirm, calls };
  }

  for (const name of ['Stop', 'Delete'] as const) {
    it(`sends no ${name} when the question is declined`, async () => {
      const { confirm, calls } = await click(name, false);

      expect(confirm).toHaveBeenCalledTimes(1);
      expect(String((confirm.mock.calls[0] as unknown[] | undefined)?.[0] ?? '')).toContain('api-1');
      await new Promise((r) => setTimeout(r, 50));
      expect(calls()).toBe(0);
    });

    it(`sends one ${name} when the question is accepted`, async () => {
      const { confirm, calls } = await click(name, true);

      expect(confirm).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(calls()).toBe(1));
    });
  }
});

describe('ContainerTable rows', () => {
  it('shows a missing creation time as not reported, not as now', () => {
    stubControlPlane({ 'GET /api/v1/capabilities': caps });
    render(withControlPlane(<ContainerTable containers={[{ ...running, createdAt: undefined }]} onRefresh={vi.fn()} />));

    const row = screen.getByRole('link', { name: 'api-1' }).closest('tr');
    expect(row?.textContent).toContain('not reported');
    expect(row?.textContent).not.toMatch(/less than a minute ago/);
  });
});
