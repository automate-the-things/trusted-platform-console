import { test, expect, CDPSession, Page, Request } from '@playwright/test';
import { generateKeyPairSync } from 'node:crypto';
import { createMockJWT } from './fixtures/auth-setup';

/**
 * WebAuthn E2E tests for the registration and sign-in page.
 *
 * The ceremonies run in Chromium against a CDP virtual authenticator; the
 * server's begin/finish answers are mocked in the shape the page reads
 * (`publicKey` + `session_id`, then `payload`). Each test asserts what the
 * page sent and what it did with the answer.
 */

const BEGIN_REGISTRATION = '**/api/v1/webauthn/registration/begin';
const FINISH_REGISTRATION = '**/api/v1/webauthn/registration/finish';
const BEGIN_LOGIN = '**/api/v1/webauthn/login/begin';
const FINISH_LOGIN = '**/api/v1/webauthn/login/finish';

function b64url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

function clientData(body: { response: { clientDataJSON: string } }) {
  return JSON.parse(Buffer.from(body.response.clientDataJSON, 'base64url').toString('utf8'));
}

/** Fulfils `pattern` with `json` and records each request it answers. */
async function answer(page: Page, pattern: string, json: unknown): Promise<Request[]> {
  const seen: Request[] = [];
  await page.route(pattern, async (route) => {
    seen.push(route.request());
    await route.fulfill({ status: 200, contentType: 'application/json', json });
  });
  return seen;
}

async function jwtCookie(page: Page): Promise<string | undefined> {
  const cookies = await page.context().cookies();
  return cookies.find((c) => c.name === 'jwt')?.value;
}

// The Register and Log In locators match exactly: the switches between the
// cards are buttons whose names hold the same words, and the page shows the
// Login card until it has read ?status from the URL.
test.describe('WebAuthn registration and sign-in page', () => {
  let cdpSession: CDPSession;
  let authenticatorId: string;

  test.beforeEach(async ({ page, context, browserName }) => {
    // The virtual authenticator is a Chromium DevTools feature.
    test.skip(browserName !== 'chromium', 'CDP virtual authenticator is Chromium only');

    cdpSession = await context.newCDPSession(page);
    await cdpSession.send('WebAuthn.enable');
    const result = await cdpSession.send('WebAuthn.addVirtualAuthenticator', {
      options: {
        protocol: 'ctap2',
        transport: 'internal',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
      },
    });
    authenticatorId = result.authenticatorId;
  });

  test.afterEach(async () => {
    if (cdpSession && authenticatorId) {
      await cdpSession.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId });
      await cdpSession.send('WebAuthn.disable');
    }
  });

  test('registers a passkey, sends it with the ceremony ids and stores the token', async ({ page }) => {
    const email = 'new-user@example.com';
    const userId = b64url('user-handle-registration');
    const challenge = b64url('registration-challenge-0123456789');
    const registrationJwt = createMockJWT({ sub: 'user-registered', email });

    const begins = await answer(page, BEGIN_REGISTRATION, {
      publicKey: {
        challenge,
        rp: { name: 'Trusted Platform', id: 'localhost' },
        user: { id: userId, name: email, displayName: email },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
        attestation: 'none',
        timeout: 60000,
      },
      session_id: 'registration-session',
    });
    const finishes = await answer(page, FINISH_REGISTRATION, {
      success: true,
      payload: { token: registrationJwt },
    });

    await page.goto('/auth/webauthn?status=not_registered');
    await expect(page.getByRole('heading', { name: 'Create Account' })).toBeVisible();
    await page.getByPlaceholder('Enter your email').fill(email);
    await page.getByRole('button', { name: 'Register', exact: true }).click();

    await page.waitForURL(/\/dashboard\/?$/);
    expect(await jwtCookie(page)).toBe(registrationJwt);

    expect(begins).toHaveLength(1);
    expect(begins[0].postDataJSON()).toEqual({ email });

    expect(finishes).toHaveLength(1);
    const headers = await finishes[0].allHeaders();
    expect(headers['x-user-id']).toBe(userId);
    expect(headers['x-session-id']).toBe('registration-session');
    const body = finishes[0].postDataJSON();
    expect(clientData(body)).toMatchObject({ type: 'webauthn.create', challenge });
    expect(body.response.attestationObject).toBeTruthy();

    // The authenticator holds the new passkey under the id the server named.
    const { credentials } = await cdpSession.send('WebAuthn.getCredentials', { authenticatorId });
    expect(credentials).toHaveLength(1);
    expect(b64url(Buffer.from(credentials[0].userHandle ?? '', 'base64'))).toBe(userId);
    expect(b64url(Buffer.from(credentials[0].credentialId, 'base64'))).toBe(body.id);
  });

  test('signs in with a stored passkey and stores the session bearer', async ({ page }) => {
    const credentialId = Buffer.from('existing-passkey-credential-id');
    const userHandle = Buffer.from('user-handle-login');
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    await cdpSession.send('WebAuthn.addCredential', {
      authenticatorId,
      credential: {
        credentialId: credentialId.toString('base64'),
        isResidentCredential: true,
        rpId: 'localhost',
        userHandle: userHandle.toString('base64'),
        privateKey: privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
        signCount: 0,
      },
    });

    const challenge = b64url('login-challenge-0123456789abcdef');
    const loginBearer = createMockJWT({ sub: 'user-signed-in', email: 'returning@example.com' });
    const begins = await answer(page, BEGIN_LOGIN, {
      publicKey: { challenge, rpId: 'localhost', userVerification: 'required', timeout: 60000 },
      session_id: 'login-session',
    });
    const finishes = await answer(page, FINISH_LOGIN, {
      success: true,
      payload: { bearer: loginBearer },
    });

    await page.goto('/auth/webauthn?status=registered');
    await expect(page.getByRole('heading', { name: 'Login' })).toBeVisible();
    await page.getByRole('button', { name: 'Log In', exact: true }).click();

    await page.waitForURL(/\/dashboard\/?$/);
    expect(await jwtCookie(page)).toBe(loginBearer);

    expect(begins).toHaveLength(1);
    expect(finishes).toHaveLength(1);
    expect((await finishes[0].allHeaders())['x-session-id']).toBe('login-session');
    const body = finishes[0].postDataJSON();
    expect(body.id).toBe(b64url(credentialId));
    expect(body.response.userHandle).toBe(b64url(userHandle));
    expect(clientData(body)).toMatchObject({ type: 'webauthn.get', challenge });
  });

  test('asks for an email address before starting registration', async ({ page }) => {
    const begins = await answer(page, BEGIN_REGISTRATION, {});

    await page.goto('/auth/webauthn?status=not_registered');
    await page.getByRole('button', { name: 'Register', exact: true }).click();

    await expect(page.getByText('Please enter your email address.')).toBeVisible();
    expect(begins).toHaveLength(0);
  });

  test('reports a refused connection and keeps the registration form', async ({ page }) => {
    await page.route(BEGIN_REGISTRATION, (route) => route.abort('connectionrefused'));

    await page.goto('/auth/webauthn?status=not_registered');
    await page.getByPlaceholder('Enter your email').fill('offline@example.com');
    await page.getByRole('button', { name: 'Register', exact: true }).click();

    await expect(
      page.getByText('Unable to connect to the server. Please check your connection and try again.'),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Create Account' })).toBeVisible();
    await expect(page.getByPlaceholder('Enter your email')).toHaveValue('offline@example.com');
    expect(new URL(page.url()).pathname).toMatch(/^\/auth\/webauthn\/?$/);
  });
});
