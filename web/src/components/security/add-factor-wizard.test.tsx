// The wizard stays mounted on the security page, which opens it with or
// without a factor to rotate: each opening starts at the step that fits.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AddFactorWizard } from './add-factor-wizard';
import { authFactorsApi } from '@/utils/auth-factors-api';

// The browser ceremony is not run in jsdom; each test answers it.
const { startRegistration } = vi.hoisted(() => ({ startRegistration: vi.fn() }));
vi.mock('@simplewebauthn/browser', () => ({ startRegistration }));

const CERT_PEM = '-----BEGIN CERTIFICATE-----\nAA==\n-----END CERTIFICATE-----\n';

function wizard(open: boolean, rotate?: { id: string; type: 'mtls' | 'fido2' }) {
  return (
    <AddFactorWizard
      open={open}
      onOpenChange={vi.fn()}
      userId="u1"
      onAdded={vi.fn()}
      rotateFactorId={rotate?.id}
      rotateFactorType={rotate?.type}
    />
  );
}

function step(): string | null {
  return screen.getByRole('progressbar').getAttribute('aria-valuenow');
}

describe('AddFactorWizard opening step', () => {
  afterEach(() => cleanup());

  it('starts at step 2 when opened to rotate, and at step 1 when opened again with Add', () => {
    const view = render(wizard(false));
    view.rerender(wizard(true, { id: 'f1', type: 'mtls' }));
    expect(step()).toBe('2');

    view.rerender(wizard(false));
    view.rerender(wizard(true));
    expect(step()).toBe('1');
  });
});


// Generate makes a key pair in the browser, sends a signed PKCS#10 request as
// csr_pem, and keeps the private key in memory until the user saves it.
describe('AddFactorWizard mTLS generate', () => {
  let createObjectURL: ReturnType<typeof vi.fn<(blob: Blob) => string>>;
  const saved = { createObjectURL: URL.createObjectURL, revokeObjectURL: URL.revokeObjectURL };

  beforeEach(() => {
    createObjectURL = vi.fn<(blob: Blob) => string>(() => 'blob:key');
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    // jsdom does not navigate; the download link's click is a no-op here.
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    Object.assign(URL, saved);
  });

  function stubIssue(reply: () => Promise<Response>) {
    const sent: { url: string; body: Record<string, unknown> }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        sent.push({ url: String(input), body: JSON.parse(String(init?.body)) });
        return reply();
      }),
    );
    return sent;
  }

  function issued(): Promise<Response> {
    return Promise.resolve(
      new Response(JSON.stringify({ cert_pem: CERT_PEM }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
  }

  // jsdom's Blob has no text(); FileReader reads it.
  function readBlob(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(blob);
    });
  }

  function openGenerate() {
    render(wizard(true));
    fireEvent.click(screen.getByRole('radio', { name: 'mTLS Certificate' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  }

  it('sends csr_pem and offers the private key, and Next waits until the key is saved', async () => {
    const sent = stubIssue(issued);
    openGenerate();
    fireEvent.click(screen.getByRole('button', { name: /Generate certificate/ }));

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].body).toHaveProperty('csr_pem');
    expect(sent[0].body).not.toHaveProperty('public_key_spki_b64');
    expect(sent[0].url).toContain('/api/v1/users/u1/factors/mtls/issue-cert');
    expect(String(sent[0].body.csr_pem)).toMatch(/^-----BEGIN CERTIFICATE REQUEST-----\n/);
    expect(String(sent[0].body.csr_pem)).toMatch(/-----END CERTIFICATE REQUEST-----\n$/);

    const download = await screen.findByRole('button', { name: 'Download private key' });
    expect(screen.getByText(/cannot be fetched again/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Next' }).hasAttribute('disabled')).toBe(true);

    fireEvent.click(download);
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const blob = createObjectURL.mock.calls[0][0];
    expect(await readBlob(blob)).toMatch(new RegExp(`^-----BEGIN ${['PRIVATE', 'KEY'].join(' ')}-----\n`));
    expect(screen.getByRole('button', { name: 'Next' }).hasAttribute('disabled')).toBe(false);
  });

  it('shows a refused request and disables Generate while the request runs', async () => {
    let answer: (r: Response) => void = () => {};
    const sent = stubIssue(() => new Promise<Response>((resolve) => (answer = resolve)));
    openGenerate();
    const generate = screen.getByRole('button', { name: /Generate certificate/ });
    fireEvent.click(generate);

    expect(generate.hasAttribute('disabled')).toBe(true);
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(generate.hasAttribute('disabled')).toBe(true);
    answer(
      new Response(JSON.stringify({ error: 'csr_pem is required' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    expect(await screen.findByText('csr_pem is required')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Generate certificate/ }).hasAttribute('disabled')).toBe(false);
    expect(screen.queryByRole('button', { name: 'Download private key' })).toBeNull();
  });

  it('drops the generated key when the mode changes', async () => {
    stubIssue(issued);
    openGenerate();
    fireEvent.click(screen.getByRole('button', { name: /Generate certificate/ }));
    await screen.findByRole('button', { name: 'Download private key' });

    fireEvent.click(screen.getByRole('radio', { name: 'Upload existing cert' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Generate new cert' }));

    expect(screen.queryByRole('button', { name: 'Download private key' })).toBeNull();
    expect(screen.getByRole('button', { name: /Generate certificate/ })).toBeTruthy();
  });

  // The server stores a certificate factor but declines certificate sign-in,
  // so the wizard does not call the certificate a way to sign in.
  it('does not promise certificate sign-in after a certificate is added', async () => {
    stubIssue(issued);
    const add = vi.spyOn(authFactorsApi, 'add').mockResolvedValue({
      ok: true,
      data: {
        factor: {
          id: 'f9',
          user_id: 'u1',
          type: 'mtls',
          label: 'Laptop',
          metadata: {},
          registered_at: '2026-12-27T00:00:00Z',
          last_used_at: null,
          revoked_at: null,
          created_by: 'self',
        },
      },
    } as Awaited<ReturnType<typeof authFactorsApi.add>>);
    openGenerate();
    expect(screen.queryByText(/new way to sign in/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Generate certificate/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Download private key' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.change(screen.getByLabelText('Label'), { target: { value: 'Laptop' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add factor' }));

    expect(await screen.findByText(/does not accept certificate sign-in/)).toBeTruthy();
    expect(add).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Your new factor is ready to use.')).toBeNull();
  });

  // A success whose JSON carries no factor is not an added factor (#14).
  it('reports a success without a factor as an error and passes nothing on', async () => {
    stubIssue(issued);
    const add = vi
      .spyOn(authFactorsApi, 'add')
      .mockResolvedValue({ ok: true, data: {} } as Awaited<ReturnType<typeof authFactorsApi.add>>);
    const onAdded = vi.fn();
    render(
      <AddFactorWizard open onOpenChange={vi.fn()} userId="u1" onAdded={onAdded} />,
    );
    fireEvent.click(screen.getByRole('radio', { name: 'mTLS Certificate' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: /Generate certificate/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Download private key' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.change(screen.getByLabelText('Label'), { target: { value: 'Laptop' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add factor' }));

    expect(await screen.findByText('The server returned no factor.')).toBeTruthy();
    expect(add).toHaveBeenCalledTimes(1);
    expect(onAdded).not.toHaveBeenCalled();
    expect(step()).toBe('3');
  });

  // A success with an empty body carries no certificate: the wizard says so
  // and does not show the parser's message.
  it('reports an empty success as no certificate', async () => {
    stubIssue(() => Promise.resolve(new Response(null, { status: 201 })));
    openGenerate();
    fireEvent.click(screen.getByRole('button', { name: /Generate certificate/ }));

    expect(await screen.findByText('The platform CA returned no certificate.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Download private key' })).toBeNull();
    expect(screen.getByRole('button', { name: /Generate certificate/ }).hasAttribute('disabled')).toBe(false);
  });
});

// Each way registering a FIDO2 key can fail shows one message in the wizard,
// and the user can try again (#14).
describe('AddFactorWizard FIDO2 registration', () => {
  const OPTIONS = { publicKey: { challenge: 'c' }, vendor: 'Acme Key' };

  beforeEach(() => {
    vi.stubGlobal('PublicKeyCredential', function PublicKeyCredential() {});
    startRegistration.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function stubBegin(...replies: (() => Response)[]) {
    const fetch = vi.fn(async () => (replies.length > 1 ? replies.shift()! : replies[0])());
    vi.stubGlobal('fetch', fetch);
    return fetch;
  }

  function json(body: unknown, status: number): Response {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  }

  function openFIDO2() {
    render(wizard(true));
    fireEvent.click(screen.getByRole('radio', { name: 'FIDO2 / Passkey' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  }

  function register() {
    fireEvent.click(screen.getByRole('button', { name: /Register security key/ }));
  }

  function next(): HTMLElement {
    return screen.getByRole('button', { name: 'Next' });
  }

  it('shows the error of a refused request', async () => {
    stubBegin(() => json({ error: 'user not found' }, 404));
    openFIDO2();
    register();

    expect(await screen.findByText('user not found')).toBeTruthy();
    expect(startRegistration).not.toHaveBeenCalled();
    expect(next().hasAttribute('disabled')).toBe(true);
  });

  it('shows the status of a refused request whose body cannot be read', async () => {
    stubBegin(() => new Response('<html>bad gateway</html>', { status: 502 }));
    openFIDO2();
    register();

    expect(await screen.findByText('Security key registration could not start: HTTP 502')).toBeTruthy();
    expect(startRegistration).not.toHaveBeenCalled();
  });

  it('reports an empty success as no registration options', async () => {
    stubBegin(() => new Response(null, { status: 200 }));
    openFIDO2();
    register();

    expect(await screen.findByText('The server returned no registration options (HTTP 200).')).toBeTruthy();
    expect(startRegistration).not.toHaveBeenCalled();
  });

  it('says that a cancelled prompt was cancelled', async () => {
    stubBegin(() => json(OPTIONS, 200));
    startRegistration.mockRejectedValue(Object.assign(new Error('The operation either timed out or was not allowed.'), { name: 'NotAllowedError' }));
    openFIDO2();
    register();

    expect(await screen.findByText(/The security key prompt was cancelled/)).toBeTruthy();
    expect(screen.queryByText(/Registration failed/)).toBeNull();
  });

  it('registers on a second try after a failure', async () => {
    stubBegin(() => json({ error: 'try later' }, 503), () => json(OPTIONS, 200));
    startRegistration.mockResolvedValue({ id: 'cred' });
    openFIDO2();
    register();
    expect(await screen.findByText('try later')).toBeTruthy();

    register();
    expect(await screen.findByText('Registered: Acme Key')).toBeTruthy();
    expect(startRegistration).toHaveBeenCalledWith({ optionsJSON: OPTIONS.publicKey });
    expect(screen.queryByText('try later')).toBeNull();
    expect(next().hasAttribute('disabled')).toBe(false);
  });
});
