import { cleanup, render, screen } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { AuthProvider } from '@/contexts/AuthContext';
import { SidebarProvider } from '@/components/ui/sidebar';
import { AppSidebar } from './app-sidebar';

// The static export serves every page with a trailing slash, so the
// pathname of the PCR page is "/tpm/pcrs/". The sidebar opens the group of
// the current page and marks its link active all the same.

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/tpm/pcrs/',
}));

const originalMatches = Element.prototype.matches;

beforeAll(() => {
  // jsdom spends seconds resolving ':modal'; nothing in the sidebar is modal.
  Element.prototype.matches = function matches(this: Element, selectors: string): boolean {
    if (selectors.includes(':modal')) return false;
    return originalMatches.call(this, selectors);
  };
});

afterAll(() => {
  Element.prototype.matches = originalMatches;
});

afterEach(() => {
  cleanup();
});

describe('AppSidebar on a trailing-slash path', () => {
  it('opens the TPM group and marks the PCR Banks link active', () => {
    render(
      <AuthProvider>
        <SidebarProvider>
          <AppSidebar />
        </SidebarProvider>
      </AuthProvider>,
    );
    // The active link carries the highlight class; the others do not
    const pcrs = screen.getByRole('link', { name: 'PCR Banks' });
    expect(pcrs.classList.contains('bg-neutral-200')).toBe(true);
    const credential = screen.getByRole('link', { name: 'Credential / Random' });
    expect(credential.classList.contains('bg-neutral-200')).toBe(false);
    // Groups of other pages stay closed
    expect(screen.queryByRole('link', { name: 'vTPM Templates' })).toBeNull();
  });
});
