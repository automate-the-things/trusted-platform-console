import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TokenDisplay } from './token-display';

const TOKEN = 'tp_live_0123456789abcdefghijklmnop';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function stubClipboard(writeText: (text: string) => Promise<void>) {
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
}

describe('TokenDisplay', () => {
  it('shows the token and its name', () => {
    render(<TokenDisplay open onOpenChange={vi.fn()} token={TOKEN} tokenName="ci-deploy" />);
    expect(screen.getByRole('dialog', { name: 'Token Generated Successfully' })).toBeTruthy();
    expect((screen.getByLabelText('Token Secret') as HTMLInputElement).value).toBe(TOKEN);
    expect(screen.getByDisplayValue('ci-deploy')).toBeTruthy();
    expect(screen.getByText(/Bearer tp_live_0123456789ab\.\.\./)).toBeTruthy();
  });

  it('shows nothing when closed', () => {
    render(<TokenDisplay open={false} onOpenChange={vi.fn()} token={TOKEN} tokenName="ci-deploy" />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('copies the token and says so for two seconds', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn(async () => {});
    stubClipboard(writeText);
    render(<TokenDisplay open onOpenChange={vi.fn()} token={TOKEN} tokenName="ci-deploy" />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy token' }));
    });
    expect(writeText).toHaveBeenCalledWith(TOKEN);
    expect(screen.getByText('Token copied to clipboard!')).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.queryByText('Token copied to clipboard!')).toBeNull();
    expect(screen.getByRole('button', { name: 'Copy token' })).toBeTruthy();
  });

  it('closes when the operator says the token is saved', () => {
    const onOpenChange = vi.fn();
    render(<TokenDisplay open onOpenChange={onOpenChange} token={TOKEN} tokenName="ci-deploy" />);
    fireEvent.click(screen.getByRole('button', { name: "I've Saved the Token" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
