// A serial number is unique only within its issuer: two CAs may each issue a
// certificate with serial 01. Selecting one of them selects only that one.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { Certificate } from '@/types/security';
import { CertTable, certificateRowId } from './cert-table';

function cert(subject: string, issuer: string, serialNumber: string): Certificate {
  return {
    id: serialNumber,
    subject,
    issuer,
    serialNumber,
    type: 'leaf',
    status: 'active',
    notBefore: '2026-01-01T00:00:00Z',
    notAfter: '2027-01-01T00:00:00Z',
    publicKeyAlgorithm: 'RSA',
    signatureAlgorithm: 'SHA256-RSA',
  };
}

describe('CertTable row IDs', () => {
  afterEach(cleanup);

  it('keys a certificate by issuer and serial number', () => {
    expect(certificateRowId(cert('a', 'CA One', '01'))).not.toBe(
      certificateRowId(cert('b', 'CA Two', '01'))
    );
  });

  it('selects only the certificate ticked when another issuer used the same serial', () => {
    render(
      <CertTable
        certificates={[cert('leaf-a.example', 'CA One', '01'), cert('leaf-b.example', 'CA Two', '01')]}
      />
    );

    const boxes = screen.getAllByRole('checkbox', { name: 'Select row' });
    expect(boxes).toHaveLength(2);
    fireEvent.click(boxes[0]);

    const after = screen.getAllByRole('checkbox', { name: 'Select row' });
    expect(after[0].getAttribute('data-state')).toBe('checked');
    expect(after[1].getAttribute('data-state')).toBe('unchecked');
  });
});
