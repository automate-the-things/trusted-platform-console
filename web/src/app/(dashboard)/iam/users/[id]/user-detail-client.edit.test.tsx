// Edit User keeps what the user typed: a refused update and the roles that
// finish loading re-render the page, which must not reset the form, and the
// dialog stays open after a refusal.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import UserDetailPage from './user-detail-client';

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'u1' }),
  usePathname: () => '/iam/users/u1',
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
  rolesLoaded: false,
  iam: { getUser: vi.fn(), listRoles: vi.fn(), updateUser: vi.fn(), revokeRole: vi.fn() },
}));

// The real useMutation, so a success=false answer rejects mutateAsync as it
// does in the console. useApi hands out a fresh object on every render, as
// a read that completes does.
vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useIAM: () => h.iam,
  useToast: () => ({ toast: h.toast }),
  useApi: (_fetcher: () => unknown, deps: unknown[]) => {
    const isRoles = typeof deps[0] === 'boolean';
    const data = isRoles
      ? deps[0] && h.rolesLoaded
        ? { roles: [{ id: 'r1', name: 'Reader', permissions: ['iam:read'] }] }
        : undefined
      : { id: 'u1', email: 'alice@example.com', name: 'Alice', roles: ['r1'] };
    return { data, loading: false, isLoading: false, error: null, refetch: vi.fn() };
  },
}));

describe('UserDetailPage Edit User', () => {
  beforeEach(() => {
    h.toast.mockReset();
    h.rolesLoaded = false;
    h.iam.updateUser.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  function openAndType() {
    const view = render(<UserDetailPage />);
    fireEvent.click(screen.getByRole('button', { name: /Edit User/ }));
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'Alice Typed' } });
    return view;
  }

  it('keeps the typed name and stays open when the update is refused', async () => {
    h.iam.updateUser.mockResolvedValue({ success: false, error: { code: 'forbidden', message: 'denied' } });
    openAndType();
    fireEvent.click(screen.getByRole('button', { name: 'Update User' }));
    await waitFor(() =>
      expect(h.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Error updating user' })),
    );
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect((screen.getByLabelText(/^Name/) as HTMLInputElement).value).toBe('Alice Typed');
  });

  it('keeps the typed name when the roles finish loading', () => {
    const view = openAndType();
    h.rolesLoaded = true;
    act(() => view.rerender(<UserDetailPage />));
    expect((screen.getByLabelText(/^Name/) as HTMLInputElement).value).toBe('Alice Typed');
  });
});
