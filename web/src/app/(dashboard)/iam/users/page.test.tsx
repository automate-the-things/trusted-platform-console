// The users list page and its counts.
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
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

describe('UsersPage', () => {
  afterEach(() => cleanup());

  // The page marks every user it lists active: the server has no pending
  // state, so a "Pending Users" count would always say 0.
  it('shows no Pending Users count', () => {
    render(<Page />);
    expect(screen.getByText('Total Users')).toBeTruthy();
    expect(screen.queryByText('Pending Users')).toBeNull();
  });
});
