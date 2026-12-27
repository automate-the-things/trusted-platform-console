// #11: Edit in the groups list opens the group page at its edit form
// (#edit), and View still opens the group page.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import GroupsPage from './page';

const router = { push: vi.fn(), back: vi.fn() };
vi.mock('next/navigation', () => ({
  usePathname: () => '/iam/groups',
  useRouter: () => router,
}));

const authResult = { tenantId: 't-1', isLoading: false };
vi.mock('@/contexts/AuthContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/contexts/AuthContext')>()),
  useAuth: () => authResult,
}));

const caps = vi.hoisted(() => ({ loading: false, capability: vi.fn() }));
vi.mock('@/hooks/use-capabilities', () => ({
  useCapabilities: () => ({
    loading: caps.loading,
    error: undefined,
    capability: caps.capability,
  }),
}));

const h = vi.hoisted(() => ({
  toast: vi.fn(),
  iam: { listGroups: vi.fn(), deleteGroup: vi.fn() },
}));
vi.mock('@/hooks', () => ({
  useIAM: () => h.iam,
  useToast: () => ({ toast: h.toast }),
  useApi: (fetcher: () => unknown, _deps: unknown[], opts?: { enabled?: boolean }) => {
    if (opts?.enabled !== false) {
      fetcher();
    }
    return {
      data: { groups: [{ id: 'g1', name: 'admins', description: '', members: [] }] },
      loading: false,
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    };
  },
  useMutation: (
    fn: (v: unknown) => unknown,
    opts?: { onSuccess?: (r: unknown) => void; onError?: (e: unknown) => void },
  ) => ({
    mutate: (v: unknown) => Promise.resolve(fn(v)).then(opts?.onSuccess, opts?.onError),
    isLoading: false,
  }),
}));

interface MockColumn {
  id?: string;
  cell?: (ctx: { row: { original: unknown; getValue: (k: string) => unknown } }) => ReactNode;
}
interface MockAction {
  label: string;
  disabled?: boolean;
  title?: string;
  onClick: (arg: unknown) => void;
}

vi.mock('@/components/ui/data-table', () => ({
  createSelectColumn: () => ({ id: 'select' }),
  DataTable: ({
    columns,
    data,
    bulkActions,
  }: {
    columns: MockColumn[];
    data: Record<string, unknown>[];
    bulkActions?: MockAction[];
  }) => (
    <div>
      {data.map((row, i) => (
        <div data-testid="row" key={i}>
          {columns
            .filter((c) => c.id !== 'select' && c.cell)
            .map((c, j) => (
              <div key={j}>
                {c.cell!({ row: { original: row, getValue: (k: string) => row[k] } })}
              </div>
            ))}
        </div>
      ))}
      {(bulkActions ?? []).map((a) => (
        <button key={a.label} disabled={a.disabled} title={a.title} onClick={() => a.onClick(data)}>
          {a.label}
        </button>
      ))}
    </div>
  ),
}));

vi.mock('@/components/ui/data-table-row-actions', () => ({
  DataTableRowActions: ({ row, actions }: { row: unknown; actions: MockAction[] }) => (
    <div>
      {actions.map((a) => (
        <button key={a.label} disabled={a.disabled} title={a.title} onClick={() => a.onClick(row)}>
          {a.label}
        </button>
      ))}
    </div>
  ),
}));

function button(name: string) {
  return screen.getByRole('button', { name }) as HTMLButtonElement;
}

describe('GroupsPage edit', () => {
  beforeEach(() => {
    caps.loading = false;
    caps.capability.mockReset();
    caps.capability.mockImplementation(() => ({ enabled: true }));
    router.push.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('A9: Edit opens the group edit form', () => {
    render(<GroupsPage />);
    fireEvent.click(button('Edit'));
    expect(router.push).toHaveBeenCalledWith('/iam/groups/g1#edit');
  });

  it('A9: View still opens the group page', () => {
    render(<GroupsPage />);
    fireEvent.click(button('View'));
    expect(router.push).toHaveBeenCalledWith('/iam/groups/g1');
  });
});
