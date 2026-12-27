import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { stubControlPlane, withControlPlane } from '@/test/control-plane-fetch';
import type { GatewayRoute } from '@/types/infrastructure';

import { GatewayRoutesTable } from './gateway-routes-table';

// An open Radix menu stalls in jsdom, so the menu's items show in place.
vi.mock('@/components/ui/dropdown-menu', () => {
  const Plain = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    DropdownMenu: Plain,
    DropdownMenuTrigger: Plain,
    DropdownMenuContent: Plain,
    DropdownMenuLabel: Plain,
    DropdownMenuSeparator: () => null,
    DropdownMenuItem: ({ children, onClick }: { children?: ReactNode; onClick?: () => void }) => (
      <button role="menuitem" onClick={onClick}>
        {children}
      </button>
    ),
  };
});

const route = (over: Partial<GatewayRoute>): GatewayRoute => ({
  id: 'r-1',
  path: '/api/orders',
  method: 'GET',
  backend: 'orders:8080',
  authRequired: true,
  status: 'active',
  requestsTotal: 42,
  requestsPerSecond: 1.234,
  avgLatencyMs: 12.4,
  ...over,
});

function show(routes: GatewayRoute[], onEdit?: (route: GatewayRoute) => void) {
  stubControlPlane({});
  render(withControlPlane(<GatewayRoutesTable routes={routes} onRefresh={vi.fn()} onEdit={onEdit} />));
}

/** The text of each cell of the row that holds path, without the actions. */
const cells = (path: string) =>
  within(screen.getByText(path).closest('tr')!)
    .getAllByRole('cell')
    .slice(0, -1)
    .map((cell) => cell.textContent);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('GatewayRoutesTable', () => {
  it('shows a row for each route', () => {
    show([
      route({ rateLimit: 100, rateLimitWindow: '10s' }),
      route({ id: 'r-2', path: '/public', method: '*', backend: 'web:80', authRequired: false, status: 'inactive', requestsTotal: 0, requestsPerSecond: 0, avgLatencyMs: 0 }),
    ]);
    expect(cells('/api/orders')).toEqual(['/api/orders', 'GET', 'orders:8080', '100/10s', 'Required', 'active', '42(1.23/s)', '12ms']);
    expect(cells('/public')).toEqual(['/public', '*', 'web:80', '-', 'None', 'inactive', '0(0.00/s)', '0ms']);
  });

  it('counts a rate limit without a window per minute', () => {
    show([route({ rateLimit: 5 })]);
    expect(cells('/api/orders')[3]).toBe('5/1m');
  });

  it('offers Edit when the page can edit, and hands over the route of that row', () => {
    const onEdit = vi.fn();
    const second = route({ id: 'r-2', path: '/second' });
    show([route({}), second], onEdit);
    fireEvent.click(within(screen.getByText('/second').closest('tr')!).getByRole('menuitem', { name: 'Edit' }));
    expect(onEdit.mock.calls).toEqual([[second]]);
  });

  it('offers no Edit when the page cannot edit', () => {
    show([route({})]);
    expect(screen.getAllByRole('menuitem').length).toBeGreaterThan(0);
    expect(screen.queryByRole('menuitem', { name: 'Edit' })).toBeNull();
  });

  it('says so when there are no routes', () => {
    show([]);
    expect(screen.getByText('No routes found')).toBeTruthy();
    expect(screen.queryByRole('menuitem')).toBeNull();
  });
});
