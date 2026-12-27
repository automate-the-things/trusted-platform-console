import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Certificate } from '@/types/security';
import { CertTable } from './cert-table';

vi.mock('@/components/ui/dropdown-menu', () => import('@/test/plain-dropdown-menu'));

afterEach(cleanup);

const DAY = 24 * 60 * 60 * 1000;
const inDays = (n: number) => new Date(Date.now() + n * DAY).toISOString();

function cert(id: string, subject: string, status: Certificate['status']): Certificate {
  return {
    id,
    subject,
    issuer: 'CN=Intermediate',
    serialNumber: `serial-${id}`,
    type: 'leaf',
    status,
    notBefore: inDays(-10),
    notAfter: status === 'expired' ? inDays(-1) : inDays(300),
    publicKeyAlgorithm: 'ECDSA-P256',
    signatureAlgorithm: 'SHA256withECDSA',
  };
}

const active = cert('a', 'CN=active.example', 'active');
const revoked = cert('r', 'CN=revoked.example', 'revoked');
const expired = cert('e', 'CN=expired.example', 'expired');

function row(subject: string) {
  return screen.getByText(subject).closest('tr') as HTMLElement;
}

function rowItem(subject: string, name: string) {
  return within(row(subject)).queryByRole('menuitem', { name }) as HTMLButtonElement | null;
}

describe('CertTable', () => {
  it('lists each certificate with its serial and status', () => {
    render(<CertTable certificates={[active, revoked]} />);
    expect(within(row('CN=active.example')).getByText('serial-a')).toBeTruthy();
    expect(within(row('CN=active.example')).getByText('active')).toBeTruthy();
    expect(within(row('CN=revoked.example')).getByText('revoked')).toBeTruthy();
  });

  it('says so when there are no certificates', () => {
    render(<CertTable certificates={[]} />);
    expect(screen.getByText('No results.')).toBeTruthy();
  });

  it('offers Renew and Revoke only for an active certificate', () => {
    render(<CertTable certificates={[active, revoked, expired]} onRenew={vi.fn()} onRevoke={vi.fn()} onView={vi.fn()} />);
    expect(rowItem('CN=active.example', 'Renew')).not.toBeNull();
    expect(rowItem('CN=active.example', 'Revoke')).not.toBeNull();
    for (const subject of ['CN=revoked.example', 'CN=expired.example']) {
      expect(rowItem(subject, 'Renew')).toBeNull();
      expect(rowItem(subject, 'Revoke')).toBeNull();
      expect(rowItem(subject, 'View Details')).not.toBeNull();
    }
  });

  it('offers Renew and Revoke only when they are given', () => {
    render(<CertTable certificates={[active]} onView={vi.fn()} />);
    expect(rowItem('CN=active.example', 'Renew')).toBeNull();
    expect(rowItem('CN=active.example', 'Revoke')).toBeNull();
  });

  it('calls each action with its certificate', () => {
    const onView = vi.fn();
    const onDownload = vi.fn();
    const onRenew = vi.fn();
    const onRevoke = vi.fn();
    render(
      <CertTable certificates={[active]} onView={onView} onDownload={onDownload} onRenew={onRenew} onRevoke={onRevoke} />,
    );
    fireEvent.click(rowItem('CN=active.example', 'View Details')!);
    fireEvent.click(rowItem('CN=active.example', 'Download')!);
    fireEvent.click(rowItem('CN=active.example', 'Renew')!);
    fireEvent.click(rowItem('CN=active.example', 'Revoke')!);
    expect(onView).toHaveBeenCalledWith(active);
    expect(onDownload).toHaveBeenCalledWith(active);
    expect(onRenew).toHaveBeenCalledWith(active);
    expect(onRevoke).toHaveBeenCalledWith(active);
  });

  it('disables Renew and Revoke with the reason when the server does not offer them', () => {
    const onRenew = vi.fn();
    const onRevoke = vi.fn();
    render(
      <CertTable
        certificates={[active]}
        onRenew={onRenew}
        onRevoke={onRevoke}
        renewGate={{ enabled: false, reason: 'renew is off' }}
        revokeGate={{ enabled: false, reason: 'revoke is off' }}
      />,
    );
    const renew = rowItem('CN=active.example', 'Renew')!;
    const revoke = rowItem('CN=active.example', 'Revoke')!;
    expect(renew.disabled).toBe(true);
    expect(renew.title).toBe('renew is off');
    expect(revoke.disabled).toBe(true);
    expect(revoke.title).toBe('revoke is off');
    fireEvent.click(renew);
    fireEvent.click(revoke);
    expect(onRenew).not.toHaveBeenCalled();
    expect(onRevoke).not.toHaveBeenCalled();
  });

  it('enables Renew and Revoke when the server offers them', () => {
    render(
      <CertTable
        certificates={[active]}
        onRenew={vi.fn()}
        onRevoke={vi.fn()}
        renewGate={{ enabled: true }}
        revokeGate={{ enabled: true }}
      />,
    );
    expect(rowItem('CN=active.example', 'Renew')!.disabled).toBe(false);
    expect(rowItem('CN=active.example', 'Revoke')!.disabled).toBe(false);
  });
});
