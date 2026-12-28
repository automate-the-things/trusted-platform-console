// #11: the tenant page counts its members from every page of the user list,
// and its pending invitations from every page of the invitation list.
// It shows the count only when the list is complete, the ellipsis while the
// users load, and Unknown with the reason when the list cannot be shown to be
// complete; it shows no "active" share, as the server keeps no user status.
// The fake SDK answers in the shape the pinned SDK returns:
// ApiResponse<ListIAMUsersResponse>, a refusal as { success: false, error }.
import { cleanup, render, screen } from '@testing-library/react';
import type { IAMUser, Invitation, ListIAMUsersRequest, ListInvitationsRequest } from 'trusted-platform-sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TenantPage from './page';

vi.mock('next/navigation', () => ({
  usePathname: () => '/tenant',
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
}));

vi.mock('@/contexts/AuthContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/contexts/AuthContext')>()),
  useAuth: () => ({ tenantId: 't-1', isLoading: false }),
}));

const h = vi.hoisted(() => ({
  tenantService: { getTenant: vi.fn(), createInitialAdminInvitation: vi.fn() },
  iam: { listUsers: vi.fn() },
  invitations: { list: vi.fn() },
}));

// useApi as the page uses it: runs the fetcher once and keeps its data or its
// error; loading until the fetcher answers.
vi.mock('@/hooks', async () => {
  const React = await import('react');
  return {
    useTenant: () => h.tenantService,
    useIAM: () => h.iam,
    useInvitation: () => ({ service: h.invitations }),
    useToast: () => ({ toast: vi.fn() }),
    useApi: (fetcher: () => Promise<{ success: boolean; data?: unknown; error?: { message?: string } }>, _deps: unknown[], opts?: { enabled?: boolean }) => {
      const enabled = opts?.enabled !== false;
      const [state, setState] = React.useState<{ data: unknown; error: Error | null; isLoading: boolean }>({
        data: null,
        error: null,
        isLoading: enabled,
      });
      React.useEffect(() => {
        if (!enabled) return;
        void fetcher().then((answer) =>
          setState(answer.success
            ? { data: answer.data ?? null, error: null, isLoading: false }
            : { data: null, error: new Error(answer.error?.message), isLoading: false }),
        );
      }, [enabled]); // eslint-disable-line react-hooks/exhaustive-deps
      return { ...state, refetch: vi.fn() };
    },
  };
});

vi.mock('@/hooks/use-capabilities', () => ({
  useCapabilities: () => ({ loading: false, error: undefined, capability: () => ({ enabled: true }) }),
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

// A server that sends at most two users a page, whatever the console asks.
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

const three = [user('a'), user('b'), user('c')];

function invitation(id: string, status: string): Invitation {
  return {
    id,
    token: `tok-${id}`,
    tenantId: 't-1',
    email: `${id}@example.com`,
    role: 'member',
    // The list route writes the protojson enum name; the SDK passes it on.
    status: status as Invitation['status'],
    expiresAt: '2027-01-01T00:00:00Z',
    createdAt: '2026-01-01T00:00:00Z',
    invitedById: 'a',
  };
}

// A server that sends at most two invitations a page, as
// ApiResponse<ListInvitationsResponse>.
function invitationServer(all: Invitation[], refusePage?: number) {
  return async (request: ListInvitationsRequest) => {
    const page = request.page ?? 1;
    if (page === refusePage) {
      return { success: false, error: { code: 'FORBIDDEN', message: 'forbidden: invitations page 2', status: 403 } };
    }
    const size = Math.min(request.pageSize ?? 2, 2);
    return {
      success: true,
      data: {
        invitations: all.slice((page - 1) * size, page * size),
        total: all.length,
        pagination: { page, pageSize: size, totalPages: Math.ceil(all.length / size), totalItems: all.length },
      },
    };
  };
}

const invitations = [
  invitation('i1', 'INVITATION_STATUS_PENDING'),
  invitation('i2', 'INVITATION_STATUS_ACCEPTED'),
  invitation('i3', 'INVITATION_STATUS_PENDING'),
  invitation('i4', 'INVITATION_STATUS_REVOKED'),
  invitation('i5', 'INVITATION_STATUS_PENDING'),
];

describe('TenantPage member count', () => {
  beforeEach(() => {
    h.tenantService.getTenant.mockReset();
    h.tenantService.getTenant.mockResolvedValue({ success: true, data: { tenant: { id: 't-1', name: 'acme' } } });
    h.iam.listUsers.mockReset();
    h.invitations.list.mockReset();
    h.invitations.list.mockImplementation(invitationServer([]));
  });

  afterEach(() => {
    cleanup();
  });

  it('counts the members of every page, and shows no active share', async () => {
    h.iam.listUsers.mockImplementation(pagedServer(three));
    render(<TenantPage />);

    expect((await screen.findByTestId('tenant-member-count')).textContent).toBe('3');
    expect(screen.getByTestId('tenant-members-card-count').textContent).toBe('3');
    expect(screen.queryByText(/% active/)).toBeNull();
  });

  it('shows Unknown with the reason, not the first page, when a page is refused', async () => {
    h.iam.listUsers.mockImplementation(pagedServer(three, 2));
    render(<TenantPage />);

    const unknown = await screen.findByTestId('tenant-member-count-unknown');
    expect(unknown.textContent).toBe('Unknown');
    expect(unknown.getAttribute('title')).toBe('forbidden: page 2');
    expect(screen.queryByTestId('tenant-member-count')).toBeNull();
  });

  it('shows the ellipsis while the members load', async () => {
    h.iam.listUsers.mockImplementation(() => new Promise(() => {}));
    render(<TenantPage />);

    expect((await screen.findByTestId('tenant-member-count-loading')).textContent).toBe('…');
  });
});

describe('TenantPage pending invitations', () => {
  beforeEach(() => {
    h.tenantService.getTenant.mockReset();
    h.tenantService.getTenant.mockResolvedValue({ success: true, data: { tenant: { id: 't-1', name: 'acme' } } });
    h.iam.listUsers.mockReset();
    h.iam.listUsers.mockImplementation(pagedServer(three));
    h.invitations.list.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('counts the pending invitations of every page', async () => {
    h.invitations.list.mockImplementation(invitationServer(invitations));
    render(<TenantPage />);

    expect((await screen.findByTestId('tenant-pending-invitations')).textContent).toBe('3');
    expect(screen.getByTestId('tenant-invitations-card-count').textContent).toBe('3');
  });

  it('shows Unknown with the reason, not an invented 0, when a page is refused', async () => {
    h.invitations.list.mockImplementation(invitationServer(invitations, 2));
    render(<TenantPage />);

    const unknown = await screen.findByTestId('tenant-pending-invitations-unknown');
    expect(unknown.textContent).toBe('Unknown');
    expect(unknown.getAttribute('title')).toBe('forbidden: invitations page 2');
    expect(screen.queryByTestId('tenant-pending-invitations')).toBeNull();
  });

  it('shows the ellipsis while the invitations load', async () => {
    h.invitations.list.mockImplementation(() => new Promise(() => {}));
    render(<TenantPage />);

    expect((await screen.findByTestId('tenant-pending-invitations-loading')).textContent).toBe('…');
  });
});

describe('TenantPage header', () => {
  beforeEach(() => {
    h.tenantService.getTenant.mockReset();
    h.tenantService.getTenant.mockResolvedValue({ success: true, data: { tenant: { id: 't-1', name: 'acme', state: 'active' } } });
    h.iam.listUsers.mockReset();
    h.iam.listUsers.mockImplementation(pagedServer(three));
    h.invitations.list.mockReset();
    h.invitations.list.mockImplementation(invitationServer([]));
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('shows the tenant state outside the description paragraph, without a nesting warning', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<TenantPage />);

    const state = await screen.findByText('active');
    expect(state.closest('p')).toBeNull();
    expect(screen.getByText(/^Created/).tagName).toBe('P');
    expect(errors.mock.calls.flat().join(' ')).not.toMatch(/cannot be a descendant of|cannot contain a nested/);
  });
});
