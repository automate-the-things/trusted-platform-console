// Bulk delete: a delete the SDK refuses (success=false) or that throws is
// reported as a failure with a count, never as done, and the list is read again.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { accepted, refused } from '@/test/bulk-delete';
import Page from './page';

vi.mock('next/navigation', () => ({
  usePathname: () => '/iam/users',
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
}));

vi.mock('@/contexts/AuthContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/contexts/AuthContext')>()),
  useAuth: () => ({ tenantId: 't-1', isLoading: false }),
}));

vi.mock('@/hooks/use-capabilities', () => ({
  useCapabilities: () => ({ loading: false, error: undefined, capability: () => ({ enabled: true }) }),
}));

const h = vi.hoisted(() => ({
  toast: vi.fn(),
  refetch: vi.fn(),
  iam: { deleteUser: vi.fn() } as Record<string, ReturnType<typeof vi.fn>>,
}));
vi.mock('@/hooks', () => ({
  useIAM: () => h.iam,
  useToast: () => ({ toast: h.toast }),
  useApi: () => ({
    data: { users: [{ id: 'u1', email: 'a@example.com' }, { id: 'u2', email: 'b@example.com' }] },
    loading: false,
    isLoading: false,
    error: null,
    refetch: h.refetch,
  }),
  useMutation: () => ({ mutate: vi.fn(), mutateAsync: vi.fn(), isLoading: false }),
}));

vi.mock('@/components/features/iam/user-table', () => ({
  UserTable: ({ users, onBulkDelete }: { users: unknown[]; onBulkDelete: (u: unknown[]) => void }) => (
    <button onClick={() => onBulkDelete(users)}>Delete selected</button>
  ),
}));

describe('UsersPage bulk delete', () => {
  beforeEach(() => {
    h.toast.mockReset();
    h.refetch.mockReset();
    h.iam.deleteUser.mockReset();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  async function deleteBoth() {
    render(<Page />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete selected' }));
    await waitFor(() =>
      expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Error deleting users' })),
    );
    expect(h.iam.deleteUser).toHaveBeenCalledTimes(2);
    expect(h.toast).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'Users deleted' }));
    expect(h.toast).toHaveBeenCalledWith(
      expect.objectContaining({ description: expect.stringContaining('1 of 2') }),
    );
    expect(h.refetch).toHaveBeenCalledTimes(1);
  }

  it('reports one refused delete of two as a failure and reads the list again', async () => {
    h.iam.deleteUser.mockResolvedValueOnce(accepted).mockResolvedValueOnce(refused);
    await deleteBoth();
  });

  it('reports one thrown delete of two as a failure and reads the list again', async () => {
    h.iam.deleteUser.mockResolvedValueOnce(accepted).mockRejectedValueOnce(new Error('connection lost'));
    await deleteBoth();
  });
});
