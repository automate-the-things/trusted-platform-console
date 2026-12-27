import type { ReactElement, ReactNode } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

// #2033: every op served; the gates are tested in the *.capability-gate.test.tsx files.
vi.mock('@/hooks/use-capabilities', () => ({
  useCapabilities: () => ({ loading: false, error: undefined, capability: () => ({ enabled: true }) }),
}));

import type { TenantRole } from '@/types/tenant';
import { MemberRoleEditor } from './member-role-editor';

// #1818: the role picker shows the current role, lists the four roles with
// their descriptions, reports the picked role and closes, and does not open
// when disabled.

// The popover and command list are replaced by inline stand-ins: the popover
// honours open / onOpenChange, and an item calls its onSelect on click. The
// editor's own state and callbacks are real.
vi.mock('@/components/ui/popover', async () => {
  const R = await import('react');
  const Ctx = R.createContext<{ open: boolean; onOpenChange: (open: boolean) => void }>({
    open: false,
    onOpenChange: () => {},
  });
  return {
    Popover: ({
      open,
      onOpenChange,
      children,
    }: {
      open?: boolean;
      onOpenChange: (open: boolean) => void;
      children: ReactNode;
    }) => <Ctx.Provider value={{ open: !!open, onOpenChange }}>{children}</Ctx.Provider>,
    PopoverTrigger: ({ children }: { children: ReactElement<{ onClick?: () => void }> }) => {
      const ctx = R.useContext(Ctx);
      return R.cloneElement(children, { onClick: () => ctx.onOpenChange(!ctx.open) });
    },
    PopoverContent: ({ children }: { children: ReactNode }) => {
      const ctx = R.useContext(Ctx);
      return ctx.open ? <div data-testid="role-options">{children}</div> : null;
    },
  };
});

vi.mock('@/components/ui/command', () => ({
  Command: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  CommandList: ({ children }: { children: ReactNode }) => <div role="listbox">{children}</div>,
  CommandEmpty: () => null,
  CommandGroup: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  CommandItem: ({ children, onSelect }: { children: ReactNode; onSelect?: (value: string) => void }) => (
    <div role="option" aria-selected={false} onClick={() => onSelect?.('')}>
      {children}
    </div>
  ),
}));

afterEach(cleanup);

const labels: Record<TenantRole, string> = {
  owner: 'Owner',
  admin: 'Admin',
  member: 'Member',
  viewer: 'Viewer',
};

function trigger() {
  return screen.getByRole('combobox', { name: 'Select role' }) as HTMLButtonElement;
}

function option(label: string) {
  return screen.getByRole('option', { name: new RegExp(`^${label}`) });
}

describe('MemberRoleEditor', () => {
  it.each(Object.entries(labels) as [TenantRole, string][])(
    'shows the %s role as its label on the closed trigger',
    (role, label) => {
      render(<MemberRoleEditor currentRole={role} onRoleChange={vi.fn()} />);
      expect(trigger().textContent).toBe(label);
      expect(trigger().getAttribute('aria-expanded')).toBe('false');
      expect(screen.queryByRole('option')).toBeNull();
    },
  );

  it('lists the four roles in order with their descriptions when opened', () => {
    render(<MemberRoleEditor currentRole="member" onRoleChange={vi.fn()} />);
    fireEvent.click(trigger());
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    const options = screen.getAllByRole('option');
    expect(options.map((o) => o.querySelector('p')?.textContent)).toEqual([
      'Owner',
      'Admin',
      'Member',
      'Viewer',
    ]);
    expect(screen.getByText('Full access to all settings')).toBeTruthy();
    expect(screen.getByText('Can manage members and settings')).toBeTruthy();
    expect(screen.getByText('Basic access to resources')).toBeTruthy();
    expect(screen.getByText('Read-only access to resources')).toBeTruthy();
  });

  it('marks only the current role as selected', () => {
    render(<MemberRoleEditor currentRole="admin" onRoleChange={vi.fn()} />);
    fireEvent.click(trigger());
    for (const label of Object.values(labels)) {
      const checked = option(label).querySelector('svg.opacity-100');
      if (label === 'Admin') {
        expect(checked).not.toBeNull();
      } else {
        expect(checked).toBeNull();
      }
    }
  });

  it('reports the picked role and closes', () => {
    const onRoleChange = vi.fn();
    render(<MemberRoleEditor currentRole="member" onRoleChange={onRoleChange} />);
    fireEvent.click(trigger());
    fireEvent.click(option('Viewer'));
    expect(onRoleChange).toHaveBeenCalledTimes(1);
    expect(onRoleChange).toHaveBeenCalledWith('viewer');
    expect(screen.queryByRole('option')).toBeNull();
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
  });

  // #27: the server may refuse the change; the control shows the role the
  // member has until the page gives it the new one.
  it('keeps the given role after a pick the page does not apply', () => {
    const onRoleChange = vi.fn();
    render(<MemberRoleEditor currentRole="member" onRoleChange={onRoleChange} />);
    fireEvent.click(trigger());
    fireEvent.click(option('Viewer'));
    expect(onRoleChange).toHaveBeenCalledWith('viewer');
    expect(trigger().textContent).toBe('Member');

    fireEvent.click(trigger());
    expect(option('Member').querySelector('svg.opacity-100')).not.toBeNull();
    expect(option('Viewer').querySelector('svg.opacity-100')).toBeNull();
  });

  it('shows the picked role once the page gives it', () => {
    const onRoleChange = vi.fn();
    const { rerender } = render(<MemberRoleEditor currentRole="member" onRoleChange={onRoleChange} />);
    fireEvent.click(trigger());
    fireEvent.click(option('Viewer'));
    rerender(<MemberRoleEditor currentRole="viewer" onRoleChange={onRoleChange} />);
    expect(trigger().textContent).toBe('Viewer');

    fireEvent.click(trigger());
    expect(option('Viewer').querySelector('svg.opacity-100')).not.toBeNull();
    expect(option('Member').querySelector('svg.opacity-100')).toBeNull();
  });

  it('reports the current role again when it is picked again', () => {
    const onRoleChange = vi.fn();
    render(<MemberRoleEditor currentRole="owner" onRoleChange={onRoleChange} />);
    fireEvent.click(trigger());
    fireEvent.click(option('Owner'));
    expect(onRoleChange).toHaveBeenCalledWith('owner');
    expect(trigger().textContent).toBe('Owner');
  });

  it('closes on a second trigger click without reporting a role', () => {
    const onRoleChange = vi.fn();
    render(<MemberRoleEditor currentRole="member" onRoleChange={onRoleChange} />);
    fireEvent.click(trigger());
    fireEvent.click(trigger());
    expect(screen.queryByRole('option')).toBeNull();
    expect(onRoleChange).not.toHaveBeenCalled();
  });

  it('does not open or report a role when disabled', () => {
    const onRoleChange = vi.fn();
    render(<MemberRoleEditor currentRole="admin" disabled onRoleChange={onRoleChange} />);
    expect(trigger().disabled).toBe(true);
    fireEvent.click(trigger());
    expect(screen.queryByRole('option')).toBeNull();
    expect(onRoleChange).not.toHaveBeenCalled();
    expect(trigger().textContent).toBe('Admin');
  });

  // #27: a tenant may define roles beyond the four built-in ones.
  it('shows a custom tenant role by its name', () => {
    render(<MemberRoleEditor currentRole={'operator' as TenantRole} onRoleChange={vi.fn()} />);
    expect(trigger().textContent).toBe('operator');
  });

  it('does not treat Object.prototype names as built-in roles', () => {
    render(<MemberRoleEditor currentRole={'constructor' as TenantRole} onRoleChange={vi.fn()} />);
    expect(trigger().textContent).toBe('constructor');
  });

  it('keeps a custom role when the menu opens and closes without a pick', () => {
    const onRoleChange = vi.fn();
    render(<MemberRoleEditor currentRole={'operator' as TenantRole} onRoleChange={onRoleChange} />);
    fireEvent.click(trigger());
    for (const label of Object.values(labels)) {
      expect(option(label).querySelector('svg.opacity-100')).toBeNull();
    }
    fireEvent.click(trigger());
    expect(onRoleChange).not.toHaveBeenCalled();
    expect(trigger().textContent).toBe('operator');
  });

  it('follows the role it is given when the page resolves it later', () => {
    const { rerender } = render(
      <MemberRoleEditor currentRole={'role-7f3a' as TenantRole} onRoleChange={vi.fn()} />,
    );
    expect(trigger().textContent).toBe('role-7f3a');
    rerender(<MemberRoleEditor currentRole={'operator' as TenantRole} onRoleChange={vi.fn()} />);
    expect(trigger().textContent).toBe('operator');
  });

  it('reports a built-in role picked over a custom one', () => {
    const onRoleChange = vi.fn();
    render(<MemberRoleEditor currentRole={'operator' as TenantRole} onRoleChange={onRoleChange} />);
    fireEvent.click(trigger());
    fireEvent.click(option('Viewer'));
    expect(onRoleChange).toHaveBeenCalledTimes(1);
    expect(onRoleChange).toHaveBeenCalledWith('viewer');
    expect(trigger().textContent).toBe('operator');
  });

  // #27: a member the server sends without a role is shown as one.
  it('shows a member without a role as "No role" with a neutral icon', () => {
    render(<MemberRoleEditor currentRole={null} onRoleChange={vi.fn()} />);
    expect(trigger().textContent).toBe('No role');
    expect(trigger().querySelector('svg.lucide-circle-dashed')).not.toBeNull();
    expect(trigger().querySelector('svg.lucide-eye')).toBeNull();
  });

  it('marks no role as selected and reports the one picked for a member without a role', () => {
    const onRoleChange = vi.fn();
    render(<MemberRoleEditor currentRole={null} onRoleChange={onRoleChange} />);
    fireEvent.click(trigger());
    for (const label of Object.values(labels)) {
      expect(option(label).querySelector('svg.opacity-100')).toBeNull();
    }
    fireEvent.click(option('Admin'));
    expect(onRoleChange).toHaveBeenCalledTimes(1);
    expect(onRoleChange).toHaveBeenCalledWith('admin');
    expect(trigger().textContent).toBe('No role');
  });
});
