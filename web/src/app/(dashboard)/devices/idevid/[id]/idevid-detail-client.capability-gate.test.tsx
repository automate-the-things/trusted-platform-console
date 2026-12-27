// #2033 slice 3: the IDevID detail page reads GET /api/v1/idevid/info before
// it fetches; Renew follows POST /api/v1/idevid/generate and DELETE
// /api/v1/idevid, Revoke DELETE /api/v1/idevid/certificate and Download
// GET /api/v1/idevid/certificate. Verify Chain requests no route.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const caps = vi.hoisted(() => ({ capability: vi.fn(), loading: false }));
vi.mock('@/hooks/use-capabilities', () => ({
  useCapabilities: () => ({
    loading: caps.loading,
    error: undefined,
    capability: caps.capability,
  }),
}));

const { toast, push, service } = vi.hoisted(() => ({
  toast: vi.fn(),
  push: vi.fn(),
  service: {
    getIDevIDInfo: vi.fn(),
    deleteIDevID: vi.fn(),
    generateIDevID: vi.fn(),
    deleteIDevIDCertificate: vi.fn(),
    getIDevIDCertificate: vi.fn(),
  },
}));

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'idv-1' }),
  usePathname: () => '/devices/idevid/idv-1',
  useRouter: () => ({ push, back: vi.fn() }),
}));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }));
vi.mock('@/hooks', async () => {
  const sdk = await import('trusted-platform-sdk');
  return { useMutation: sdk.useMutation, useIDevID: () => service };
});

import IDevIDDetailPage from './idevid-detail-client';

const infoOp = 'GET /api/v1/idevid/info';
const generateOp = 'POST /api/v1/idevid/generate';
const deleteOp = 'DELETE /api/v1/idevid';
const revokeOp = 'DELETE /api/v1/idevid/certificate';
const downloadOp = 'GET /api/v1/idevid/certificate';
const reason = 'not-configured: idevid';

// The info read answers the node's own IDevID key (GetIDevIDInfoResponse).
const detail = {
  keyInfo: {
    handle: 25165826,
    algorithm: 'RSA_2048',
    publicKeyPem: 'pk',
    createdAt: '2026-01-01T00:00:00Z',
    hasCertificate: true,
    certificateInfo: {
      keyType: 'IDevID',
      tpmHandle: 25165826,
      subjectCn: 'dev-one',
      issuerCn: 'dev-issuer',
      serialNumber: '01',
      fingerprint: 'ff',
      keyAlgorithm: 'RSA',
      signatureAlgorithm: 'SHA256-RSA',
      keySize: 2048,
      issuedAt: '2026-01-01T00:00:00Z',
      expiresAt: '2099-01-01T00:00:00Z',
    },
  },
};

function offOnly(off: string) {
  caps.capability.mockImplementation((op: string) =>
    op === off ? { enabled: false, reason } : { enabled: true },
  );
}

function button(name: string) {
  return screen.getByRole('button', { name }) as HTMLButtonElement;
}

async function renderLoaded() {
  render(<IDevIDDetailPage />);
  await screen.findByRole('heading', { name: 'dev-one' });
}

function expectWithheld(name: string) {
  const b = button(name);
  expect(b.disabled).toBe(true);
  expect(b.getAttribute('title')).toBe(reason);
}

describe('IDevIDDetailPage capability gate', () => {
  beforeEach(() => {
    caps.loading = false;
    caps.capability.mockReset();
    caps.capability.mockImplementation(() => ({ enabled: true }));
    for (const fn of Object.values(service)) fn.mockReset();
    toast.mockReset();
    service.getIDevIDInfo.mockResolvedValue({ data: detail });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('warns until the moment of expiry: a certificate that expires in one hour', async () => {
    const inOneHour = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    service.getIDevIDInfo.mockResolvedValue({
      data: { keyInfo: { ...detail.keyInfo, certificateInfo: { ...detail.keyInfo.certificateInfo, expiresAt: inOneHour } } },
    });
    await renderLoaded();
    expect(screen.getByText('Certificate Expiring Soon')).toBeTruthy();
  });

  it('gives no expiry warning for a certificate far from expiry', async () => {
    await renderLoaded();
    expect(screen.queryByText('Certificate Expiring Soon')).toBeNull();
  });

  it('shows the reason in place of the details and reads nothing when the info op is off', async () => {
    offOnly(infoOp);
    render(<IDevIDDetailPage />);

    expect((await screen.findByTestId('idevid-detail-not-enabled')).textContent).toContain(reason);
    expect(service.getIDevIDInfo).not.toHaveBeenCalled();
    expect(screen.queryByText('Certificate not found')).toBeNull();
  });

  it('reads nothing while the capabilities load', async () => {
    caps.loading = true;
    caps.capability.mockImplementation(() => ({ enabled: false, reason: 'loading' }));
    render(<IDevIDDetailPage />);

    await new Promise((r) => setTimeout(r, 0));
    expect(service.getIDevIDInfo).not.toHaveBeenCalled();
    expect(screen.queryByTestId('idevid-detail-not-enabled')).toBeNull();
  });

  it('withholds Renew while the generate op is off', async () => {
    offOnly(generateOp);
    await renderLoaded();
    expectWithheld('Renew');
    fireEvent.click(button('Renew'));
    expect(service.deleteIDevID).not.toHaveBeenCalled();
  });

  it('withholds Renew while the delete op is off', async () => {
    offOnly(deleteOp);
    await renderLoaded();
    expectWithheld('Renew');
  });

  it('names exactly one op on every gated control, Renew nested under generate', async () => {
    caps.capability.mockImplementation((op: string) =>
      op === generateOp || op === deleteOp ? { enabled: false, reason: `off: ${op}` } : { enabled: true },
    );
    await renderLoaded();
    for (const el of Array.from(document.querySelectorAll('[data-capability-op]'))) {
      expect(el.getAttribute('data-capability-op')).not.toContain(',');
    }
    const renew = button('Renew');
    expect(renew.getAttribute('data-capability-op')).toBe(deleteOp);
    expect(renew.getAttribute('data-capability-enabled')).toBe('false');
    expect(renew.getAttribute('title')).toBe(`off: ${deleteOp}`);
    const outer = renew.parentElement?.closest('[data-capability-op]');
    expect(outer?.getAttribute('data-capability-op')).toBe(generateOp);
    expect(outer?.getAttribute('data-capability-enabled')).toBe('false');
    expect(outer?.getAttribute('aria-disabled')).toBe('true');
    expect(outer?.getAttribute('title')).toBe(`off: ${generateOp}`);
  });

  it('withholds Revoke while the revoke op is off', async () => {
    offOnly(revokeOp);
    await renderLoaded();
    expectWithheld('Revoke');
    fireEvent.click(button('Revoke'));
    expect(window.confirm).not.toHaveBeenCalled();
  });

  it('withholds Download while the certificate read op is off', async () => {
    offOnly(downloadOp);
    await renderLoaded();
    expectWithheld('Download');
    fireEvent.click(button('Download'));
    expect(service.getIDevIDCertificate).not.toHaveBeenCalled();
  });

  it('shows the key details the server answers for a key without a certificate', async () => {
    service.getIDevIDInfo.mockResolvedValue({
      data: {
        keyInfo: { handle: 1, algorithm: 'ECDSA_P256', createdAt: '2026-01-01T00:00:00Z', hasCertificate: false },
      },
    });
    render(<IDevIDDetailPage />);
    expect(await screen.findByRole('heading', { name: 'IDevID' })).toBeTruthy();
    expect(screen.getByText('ECDSA_P256')).toBeTruthy();
    expect(screen.getByText('0x00000001')).toBeTruthy();
    expect(screen.getByText('No certificate is installed for this key.')).toBeTruthy();
    expect(screen.queryByText('Invalid Date')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Revoke' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Download' })).toBeNull();
  });

  it('shows the installed certificate the server answers', async () => {
    await renderLoaded();
    expect(screen.getByText('dev-issuer')).toBeTruthy();
    expect(screen.getByText('01')).toBeTruthy();
    expect(screen.getByText('SHA256-RSA')).toBeTruthy();
    expect(screen.getByText('Active')).toBeTruthy();
    expect(screen.getByText('2048 bits')).toBeTruthy();
  });

  it('claims no status and no date for a certificate without a readable expiry', async () => {
    service.getIDevIDInfo.mockResolvedValue({
      data: {
        keyInfo: {
          ...detail.keyInfo,
          certificateInfo: { ...detail.keyInfo.certificateInfo, expiresAt: '' },
        },
      },
    });
    await renderLoaded();
    expect(screen.queryByText('Invalid Date')).toBeNull();
    expect(screen.queryByText('Active')).toBeNull();
    expect(screen.getByText('Unknown')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Revoke' })).toBeNull();
  });

  it('offers every control when the server does', async () => {
    await renderLoaded();
    expect(service.getIDevIDInfo).toHaveBeenCalled();
    for (const name of ['Renew', 'Revoke', 'Download']) {
      const b = button(name);
      expect(b.disabled).toBe(false);
      expect(b.hasAttribute('title')).toBe(false);
    }
  });

  const done = { success: true, data: { status: { success: true, message: 'ok' } } };

  it('reports a renew the generate step refuses as a failure', async () => {
    service.deleteIDevID.mockResolvedValue(done);
    service.generateIDevID.mockResolvedValue({ success: false, error: { message: 'generate refused' } });
    await renderLoaded();
    fireEvent.click(button('Renew'));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ variant: 'destructive', description: 'generate refused' }),
      ),
    );
    expect(toast).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'Success' }));
  });

  it('reports a renew the delete step refuses as a failure and generates nothing', async () => {
    service.deleteIDevID.mockResolvedValue({ success: false, error: { message: 'delete refused' } });
    await renderLoaded();
    fireEvent.click(button('Renew'));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ variant: 'destructive', description: 'delete refused' }),
      ),
    );
    expect(service.generateIDevID).not.toHaveBeenCalled();
  });

  it('reports a renew as done only when both steps succeed', async () => {
    service.deleteIDevID.mockResolvedValue(done);
    service.generateIDevID.mockResolvedValue(done);
    await renderLoaded();
    fireEvent.click(button('Renew'));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Success', description: 'Certificate renewed successfully' }),
      ),
    );
  });

  it('reports a revoke the server refuses as a failure', async () => {
    service.deleteIDevIDCertificate.mockResolvedValue({
      success: true,
      data: { status: { success: false, message: 'no certificate installed' } },
    });
    await renderLoaded();
    fireEvent.click(button('Revoke'));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ variant: 'destructive', description: 'no certificate installed' }),
      ),
    );
    expect(toast).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'Success' }));
  });

  it('saves no file and shows an error when the download answer says it failed without an error field', async () => {
    const createObjectURL = vi.fn(() => 'blob:x');
    Object.assign(window.URL, { createObjectURL, revokeObjectURL: vi.fn() });
    service.getIDevIDCertificate.mockResolvedValue({
      success: false,
      data: { certificate: { pem: '-----BEGIN CERTIFICATE-----' } },
    });
    await renderLoaded();
    fireEvent.click(button('Download'));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          variant: 'destructive',
          description: 'Failed to download certificate: the server refused the request',
        }),
      ),
    );
    expect(toast).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'Success' }));
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it('reports a revoke as done when the server succeeds', async () => {
    service.deleteIDevIDCertificate.mockResolvedValue(done);
    await renderLoaded();
    fireEvent.click(button('Revoke'));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Success', description: 'Certificate revoked successfully' }),
      ),
    );
  });
});
