import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { dismissToast, toast, useToast } from './use-toast';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  // The list outlives a component, so each case leaves it empty.
  const { result } = renderHook(() => useToast());
  act(() => result.current.toasts.forEach((t) => dismissToast(t.id)));
  cleanup();
  vi.useRealTimers();
});

const titles = (view: { current: ReturnType<typeof useToast> }) => view.current.toasts.map((t) => t.title);
const pass = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

describe('useToast', () => {
  it('shares one list between components and with the standalone function', () => {
    const { result: a } = renderHook(() => useToast());
    const { result: b } = renderHook(() => useToast());
    act(() => {
      a.current.toast({ title: 'from a', variant: 'success' });
      toast({ title: 'from outside' });
    });
    expect(titles(a)).toEqual(['from a', 'from outside']);
    expect(titles(b)).toEqual(['from a', 'from outside']);

    const { result: late } = renderHook(() => useToast());
    expect(titles(late)).toEqual(['from a', 'from outside']);
  });

  it('dismisses a toast after five seconds, or after its own duration', () => {
    const { result } = renderHook(() => useToast());
    act(() => {
      result.current.toast({ title: 'default' });
      result.current.toast({ title: 'short', duration: 1000 });
    });
    pass(999);
    expect(titles(result)).toEqual(['default', 'short']);
    pass(1);
    expect(titles(result)).toEqual(['default']);
    pass(3999);
    expect(titles(result)).toEqual(['default']);
    pass(1);
    expect(titles(result)).toEqual([]);
  });

  it('keeps a toast with duration 0 until it is dismissed', () => {
    const { result } = renderHook(() => useToast());
    let id = '';
    act(() => {
      id = result.current.toast({ title: 'stays', duration: 0 });
      result.current.toast({ title: 'other', duration: 0 });
    });
    pass(24 * 3600 * 1000);
    expect(titles(result)).toEqual(['stays', 'other']);

    act(() => result.current.dismiss(id));
    expect(titles(result)).toEqual(['other']);
  });
});
