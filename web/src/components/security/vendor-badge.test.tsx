import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { VendorBadge } from './vendor-badge';
import type { AuthFactor } from '@/types/auth-factors';

function factor(type: AuthFactor['type'], metadata: Record<string, string>): AuthFactor {
  return {
    id: 'f1',
    user_id: 'u1',
    type,
    label: 'My factor',
    metadata,
    registered_at: '2026-01-01T00:00:00Z',
    last_used_at: null,
    revoked_at: null,
    created_by: 'self',
  };
}

function badgeText(f: AuthFactor): string | null {
  const { container, unmount } = render(<VendorBadge factor={f} />);
  const text = container.textContent;
  unmount();
  return text;
}

describe('VendorBadge', () => {
  afterEach(cleanup);

  it('names the vendor of a known FIDO2 AAGUID, whatever its case', () => {
    expect(badgeText(factor('fido2', { aaguid: 'CB69481E-8FF7-4039-93EC-0A2729A154A8' }))).toBe(
      'YubiKey 5 NFC',
    );
  });

  it('falls back to the reported vendor, then to a generic name, for an unknown AAGUID', () => {
    expect(
      badgeText(factor('fido2', { aaguid: '00000000-0000-0000-0000-000000000000', vendor: 'Acme' })),
    ).toBe('Acme');
    expect(badgeText(factor('fido2', { aaguid: '00000000-0000-0000-0000-000000000000' }))).toBe(
      'FIDO2 Key',
    );
    expect(badgeText(factor('fido2', {}))).toBe('FIDO2 Key');
  });

  it('infers a known PIV card vendor from the certificate subject', () => {
    expect(badgeText(factor('piv', { cert_subject: 'CN=YubiKey PIV Attestation' }))).toBe(
      'YubiKey PIV',
    );
    expect(badgeText(factor('piv', { cert_subject: 'CN=Nitrokey 3' }))).toBe('Nitrokey PIV');
  });

  it('shows the subject, the card serial or a generic name for an unknown PIV card', () => {
    expect(badgeText(factor('piv', { cert_subject: 'CN=Acme Card' }))).toBe('CN=Acme Card');
    expect(badgeText(factor('piv', { card_serial: '0012345678' }))).toBe('Card 345678');
    expect(badgeText(factor('piv', {}))).toBe('PIV Card');
  });

  it('shows the issuer of an mTLS certificate, or self-issued when there is none', () => {
    render(<VendorBadge factor={factor('mtls', { issuer_cn: 'Corp Issuing CA' })} />);
    expect(screen.getByText('Corp Issuing CA')).toBeTruthy();
    expect(badgeText(factor('mtls', {}))).toBe('Self-issued (mTLS)');
  });
});
