import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { LegacyUser } from '@/types/iam';

import { UserForm } from './user-form';

const ALICE = { id: 'u1', name: 'Alice', email: 'alice@example.com', roles: [], status: 'active' };
const BOB = { id: 'u2', name: 'Bob', email: 'bob@example.com', roles: [], status: 'active' };

function field(id: string): HTMLInputElement {
  return document.getElementById(id) as HTMLInputElement;
}

function form(props: { open: boolean; user?: typeof ALICE }) {
  return (
    <UserForm
      open={props.open}
      onOpenChange={vi.fn()}
      onSubmit={vi.fn()}
      user={props.user as never}
      roles={[]}
    />
  );
}

describe('UserForm', () => {
  afterEach(() => {
    cleanup();
  });

  it('fills the fields from the user, and keeps an edit while the props stay', () => {
    const { rerender } = render(form({ open: true, user: ALICE }));
    expect(screen.getByText('Edit User')).toBeTruthy();
    expect(field('name').value).toBe('Alice');
    expect(field('email').value).toBe('alice@example.com');
    fireEvent.change(field('name'), { target: { value: 'typed' } });
    rerender(form({ open: true, user: ALICE }));
    expect(field('name').value).toBe('typed');
  });

  it('refills the fields when another user is given, and empties them for a new user', () => {
    const { rerender } = render(form({ open: true, user: ALICE }));
    fireEvent.change(field('name'), { target: { value: 'typed' } });
    rerender(form({ open: true, user: BOB }));
    expect(field('name').value).toBe('Bob');
    expect(field('email').value).toBe('bob@example.com');
    rerender(form({ open: true }));
    expect(screen.getByRole('heading', { name: 'Create User' })).toBeTruthy();
    expect(field('name').value).toBe('');
    expect(field('email').value).toBe('');
  });

  it('resets the fields and the errors when the dialog opens again', async () => {
    const { rerender } = render(form({ open: true }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /create/i }));
    });
    expect(screen.getByText('Name is required')).toBeTruthy();
    fireEvent.change(field('email'), { target: { value: 'typed@example.com' } });
    rerender(form({ open: false }));
    rerender(form({ open: true }));
    expect(screen.queryByText('Name is required')).toBeNull();
    expect(field('email').value).toBe('');
  });
});

function user(id: string, name: string): LegacyUser {
  return {
    id,
    email: `${id}@example.com`,
    name,
    roles: [],
    permissions: [],
    status: 'active',
    createdAt: '',
    updatedAt: '',
  };
}

function nameValue(): string {
  return (screen.getByLabelText(/^Name/) as HTMLInputElement).value;
}

describe('UserForm password and reset', () => {
  afterEach(() => cleanup());

  it('refuses a password shorter than 8 characters when editing', async () => {
    const onSubmit = vi.fn();
    render(<UserForm open onOpenChange={vi.fn()} onSubmit={onSubmit} user={user('u1', 'Alice')} roles={[]} />);
    fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: 'short' } });
    fireEvent.click(screen.getByRole('button', { name: 'Update User' }));
    expect(await screen.findByText('Password must be at least 8 characters')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('allows an empty password when editing and sends none', async () => {
    const onSubmit = vi.fn();
    render(<UserForm open onOpenChange={vi.fn()} onSubmit={onSubmit} user={user('u1', 'Alice')} roles={[]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Update User' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).not.toHaveProperty('password');
  });

  it('keeps the typed text when the same user arrives as a new object', () => {
    const props = { open: true, onOpenChange: vi.fn(), onSubmit: vi.fn(), roles: [] };
    const view = render(<UserForm {...props} user={user('u1', 'Alice')} />);
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'Alice Typed' } });
    view.rerender(<UserForm {...props} user={user('u1', 'Alice')} />);
    expect(nameValue()).toBe('Alice Typed');
  });

  it('shows the values of another user it is opened for', () => {
    const props = { onOpenChange: vi.fn(), onSubmit: vi.fn(), roles: [] };
    const view = render(<UserForm {...props} open user={user('u1', 'Alice')} />);
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'Alice Typed' } });
    view.rerender(<UserForm {...props} open={false} user={user('u1', 'Alice')} />);
    view.rerender(<UserForm {...props} open user={user('u2', 'Bob')} />);
    expect(nameValue()).toBe('Bob');
  });
});
