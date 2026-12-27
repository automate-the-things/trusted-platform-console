// #11: the role page edits the permissions of a role as comma-separated text,
// as the new-role page takes them. Saving sends the full list the field shows;
// Cancel and a save both start the next edit from the role the server holds.
// The SDK hooks run for real; only the IAM service answers, in the shape the
// pinned SDK reads: ApiResponse<IAMRoleResponse>, i.e. { data: { role } }.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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

vi.mock('@/hooks/use-capabilities', () => ({
  useCapabilities: () => ({
    loading: false,
    error: undefined,
    capability: () => ({ enabled: true }),
  }),
}));

interface StoredRole {
  id: string;
  name: string;
  description: string;
  permissions: string[];
}

const h = vi.hoisted(() => ({
  role: null as unknown as StoredRole,
  iam: { getRole: vi.fn(), updateRole: vi.fn() },
  toast: vi.fn(),
}));

vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useIAM: () => h.iam,
  useToast: () => ({ toast: h.toast }),
}));

const field = 'Permissions (comma-separated)';

function answer() {
  return { success: true, data: { role: { ...h.role }, timestamp: '2026-01-01T00:00:00Z' } };
}

function permissionsField() {
  return screen.getByLabelText(field) as HTMLInputElement;
}

async function startEdit() {
  fireEvent.click(await screen.findByRole('button', { name: 'Edit Role' }));
  return permissionsField();
}

async function save() {
  fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));
  await screen.findByRole('button', { name: 'Edit Role' });
}

describe('RoleDetailPage permissions', () => {
  beforeEach(() => {
    h.role = { id: 'r1', name: 'auditor', description: 'reads', permissions: ['iam:read', 'iam:write'] };
    h.iam.getRole.mockReset();
    h.iam.updateRole.mockReset();
    h.toast.mockReset();
    h.iam.getRole.mockImplementation(async () => answer());
    h.iam.updateRole.mockImplementation(async (request: { permissions?: string[] }) => {
      h.role = { ...h.role, permissions: request.permissions ?? h.role.permissions };
      return answer();
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('sends an added and a removed permission to updateRole as the full list and shows the saved list', async () => {
    render(<RoleDetailPage />);

    const input = await startEdit();
    expect(input.value).toBe('iam:read, iam:write');
    fireEvent.change(input, { target: { value: 'iam:write, iam:audit' } });
    await save();

    expect(h.iam.updateRole).toHaveBeenCalledTimes(1);
    expect(h.iam.updateRole).toHaveBeenCalledWith({
      tenantId: 't-1',
      roleId: 'r1',
      name: 'auditor',
      description: 'reads',
      permissions: ['iam:write', 'iam:audit'],
    });
    expect(await screen.findByText('audit')).toBeTruthy();
    expect(screen.getByText('write')).toBeTruthy();
    expect(screen.queryByText('read')).toBeNull();
  });

  it('sends an empty list when the field is emptied', async () => {
    render(<RoleDetailPage />);

    fireEvent.change(await startEdit(), { target: { value: ' , ' } });
    await save();

    expect(h.iam.updateRole).toHaveBeenCalledWith(expect.objectContaining({ permissions: [] }));
    expect(await screen.findByText('No permissions assigned')).toBeTruthy();
  });

  it('puts the fetched list back on Cancel', async () => {
    render(<RoleDetailPage />);

    fireEvent.change(await startEdit(), { target: { value: 'iam:audit' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(h.iam.updateRole).not.toHaveBeenCalled();
    expect(screen.getByText('read')).toBeTruthy();
    expect((await startEdit()).value).toBe('iam:read, iam:write');
  });

  it('starts a second edit from the saved list, not from the text of the first', async () => {
    render(<RoleDetailPage />);

    fireEvent.change(await startEdit(), { target: { value: 'iam:audit, iam:audit, ' } });
    await save();
    await screen.findByText('audit');

    expect((await startEdit()).value).toBe('iam:audit');
  });
});
