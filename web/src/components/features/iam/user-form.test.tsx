import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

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
