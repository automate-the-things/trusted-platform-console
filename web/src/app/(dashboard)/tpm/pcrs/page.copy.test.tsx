import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ok, stubControlPlane, withControlPlane } from '@/test/control-plane-fetch';
import TPMPCRsPage from './page';

// The PCR page's Copy All reports "Copied to clipboard" only once the
// browser has taken the text, and reports a refused write instead.

function stubPCRs() {
  stubControlPlane({
    'GET /api/v1/capabilities': ok({ capabilities: [], total: 0, enabled: 0 }),
    // GetPCRs carries its bank and indices in a JSON body
    'POST /api/v1/tpm/pcrs': ok({ pcrValues: [{ index: 0, value: 'AAAA', bank: 'SHA256' }] }),
  });
}

function stubClipboard(writeText: (text: string) => Promise<void>) {
  vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
}

async function copyAll() {
  const button = await screen.findByRole('button', { name: 'Copy All' });
  await act(async () => {
    fireEvent.click(button);
  });
}

describe('TPMPCRsPage row copy', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('names the copy button of each PCR with its index and bank', async () => {
    stubControlPlane({
      'GET /api/v1/capabilities': ok({ capabilities: [], total: 0, enabled: 0 }),
      'POST /api/v1/tpm/pcrs': ok({
        pcrValues: [
          { index: 0, value: 'AAAA', bank: 'SHA256' },
          { index: 7, value: 'AQID', bank: 'SHA256' },
        ],
      }),
    });
    const writeText = vi.fn(() => Promise.resolve());
    stubClipboard(writeText);
    render(withControlPlane(<TPMPCRsPage />));

    await screen.findByRole('button', { name: 'Copy PCR 0 SHA256 value' });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy PCR 7 SHA256 value' }));
    });

    expect(writeText).toHaveBeenCalledWith('010203');
  });
});

describe('TPMPCRsPage Copy All', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('reports the copy once the clipboard has taken the text', async () => {
    stubPCRs();
    const writeText = vi.fn(() => Promise.resolve());
    stubClipboard(writeText);
    render(withControlPlane(<TPMPCRsPage />));
    await screen.findByText('BIOS/UEFI code');

    await copyAll();

    expect(writeText).toHaveBeenCalledWith('PCR[0]: AAAA');
    const toast = await screen.findByTestId('toast');
    expect(toast.textContent).toContain('Copied to clipboard');
    expect(toast.getAttribute('data-variant')).toBe('success');
  });

  it('reports a refused clipboard write instead of a copy', async () => {
    stubPCRs();
    stubClipboard(() => Promise.reject(new Error('Write permission denied.')));
    render(withControlPlane(<TPMPCRsPage />));
    await screen.findByText('BIOS/UEFI code');

    await copyAll();

    const toast = await screen.findByTestId('toast');
    expect(toast.textContent).toBe('Copy failed: Write permission denied.');
    expect(toast.getAttribute('data-variant')).toBe('destructive');
  });
});
