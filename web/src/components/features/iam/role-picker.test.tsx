import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { LegacyRole, Permission } from '@/types/iam';
import { RolePicker } from './role-picker';

vi.mock('@/components/ui/popover', () => import('@/test/inline-popover'));

afterEach(cleanup);

const read: Permission = { id: 'p1', name: 'users:read', resource: 'users', action: 'read', description: '' };
const write: Permission = { id: 'p2', name: 'users:write', resource: 'users', action: 'write', description: '' };

function role(id: string, name: string, permissions: Permission[], description = ''): LegacyRole {
  return { id, name, description, permissions, userCount: 0 };
}

const roles = [
  role('admin', 'Administrator', [read, write], 'Full control'),
  role('viewer', 'Viewer', [read]),
  role('auditor', 'Auditor', []),
];

describe('RolePicker', () => {
  it('shows the selected roles and offers to add more', () => {
    render(<RolePicker roles={roles} selectedRoleIds={['viewer']} onChange={vi.fn()} />);
    expect(screen.getByText('Viewer')).toBeTruthy();
    expect(screen.queryByText('Administrator')).toBeNull();
    expect(screen.getByRole('button', { name: 'Add more roles' })).toBeTruthy();
  });

  it('offers to select roles when none is selected', () => {
    render(<RolePicker roles={roles} selectedRoleIds={[]} onChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Select roles' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Remove/ })).toBeNull();
  });

  it('removes a selected role', () => {
    const onChange = vi.fn();
    render(<RolePicker roles={roles} selectedRoleIds={['admin', 'viewer']} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Administrator' }));
    expect(onChange).toHaveBeenCalledWith(['viewer']);
  });

  it('lists every role with its description and permission count', () => {
    render(<RolePicker roles={roles} selectedRoleIds={[]} onChange={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Select roles' }));
    expect(screen.getByText('Full control')).toBeTruthy();
    expect(screen.getByText('2 permissions')).toBeTruthy();
    expect(screen.getByText('1 permission')).toBeTruthy();
    expect(screen.getByText('0 permissions')).toBeTruthy();
  });

  it('toggles a role on and off', () => {
    const onChange = vi.fn();
    render(<RolePicker roles={roles} selectedRoleIds={['viewer']} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add more roles' }));
    fireEvent.click(screen.getByText('Auditor'));
    expect(onChange).toHaveBeenLastCalledWith(['viewer', 'auditor']);
    fireEvent.click(screen.getAllByText('Viewer')[1]);
    expect(onChange).toHaveBeenLastCalledWith([]);
  });

  it('says so when there are no roles', () => {
    render(<RolePicker roles={[]} selectedRoleIds={[]} onChange={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Select roles' }));
    expect(screen.getByText('No roles available')).toBeTruthy();
  });

  it('offers neither remove nor add when disabled', () => {
    render(<RolePicker roles={roles} selectedRoleIds={['viewer']} onChange={vi.fn()} disabled />);
    expect(screen.getByText('Viewer')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remove Viewer' })).toBeNull();
    const add = screen.getByRole('button', { name: 'Add more roles' }) as HTMLButtonElement;
    expect(add.disabled).toBe(true);
  });
});
