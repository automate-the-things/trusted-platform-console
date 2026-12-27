// The permissions page's Policies and Permissions tables, with the real
// DataTable: a policy's labels from the list reply are shown, and the
// Resource filter keeps the rows of every resource chosen.
import type { ReactNode } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PermissionsPage from './page';

vi.mock('next/navigation', () => ({
  usePathname: () => '/iam/permissions',
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
}));

vi.mock('@/contexts/AuthContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/contexts/AuthContext')>()),
  useAuth: () => ({ tenantId: 't-1', isLoading: false }),
}));

vi.mock('@/hooks/use-capabilities', () => ({
  useCapabilities: () => ({ loading: false, error: undefined, capability: () => ({ enabled: true }) }),
}));

// The three list calls share one reply; each list reads its own field.
const reply = vi.hoisted(() => ({
  data: {
    groups: [] as unknown[],
    policies: [] as unknown[],
    roles: [] as unknown[],
  },
}));
vi.mock('@/hooks', () => ({
  useIAM: () => ({ checkPermission: vi.fn(), getUser: vi.fn() }),
  useToast: () => ({ toast: vi.fn() }),
  useApi: () => ({ data: reply.data, loading: false, isLoading: false, error: null, refetch: vi.fn() }),
}));

// The real Radix popover is slow in jsdom (see command.selected-state.test.tsx)
// and not under test: the filter's options are rendered in place.
vi.mock('@/components/ui/popover', () => ({
  Popover: ({ children }: { children: ReactNode }) => <>{children}</>,
  PopoverTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
  PopoverContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

function openTab(name: RegExp) {
  const tab = screen.getAllByRole('tab').find((t) => name.test(t.textContent ?? ''));
  expect(tab).toBeDefined();
  fireEvent.mouseDown(tab as HTMLElement, { button: 0 });
}

/** The text of one column of the table's body rows. */
function column(index: number): string[] {
  const body = screen.getByRole('table').querySelector('tbody');
  expect(body).not.toBeNull();
  return Array.from((body as HTMLElement).querySelectorAll('tr')).map(
    (tr) => tr.querySelectorAll('td')[index]?.textContent?.trim() ?? '',
  );
}

function option(label: string): HTMLElement {
  const match = screen
    .getAllByRole('option', { hidden: true })
    .filter((el) => (el.textContent ?? '').trim() === label);
  expect(match).toHaveLength(1);
  return match[0];
}

describe('PermissionsPage tables', () => {
  beforeEach(() => {
    reply.data = { groups: [], policies: [], roles: [] };
  });

  afterEach(() => {
    cleanup();
  });

  it("shows a policy's labels from the list reply", () => {
    reply.data.policies = [
      {
        name: 'p-read',
        tenantId: 't-1',
        priority: 10,
        specYaml: '',
        labels: { team: 'ops' },
        createdAt: '',
        updatedAt: '',
      },
    ];
    render(<PermissionsPage />);
    openTab(/^Policies/);

    const row = screen.getByRole('table').querySelector('tbody tr') as HTMLElement;
    expect(within(row).getByText('p-read')).toBeTruthy();
    expect(column(3)).toEqual(['team: ops']);
  });

  it('keeps the rows of every resource chosen in the Resource filter', () => {
    reply.data.roles = [{ id: 'r-1', permissions: ['devices:read', 'users:read', 'tenants:read'] }];
    render(<PermissionsPage />);
    openTab(/^Permissions/);
    expect(column(2)).toEqual(['devices:read', 'users:read', 'tenants:read']);

    fireEvent.click(option('devices'));
    expect(column(2)).toEqual(['devices:read']);

    fireEvent.click(option('users'));
    expect(column(2)).toEqual(['devices:read', 'users:read']);
  });
});
