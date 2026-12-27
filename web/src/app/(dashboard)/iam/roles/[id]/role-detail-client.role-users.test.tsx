// #11: the role page counts and lists the users that hold the role, from
// every page of the user list, and shows no 0 while the users load or when
// they cannot be read. The SDK hooks run for real; only the IAM service
// answers, in the shape the pinned SDK reads: ApiResponse<IAMRoleResponse>
// and ApiResponse<ListIAMUsersResponse>.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { IAMUser, ListIAMUsersRequest } from 'trusted-platform-sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RoleDetailPage from './role-detail-client';

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'r1' }),
  usePathname: () => '/iam/roles/r1',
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
  iam: { getRole: vi.fn(), updateRole: vi.fn(), listUsers: vi.fn() },
  toast: vi.fn(),
}));
vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useIAM: () => h.iam,
  useToast: () => ({ toast: h.toast }),
}));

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

// The server pages at two users, so carol is on page 2.
const allUsers = [user('alice', ['r1', 'r2']), user('bob', ['r2']), user('carol', ['r1'])];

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

const refused = { success: false, error: { code: 'FORBIDDEN', message: 'forbidden', status: 403 } };

async function openUsersTab() {
  const tab = await screen.findByRole('tab', { name: /^Users/ });
  fireEvent.mouseDown(tab);
  fireEvent.click(tab);
  return tab;
}

describe('RoleDetailPage users of the role', () => {
  beforeEach(() => {
    caps.capability.mockReset();
    caps.capability.mockImplementation(() => ({ enabled: true }));
    h.iam.getRole.mockReset();
    h.iam.listUsers.mockReset();
    h.iam.getRole.mockResolvedValue({
      success: true,
      data: {
        role: { id: 'r1', name: 'auditor', description: 'reads', permissions: ['iam:read'] },
        timestamp: '2026-01-01T00:00:00Z',
      },
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('counts and lists the users of the role over every page of the user list', async () => {
    h.iam.listUsers.mockImplementation(pagedUsers);
    render(<RoleDetailPage />);

    await waitFor(() => expect(screen.getByTestId('role-user-count').textContent).toBe('2'));
    const tab = await openUsersTab();
    expect(tab.textContent).toBe('Users (2)');
    const list = await screen.findByTestId('role-users');
    expect(list.textContent).toContain('alice@example.com');
    expect(list.textContent).toContain('carol@example.com');
    expect(list.textContent).not.toContain('bob');
    expect(h.iam.listUsers.mock.calls.map(([r]) => r.page)).toEqual([1, 2]);
  });

  it('shows no 0 when the user read is refused, and keeps the role usable', async () => {
    h.iam.listUsers.mockResolvedValue(refused);
    render(<RoleDetailPage />);

    await waitFor(() => expect(screen.getByTestId('role-user-count').textContent).toBe('Unknown'));
    expect(screen.getByTestId('role-user-count').getAttribute('title')).toBe('forbidden');
    expect(screen.getByRole('button', { name: 'Edit Role' })).toBeTruthy();
    const tab = await openUsersTab();
    expect(tab.textContent).toBe('Users (Unknown)');
    expect((await screen.findByTestId('role-users-unavailable')).textContent).toContain('forbidden');
    expect(screen.queryByText('0')).toBeNull();
    expect(screen.queryByText('No users assigned')).toBeNull();
  });

  it('shows no 0 when a later page of the users is refused', async () => {
    h.iam.listUsers.mockImplementation((request: ListIAMUsersRequest) =>
      request.page === 2 ? Promise.resolve(refused) : pagedUsers(request),
    );
    render(<RoleDetailPage />);

    await waitFor(() => expect(screen.getByTestId('role-user-count').textContent).toBe('Unknown'));
  });

  it('does not read the users, and says why, when the session may not list them', async () => {
    caps.capability.mockImplementation((op: string) =>
      op === usersOp ? { enabled: false, reason: 'not-permitted: users' } : { enabled: true },
    );
    render(<RoleDetailPage />);

    await waitFor(() => expect(screen.getByTestId('role-user-count').textContent).toBe('Unknown'));
    expect(h.iam.listUsers).not.toHaveBeenCalled();
    await openUsersTab();
    expect((await screen.findByTestId('role-users-unavailable')).textContent).toContain('not-permitted: users');
  });

  it('shows a loading state, not 0, while the users load', async () => {
    h.iam.listUsers.mockImplementation(() => new Promise(() => {}));
    render(<RoleDetailPage />);

    await waitFor(() => expect(screen.getByTestId('role-user-count').textContent).toBe('…'));
    await openUsersTab();
    expect(await screen.findByTestId('role-users-loading')).toBeTruthy();
    expect(screen.queryByText('0')).toBeNull();
  });
});
