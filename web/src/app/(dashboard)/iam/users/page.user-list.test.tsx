// #11: the users page reads every page of the user list, keeps the users it
// read when a later page is refused and says the list is not complete, shows
// no user status (the server keeps none), and reports a refused bulk delete.
// The fake SDK answers in the shape the pinned SDK returns:
// ApiResponse<ListIAMUsersResponse> and ApiResponse<DeleteIAMUserResponse>,
// with a refusal as { success: false, error } rather than a throw.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { IAMUser, ListIAMUsersRequest } from 'trusted-platform-sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import UsersPage from './page';

vi.mock('next/navigation', () => ({
  usePathname: () => '/iam/users',
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
}));

vi.mock('@/contexts/AuthContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/contexts/AuthContext')>()),
  useAuth: () => ({ tenantId: 't-1', isLoading: false }),
}));

vi.mock('@/hooks/use-capabilities', () => ({
  useCapabilities: () => ({
    loading: false,
    error: undefined,
    capability: () => ({ enabled: true }),
  }),
}));

const h = vi.hoisted(() => ({
  toast: vi.fn(),
  filters: [] as unknown[],
  iam: {
    listUsers: vi.fn(),
    listRoles: vi.fn(),
    createUser: vi.fn(),
    deleteUser: vi.fn(),
    updateUser: vi.fn(),
  },
}));

// useApi as the page uses it: runs the fetcher once, keeps its data or its
// error, and runs it again on refetch.
vi.mock('@/hooks', async () => {
  const React = await import('react');
  return {
    useIAM: () => h.iam,
    useToast: () => ({ toast: h.toast }),
    useApi: (fetcher: () => Promise<{ success: boolean; data?: unknown; error?: { message?: string } }>, _deps: unknown[], opts?: { enabled?: boolean }) => {
      const [state, setState] = React.useState<{ data: unknown; error: Error | null }>({ data: null, error: null });
      const run = React.useCallback(async () => {
        const answer = await fetcher();
        setState(answer.success
          ? { data: answer.data ?? null, error: null }
          : { data: null, error: new Error(answer.error?.message) });
      }, []); // eslint-disable-line react-hooks/exhaustive-deps
      const enabled = opts?.enabled !== false;
      React.useEffect(() => {
        if (enabled) void run();
      }, [enabled, run]);
      return { data: state.data, isLoading: false, error: state.error, refetch: run };
    },
    useMutation: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isLoading: false }),
  };
});

vi.mock('@/components/features/iam/user-form', () => ({
  UserForm: () => null,
}));

interface MockColumn {
  id?: string;
  accessorKey?: string;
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
    filterableColumns,
  }: {
    columns: MockColumn[];
    data: Record<string, unknown>[];
    bulkActions?: MockAction[];
    filterableColumns?: unknown[];
  }) => {
    h.filters.push(...(filterableColumns ?? []));
    return (
      <div>
        <div data-testid="columns">{columns.map((c) => c.accessorKey ?? c.id).join(',')}</div>
        {data.map((row, i) => (
          <div data-testid="row" key={i}>
            {columns
              .filter((c) => c.id !== 'select' && c.cell)
              .map((c, j) => (
                <div key={j}>{c.cell!({ row: { original: row, getValue: (k: string) => row[k] } })}</div>
              ))}
          </div>
        ))}
        {(bulkActions ?? []).map((a) => (
          <button key={a.label} disabled={a.disabled} title={a.title} onClick={() => a.onClick(data)}>
            {a.label}
          </button>
        ))}
      </div>
    );
  },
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

function user(id: string): IAMUser {
  return {
    id,
    tenantId: 't-1',
    email: `${id}@example.com`,
    name: id,
    roles: [],
    groups: [],
    mfaVerified: false,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };
}

// A server that sends at most two users a page, whatever the console asks,
// and describes the whole list in total and pagination.
function pagedServer(all: IAMUser[], refusePage?: number) {
  return async (request: ListIAMUsersRequest) => {
    const page = request.page ?? 1;
    if (page === refusePage) {
      return { success: false, error: { code: 'FORBIDDEN', message: 'forbidden: page 2', status: 403 } };
    }
    const size = Math.min(request.pageSize ?? 2, 2);
    return {
      success: true,
      data: {
        users: all.slice((page - 1) * size, page * size),
        total: all.length,
        timestamp: '2026-01-01T00:00:00Z',
        pagination: { page, pageSize: size, totalPages: Math.ceil(all.length / size), totalItems: all.length },
      },
    };
  };
}

describe('UsersPage user list', () => {
  beforeEach(() => {
    for (const fn of Object.values(h.iam)) fn.mockReset();
    h.toast.mockReset();
    h.filters.length = 0;
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('lists the users of every page, not only the first', async () => {
    h.iam.listUsers.mockImplementation(pagedServer([user('a'), user('b'), user('c')]));
    render(<UsersPage />);

    expect(await screen.findByText('c@example.com')).toBeTruthy();
    expect(screen.getAllByTestId('row')).toHaveLength(3);
    expect(screen.getByTestId('users-total').textContent).toBe('3');
    expect(screen.queryByTestId('users-incomplete')).toBeNull();
  });

  it('keeps the users read and says why the list is not complete when a page is refused', async () => {
    h.iam.listUsers.mockImplementation(pagedServer([user('a'), user('b'), user('c')], 2));
    render(<UsersPage />);

    const note = await screen.findByTestId('users-incomplete');
    expect(note.textContent).toContain('not complete');
    expect(note.textContent).toContain('forbidden: page 2');
    expect(screen.getAllByTestId('row')).toHaveLength(2);
    expect(screen.getByTestId('users-total').textContent).toBe('At least 2');
  });

  it('shows no user status and no status filter, and still withholds Disable with its reason', async () => {
    h.iam.listUsers.mockImplementation(pagedServer([user('a')]));
    render(<UsersPage />);

    await screen.findByText('a@example.com');
    expect(screen.getByTestId('columns').textContent).not.toContain('status');
    expect(h.filters).toEqual([]);
    expect(screen.queryByText('Active')).toBeNull();
    expect(screen.queryByText(/Active Users|Pending Users/)).toBeNull();
    const disable = screen.getByRole('button', { name: 'Disable' }) as HTMLButtonElement;
    expect(disable.disabled).toBe(true);
    expect(disable.getAttribute('title')).toMatch(/no user status/);
  });

  it('counts refused deletes with the server reason and reads the list again', async () => {
    h.iam.listUsers.mockImplementation(pagedServer([user('a'), user('b'), user('c')]));
    h.iam.deleteUser.mockImplementation(async (_t: string, id: string) => {
      if (id === 'b') return { success: false, error: { code: 'FORBIDDEN', message: 'forbidden: last admin', status: 403 } };
      if (id === 'c') throw new Error('network down');
      return { success: true, data: { status: { success: true }, timestamp: '2026-01-01T00:00:00Z' } };
    });
    render(<UsersPage />);
    await screen.findByText('c@example.com');
    const readsBefore = h.iam.listUsers.mock.calls.length;

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Delete selected' }));
    });

    await waitFor(() => expect(h.toast).toHaveBeenCalled());
    const shown = h.toast.mock.calls.at(-1)![0] as { title: string; description: string; variant: string };
    expect(shown.variant).toBe('destructive');
    expect(shown.description).toContain('2 of 3');
    expect(shown.description).toContain('forbidden: last admin');
    expect(shown.description).toContain('network down');
    await waitFor(() => expect(h.iam.listUsers.mock.calls.length).toBeGreaterThan(readsBefore));
  });
});
