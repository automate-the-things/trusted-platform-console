import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { Certificate } from '@/types/security';
import { CertChain } from './cert-chain';

afterEach(cleanup);

const DAY = 24 * 60 * 60 * 1000;
const inDays = (n: number) => new Date(Date.now() + n * DAY).toISOString();

function cert(id: string, subject: string, type: Certificate['type'], notAfter: string): Certificate {
  return {
    id,
    subject,
    issuer: 'CN=Root',
    serialNumber: `serial-${id}`,
    type,
    status: 'active',
    notBefore: inDays(-400),
    notAfter,
    publicKeyAlgorithm: 'ECDSA-P256',
    signatureAlgorithm: 'SHA256withECDSA',
  };
}

function follows(a: HTMLElement, b: HTMLElement) {
  return Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
}

describe('CertChain', () => {
  it('says so when there is no chain', () => {
    render(<CertChain chain={[]} />);
    expect(screen.getByText('No certificate chain available')).toBeTruthy();
    expect(screen.queryByText('Certificate Chain')).toBeNull();
  });

  it('lists the chain in the order given, root to leaf', () => {
    const chain = [
      cert('r', 'CN=Root', 'root', inDays(3000)),
      cert('i', 'CN=Intermediate', 'intermediate', inDays(1000)),
      cert('l', 'CN=leaf.example', 'leaf', inDays(300)),
    ];
    render(<CertChain chain={chain} />);
    const root = screen.getByText('CN=Root', { selector: 'div' });
    const mid = screen.getByText('CN=Intermediate');
    const leaf = screen.getByText('CN=leaf.example');
    expect(follows(root, mid)).toBe(true);
    expect(follows(mid, leaf)).toBe(true);
    expect(screen.getByText('serial-l')).toBeTruthy();
  });

  it('marks only the current certificate', () => {
    const chain = [
      cert('r', 'CN=Root', 'root', inDays(3000)),
      cert('l', 'CN=leaf.example', 'leaf', inDays(300)),
    ];
    render(<CertChain chain={chain} currentCertId="l" />);
    const current = screen.getAllByText('Current');
    expect(current).toHaveLength(1);
    expect(follows(screen.getByText('CN=Root', { selector: 'div' }), current[0])).toBe(true);
    expect(follows(current[0], screen.getByText('CN=leaf.example'))).toBe(true);
  });

  it('marks no certificate as current without a current id', () => {
    render(<CertChain chain={[cert('r', 'CN=Root', 'root', inDays(3000))]} />);
    expect(screen.queryByText('Current')).toBeNull();
  });

  it('warns of expiry soon only for a certificate that has not expired', () => {
    render(<CertChain chain={[cert('s', 'CN=soon', 'leaf', inDays(10))]} />);
    expect(screen.getByText('Expiring soon')).toBeTruthy();
    cleanup();

    render(<CertChain chain={[cert('e', 'CN=expired', 'leaf', inDays(-10))]} />);
    expect(screen.queryByText('Expiring soon')).toBeNull();
    cleanup();

    render(<CertChain chain={[cert('f', 'CN=far', 'leaf', inDays(200))]} />);
    expect(screen.queryByText('Expiring soon')).toBeNull();
  });
});
