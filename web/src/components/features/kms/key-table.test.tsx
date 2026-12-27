import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Key } from '@/types/security';
import { KeyTable } from './key-table';

vi.mock('@/components/ui/dropdown-menu', () => import('@/test/plain-dropdown-menu'));

afterEach(cleanup);

function key(id: string, name: string, status: Key['status']): Key {
  return {
    id,
    name,
    algorithm: 'AES-256',
    type: 'symmetric',
    status,
    createdAt: '2026-11-01T00:00:00Z',
    rotationCount: 3,
  };
}

const active = key('a', 'orders', 'active');
const disabled = key('d', 'legacy', 'disabled');
const pending = key('p', 'retired', 'pending_deletion');

function row(name: string) {
  return screen.getByText(name).closest('tr') as HTMLElement;
}

function rowItem(name: string, label: string) {
  return within(row(name)).queryByRole('menuitem', { name: label }) as HTMLButtonElement | null;
}

function handlers() {
  return { onView: vi.fn(), onRotate: vi.fn(), onExport: vi.fn(), onDelete: vi.fn() };
}

describe('KeyTable', () => {
  it('lists each key with its status and rotations', () => {
    render(<KeyTable keys={[active, pending]} />);
    expect(within(row('orders')).getByText('active')).toBeTruthy();
    expect(within(row('orders')).getByText('3')).toBeTruthy();
    expect(within(row('retired')).getByText('Pending Deletion')).toBeTruthy();
  });

  it('says so when there are no keys', () => {
    render(<KeyTable keys={[]} />);
    expect(screen.getByText('No results.')).toBeTruthy();
  });

  it('offers rotate, export and delete for an active key', () => {
    render(<KeyTable keys={[active]} {...handlers()} />);
    for (const label of ['View Details', 'Rotate Key', 'Export Key', 'Delete Key']) {
      expect(rowItem('orders', label)).not.toBeNull();
    }
  });

  it('offers only delete for a disabled key', () => {
    render(<KeyTable keys={[disabled]} {...handlers()} />);
    expect(rowItem('legacy', 'Rotate Key')).toBeNull();
    expect(rowItem('legacy', 'Export Key')).toBeNull();
    expect(rowItem('legacy', 'Delete Key')).not.toBeNull();
    expect(rowItem('legacy', 'View Details')).not.toBeNull();
  });

  it('offers neither rotate, export nor delete for a key pending deletion', () => {
    render(<KeyTable keys={[pending]} {...handlers()} />);
    expect(rowItem('retired', 'Rotate Key')).toBeNull();
    expect(rowItem('retired', 'Export Key')).toBeNull();
    expect(rowItem('retired', 'Delete Key')).toBeNull();
    expect(rowItem('retired', 'View Details')).not.toBeNull();
  });

  it('calls each action with its key', () => {
    const h = handlers();
    render(<KeyTable keys={[active]} {...h} />);
    fireEvent.click(rowItem('orders', 'View Details')!);
    fireEvent.click(rowItem('orders', 'Rotate Key')!);
    fireEvent.click(rowItem('orders', 'Export Key')!);
    fireEvent.click(rowItem('orders', 'Delete Key')!);
    expect(h.onView).toHaveBeenCalledWith(active);
    expect(h.onRotate).toHaveBeenCalledWith(active);
    expect(h.onExport).toHaveBeenCalledWith(active);
    expect(h.onDelete).toHaveBeenCalledWith(active);
  });

  it('disables each action the server does not offer, with its reason', () => {
    const h = handlers();
    render(
      <KeyTable
        keys={[active]}
        {...h}
        gates={{
          rotate: { enabled: false, reason: 'rotate is off' },
          export: { enabled: true },
          delete: { enabled: false, reason: 'delete is off' },
        }}
      />,
    );
    const rotate = rowItem('orders', 'Rotate Key')!;
    const exp = rowItem('orders', 'Export Key')!;
    const del = rowItem('orders', 'Delete Key')!;
    expect(rotate.disabled).toBe(true);
    expect(rotate.title).toBe('rotate is off');
    expect(del.disabled).toBe(true);
    expect(del.title).toBe('delete is off');
    expect(exp.disabled).toBe(false);
    fireEvent.click(rotate);
    fireEvent.click(del);
    expect(h.onRotate).not.toHaveBeenCalled();
    expect(h.onDelete).not.toHaveBeenCalled();
  });
});
