// #11: the tenant page counts its members from every page of the user list.
// It shows the count only when the list is complete, the ellipsis while the
// users load, and Unknown with the reason when the list cannot be shown to be
// complete; it shows no "active" share, as the server keeps no user status.
// The fake SDK answers in the shape the pinned SDK returns:
// ApiResponse<ListIAMUsersResponse>, a refusal as { success: false, error }.
import { cleanup, render, screen } from '@testing-library/react';
import type { IAMUser, ListIAMUsersRequest } from 'trusted-platform-sdk';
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
}));

// useApi as the page uses it: runs the fetcher once and keeps its data or its
// error; loading until the fetcher answers.
vi.mock('@/hooks', async () => {
  const React = await import('react');
  return {
    useTenant: () => h.tenantService,
    useIAM: () => h.iam,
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

describe('TenantPage member count', () => {
  beforeEach(() => {
    h.tenantService.getTenant.mockReset();
    h.tenantService.getTenant.mockResolvedValue({ success: true, data: { tenant: { id: 't-1', name: 'acme' } } });
    h.iam.listUsers.mockReset();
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
