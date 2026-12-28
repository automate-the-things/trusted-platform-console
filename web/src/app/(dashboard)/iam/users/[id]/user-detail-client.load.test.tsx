// #11: a user page whose read fails shows the server reason, a Retry that
// reads the user again and a link back to the list. A read that fails after
// the user is on screen (after a role change) keeps the user there with the
// reason beside it.
// The SDK hooks run for real; only the IAM service answers, in the shape the
// pinned SDK reads: ApiResponse<IAMUserResponse>, i.e. { data: { user } } or
// { success: false, error: { code, message, status } }.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import UserDetailPage from './user-detail-client';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn() }));
vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'u1' }),
  usePathname: () => '/iam/users/u1',
  useRouter: () => router,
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
  iam: { getUser: vi.fn(), listRoles: vi.fn(), updateUser: vi.fn(), revokeRole: vi.fn() },
  toast: vi.fn(),
}));

vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useIAM: () => h.iam,
  useToast: () => ({ toast: h.toast }),
}));

vi.mock('@/components/features/iam/user-form', () => ({
  UserForm: () => null,
}));

function found() {
  return {
    success: true,
    data: {
      user: { id: 'u1', email: 'alice@example.com', name: 'Alice', roles: ['r1'] },
      timestamp: '2026-01-01T00:00:00Z',
    },
  };
}

function refused(message: string) {
  return { success: false, error: { code: 'UNAVAILABLE', message, status: 503 } };
}

describe('UserDetailPage when the user cannot be read', () => {
  beforeEach(() => {
    for (const fn of Object.values(h.iam)) fn.mockReset();
    h.toast.mockReset();
    router.push.mockReset();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('shows the reason, reads again on Retry and then shows the user', async () => {
    let answer!: (value: unknown) => void;
    h.iam.getUser
      .mockResolvedValueOnce(refused('iam store is down'))
      .mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    render(<UserDetailPage />);

    expect(await screen.findByText('Error loading user: iam store is down')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Users' }));
    expect(router.push).toHaveBeenCalledWith('/iam/users');

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Reading the user again…')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Retrying…' }) as HTMLButtonElement).disabled).toBe(true);

    answer(found());
    expect(await screen.findByText('alice@example.com')).toBeTruthy();
    expect(screen.queryByTestId('user-load-error')).toBeNull();
    expect(h.iam.getUser).toHaveBeenCalledTimes(2);
  });

  it('keeps the user on screen with the reason when the read after a role change fails', async () => {
    h.iam.getUser.mockResolvedValueOnce(found()).mockResolvedValueOnce(refused('iam store is down'));
    h.iam.revokeRole.mockResolvedValue({ success: true, data: {} });
    render(<UserDetailPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'Remove role r1' }));

    expect(await screen.findByText('Error loading user: iam store is down')).toBeTruthy();
    expect(screen.getByText('alice@example.com')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Edit User' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
  });
});
