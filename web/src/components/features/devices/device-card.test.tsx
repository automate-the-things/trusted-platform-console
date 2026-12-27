import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { Device } from '@/types/device';
import { DeviceCard } from './device-card';

afterEach(cleanup);

const base: Device = {
  id: 'd1',
  name: 'edge-01',
  type: 'physical',
  status: 'online',
  registeredAt: '2026-11-01T10:00:00Z',
};

const fmt = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

describe('DeviceCard', () => {
  it('shows the name, serial, status, type and registration date', () => {
    render(<DeviceCard device={{ ...base, serial: 'SN-42' }} />);
    expect(screen.getByText('edge-01')).toBeTruthy();
    expect(screen.getByText('Serial: SN-42')).toBeTruthy();
    expect(screen.getByText('online')).toBeTruthy();
    expect(screen.getByText('Physical')).toBeTruthy();
    expect(screen.getByText(fmt(base.registeredAt))).toBeTruthy();
  });

  it('says so when the device has no serial, and names a virtual device', () => {
    render(<DeviceCard device={{ ...base, type: 'virtual', status: 'offline' }} />);
    expect(screen.getByText('No serial number')).toBeTruthy();
    expect(screen.getByText('Virtual')).toBeTruthy();
    expect(screen.getByText('offline')).toBeTruthy();
  });

  it('shows the TPM, last seen and last heartbeat only when known', () => {
    render(<DeviceCard device={base} />);
    expect(screen.queryByText('TPM Available')).toBeNull();
    expect(screen.queryByText('Last Seen')).toBeNull();
    expect(screen.queryByText('Last heartbeat from')).toBeNull();
    cleanup();

    render(
      <DeviceCard
        device={{
          ...base,
          lastSeen: '2026-12-01T08:30:00Z',
          lastHeartbeatAddr: '192.0.2.7:443',
          tpm: { manufacturer: 'Infineon', version: '2.0', firmwareVersion: '7.85', hasEK: true, hasSRK: true, hasAKCert: true },
        }}
      />,
    );
    expect(screen.getByText('TPM Available')).toBeTruthy();
    expect(screen.getByText('Infineon')).toBeTruthy();
    expect(screen.getByText('Version 2.0 | Firmware 7.85')).toBeTruthy();
    expect(screen.getByText(fmt('2026-12-01T08:30:00Z'))).toBeTruthy();
    expect(screen.getByTestId('last-heartbeat-addr').textContent).toBe('192.0.2.7:443');
  });
});
