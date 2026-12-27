import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PXEConfirm } from './pxe-confirm';

function show(busy: boolean) {
  const onCancel = vi.fn();
  const onConfirm = vi.fn();
  render(<PXEConfirm message="Quarantine node-7?" busy={busy} onCancel={onCancel} onConfirm={onConfirm} />);
  return { onCancel, onConfirm };
}

const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

afterEach(cleanup);

describe('PXEConfirm', () => {
  it('says what the write will do and confirms it', () => {
    const { onCancel, onConfirm } = show(false);
    expect(screen.getByText('Quarantine node-7?')).toBeTruthy();
    fireEvent.click(button('Confirm'));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('cancels without confirming', () => {
    const { onCancel, onConfirm } = show(false);
    fireEvent.click(button('Cancel'));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('takes no second answer while the write is in flight', () => {
    const { onCancel, onConfirm } = show(true);
    expect(button('Confirm').disabled).toBe(true);
    expect(button('Cancel').disabled).toBe(true);
    fireEvent.click(button('Confirm'));
    fireEvent.click(button('Cancel'));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
  });
});
