import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { CertificateDetail } from '@/types/security';
import { CertDetail } from './cert-detail';

afterEach(cleanup);

const DAY = 24 * 60 * 60 * 1000;
const inDays = (n: number) => new Date(Date.now() + n * DAY).toISOString();

function detail(over: Partial<CertificateDetail> = {}): CertificateDetail {
  return {
    id: 'c1',
    subject: 'CN=leaf.example',
    issuer: 'CN=Intermediate',
    serialNumber: '0a:1b:2c',
    type: 'leaf',
    status: 'active',
    notBefore: inDays(-10),
    notAfter: inDays(300),
    publicKeyAlgorithm: 'ECDSA-P256',
    signatureAlgorithm: 'SHA256withECDSA',
    publicKey: 'PUBLIC-KEY-BYTES',
    extensions: [],
    chain: [],
    pemEncoded: '-----BEGIN CERTIFICATE-----',
    derEncoded: 'DER',
    ...over,
  };
}

const revoke = () => screen.queryByRole('button', { name: 'Revoke' }) as HTMLButtonElement | null;

describe('CertDetail', () => {
  it('shows the certificate and its key information', () => {
    render(<CertDetail certificate={detail()} />);
    expect(screen.getByRole('heading', { name: 'CN=leaf.example' })).toBeTruthy();
    expect(screen.getByText('CN=Intermediate')).toBeTruthy();
    expect(screen.getByText('0a:1b:2c')).toBeTruthy();
    expect(screen.getByText('SHA256withECDSA')).toBeTruthy();
    expect(screen.getByText('PUBLIC-KEY-BYTES')).toBeTruthy();
    expect(screen.getByText('-----BEGIN CERTIFICATE-----')).toBeTruthy();
    expect(screen.queryByText(/\(Expired\)/)).toBeNull();
  });

  it('offers Revoke for an active certificate and calls it', () => {
    const onRevoke = vi.fn();
    render(<CertDetail certificate={detail()} onRevoke={onRevoke} />);
    fireEvent.click(revoke()!);
    expect(onRevoke).toHaveBeenCalledTimes(1);
  });

  it('offers no Revoke for a revoked certificate', () => {
    render(<CertDetail certificate={detail({ status: 'revoked' })} onRevoke={vi.fn()} />);
    expect(revoke()).toBeNull();
  });

  it('offers no Revoke for an expired certificate and says it has expired', () => {
    render(<CertDetail certificate={detail({ notAfter: inDays(-1) })} onRevoke={vi.fn()} />);
    expect(revoke()).toBeNull();
    expect(screen.getByText(/\(Expired\)/)).toBeTruthy();
  });

  it('disables Revoke with the reason when the server does not offer it', () => {
    const onRevoke = vi.fn();
    render(
      <CertDetail
        certificate={detail()}
        onRevoke={onRevoke}
        revokeGate={{ enabled: false, reason: 'not-configured: ca' }}
      />,
    );
    const button = revoke()!;
    expect(button.disabled).toBe(true);
    expect(button.title).toBe('not-configured: ca');
    fireEvent.click(button);
    expect(onRevoke).not.toHaveBeenCalled();
  });

  it('enables Revoke when the server offers it', () => {
    render(<CertDetail certificate={detail()} onRevoke={vi.fn()} revokeGate={{ enabled: true }} />);
    expect(revoke()!.disabled).toBe(false);
    expect(revoke()!.title).toBe('');
  });

  it('offers each download only when it is given', () => {
    const pem = vi.fn();
    const der = vi.fn();
    render(<CertDetail certificate={detail()} onDownloadPEM={pem} onDownloadDER={der} />);
    fireEvent.click(screen.getByRole('button', { name: 'PEM' }));
    fireEvent.click(screen.getByRole('button', { name: 'DER' }));
    expect(pem).toHaveBeenCalledTimes(1);
    expect(der).toHaveBeenCalledTimes(1);
    cleanup();

    render(<CertDetail certificate={detail()} />);
    expect(screen.queryByRole('button', { name: 'PEM' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'DER' })).toBeNull();
  });

  it('lists the extensions and marks the critical ones', () => {
    render(
      <CertDetail
        certificate={detail({
          extensions: [
            { oid: '2.5.29.19', name: 'Basic Constraints', critical: true, value: 'CA:FALSE' },
            { oid: '2.5.29.17', name: 'Subject Alternative Name', critical: false, value: 'DNS:leaf.example' },
          ],
        })}
      />,
    );
    expect(screen.getByText('Extensions')).toBeTruthy();
    expect(screen.getByText('Basic Constraints')).toBeTruthy();
    expect(screen.getByText('2.5.29.17')).toBeTruthy();
    expect(screen.getByText('DNS:leaf.example')).toBeTruthy();
    expect(screen.getAllByText('Critical')).toHaveLength(1);
  });

  it('shows no extensions section when there are none', () => {
    render(<CertDetail certificate={detail()} />);
    expect(screen.queryByText('Extensions')).toBeNull();
  });
});
