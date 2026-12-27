// Ticking a row's select checkbox selects the row and does not open it: the
// click must not reach the row's onRowClick (iam-apps-port "should select
// multiple applications with checkboxes" left the list for the detail page).
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ColumnDef } from '@tanstack/react-table';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DataTable, createSelectColumn } from './data-table';

interface Item {
  name: string;
}

const columns: ColumnDef<Item>[] = [
  createSelectColumn<Item>(),
  { accessorKey: 'name', header: 'Name', cell: ({ row }) => row.original.name },
];

describe('DataTable select column', () => {
  afterEach(cleanup);

  it('selects the row without calling onRowClick', () => {
    const onRowClick = vi.fn();
    render(<DataTable columns={columns} data={[{ name: 'one' }, { name: 'two' }]} onRowClick={onRowClick} />);

    const boxes = screen.getAllByRole('checkbox', { name: 'Select row' });
    fireEvent.click(boxes[0]);

    expect(onRowClick).not.toHaveBeenCalled();
    expect(boxes[0].getAttribute('data-state')).toBe('checked');

    fireEvent.click(screen.getByText('two'));
    expect(onRowClick).toHaveBeenCalledWith({ name: 'two' });
  });

  it('keeps selection on the row ID: a refetch that drops the selected row leaves the survivor unselected', () => {
    const onDelete = vi.fn();
    const props = {
      columns,
      getRowId: (row: Item) => row.name,
      bulkActions: [{ label: 'Delete selected', onClick: onDelete }],
    };
    const { rerender } = render(<DataTable {...props} data={[{ name: 'one' }, { name: 'two' }]} />);

    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Select row' })[0]);
    expect(screen.getByRole('button', { name: 'Delete selected (1)' })).toBeTruthy();

    // 'one' was deleted: the server's list now holds only 'two', at index 0.
    rerender(<DataTable {...props} data={[{ name: 'two' }]} />);

    const [survivor] = screen.getAllByRole('checkbox', { name: 'Select row' });
    expect(survivor.getAttribute('data-state')).toBe('unchecked');
    expect(screen.queryByRole('button', { name: /Delete selected/ })).toBeNull();
  });

  it('with getRowId: a row that returns with the ID of a dropped selected row is not selected', () => {
    const props = {
      columns,
      getRowId: (row: Item) => row.name,
      bulkActions: [{ label: 'Delete selected', onClick: vi.fn() }],
    };
    const { rerender } = render(<DataTable {...props} data={[{ name: 'one' }, { name: 'two' }]} />);

    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Select row' })[0]);
    rerender(<DataTable {...props} data={[{ name: 'two' }]} />);
    // A new 'one' is created under the same name.
    rerender(<DataTable {...props} data={[{ name: 'one' }, { name: 'two' }]} />);

    for (const box of screen.getAllByRole('checkbox', { name: 'Select row' })) {
      expect(box.getAttribute('data-state')).toBe('unchecked');
    }
    expect(screen.queryByRole('button', { name: /Delete selected/ })).toBeNull();
  });

  it('with getRowId: a refetch with new row objects keeps the selection on the same ID', () => {
    const props = {
      columns,
      getRowId: (row: Item) => row.name,
      bulkActions: [{ label: 'Delete selected', onClick: vi.fn() }],
    };
    const { rerender } = render(<DataTable {...props} data={[{ name: 'one' }, { name: 'two' }]} />);

    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Select row' })[1]);
    rerender(<DataTable {...props} data={[{ name: 'zero' }, { name: 'one' }, { name: 'two' }]} />);

    const boxes = screen.getAllByRole('checkbox', { name: 'Select row' });
    expect(boxes[2].getAttribute('data-state')).toBe('checked');
    expect(screen.getByRole('button', { name: 'Delete selected (1)' })).toBeTruthy();
  });

  it('without getRowId: a refetch that drops the selected row clears the selection', () => {
    const props = {
      columns,
      bulkActions: [{ label: 'Delete selected', onClick: vi.fn() }],
    };
    const a = { name: 'a' };
    const b = { name: 'b' };
    const { rerender } = render(<DataTable {...props} data={[a, b]} />);

    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Select row' })[0]);
    expect(screen.getByRole('button', { name: 'Delete selected (1)' })).toBeTruthy();

    // 'a' was deleted: 'b' now sits at index 0, where the selection was.
    rerender(<DataTable {...props} data={[b]} />);

    const [survivor] = screen.getAllByRole('checkbox', { name: 'Select row' });
    expect(survivor.getAttribute('data-state')).toBe('unchecked');
    expect(screen.queryByRole('button', { name: /Delete selected/ })).toBeNull();
  });

  it('without getRowId: a new array holding the same rows keeps the selection', () => {
    const props = {
      columns,
      bulkActions: [{ label: 'Delete selected', onClick: vi.fn() }],
    };
    const a = { name: 'a' };
    const b = { name: 'b' };
    const { rerender } = render(<DataTable {...props} data={[a, b]} />);

    fireEvent.click(screen.getAllByRole('checkbox', { name: 'Select row' })[0]);
    rerender(<DataTable {...props} data={[a, b]} />);

    expect(screen.getByRole('button', { name: 'Delete selected (1)' })).toBeTruthy();
  });
});
