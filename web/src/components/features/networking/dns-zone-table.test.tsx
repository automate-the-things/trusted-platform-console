import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ok, refused, stubControlPlane, withControlPlane } from '@/test/control-plane-fetch';
import type { DNSZone } from '@/types/infrastructure';

import { DNSZoneTable } from './dns-zone-table';

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

// An open Radix menu stalls later awaits in jsdom (see dns-record-table.test.tsx),
// so the menu renders as plain elements that are always shown.
vi.mock('@/components/ui/dropdown-menu', async () => {
  const { createElement, Fragment } = await import('react');
  type Props = { children?: ReactNode } & Record<string, unknown>;
  const passthrough = ({ children }: Props) => createElement(Fragment, null, children);
  return {
    DropdownMenu: passthrough,
    DropdownMenuTrigger: passthrough,
    DropdownMenuContent: ({ children }: Props) => createElement('div', { role: 'menu' }, children),
    DropdownMenuItem: ({ children, onSelect, onClick }: Props) =>
      createElement(
        'button',
        { role: 'menuitem', onClick: (onSelect ?? onClick) as (() => void) | undefined },
        children,
      ),
    DropdownMenuLabel: passthrough,
    DropdownMenuSeparator: () => createElement('hr'),
  };
});

const DELETE_PATH = 'DELETE /api/v1/dns/zones/example.com';

function zone(over: Partial<DNSZone> = {}): DNSZone {
  return {
    id: '1',
    name: 'example.com',
    type: 'primary',
    recordCount: 4,
    ttl: 3600,
    serial: 2026122701,
    refresh: 3600,
    retry: 600,
    expire: 604800,
    createdAt: '',
    updatedAt: '',
    ...over,
  };
}

function renderTable(zones: DNSZone[], onRefresh = vi.fn()) {
  render(withControlPlane(<DNSZoneTable zones={zones} onRefresh={onRefresh} />));
  return onRefresh;
}

function row(name: string): HTMLElement {
  return screen.getByText(name).closest('tr') as HTMLElement;
}

function cells(name: string): (string | null)[] {
  return within(row(name)).getAllByRole('cell').slice(0, 5).map((c) => c.textContent);
}

beforeEach(() => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});

afterEach(() => {
  cleanup();
  router.push.mockClear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('DNSZoneTable', () => {
  it('shows a row for each zone', () => {
    const threeDaysAgo = new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString();
    renderTable([
      zone({ createdAt: threeDaysAgo }),
      zone({ id: '2', name: 'lab.internal', type: 'secondary', recordCount: 1, serial: 7 }),
    ]);

    expect(cells('example.com')).toEqual(['example.com', 'primary', '4', '2026122701', '3 days ago']);
    expect(cells('lab.internal').slice(0, 4)).toEqual(['lab.internal', 'secondary', '1', '7']);
  });

  it('says so when there are no zones', () => {
    renderTable([]);
    expect(screen.getByText('No DNS zones found')).toBeTruthy();
  });

  it.each([
    ['missing', ''],
    ['invalid', 'not-a-date'],
  ])('shows a dash for a %s creation date', (_name, createdAt) => {
    renderTable([zone({ createdAt })]);
    expect(cells('example.com')[4]).toBe('—');
  });

  it('opens the zone from View Records', () => {
    renderTable([zone(), zone({ id: '2', name: 'lab.internal' })]);
    fireEvent.click(within(row('lab.internal')).getByRole('menuitem', { name: 'View Records' }));
    expect(router.push).toHaveBeenCalledWith('/networking/dns/lab.internal');
  });

  it('names the zone when it asks, then sends one delete for it and refreshes', async () => {
    const sent = stubControlPlane({ [DELETE_PATH]: ok({}) });
    const onRefresh = renderTable([zone(), zone({ id: '2', name: 'lab.internal' })]);

    fireEvent.click(within(row('example.com')).getByRole('menuitem', { name: 'Delete' }));

    expect(window.confirm).toHaveBeenCalledTimes(1);
    expect(vi.mocked(window.confirm).mock.calls[0][0]).toContain('example.com');
    await waitFor(() => expect(onRefresh).toHaveBeenCalledTimes(1));
    expect(sent.map((r) => `${r.method} ${r.path}`)).toEqual([DELETE_PATH]);
  });

  it('sends nothing when the confirmation is cancelled', async () => {
    vi.mocked(window.confirm).mockReturnValue(false);
    const sent = stubControlPlane({ [DELETE_PATH]: ok({}) });
    const onRefresh = renderTable([zone()]);

    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(window.confirm).toHaveBeenCalledTimes(1);
    expect(sent).toEqual([]);
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it("shows the server's message when the delete is refused", async () => {
    stubControlPlane({ [DELETE_PATH]: refused(409, 'zone is in use') });
    const onRefresh = renderTable([zone()]);

    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));

    expect(await screen.findByText(/zone is in use/)).toBeTruthy();
    expect(onRefresh).not.toHaveBeenCalled();
  });
});
