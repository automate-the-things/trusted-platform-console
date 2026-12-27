import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CSRViewer } from './csr-viewer';

const CSR = '-----BEGIN CERTIFICATE REQUEST-----\nMIIB\n-----END CERTIFICATE REQUEST-----';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function stubClipboard(writeText: (text: string) => Promise<void>) {
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
}

describe('CSRViewer', () => {
  it('shows the CSR, its subject and its key algorithm', () => {
    render(<CSRViewer csr={CSR} subject="CN=device-1" publicKeyAlgorithm="ECDSA-P256" />);
    expect(screen.getByText(/BEGIN CERTIFICATE REQUEST/)).toBeTruthy();
    expect(screen.getByText('CN=device-1')).toBeTruthy();
    expect(screen.getByText('ECDSA-P256')).toBeTruthy();
  });

  it('shows no details when none are given', () => {
    render(<CSRViewer csr={CSR} />);
    expect(screen.queryByText('Subject')).toBeNull();
    expect(screen.queryByText('Public Key Algorithm')).toBeNull();
  });

  it('copies the CSR and says so for two seconds', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn(async () => {});
    stubClipboard(writeText);
    render(<CSRViewer csr={CSR} />);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    });
    expect(writeText).toHaveBeenCalledWith(CSR);
    const copied = screen.getByRole('button', { name: 'Copied' }) as HTMLButtonElement;
    expect(copied.disabled).toBe(true);

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByRole('button', { name: 'Copy' })).toBeTruthy();
  });

  it('keeps Copy when the clipboard refuses', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    stubClipboard(async () => {
      throw new Error('denied');
    });
    render(<CSRViewer csr={CSR} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    });
    expect(screen.getByRole('button', { name: 'Copy' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Copied' })).toBeNull();
  });
});
