// #11: an administrator changes a group's name and description on the
// group page (PUT /iam/tenants/{tenant}/groups/{id}, SDK updateGroup). Save
// sends only the changed fields, a cleared description goes as '', the page
// shows the saved values, and a refused save keeps the typed text and the
// shown values. A read while typing does not take the form away.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import GroupDetailClient from './group-detail-client';

const router = { push: vi.fn(), back: vi.fn() };
vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'g1' }),
  usePathname: () => '/iam/groups/g1',
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@/utils/dynamic-route', () => ({
  resolveDynamicId: () => 'g1',
}));

const authResult = { tenantId: 't-1', isLoading: false };
vi.mock('@/contexts/AuthContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/contexts/AuthContext')>()),
  useAuth: () => authResult,
}));

vi.mock('@/hooks/use-capabilities', () => ({
  useCapabilities: () => ({
    loading: false,
    error: undefined,
    capability: () => ({ enabled: true }),
  }),
}));

const h = vi.hoisted(() => ({
  toast: vi.fn(),
  refetch: vi.fn(),
  // The GET group answer useApi starts with; null keeps the default.
  answer: null as unknown,
  // isLoading as the read hook reports it; true while a read is running.
  loading: false,
  iam: {
    getGroup: vi.fn(),
    deleteGroup: vi.fn(),
    addGroupMember: vi.fn(),
    removeGroupMember: vi.fn(),
    updateGroup: vi.fn(),
  },
}));

// useApi keeps its data in state so mutate re-renders the page, as the SDK
// hook does. The real useMutation passes success:false errors to onError.
vi.mock('@/hooks', async () => {
  const React = await import('react');
  const sdk = await vi.importActual<typeof import('trusted-platform-sdk')>('trusted-platform-sdk');
  return {
    useIAM: () => h.iam,
    useToast: () => ({ toast: h.toast }),
    useApi: () => {
      const [data, setData] = React.useState<unknown>(
        () =>
          h.answer ?? {
            group: { name: 'admins', description: 'Admin staff', members: ['u-7'], roles: [] },
          },
      );
      return {
        data,
        loading: h.loading,
        isLoading: h.loading,
        error: null,
        refetch: h.refetch,
        mutate: setData,
      };
    },
    useMutation: sdk.useMutation,
  };
});

function nameInput() {
  return screen.getByLabelText('Group name') as HTMLInputElement;
}
function descriptionInput() {
  return screen.getByLabelText('Description') as HTMLTextAreaElement;
}
function save() {
  return screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement;
}
function type(el: HTMLElement, value: string) {
  fireEvent.change(el, { target: { value } });
}

describe('GroupDetailClient edit', () => {
  beforeEach(() => {
    h.answer = null;
    h.loading = false;
    h.toast.mockReset();
    h.refetch.mockReset();
    h.iam.updateGroup.mockReset();
    h.iam.updateGroup.mockResolvedValue({ success: true, data: undefined });
  });

  afterEach(() => {
    cleanup();
  });

  it('A1: the form starts with the current name and description', () => {
    render(<GroupDetailClient />);
    expect(nameInput().value).toBe('admins');
    expect(descriptionInput().value).toBe('Admin staff');
  });

  it('A1: reads a bare snake_case group as well as a wrapped one', () => {
    h.answer = { name: 'ops', description: 'On call', member_ids: ['u-1'], role_ids: [] };
    render(<GroupDetailClient />);
    expect(nameInput().value).toBe('ops');
    expect(descriptionInput().value).toBe('On call');
  });

  it('A2: Save is disabled while nothing changed or the name is blank', () => {
    render(<GroupDetailClient />);
    expect(save().disabled).toBe(true);
    type(nameInput(), 'admins2');
    expect(save().disabled).toBe(false);
    type(nameInput(), '');
    expect(save().disabled).toBe(true);
    type(nameInput(), '   ');
    expect(save().disabled).toBe(true);
    type(nameInput(), 'admins');
    expect(save().disabled).toBe(true);
  });

  it('A3: Save sends the name alone for the page tenant and group', async () => {
    render(<GroupDetailClient />);
    type(nameInput(), 'operators');
    fireEvent.click(save());
    await waitFor(() => expect(h.iam.updateGroup).toHaveBeenCalledTimes(1));
    expect(h.iam.updateGroup).toHaveBeenCalledWith({
      tenantId: 't-1',
      groupId: 'g1',
      name: 'operators',
    });
  });

  it('A3: Save sends the description alone', async () => {
    render(<GroupDetailClient />);
    type(descriptionInput(), 'People who run things');
    fireEvent.click(save());
    await waitFor(() => expect(h.iam.updateGroup).toHaveBeenCalledTimes(1));
    expect(h.iam.updateGroup).toHaveBeenCalledWith({
      tenantId: 't-1',
      groupId: 'g1',
      description: 'People who run things',
    });
  });

  it('A3: Save sends both when both changed', async () => {
    render(<GroupDetailClient />);
    type(nameInput(), 'operators');
    type(descriptionInput(), 'People who run things');
    fireEvent.click(save());
    await waitFor(() => expect(h.iam.updateGroup).toHaveBeenCalledTimes(1));
    expect(h.iam.updateGroup).toHaveBeenCalledWith({
      tenantId: 't-1',
      groupId: 'g1',
      name: 'operators',
      description: 'People who run things',
    });
  });

  it("A4: a cleared description is sent as ''", async () => {
    render(<GroupDetailClient />);
    type(descriptionInput(), '');
    expect(save().disabled).toBe(false);
    fireEvent.click(save());
    await waitFor(() => expect(h.iam.updateGroup).toHaveBeenCalledTimes(1));
    const request = h.iam.updateGroup.mock.calls[0][0] as Record<string, unknown>;
    expect(request).toHaveProperty('description', '');
    expect(request).not.toHaveProperty('name');
  });

  it('A5: a new name keeps the group ID and the members', async () => {
    render(<GroupDetailClient />);
    type(nameInput(), 'operators');
    fireEvent.click(save());
    await waitFor(() => expect(screen.getByTestId('group-name').textContent).toBe('operators'));
    expect(h.iam.updateGroup.mock.calls[0][0]).toMatchObject({ groupId: 'g1' });
    expect(screen.getByText('u-7')).toBeTruthy();
  });

  it('A6: after a save the page shows the saved values and the form is unchanged', async () => {
    render(<GroupDetailClient />);
    type(nameInput(), 'operators');
    type(descriptionInput(), '');
    fireEvent.click(save());
    await waitFor(() => expect(screen.getByTestId('group-name').textContent).toBe('operators'));
    expect(screen.getByTestId('group-description').textContent).toBe('No description');
    expect(nameInput().value).toBe('operators');
    expect(descriptionInput().value).toBe('');
    expect(save().disabled).toBe(true);
  });

  it('A6: the saved values come from the reply record when the server sends one', async () => {
    h.iam.updateGroup.mockResolvedValue({
      success: true,
      data: { group: { name: 'Operators', description: 'Trimmed by server' } },
    });
    render(<GroupDetailClient />);
    type(nameInput(), 'operators');
    fireEvent.click(save());
    await waitFor(() => expect(screen.getByTestId('group-name').textContent).toBe('Operators'));
    expect(screen.getByTestId('group-description').textContent).toBe('Trimmed by server');
    expect(save().disabled).toBe(true);
  });

  it('A7: a success:false answer shows the reason, keeps the typed text and the shown values', async () => {
    h.iam.updateGroup.mockResolvedValue({
      success: false,
      error: { code: 'CONFLICT', message: 'group name already in use', status: 409 },
    });
    render(<GroupDetailClient />);
    type(nameInput(), 'taken');
    fireEvent.click(save());
    await waitFor(() =>
      expect(screen.getByTestId('group-edit-error').textContent).toContain(
        'group name already in use',
      ),
    );
    expect(nameInput().value).toBe('taken');
    expect(screen.getByTestId('group-name').textContent).toBe('admins');
    expect(save().disabled).toBe(false);
  });

  it('A7: a rejected call shows the reason, keeps the typed text and the shown values', async () => {
    h.iam.updateGroup.mockRejectedValue(new Error('network down'));
    render(<GroupDetailClient />);
    type(descriptionInput(), 'typed text');
    fireEvent.click(save());
    await waitFor(() =>
      expect(screen.getByTestId('group-edit-error').textContent).toContain('network down'),
    );
    expect(descriptionInput().value).toBe('typed text');
    expect(screen.getByTestId('group-description').textContent).toBe('Admin staff');
  });

  it('a read while typing keeps the form and the typed text', () => {
    const { rerender } = render(<GroupDetailClient />);
    type(nameInput(), 'half typed');
    h.loading = true;
    rerender(<GroupDetailClient />);
    expect(nameInput().value).toBe('half typed');
    h.loading = false;
    rerender(<GroupDetailClient />);
    expect(nameInput().value).toBe('half typed');
  });

  it('a read after a refused save keeps the form and the typed text', async () => {
    h.iam.updateGroup.mockResolvedValue({
      success: false,
      error: { code: 'BAD_REQUEST', message: 'name too long', status: 400 },
    });
    const { rerender } = render(<GroupDetailClient />);
    type(nameInput(), 'x'.repeat(10));
    fireEvent.click(save());
    await waitFor(() => expect(screen.getByTestId('group-edit-error')).toBeTruthy());
    h.loading = true;
    await act(async () => {
      rerender(<GroupDetailClient />);
    });
    expect(nameInput().value).toBe('x'.repeat(10));
    expect(screen.getByTestId('group-edit-error').textContent).toContain('name too long');
  });
});
