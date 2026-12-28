// #11: a group page whose read fails shows the server reason, a link back
// to the list and a Retry that reads the group again. A read that fails
// after the group is on screen (after a member change) keeps the group there
// with the reason beside it.
// The SDK hooks run for real; only the IAM service answers, in the shape the
// pinned SDK reads: ApiResponse<IAMGroupResponse>, i.e. { data: { group } } or
// { success: false, error: { code, message, status } }.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import GroupDetailClient from './group-detail-client';

const router = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn() }));
vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'g1' }),
  usePathname: () => '/iam/groups/g1',
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(),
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
  iam: {
    getGroup: vi.fn(),
    deleteGroup: vi.fn(),
    addGroupMember: vi.fn(),
    removeGroupMember: vi.fn(),
    updateGroup: vi.fn(),
  },
  toast: vi.fn(),
}));

vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useIAM: () => h.iam,
  useToast: () => ({ toast: h.toast }),
}));

function found() {
  return {
    success: true,
    data: {
      group: { id: 'g1', name: 'admins', description: 'Admin staff', members: ['u-7'], roles: [] },
      timestamp: '2026-01-01T00:00:00Z',
    },
  };
}

function refused(message: string) {
  return { success: false, error: { code: 'UNAVAILABLE', message, status: 503 } };
}

describe('GroupDetailClient when the group cannot be read', () => {
  beforeEach(() => {
    for (const fn of Object.values(h.iam)) fn.mockReset();
    h.toast.mockReset();
    router.push.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('shows the reason, reads again on Retry and then shows the group', async () => {
    let answer!: (value: unknown) => void;
    h.iam.getGroup
      .mockResolvedValueOnce(refused('iam store is down'))
      .mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    render(<GroupDetailClient />);

    expect(await screen.findByText('Error loading group: iam store is down')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Groups' }));
    expect(router.push).toHaveBeenCalledWith('/iam/groups');

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Reading the group again…')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Retrying…' }) as HTMLButtonElement).disabled).toBe(true);

    answer(found());
    expect((await screen.findByTestId('group-name')).textContent).toBe('admins');
    expect(screen.queryByTestId('group-load-error')).toBeNull();
    expect(h.iam.getGroup).toHaveBeenCalledTimes(2);
  });

  it('keeps the group on screen with the reason when the read after a member change fails', async () => {
    h.iam.getGroup.mockResolvedValueOnce(found()).mockResolvedValueOnce(refused('iam store is down'));
    h.iam.addGroupMember.mockResolvedValue({ success: true, data: {} });
    render(<GroupDetailClient />);

    fireEvent.change(await screen.findByLabelText('User ID'), { target: { value: 'u-8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add member' }));

    expect(await screen.findByText('Error loading group: iam store is down')).toBeTruthy();
    expect(screen.getByTestId('group-name').textContent).toBe('admins');
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
  });
});
