import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { refused, stubControlPlane, type Answer, type SentRequest } from '@/test/control-plane-fetch';
import type { AuthFactor } from '@/types/auth-factors';

const startRegistration = vi.hoisted(() => vi.fn());
vi.mock('@simplewebauthn/browser', () => ({ startRegistration }));

import { AddFactorWizard } from './add-factor-wizard';

// The step after a rotation and the result of "Generate certificate" are
// left out here: #14 changes both. The mTLS path uses an uploaded PEM.

afterEach(() => {
  cleanup();
  startRegistration.mockReset();
  vi.unstubAllGlobals();
});

const FACTORS = 'POST /api/v1/users/user-1/factors';
const BEGIN = 'POST /api/v1/webauthn/register/begin';
const PEM = '-----BEGIN CERTIFICATE-----\nMIIBszCCAVmgAwIBAgIUQ\n-----END CERTIFICATE-----\n';

// The factor endpoints answer with the bare JSON body, not the SDK envelope.
const raw = (body: unknown): Answer => ({ status: 200, body });

function factor(type: AuthFactor['type'], label: string, metadata: Record<string, string> = {}): AuthFactor {
  return {
    id: 'factor-9',
    user_id: 'user-1',
    type,
    label,
    metadata,
    registered_at: '2026-12-01T00:00:00Z',
    last_used_at: null,
    revoked_at: null,
    created_by: 'self',
  };
}

function renderWizard() {
  const onAdded = vi.fn();
  const onOpenChange = vi.fn();
  render(<AddFactorWizard open onOpenChange={onOpenChange} userId="user-1" onAdded={onAdded} />);
  return { onAdded, onOpenChange };
}

const radio = (name: string) => screen.getByRole('radio', { name }) as HTMLInputElement;
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

async function click(name: string) {
  await act(async () => {
    fireEvent.click(button(name));
  });
}

async function uploadPem() {
  fireEvent.click(radio('mTLS Certificate'));
  await click('Next');
  fireEvent.click(radio('Upload existing cert'));
  const file = new File([PEM], 'laptop.pem', { type: 'application/x-pem-file' });
  fireEvent.change(screen.getByLabelText('Select PEM file'), { target: { files: [file] } });
  await waitFor(() => expect(button('Next').disabled).toBe(false));
}

function added(sent: SentRequest[]) {
  return sent.find((r) => r.method === 'POST' && r.path === '/api/v1/users/user-1/factors');
}

describe('AddFactorWizard', () => {
  it('starts on the type step with Next disabled until a type is chosen', () => {
    stubControlPlane({});
    renderWizard();
    expect(screen.getByRole('progressbar', { name: 'Step 1 of 4' })).toBeTruthy();
    expect(button('Next').disabled).toBe(true);
    fireEvent.click(radio('mTLS Certificate'));
    expect(radio('mTLS Certificate').checked).toBe(true);
    expect(button('Next').disabled).toBe(false);
  });

  it('disables FIDO2 when the browser has no WebAuthn, and PIV always', () => {
    stubControlPlane({});
    renderWizard();
    expect(radio('FIDO2 / Passkey').disabled).toBe(true);
    expect(screen.getByText('WebAuthn not available on this device.')).toBeTruthy();
    expect(radio('PIV Smartcard').disabled).toBe(true);
    expect(radio('mTLS Certificate').disabled).toBe(false);
  });

  it('offers FIDO2 when the browser has WebAuthn', () => {
    vi.stubGlobal('PublicKeyCredential', function PublicKeyCredential() {});
    stubControlPlane({});
    renderWizard();
    expect(radio('FIDO2 / Passkey').disabled).toBe(false);
    expect(screen.queryByText('WebAuthn not available on this device.')).toBeNull();
  });

  it('asks for a label before the factor can be added', async () => {
    stubControlPlane({});
    renderWizard();
    await uploadPem();
    await click('Next');
    expect(screen.getByRole('progressbar', { name: 'Step 3 of 4' })).toBeTruthy();
    expect(button('Add factor').disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Label'), { target: { value: '   ' } });
    expect(button('Add factor').disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Label'), { target: { value: 'Work laptop' } });
    expect(button('Add factor').disabled).toBe(false);
  });

  it('sends the uploaded certificate with its label and reports the new factor', async () => {
    const created = factor('mtls', 'Work laptop', { issuer_cn: 'Corp Issuing CA' });
    const sent = stubControlPlane({ [FACTORS]: raw({ factor: created }) });
    const { onAdded } = renderWizard();
    await uploadPem();
    await click('Next');
    fireEvent.change(screen.getByLabelText('Label'), { target: { value: 'Work laptop' } });
    await click('Add factor');

    await waitFor(() => expect(onAdded).toHaveBeenCalledWith(created));
    expect(added(sent)?.body).toMatchObject({ type: 'mtls', label: 'Work laptop', cert_pem: PEM });
    expect(screen.getByRole('dialog', { name: 'Factor added' })).toBeTruthy();
    expect(screen.getByText('Factor added successfully')).toBeTruthy();
    expect(screen.getByText('Work laptop')).toBeTruthy();
    expect(screen.getByText('Corp Issuing CA')).toBeTruthy();
  });

  it('sends a FIDO2 registration and reports the new factor', async () => {
    vi.stubGlobal('PublicKeyCredential', function PublicKeyCredential() {});
    const created = factor('fido2', 'Desk key', { aaguid: 'cb69481e-8ff7-4039-93ec-0a2729a154a8' });
    const sent = stubControlPlane({
      [BEGIN]: raw({ publicKey: { challenge: 'abc' }, vendor: 'YubiKey 5 NFC' }),
      [FACTORS]: raw({ factor: created }),
    });
    startRegistration.mockResolvedValue({ id: 'cred-1' });
    const { onAdded } = renderWizard();
    fireEvent.click(radio('FIDO2 / Passkey'));
    await click('Next');
    await click('Register security key');
    expect(await screen.findByText('Registered: YubiKey 5 NFC')).toBeTruthy();
    expect(startRegistration).toHaveBeenCalledWith({ optionsJSON: { challenge: 'abc' } });
    await click('Next');
    fireEvent.change(screen.getByLabelText('Label'), { target: { value: 'Desk key' } });
    await click('Add factor');

    await waitFor(() => expect(onAdded).toHaveBeenCalledWith(created));
    expect(added(sent)?.body).toMatchObject({ type: 'fido2', label: 'Desk key', webauthn_response: { id: 'cred-1' } });
    expect(screen.getByText('YubiKey 5 NFC')).toBeTruthy();
  });

  it('shows the server message when the save is refused and stays on the label step', async () => {
    stubControlPlane({ [FACTORS]: refused(409, 'certificate already registered') });
    const { onAdded } = renderWizard();
    await uploadPem();
    await click('Next');
    fireEvent.change(screen.getByLabelText('Label'), { target: { value: 'Work laptop' } });
    await click('Add factor');

    expect(await screen.findByText('certificate already registered')).toBeTruthy();
    expect(onAdded).not.toHaveBeenCalled();
    expect(screen.getByRole('progressbar', { name: 'Step 3 of 4' })).toBeTruthy();
    expect((screen.getByLabelText('Label') as HTMLInputElement).value).toBe('Work laptop');
    expect(button('Add factor').disabled).toBe(false);
  });

  it('goes back to the type step with the choice kept', async () => {
    stubControlPlane({});
    renderWizard();
    fireEvent.click(radio('mTLS Certificate'));
    await click('Next');
    await click('Back');
    expect(screen.getByRole('progressbar', { name: 'Step 1 of 4' })).toBeTruthy();
    expect(radio('mTLS Certificate').checked).toBe(true);
  });
});
