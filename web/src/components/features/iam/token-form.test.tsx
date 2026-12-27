import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

import { TokenForm } from './token-form';

function field(id: string): HTMLInputElement {
  return document.getElementById(id) as HTMLInputElement;
}

function form(open: boolean) {
  return <TokenForm open={open} onOpenChange={vi.fn()} onSubmit={vi.fn()} />;
}

function inOneMonth(): string {
  const d = new Date();
  d.setMonth(d.getMonth() + 1);
  return d.toISOString().split('T')[0];
}

// The Radix checkbox measures itself; jsdom has no ResizeObserver.
class NoResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

describe('TokenForm', () => {
  beforeEach(() => {
    vi.stubGlobal('ResizeObserver', NoResizeObserver);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('opens with an empty name and an expiry one month out', () => {
    render(form(true));
    expect(field('name').value).toBe('');
    expect(field('expiresAt').value).toBe(inOneMonth());
  });

  it('keeps an edit while open, and resets the fields and errors when opened again', async () => {
    const { rerender } = render(form(true));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /generate/i }));
    });
    expect(screen.getByText('Token name is required')).toBeTruthy();
    fireEvent.change(field('name'), { target: { value: 'ci token' } });
    fireEvent.change(field('expiresAt'), { target: { value: '' } });
    rerender(form(true));
    expect(field('name').value).toBe('ci token');
    rerender(form(false));
    rerender(form(true));
    expect(field('name').value).toBe('');
    expect(field('expiresAt').value).toBe(inOneMonth());
    expect(screen.queryByText('Token name is required')).toBeNull();
  });

  function readUsers(): HTMLElement {
    return screen.getAllByRole('checkbox')[0];
  }

  it('selects a scope with one click on its checkbox and clears it with a second', () => {
    render(form(true));
    fireEvent.click(readUsers());
    expect(readUsers().getAttribute('aria-checked')).toBe('true');
    expect(screen.getByText('Selected Scopes')).toBeTruthy();
    fireEvent.click(readUsers());
    expect(readUsers().getAttribute('aria-checked')).toBe('false');
    expect(screen.queryByText('Selected Scopes')).toBeNull();
  });

  it('selects a scope with one click on its row and clears it with a second', () => {
    render(form(true));
    fireEvent.click(screen.getByText('Read Users'));
    expect(readUsers().getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByText('Read Users'));
    expect(readUsers().getAttribute('aria-checked')).toBe('false');
  });
});
