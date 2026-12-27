import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { LegacyRole, LegacyUser } from '@/types/iam';
import { UserTable } from './user-table';

vi.mock('@/components/ui/dropdown-menu', () => import('@/test/plain-dropdown-menu'));

afterEach(cleanup);

const HOUR = 60 * 60 * 1000;

function role(id: string): LegacyRole {
  return { id, name: `role-${id}`, description: '', permissions: [], userCount: 0 };
}

function user(id: string, name: string, over: Partial<LegacyUser> = {}): LegacyUser {
  return {
    id,
    email: `${id}@example.test`,
    name,
    roles: [],
    permissions: [],
    status: 'active',
    createdAt: new Date(Date.now() - 48 * HOUR).toISOString(),
    updatedAt: new Date(Date.now() - 48 * HOUR).toISOString(),
    ...over,
  };
}

const alice = user('alice', 'Alice', { lastLoginAt: new Date(Date.now() - 3 * HOUR).toISOString() });
const bob = user('bob', 'Bob', { status: 'disabled' });
const carol = user('carol', 'Carol', { status: 'pending' });

function row(name: string) {
  return screen.getByText(name).closest('tr') as HTMLElement;
}

function rowItem(name: string, label: string) {
  return within(row(name)).queryByRole('menuitem', { name: label }) as HTMLButtonElement | null;
}

function handlers() {
  return { onView: vi.fn(), onEdit: vi.fn(), onDisable: vi.fn(), onDelete: vi.fn() };
}

describe('UserTable', () => {
  it('shows each user with email, status and last login', () => {
    render(<UserTable users={[alice, bob]} />);
    const a = within(row('Alice'));
    expect(a.getByText('alice@example.test')).toBeTruthy();
    expect(a.getByText('Active')).toBeTruthy();
    expect(a.getByText('about 3 hours ago')).toBeTruthy();
    expect(within(row('Bob')).getByText('Disabled')).toBeTruthy();
  });

  it('says Never for a user who has not signed in', () => {
    render(<UserTable users={[bob]} />);
    expect(within(row('Bob')).getByText('Never')).toBeTruthy();
  });

  it('shows up to three roles and counts the rest', () => {
    const many = user('dan', 'Dan', { roles: ['a', 'b', 'c', 'd', 'e'].map(role) });
    render(<UserTable users={[many, alice]} />);
    const d = within(row('Dan'));
    expect(d.getByText('role-a')).toBeTruthy();
    expect(d.getByText('role-c')).toBeTruthy();
    expect(d.queryByText('role-d')).toBeNull();
    expect(d.getByText('+2')).toBeTruthy();
    expect(within(row('Alice')).getByText('No roles')).toBeTruthy();
  });

  it('offers Disable for an active user, Enable for a disabled one and neither for a pending one', () => {
    render(<UserTable users={[alice, bob, carol]} {...handlers()} />);
    expect(rowItem('Alice', 'Disable')).not.toBeNull();
    expect(rowItem('Alice', 'Enable')).toBeNull();
    expect(rowItem('Bob', 'Enable')).not.toBeNull();
    expect(rowItem('Bob', 'Disable')).toBeNull();
    expect(rowItem('Carol', 'Disable')).toBeNull();
    expect(rowItem('Carol', 'Enable')).toBeNull();
    expect(rowItem('Carol', 'Delete')).not.toBeNull();
  });

  it('calls each action with its user', () => {
    const h = handlers();
    render(<UserTable users={[alice, bob]} {...h} />);
    fireEvent.click(rowItem('Alice', 'Edit')!);
    fireEvent.click(rowItem('Alice', 'Disable')!);
    fireEvent.click(rowItem('Bob', 'Enable')!);
    fireEvent.click(rowItem('Bob', 'Delete')!);
    expect(h.onEdit).toHaveBeenCalledWith(alice);
    expect(h.onDisable).toHaveBeenNthCalledWith(1, alice);
    expect(h.onDisable).toHaveBeenNthCalledWith(2, bob);
    expect(h.onDelete).toHaveBeenCalledWith(bob);
    expect(h.onView).not.toHaveBeenCalled();
  });

  it('opens a user from its row', () => {
    const h = handlers();
    render(<UserTable users={[alice]} {...h} />);
    fireEvent.click(screen.getByText('alice@example.test'));
    expect(h.onView).toHaveBeenCalledWith(alice);
  });

  it('disables each action the server does not offer, with its reason', () => {
    const h = handlers();
    render(
      <UserTable
        users={[alice]}
        {...h}
        gates={{
          edit: { enabled: false, reason: 'edit is off' },
          disable: { enabled: false, reason: 'disable is off' },
          remove: { enabled: false, reason: 'delete is off' },
        }}
      />,
    );
    for (const [label, reason] of [
      ['Edit', 'edit is off'],
      ['Disable', 'disable is off'],
      ['Delete', 'delete is off'],
    ]) {
      const item = rowItem('Alice', label)!;
      expect(item.disabled).toBe(true);
      expect(item.title).toBe(reason);
      fireEvent.click(item);
    }
    expect(h.onEdit).not.toHaveBeenCalled();
    expect(h.onDisable).not.toHaveBeenCalled();
    expect(h.onDelete).not.toHaveBeenCalled();
    expect(rowItem('Alice', 'View')!.disabled).toBe(false);
  });

  it('says so when there are no users', () => {
    render(<UserTable users={[]} />);
    expect(screen.getByText('No results.')).toBeTruthy();
  });
});
