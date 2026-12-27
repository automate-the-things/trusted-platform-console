import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Permission } from '@/types/iam';
import { PermissionTree } from './permission-tree';

afterEach(cleanup);

function perm(id: string, resource: string, action: string, description = ''): Permission {
  return { id, name: `${resource}:${action}`, resource, action, description };
}

const permissions = [
  perm('u-w', 'users', 'write', 'Change users'),
  perm('d-r', 'devices', 'read'),
  perm('u-r', 'users', 'read'),
  perm('d-d', 'devices', 'delete'),
];

const groupBox = (resource: string) =>
  screen.getByRole('checkbox', { name: `Select all ${resource} permissions` }) as HTMLButtonElement;
const groupTrigger = (resource: string) => screen.getByRole('button', { name: new RegExp(`^${resource}`) });

function follows(a: HTMLElement, b: HTMLElement) {
  return Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
}

describe('PermissionTree', () => {
  it('says so when there are no permissions', () => {
    render(<PermissionTree permissions={[]} selectedPermissionIds={[]} onChange={vi.fn()} />);
    expect(screen.getByText('No permissions available')).toBeTruthy();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('groups the permissions by resource, in name order, with a count', () => {
    render(<PermissionTree permissions={permissions} selectedPermissionIds={[]} onChange={vi.fn()} />);
    const devices = groupTrigger('devices');
    const users = groupTrigger('users');
    expect(devices.textContent).toContain('(2)');
    expect(users.textContent).toContain('(2)');
    expect(follows(devices, users)).toBe(true);
    const [del, devRead] = [screen.getByText('delete'), screen.getAllByText('read')[0]];
    expect(follows(del, devRead)).toBe(true);
    expect(follows(devRead, users)).toBe(true);
    expect(screen.getByText('Change users')).toBeTruthy();
  });

  it('selects every permission of a group', () => {
    const onChange = vi.fn();
    render(<PermissionTree permissions={permissions} selectedPermissionIds={['u-r']} onChange={onChange} />);
    fireEvent.click(groupBox('devices'));
    expect(onChange).toHaveBeenCalledWith(['u-r', 'd-d', 'd-r']);
  });

  it('clears every permission of a fully selected group', () => {
    const onChange = vi.fn();
    render(
      <PermissionTree permissions={permissions} selectedPermissionIds={['d-r', 'u-r', 'd-d']} onChange={onChange} />,
    );
    expect(groupBox('devices').getAttribute('aria-checked')).toBe('true');
    fireEvent.click(groupBox('devices'));
    expect(onChange).toHaveBeenCalledWith(['u-r']);
  });

  it('shows a group with some permissions selected as partly selected', () => {
    render(<PermissionTree permissions={permissions} selectedPermissionIds={['u-r']} onChange={vi.fn()} />);
    expect(groupBox('users').getAttribute('aria-checked')).toBe('mixed');
    expect(groupBox('devices').getAttribute('aria-checked')).toBe('false');
  });

  it('adds and removes a single permission', () => {
    const onChange = vi.fn();
    render(<PermissionTree permissions={permissions} selectedPermissionIds={['u-r']} onChange={onChange} />);
    fireEvent.click(screen.getByText('write'));
    expect(onChange).toHaveBeenLastCalledWith(['u-r', 'u-w']);
    fireEvent.click(screen.getAllByText('read')[1]);
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it('collapses and expands a group', () => {
    render(<PermissionTree permissions={permissions} selectedPermissionIds={[]} onChange={vi.fn()} />);
    expect(screen.getByText('delete')).toBeTruthy();
    fireEvent.click(groupTrigger('devices'));
    expect(screen.queryByText('delete')).toBeNull();
    expect(screen.getByText('write')).toBeTruthy();
    fireEvent.click(groupTrigger('devices'));
    expect(screen.getByText('delete')).toBeTruthy();
  });

  it('disables every checkbox when disabled', () => {
    const onChange = vi.fn();
    render(<PermissionTree permissions={permissions} selectedPermissionIds={[]} onChange={onChange} disabled />);
    for (const box of screen.getAllByRole('checkbox') as HTMLButtonElement[]) {
      expect(box.disabled).toBe(true);
    }
    fireEvent.click(groupBox('users'));
    expect(onChange).not.toHaveBeenCalled();
  });
});
