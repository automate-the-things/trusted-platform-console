// #11: the roles list counts the users of each role from every page of the
// user list, and shows no 0 while the users load or when they cannot be read.
// The SDK hooks run for real; only the IAM service answers, in the shape the
// pinned SDK reads: ApiResponse<ListIAMUsersResponse> and
// ApiResponse<ListIAMRolesResponse>.
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { IAMUser, ListIAMUsersRequest } from 'trusted-platform-sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RolesPage from './page';

vi.mock('next/navigation', () => ({
  usePathname: () => '/iam/roles',
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
}));

vi.mock('@/contexts/AuthContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/contexts/AuthContext')>()),
  useAuth: () => ({ tenantId: 't-1', isLoading: false }),
}));

const caps = vi.hoisted(() => ({ capability: vi.fn() }));
vi.mock('@/hooks/use-capabilities', () => ({
  useCapabilities: () => ({ loading: false, error: undefined, capability: caps.capability }),
}));

const h = vi.hoisted(() => ({
  iam: { listRoles: vi.fn(), listUsers: vi.fn(), deleteRole: vi.fn() },
  toast: vi.fn(),
}));
vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useIAM: () => h.iam,
  useToast: () => ({ toast: h.toast }),
}));

interface MockColumn {
  id?: string;
  accessorKey?: string;
  cell?: (ctx: { row: { original: unknown } }) => ReactNode;
}
vi.mock('@/components/ui/data-table', () => ({
  createSelectColumn: () => ({ id: 'select' }),
  DataTable: ({ columns, data }: { columns: MockColumn[]; data: { id: string }[] }) => (
    <div>
      {data.map((row) => (
        <div data-testid={`row-${row.id}`} key={row.id}>
          {columns
            .filter((c) => c.accessorKey && c.cell)
            .map((c) => (
              <div data-testid={c.accessorKey} key={c.accessorKey}>
                {c.cell!({ row: { original: row } })}
              </div>
            ))}
        </div>
      ))}
    </div>
  ),
}));
vi.mock('@/components/ui/data-table-row-actions', () => ({ DataTableRowActions: () => null }));

const usersOp = 'GET /api/v1/iam/tenants/{tenant}/users';

function user(id: string, roles: string[]): IAMUser {
  return {
    id,
    tenantId: 't-1',
    email: `${id}@example.com`,
    name: id,
    roles,
    groups: [],
    mfaVerified: false,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };
}

// Three users; the server pages at two users, so carol is on page 2.
// alice holds both roles.
const allUsers = [user('alice', ['r1', 'r2']), user('bob', []), user('carol', ['r1'])];

function pagedUsers(request: ListIAMUsersRequest) {
  const page = request.page ?? 1;
  const users = allUsers.slice((page - 1) * 2, page * 2);
  return Promise.resolve({
    success: true,
    data: {
      users,
      total: allUsers.length,
      timestamp: '2026-01-01T00:00:00Z',
      pagination: { page, pageSize: 2, totalPages: 2, totalItems: allUsers.length },
    },
  });
}

function userCount(roleId: string) {
  return within(screen.getByTestId(`row-${roleId}`)).getByTestId('userCount');
}

describe('RolesPage users of each role', () => {
  beforeEach(() => {
    caps.capability.mockReset();
    caps.capability.mockImplementation(() => ({ enabled: true }));
    h.iam.listUsers.mockReset();
    h.iam.listRoles.mockReset();
    h.iam.listRoles.mockResolvedValue({
      success: true,
      data: {
        roles: [
          { id: 'r1', name: 'auditor', description: '', permissions: ['iam:read'] },
          { id: 'r2', name: 'operator', description: '', permissions: ['iam:write'] },
        ],
        total: 2,
        timestamp: '2026-01-01T00:00:00Z',
      },
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('counts the users of a role over every page of the user list', async () => {
    h.iam.listUsers.mockImplementation(pagedUsers);
    render(<RolesPage />);

    await waitFor(() => expect(userCount('r1').textContent).toBe('2'));
    expect(userCount('r2').textContent).toBe('1');
    // alice holds both roles and counts once.
    expect(screen.getByTestId('users-with-a-role').textContent).toBe('2');
    expect(h.iam.listUsers.mock.calls.map(([r]) => r.page)).toEqual([1, 2]);
  });

  it('shows no 0 when the user read is refused, and still lists the roles', async () => {
    h.iam.listUsers.mockResolvedValue({
      success: false,
      error: { code: 'FORBIDDEN', message: 'forbidden', status: 403 },
    });
    render(<RolesPage />);

    await waitFor(() => expect(userCount('r1').textContent).toBe('Unknown'));
    expect(userCount('r1').querySelector('[title]')?.getAttribute('title')).toBe('forbidden');
    expect(userCount('r2').textContent).toBe('Unknown');
    expect(screen.getByTestId('users-with-a-role').textContent).toBe('Unknown');
    expect(screen.getByText('auditor')).toBeTruthy();
    expect(screen.queryByText('0')).toBeNull();
  });

  it('shows no 0 when a later page of the users is refused', async () => {
    h.iam.listUsers.mockImplementation((request: ListIAMUsersRequest) =>
      request.page === 2
        ? Promise.resolve({ success: false, error: { code: 'FORBIDDEN', message: 'forbidden', status: 403 } })
        : pagedUsers(request),
    );
    render(<RolesPage />);

    await waitFor(() => expect(userCount('r1').textContent).toBe('Unknown'));
    expect(screen.getByTestId('users-with-a-role').textContent).toBe('Unknown');
  });

  it('does not read the users, and says why, when the session may not list them', async () => {
    caps.capability.mockImplementation((op: string) =>
      op === usersOp ? { enabled: false, reason: 'not-permitted: users' } : { enabled: true },
    );
    render(<RolesPage />);

    await waitFor(() => expect(userCount('r1').textContent).toBe('Unknown'));
    expect(userCount('r1').querySelector('[title]')?.getAttribute('title')).toBe('not-permitted: users');
    expect(h.iam.listUsers).not.toHaveBeenCalled();
    expect(screen.queryByText('0')).toBeNull();
  });

  it('shows a loading state, not 0, while the users load', async () => {
    h.iam.listUsers.mockImplementation(() => new Promise(() => {}));
    render(<RolesPage />);

    await screen.findByTestId('row-r1');
    expect(within(userCount('r1')).getByLabelText('Loading users')).toBeTruthy();
    expect(screen.getByTestId('users-with-a-role').textContent).toBe('…');
    expect(screen.queryByText('0')).toBeNull();
  });
});
