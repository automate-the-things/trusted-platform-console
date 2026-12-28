import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ok, refused, stubControlPlane } from '@/test/control-plane-fetch';
import InvitationsPage from './page';

// The invitations page reads the server's envelope (#2035, Codex round 4 on
// #2341): GET and POST /api/v1/invitations answer { code, success, payload }
// with the invitations (or the created invitation) under payload. The
// protorest marshaller writes JSON names (UseProtoNames=false), so the
// timestamps arrive as expiresAt and createdAt (Codex round 3 on #2509).

// One router for every render: the page's effect depends on it.
const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
}));

function b64url(value: unknown): string {
  return btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function jwtCookie(claims: Record<string, unknown>): string {
  return `${b64url({ alg: 'none' })}.${b64url(claims)}.sig`;
}

const INVITATIONS = '/api/v1/invitations';

// The page renders "Expires: <locale date> <locale time>".
function expiresText(iso: string): string {
  const date = new Date(iso);
  return `Expires: ${date.toLocaleDateString()} ${date.toLocaleTimeString()}`;
}

function routes() {
  return {
    [`GET ${INVITATIONS}`]: ok({
      invitations: [
        {
          id: 'inv-1',
          email: 'a@example.com',
          role: 'member',
          token: 'tok-1',
          expiresAt: '2026-12-01T00:00:00Z',
          createdAt: '2026-11-23T00:00:00Z',
        },
      ],
    }),
    [`POST ${INVITATIONS}`]: ok({
      invitation: {
        id: 'inv-2',
        email: 'b@example.com',
        role: 'admin',
        token: 'tok-2',
        expiresAt: '2026-12-02T00:00:00Z',
        createdAt: '2026-11-23T00:00:00Z',
      },
    }),
    [`DELETE ${INVITATIONS}/inv-1`]: ok({}),
  };
}

beforeEach(() => {
  document.cookie =
    'jwt=' +
    jwtCookie({ sub: 'u-1', email: 'owner@example.com', tenant_id: 't-1', is_tenant_owner: true }) +
    '; path=/';
});

afterEach(() => {
  document.cookie = 'jwt=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('invitations page', () => {
  it('lists the invitations of the payload', async () => {
    stubControlPlane(routes());
    render(<InvitationsPage />);

    expect(await screen.findByText('a@example.com')).toBeTruthy();
    expect(screen.getByText('member')).toBeTruthy();
    expect(screen.queryByText('No pending invitations')).toBeNull();
  });

  it('renders the expiry of a listed invitation from the wire expiresAt', async () => {
    stubControlPlane(routes());
    render(<InvitationsPage />);
    await screen.findByText('a@example.com');

    const expected = expiresText('2026-12-01T00:00:00Z');
    expect(screen.getByText(expected)).toBeTruthy();
    expect(screen.queryByText(/Invalid Date/)).toBeNull();
  });

  it('adds the created invitation of the payload to the list', async () => {
    const sent = stubControlPlane(routes());
    render(<InvitationsPage />);
    await waitFor(() => expect(screen.queryByText('Loading invitations...')).toBeNull());

    fireEvent.change(screen.getByLabelText('Email Address'), { target: { value: 'b@example.com' } });
    fireEvent.change(screen.getByLabelText('Role'), { target: { value: 'admin' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create Invitation' }));
    });

    await waitFor(() =>
      expect(sent.find((r) => r.method === 'POST' && r.path === INVITATIONS)?.body).toEqual({
        email: 'b@example.com',
        role: 'admin',
      }),
    );
    expect(await screen.findByText('b@example.com')).toBeTruthy();
    expect(screen.getByText(expiresText('2026-12-02T00:00:00Z'))).toBeTruthy();
    expect(screen.queryByText(/Invalid Date/)).toBeNull();
  });

  it('revokes a listed invitation after the confirm', async () => {
    const sent = stubControlPlane(routes());
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<InvitationsPage />);
    await screen.findByText('a@example.com');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Revoke' }));
    });

    await waitFor(() =>
      expect(sent.some((r) => r.method === 'DELETE' && r.path === `${INVITATIONS}/inv-1`)).toBe(true),
    );
    await waitFor(() => expect(screen.queryByText('a@example.com')).toBeNull());
  });

  it('copies the invitation link', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    stubControlPlane(routes());
    render(<InvitationsPage />);
    await screen.findByText('a@example.com');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy Link' }));
    });

    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/auth/webauthn?invitation=tok-1`);
  });
});

// A refused call shows the reason the server gave ({ error } in the platform
// envelope, as the SDK reads it), and a failed load stands in place of the
// list until a Retry reads it again.
describe('invitations page when the server refuses', () => {
  it('shows the reason of a refused load in place of the list, and Retry lists the invitations', async () => {
    const answers = routes();
    const listed = answers[`GET ${INVITATIONS}`];
    answers[`GET ${INVITATIONS}`] = refused(503, 'invitation store unavailable');
    const sent = stubControlPlane(answers);
    render(<InvitationsPage />);

    expect(await screen.findByText('invitation store unavailable')).toBeTruthy();
    expect(screen.queryByText('No pending invitations')).toBeNull();

    answers[`GET ${INVITATIONS}`] = listed;
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    });

    expect(await screen.findByText('a@example.com')).toBeTruthy();
    expect(screen.queryByText('invitation store unavailable')).toBeNull();
    expect(sent.filter((r) => r.method === 'GET' && r.path === INVITATIONS)).toHaveLength(2);
  });

  it('shows the fixed text for a refused load without a readable reason', async () => {
    const answers = routes();
    answers[`GET ${INVITATIONS}`] = { status: 502, body: undefined };
    stubControlPlane(answers);
    render(<InvitationsPage />);

    expect(await screen.findByText('Failed to fetch invitations')).toBeTruthy();
    expect(screen.queryByText('No pending invitations')).toBeNull();
  });

  it('shows the reason of a refused revoke and keeps the invitation', async () => {
    const answers = routes();
    answers[`DELETE ${INVITATIONS}/inv-1`] = refused(409, 'invitation already accepted');
    stubControlPlane(answers);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<InvitationsPage />);
    await screen.findByText('a@example.com');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Revoke' }));
    });

    expect(await screen.findByText('invitation already accepted')).toBeTruthy();
    expect(screen.getByText('a@example.com')).toBeTruthy();
  });
});

// The server refuses invitation calls from a non-owner; the page must not
// offer them either (Codex round 3 on #2509, the real-server spec cannot sign
// in a second, non-owner tenant user).
// The token is read after mount: until then the page has no verdict, so an
// owner must not see Access Denied while it loads, nor a member the form.
describe('invitations page before the token is read', () => {
  it('shows neither Access Denied nor the form', () => {
    stubControlPlane(routes());
    render(<InvitationsPage />);

    expect(screen.queryByText('Access Denied')).toBeNull();
    expect(screen.queryByLabelText('Email Address')).toBeNull();
  });
});

describe('invitations page for a non-owner', () => {
  beforeEach(() => {
    document.cookie =
      'jwt=' +
      jwtCookie({ sub: 'u-2', email: 'member@example.com', tenant_id: 't-1', is_tenant_owner: false }) +
      '; path=/';
  });

  it('shows Access Denied and no invitation form', async () => {
    stubControlPlane(routes());
    render(<InvitationsPage />);

    expect(await screen.findByText('Access Denied')).toBeTruthy();
    expect(screen.getByText('Only tenant owners can manage invitations.')).toBeTruthy();
    expect(screen.queryByLabelText('Email Address')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Create Invitation' })).toBeNull();
  });

  it('makes no invitation write', async () => {
    const sent = stubControlPlane(routes());
    render(<InvitationsPage />);
    await screen.findByText('Access Denied');

    expect(sent.some((r) => r.method === 'POST' || r.method === 'DELETE')).toBe(false);
  });

  it('sends a visitor without a token to sign in', async () => {
    document.cookie = 'jwt=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
    const sent = stubControlPlane(routes());
    router.push.mockClear();
    render(<InvitationsPage />);

    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/auth/webauthn'));
    expect(sent).toHaveLength(0);
  });

  it('navigates back to the dashboard from Access Denied', async () => {
    stubControlPlane(routes());
    router.push.mockClear();
    render(<InvitationsPage />);
    await screen.findByText('Access Denied');

    fireEvent.click(screen.getByRole('button', { name: 'Back to Dashboard' }));
    expect(router.push).toHaveBeenCalledWith('/admin/tenant');
  });
});
