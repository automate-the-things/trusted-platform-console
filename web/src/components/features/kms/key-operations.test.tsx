import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Key } from '@/types/security';

const { off } = vi.hoisted(() => ({ off: new Set<string>() }));

vi.mock('@/hooks/use-capabilities', () => ({
  useCapabilities: () => ({
    loading: false,
    error: undefined,
    capability: (op: string) => (off.has(op) ? { enabled: false, reason: 'not-configured: kms' } : { enabled: true }),
  }),
}));

import { KeyOperations } from './key-operations';

afterEach(() => {
  cleanup();
  off.clear();
});

function key(over: Partial<Key> = {}): Key {
  return {
    id: 'k1',
    name: 'orders',
    algorithm: 'ECDSA-P256',
    type: 'asymmetric',
    status: 'active',
    createdAt: '2026-11-01T00:00:00Z',
    rotationCount: 0,
    ...over,
  };
}

const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

async function click(el: HTMLElement) {
  await act(async () => {
    fireEvent.click(el);
  });
}

function openSignTab() {
  fireEvent.mouseDown(screen.getByRole('tab', { name: /Sign\/Verify/ }));
}

async function sign(data: string) {
  openSignTab();
  fireEvent.change(screen.getByLabelText('Data to Sign'), { target: { value: data } });
  await click(button('Sign'));
}

describe('KeyOperations', () => {
  it('shows a notice and no operations for a key that is not active', () => {
    render(<KeyOperations keyItem={key({ status: 'disabled' })} onEncrypt={vi.fn()} />);
    expect(screen.getByText('Key Inactive')).toBeTruthy();
    expect(screen.getByText('Key operations are only available for active keys')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Encrypt' })).toBeNull();
  });

  it('offers Sign/Verify only for an asymmetric key', () => {
    render(<KeyOperations keyItem={key({ type: 'symmetric', algorithm: 'AES-256' })} onSign={vi.fn()} />);
    const tab = screen.getByRole('tab', { name: /Sign\/Verify/ }) as HTMLButtonElement;
    expect(tab.disabled).toBe(true);
    expect(tab.textContent).toContain('(Asymmetric only)');
    fireEvent.mouseDown(tab);
    expect(screen.queryByLabelText('Data to Sign')).toBeNull();
    cleanup();

    render(<KeyOperations keyItem={key()} onSign={vi.fn()} />);
    expect((screen.getByRole('tab', { name: /Sign\/Verify/ }) as HTMLButtonElement).disabled).toBe(false);
    openSignTab();
    expect(screen.getByLabelText('Data to Sign')).toBeTruthy();
  });

  it('disables Encrypt until there is plaintext and an encrypt handler', () => {
    render(<KeyOperations keyItem={key()} />);
    fireEvent.change(screen.getByLabelText('Plaintext to Encrypt'), { target: { value: 'hello' } });
    expect(button('Encrypt').disabled).toBe(true);
    cleanup();

    render(<KeyOperations keyItem={key()} onEncrypt={vi.fn()} />);
    expect(button('Encrypt').disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Plaintext to Encrypt'), { target: { value: 'hello' } });
    expect(button('Encrypt').disabled).toBe(false);
  });

  it('disables Encrypt with the reason when the server does not offer it', () => {
    off.add('POST /api/v1/kms/encrypt/{name}');
    render(<KeyOperations keyItem={key()} onEncrypt={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Plaintext to Encrypt'), { target: { value: 'hello' } });
    expect(button('Encrypt').disabled).toBe(true);
    expect(button('Encrypt').title).toBe('not-configured: kms');
  });

  it('encrypts the plaintext, shows the ciphertext and decrypts it', async () => {
    const onEncrypt = vi.fn(async () => 'CIPHER-1');
    const onDecrypt = vi.fn(async () => 'hello');
    render(<KeyOperations keyItem={key()} onEncrypt={onEncrypt} onDecrypt={onDecrypt} />);
    expect(screen.queryByLabelText('Ciphertext to Decrypt')).toBeNull();

    fireEvent.change(screen.getByLabelText('Plaintext to Encrypt'), { target: { value: 'hello' } });
    await click(button('Encrypt'));
    expect(onEncrypt).toHaveBeenCalledWith('hello');
    expect(screen.getByText('CIPHER-1')).toBeTruthy();
    expect((screen.getByLabelText('Ciphertext to Decrypt') as HTMLInputElement).value).toBe('CIPHER-1');

    await click(button('Decrypt'));
    expect(onDecrypt).toHaveBeenCalledWith('CIPHER-1');
    expect(screen.getByText('Decrypted Result')).toBeTruthy();
    expect(screen.getByText('hello')).toBeTruthy();
  });

  it('signs the data and shows the signature', async () => {
    const onSign = vi.fn(async () => 'SIG-1');
    render(<KeyOperations keyItem={key()} onSign={onSign} onVerify={vi.fn()} />);
    await sign('payload');
    expect(onSign).toHaveBeenCalledWith('payload');
    expect(screen.getByText('SIG-1')).toBeTruthy();
  });

  it('reports a valid signature', async () => {
    const onVerify = vi.fn(async () => true);
    render(<KeyOperations keyItem={key()} onSign={async () => 'SIG-1'} onVerify={onVerify} />);
    await sign('payload');
    expect(button('Verify Signature').disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Data to Verify'), { target: { value: 'payload' } });
    fireEvent.change(screen.getByPlaceholderText('Enter signature...'), { target: { value: 'SIG-1' } });
    await click(button('Verify Signature'));
    expect(onVerify).toHaveBeenCalledWith('payload', 'SIG-1');
    expect(screen.getByText('Signature Valid')).toBeTruthy();
    expect(screen.queryByText('Signature Invalid')).toBeNull();
  });

  it('reports an invalid signature', async () => {
    render(<KeyOperations keyItem={key()} onSign={async () => 'SIG-1'} onVerify={async () => false} />);
    await sign('payload');
    fireEvent.change(screen.getByLabelText('Data to Verify'), { target: { value: 'tampered' } });
    fireEvent.change(screen.getByPlaceholderText('Enter signature...'), { target: { value: 'SIG-1' } });
    await click(button('Verify Signature'));
    expect(screen.getByText('Signature Invalid')).toBeTruthy();
    expect(screen.queryByText('Signature Valid')).toBeNull();
  });
});
