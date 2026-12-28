// #11: a role page whose read fails shows the server reason, a Retry that
// reads the role again and a link back to the list. A read that fails after
// the role is on screen keeps it there with the reason beside it, and a save
// shows the saved values before the read that follows it answers.
// The SDK hooks run for real; only the IAM service answers, in the shape the
// pinned SDK reads: ApiResponse<IAMRoleResponse>, i.e. { data: { role } } or
// { success: false, error: { code, message, status } }.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RoleDetailPage from './role-detail-client';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn() }));
vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'r1' }),
  usePathname: () => '/iam/roles/r1',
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
  iam: { getRole: vi.fn(), updateRole: vi.fn(), listUsers: vi.fn() },
  toast: vi.fn(),
}));

vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useIAM: () => h.iam,
  useToast: () => ({ toast: h.toast }),
}));

const stored = { id: 'r1', name: 'auditor', description: 'reads', permissions: ['iam:read'] };

function found(role = stored) {
  return { success: true, data: { role: { ...role }, timestamp: '2026-01-01T00:00:00Z' } };
}

function refused(message: string) {
  return { success: false, error: { code: 'UNAVAILABLE', message, status: 503 } };
}

function held<T>() {
  let answer!: (value: T) => void;
  const promise = new Promise<T>((resolve) => {
    answer = resolve;
  });
  return { promise, answer };
}

describe('RoleDetailPage when the role cannot be read', () => {
  beforeEach(() => {
    for (const fn of Object.values(h.iam)) fn.mockReset();
    h.toast.mockReset();
    router.push.mockReset();
    h.iam.listUsers.mockResolvedValue({ success: true, data: { users: [] } });
  });

  afterEach(() => {
    cleanup();
  });

  it('shows the reason, reads again on Retry and then shows the role', async () => {
    const retry = held<unknown>();
    h.iam.getRole
      .mockResolvedValueOnce(refused('iam store is down'))
      .mockReturnValueOnce(retry.promise);
    render(<RoleDetailPage />);

    expect(await screen.findByText('Error loading role: iam store is down')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Roles' }));
    expect(router.push).toHaveBeenCalledWith('/iam/roles');

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Reading the role again…')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Retrying…' }) as HTMLButtonElement).disabled).toBe(true);

    retry.answer(found());
    expect(await screen.findByText('auditor')).toBeTruthy();
    expect(screen.queryByTestId('role-load-error')).toBeNull();
    expect(h.iam.getRole).toHaveBeenCalledTimes(2);
  });

  async function saveEdit() {
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Role' }));
    fireEvent.change(screen.getByLabelText(/Role Name/), { target: { value: 'reviewer' } });
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'checks' } });
    fireEvent.change(screen.getByLabelText('Permissions (comma-separated)'), {
      target: { value: 'iam:audit' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
  }

  it('shows the saved values while the read after a save is held', async () => {
    const reread = held<unknown>();
    h.iam.getRole.mockResolvedValueOnce(found()).mockReturnValueOnce(reread.promise);
    h.iam.updateRole.mockResolvedValue({ success: true, data: {} });
    render(<RoleDetailPage />);

    await saveEdit();

    expect(await screen.findByText('reviewer')).toBeTruthy();
    expect(screen.getByText('checks')).toBeTruthy();
    expect(screen.getByText('audit')).toBeTruthy();
    expect(screen.queryByText('auditor')).toBeNull();
    expect(h.iam.getRole).toHaveBeenCalledTimes(2);
  });

  it('keeps the role on screen with the reason when the read after a save fails', async () => {
    h.iam.getRole.mockResolvedValueOnce(found()).mockResolvedValueOnce(refused('iam store is down'));
    h.iam.updateRole.mockResolvedValue({ success: true, data: {} });
    render(<RoleDetailPage />);

    await saveEdit();

    expect(await screen.findByText('Error loading role: iam store is down')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Edit Role' })).toBeTruthy();
    expect(screen.getByText('Role Information')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
  });
});
