import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type * as React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { VTPM } from '@/types/device';

// #13: a bundle's row menu opens the bundle's runtime page, under the bundle
// id the runtime page takes, encoded for the address.

const { push } = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
}));

vi.mock('@/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks')>()),
  useVTPM: () => ({ deleteBundle: vi.fn() }),
}));

vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock('@/hooks/use-capabilities', () => ({
  useCapabilities: () => ({ loading: false, error: undefined, capability: () => ({ enabled: true }) }),
}));

// The Radix menu is replaced by pass-through parts, as in
// data-table-row-actions.test.tsx: opened in jsdom, its popper keeps the
// worker's event loop busy.
vi.mock('@/components/ui/dropdown-menu', async (importOriginal) => {
  const Pass = ({ children }: { children?: React.ReactNode }) => <>{children}</>;
  const Item = ({
    children,
    onClick,
    disabled,
  }: {
    children?: React.ReactNode;
    onClick?: () => void;
    disabled?: boolean;
  }) => (
    <div
      role="menuitem"
      aria-disabled={disabled ? 'true' : undefined}
      onClick={() => {
        if (!disabled) onClick?.();
      }}
    >
      {children}
    </div>
  );
  return {
    ...(await importOriginal<typeof import('@/components/ui/dropdown-menu')>()),
    DropdownMenu: Pass,
    DropdownMenuTrigger: Pass,
    DropdownMenuContent: ({ children }: { children?: React.ReactNode }) => <div role="menu">{children}</div>,
    DropdownMenuItem: Item,
  };
});

import { VTPMTable } from './vtpm-table';

function bundle(id: string, name = 'host-a'): VTPM {
  return {
    id,
    name,
    vmId: id,
    vmName: name,
    state: 'active',
    pcrProfile: 'default',
    createdAt: '2026-12-01T00:00:00Z',
  };
}

beforeEach(() => {
  push.mockReset();
});

afterEach(() => {
  cleanup();
});

describe('VTPMTable row menu', () => {
  it('opens the runtime page of the bundle', () => {
    render(<VTPMTable vtpms={[bundle('bundle-1')]} />);
    fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: 'View Runtime State' }));
    expect(push).toHaveBeenCalledWith('/tpm/vtpm/bundle-1');
  });

  it('encodes the bundle id in the address', () => {
    render(<VTPMTable vtpms={[bundle('a/b c?d#e')]} />);
    fireEvent.click(screen.getByRole('menuitem', { name: 'View Runtime State' }));
    expect(push).toHaveBeenCalledWith('/tpm/vtpm/a%2Fb%20c%3Fd%23e');
  });
});

describe('VTPMTable row menu name', () => {
  it('names each row menu with its vTPM', () => {
    render(<VTPMTable vtpms={[bundle('bundle-1', 'host-a'), bundle('bundle-2', 'host-b')]} />);
    expect(within(screen.getByRole('row', { name: /host-a/ })).getByRole('button', { name: 'Actions for host-a' })).toBeTruthy();
    expect(within(screen.getByRole('row', { name: /host-b/ })).getByRole('button', { name: 'Actions for host-b' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Open menu' })).toBeNull();
  });
});

describe('VTPMTable detail links', () => {
  it.each([
    ['View Details', '/devices/vtpm/a%2Fb%20c%3Fd%23e'],
    ['Seal Data', '/devices/vtpm/a%2Fb%20c%3Fd%23e?action=seal'],
    ['Migrate', '/devices/vtpm/a%2Fb%20c%3Fd%23e?action=migrate'],
  ])('%s encodes the bundle id in the address', (item, address) => {
    render(<VTPMTable vtpms={[bundle('a/b c?d#e')]} />);
    fireEvent.click(screen.getByRole('menuitem', { name: item }));
    expect(push).toHaveBeenCalledWith(address);
  });
});
