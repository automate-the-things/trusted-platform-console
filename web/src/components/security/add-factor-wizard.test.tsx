// The wizard stays mounted on the security page, which opens it with or
// without a factor to rotate: each opening starts at the step that fits.
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AddFactorWizard } from './add-factor-wizard';

function wizard(open: boolean, rotate?: { id: string; type: 'mtls' | 'fido2' }) {
  return (
    <AddFactorWizard
      open={open}
      onOpenChange={vi.fn()}
      userId="u1"
      onAdded={vi.fn()}
      rotateFactorId={rotate?.id}
      rotateFactorType={rotate?.type}
    />
  );
}

function step(): string | null {
  return screen.getByRole('progressbar').getAttribute('aria-valuenow');
}

describe('AddFactorWizard opening step', () => {
  afterEach(() => cleanup());

  it('starts at step 2 when opened to rotate, and at step 1 when opened again with Add', () => {
    const view = render(wizard(false));
    view.rerender(wizard(true, { id: 'f1', type: 'mtls' }));
    expect(step()).toBe('2');

    view.rerender(wizard(false));
    view.rerender(wizard(true));
    expect(step()).toBe('1');
  });
});
