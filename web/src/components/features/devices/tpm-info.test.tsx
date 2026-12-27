import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { TPMInfo as TPM } from '@/types/device';
import { TPMInfo } from './tpm-info';

afterEach(cleanup);

const tpm: TPM = {
  manufacturer: 'Infineon',
  version: '2.0',
  firmwareVersion: '7.85',
  hasEK: true,
  hasSRK: true,
  hasAKCert: true,
};

/** The state shown beside a key's label. */
function keyState(label: string) {
  return screen.getByText(label).nextElementSibling?.textContent;
}

describe('TPMInfo', () => {
  it('says so when the device has no TPM', () => {
    render(<TPMInfo />);
    expect(screen.getByText('No TPM detected on this device')).toBeTruthy();
    expect(screen.getByText('This device does not have a Trusted Platform Module')).toBeTruthy();
    expect(screen.queryByText('Key Configuration')).toBeNull();
  });

  it('shows the manufacturer, version and firmware', () => {
    render(<TPMInfo tpm={tpm} />);
    expect(screen.getByText('Infineon')).toBeTruthy();
    expect(screen.getByText('2.0')).toBeTruthy();
    expect(screen.getByText('7.85')).toBeTruthy();
    expect(screen.getByText('TPM 2.0 Detected')).toBeTruthy();
  });

  it('shows each key as present or enrolled', () => {
    render(<TPMInfo tpm={tpm} />);
    expect(keyState('Endorsement Key (EK)')).toBe('Present');
    expect(keyState('Attestation Key certificate (AK)')).toBe('Enrolled');
    expect(keyState('Storage Root Key (SRK)')).toBe('Present');
  });

  it('shows each missing key, and why a missing AK certificate matters', () => {
    render(<TPMInfo tpm={{ ...tpm, hasEK: false, hasSRK: false, hasAKCert: false }} />);
    expect(keyState('Endorsement Key (EK)')).toBe('Not found');
    expect(keyState('Storage Root Key (SRK)')).toBe('Not found');
    expect(keyState('Attestation Key certificate (AK)')).toBe('Not enrolled');
    expect(screen.getByText('Not enrolled').closest('[title]')?.getAttribute('title')).toMatch(
      /quotes from this device are denied/,
    );
  });

  it('shows no TPM 2.0 notice for an older TPM', () => {
    render(<TPMInfo tpm={{ ...tpm, version: '1.2' }} />);
    expect(screen.queryByText('TPM 2.0 Detected')).toBeNull();
  });
});
