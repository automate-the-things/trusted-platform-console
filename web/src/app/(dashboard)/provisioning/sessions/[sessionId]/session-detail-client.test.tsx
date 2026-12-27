import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ok, refused, stubControlPlane, withControlPlane, type Answer } from '@/test/control-plane-fetch';
import SessionDetailClient from './session-detail-client';

// #2046: the session page reads the session through GET
// /provisioning/sessions/{id} and fulfils it through POST
// /provisioning/sessions/{id}/fulfill with the profile it created. A refused
// fulfilment, or a created profile without an id, reaches the operator as a
// destructive toast, not as a provisioned device.

vi.mock('next/navigation', () => ({
  useParams: () => ({ sessionId: 'sess-1' }),
  usePathname: () => '/provisioning/sessions/sess-1',
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
}));

const SESSION_PATH = 'GET /api/v1/provisioning/sessions/sess-1';
const PROFILES_PATH = 'POST /api/v1/device/profiles';
const FULFIL_PATH = 'POST /api/v1/provisioning/sessions/sess-1/fulfill';
const SUBMIT = 'Create Profile and Provision Device';
const READ_OP = 'GET /api/v1/provisioning/sessions/{sessionID}';
const FULFIL_OP = 'POST /api/v1/provisioning/sessions/{sessionID}/fulfill';
const NOT_CONFIGURED = 'not-configured: provisioning';
const TEMPLATES_OP = 'GET /api/v1/device/templates';

// The capabilities answer over the two ops this page uses; an op in `off` is
// offered disabled, with the reason a server gives for an unconfigured service.
function caps(off: string[] = []): Answer {
  const capabilities = [READ_OP, FULFIL_OP, TEMPLATES_OP].map((op) =>
    off.includes(op) ? { op, kind: 'route', enabled: false, reason: NOT_CONFIGURED } : { op, kind: 'route', enabled: true }
  );
  return ok({ capabilities, total: capabilities.length, enabled: capabilities.filter((c) => c.enabled).length });
}

function storedSession(fulfilled: boolean): Answer {
  return ok({
    id: 'sess-1',
    ek_serial: 'EK-0007',
    mac_address: 'aa:bb:cc:dd:ee:07',
    fulfilled,
    created_at: '2026-11-20T00:00:00Z',
    expires_at: '2999-01-01T00:00:00Z',
  });
}

function baseRoutes(): Record<string, Answer> {
  return {
    [SESSION_PATH]: storedSession(false),
    'GET /api/v1/device/templates': ok([]),
    'GET /api/v1/capabilities': caps(),
  };
}

async function renderPage() {
  render(withControlPlane(<SessionDetailClient />));
  await screen.findByRole('heading', { level: 1, name: 'Provisioning Session' });
}

async function submitCustomProfile() {
  fireEvent.mouseDown(screen.getByRole('tab', { name: 'Custom Profile' }), { button: 0 });
  fireEvent.change(await screen.findByLabelText('Profile Name'), { target: { value: 'rack-07' } });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: SUBMIT }));
  });
}

// The toast store outlives a test, so a test compares the count of success
// toasts before and after its submit rather than expecting none at all.
function provisionedToasts() {
  return screen.queryAllByTestId('toast').filter((t) => (t.textContent ?? '').startsWith('Device provisioned'))
    .length;
}

describe('SessionDetailClient', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('reads the session through GET /provisioning/sessions/{id} and shows what the device reported', async () => {
    const sent = stubControlPlane(baseRoutes());
    await renderPage();

    expect(screen.getAllByText('EK-0007').length).toBeGreaterThan(0);
    expect(screen.getAllByText('aa:bb:cc:dd:ee:07').length).toBeGreaterThan(0);
    expect(sent).toContainEqual({ method: 'GET', path: '/api/v1/provisioning/sessions/sess-1', body: undefined });
  });

  it('creates the custom profile, then fulfils the session with its id', async () => {
    const routes: Record<string, Answer> = {
      ...baseRoutes(),
      [PROFILES_PATH]: ok({ status: 'active', profile: { id: '42', name: 'rack-07' } }),
      [FULFIL_PATH]: ok({ status: 'fulfilled' }),
    };
    const sent = stubControlPlane(routes);
    await renderPage();

    // The control plane records the fulfilment; the re-read returns it.
    routes[SESSION_PATH] = storedSession(true);
    await submitCustomProfile();

    await waitFor(() =>
      expect(sent).toContainEqual({
        method: 'POST',
        path: '/api/v1/device/profiles',
        body: expect.objectContaining({ name: 'rack-07', ek_serial: 'EK-0007' }),
      })
    );
    await waitFor(() =>
      expect(sent).toContainEqual({
        method: 'POST',
        path: '/api/v1/provisioning/sessions/sess-1/fulfill',
        body: { session_id: 'sess-1', profile_id: '42' },
      })
    );
    expect(await screen.findByRole('heading', { name: 'Device Provisioned' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'View Profile' })).toBeDefined();
  });

  it('shows a refused fulfilment as a destructive toast, not as a provisioned device', async () => {
    stubControlPlane({
      ...baseRoutes(),
      [PROFILES_PATH]: ok({ status: 'active', profile: { id: '42', name: 'rack-07' } }),
      [FULFIL_PATH]: refused(400, 'configdelivery: session already fulfilled: sess-1'),
    });
    await renderPage();
    const provisionedBefore = provisionedToasts();

    await submitCustomProfile();

    const toast = await screen.findByText(
      'Error creating profile: Profile 42 was created, but the session was not fulfilled: configdelivery: session already fulfilled: sess-1'
    );
    expect(toast.getAttribute('data-variant')).toBe('destructive');
    expect(screen.queryByRole('heading', { name: 'Device Provisioned' })).toBeNull();
    expect(provisionedToasts()).toBe(provisionedBefore);
    expect(screen.getByRole('button', { name: SUBMIT })).toBeDefined();
  });

  it('fulfils nothing and says so when the created profile has no id', async () => {
    const sent = stubControlPlane({
      ...baseRoutes(),
      [PROFILES_PATH]: ok({ status: 'active' }),
    });
    await renderPage();
    const provisionedBefore = provisionedToasts();

    await submitCustomProfile();

    const toast = await screen.findByText(
      'Error creating profile: The server returned no profile id, so the session was not fulfilled.'
    );
    expect(toast.getAttribute('data-variant')).toBe('destructive');
    expect(sent.some((r) => r.path.endsWith('/fulfill'))).toBe(false);
    expect(screen.queryByRole('heading', { name: 'Device Provisioned' })).toBeNull();
    expect(provisionedToasts()).toBe(provisionedBefore);
  });

  it('withholds both provision buttons when the server does not offer the fulfil', async () => {
    const sent = stubControlPlane({ ...baseRoutes(), 'GET /api/v1/capabilities': caps([FULFIL_OP]) });
    await renderPage();

    await waitFor(() => {
      const button = screen.getByRole('button', { name: SUBMIT });
      expect(button.getAttribute('data-capability-op')).toBe(FULFIL_OP);
      expect(button.getAttribute('data-capability-enabled')).toBe('false');
      expect(button.getAttribute('title')).toBe(NOT_CONFIGURED);
    });

    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Custom Profile' }), { button: 0 });
    fireEvent.change(await screen.findByLabelText('Profile Name'), { target: { value: 'rack-07' } });
    const custom = screen.getByRole('button', { name: SUBMIT });
    expect(custom.getAttribute('data-capability-op')).toBe(FULFIL_OP);
    expect((custom as HTMLButtonElement).disabled).toBe(true);
    expect(custom.getAttribute('title')).toBe(NOT_CONFIGURED);
    await act(async () => {
      fireEvent.click(custom);
    });

    expect(sent.some((r) => r.path.endsWith('/fulfill'))).toBe(false);
    expect(sent.some((r) => r.path === '/api/v1/device/profiles')).toBe(false);
  });

  it('sends no session read and says so when the server does not offer it', async () => {
    const sent = stubControlPlane({ ...baseRoutes(), 'GET /api/v1/capabilities': caps([READ_OP]) });
    render(withControlPlane(<SessionDetailClient />));

    const notice = await screen.findByTestId('session-not-enabled');
    expect(notice.textContent).toContain(NOT_CONFIGURED);
    expect(sent.some((r) => r.path === '/api/v1/provisioning/sessions/sess-1')).toBe(false);
  });
});

// #14: the session page tells a failed read from an empty or missing answer,
// follows a changed session, and never creates a second profile on a retry.
describe('SessionDetailClient reads and retries', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const count = (sent: { method: string; path: string }[], method: string, path: string) =>
    sent.filter((r) => r.method === method && r.path === path).length;

  it('says "Session Not Found" for a missing session', async () => {
    stubControlPlane({ ...baseRoutes(), [SESSION_PATH]: refused(404, 'session sess-1 not found') });
    render(withControlPlane(<SessionDetailClient />));

    expect(await screen.findByText('Session Not Found')).toBeDefined();
    expect(screen.queryByTestId('session-error')).toBeNull();
  });

  it('shows a refused read with its message and Retry, not "Session Not Found"', async () => {
    const sent = stubControlPlane({ ...baseRoutes(), [SESSION_PATH]: refused(403, 'role viewer may not read sessions') });
    render(withControlPlane(<SessionDetailClient />));

    const failure = await screen.findByTestId('session-error');
    expect(screen.getByTestId('session-error-message').textContent).toBe('role viewer may not read sessions');
    expect(screen.queryByText('Session Not Found')).toBeNull();

    const reads = count(sent, 'GET', '/api/v1/provisioning/sessions/sess-1');
    await act(async () => {
      fireEvent.click(within(failure).getByRole('button', { name: /Retry/ }));
    });
    await waitFor(() => expect(count(sent, 'GET', '/api/v1/provisioning/sessions/sess-1')).toBe(reads + 1));
  });

  it('shows a lost connection with Retry, not "Session Not Found"', async () => {
    stubControlPlane(baseRoutes());
    const answer = globalThis.fetch;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.pathname === '/api/v1/provisioning/sessions/sess-1') throw new TypeError('connection lost');
      return answer(input, init);
    });
    render(withControlPlane(<SessionDetailClient />));

    const failure = await screen.findByTestId('session-error');
    expect(within(failure).getByRole('button', { name: /Retry/ })).toBeDefined();
    expect(screen.queryByText('Session Not Found')).toBeNull();
  });

  it('shows a failed template read with Retry, never "Create a template first"', async () => {
    const sent = stubControlPlane({ ...baseRoutes(), [TEMPLATES_OP]: refused(403, 'role viewer may not list templates') });
    await renderPage();

    const failure = await screen.findByTestId('session-templates-error');
    expect(failure.textContent).toContain('role viewer may not list templates');
    expect(screen.queryByText(/Create a template first/)).toBeNull();

    const reads = count(sent, 'GET', '/api/v1/device/templates');
    await act(async () => {
      fireEvent.click(within(failure).getByRole('button', { name: /Retry/ }));
    });
    await waitFor(() => expect(count(sent, 'GET', '/api/v1/device/templates')).toBe(reads + 1));
  });

  it('says why templates are not offered and sends no template read', async () => {
    const sent = stubControlPlane({ ...baseRoutes(), 'GET /api/v1/capabilities': caps([TEMPLATES_OP]) });
    await renderPage();

    const notice = await screen.findByTestId('session-templates-not-enabled');
    expect(notice.textContent).toContain(NOT_CONFIGURED);
    expect(screen.queryByText(/Create a template first/)).toBeNull();
    expect(count(sent, 'GET', '/api/v1/device/templates')).toBe(0);
  });

  it('re-reads the session every 10 seconds, keeps typed input, and stops when the page closes', async () => {
    const setIntervalSpy = vi.spyOn(globalThis, 'setInterval');
    const clearIntervalSpy = vi.spyOn(globalThis, 'clearInterval');
    const routes = baseRoutes();
    stubControlPlane(routes);
    const { unmount } = render(withControlPlane(<SessionDetailClient />));
    await screen.findByRole('heading', { level: 1, name: 'Provisioning Session' });

    const ekInput = document.getElementById('t-ekserial') as HTMLInputElement;
    fireEvent.change(ekInput, { target: { value: 'typed-serial' } });

    const pollIndex = setIntervalSpy.mock.calls.findIndex((call) => call[1] === 10_000);
    expect(pollIndex).toBeGreaterThanOrEqual(0);
    routes[SESSION_PATH] = ok({
      id: 'sess-1',
      ek_serial: 'EK-0007',
      mac_address: 'aa:bb:cc:dd:ee:08',
      fulfilled: false,
      created_at: '2026-11-20T00:00:00Z',
      expires_at: '2999-01-01T00:00:00Z',
    });
    await act(async () => {
      (setIntervalSpy.mock.calls[pollIndex][0] as () => void)();
    });

    expect(await screen.findByText('aa:bb:cc:dd:ee:08')).toBeDefined();
    expect((document.getElementById('t-ekserial') as HTMLInputElement).value).toBe('typed-serial');

    const pollId = setIntervalSpy.mock.results[pollIndex].value;
    unmount();
    expect(clearIntervalSpy).toHaveBeenCalledWith(pollId);
  });

  it('retries a refused completion with the profile already created, not a second one', async () => {
    const routes: Record<string, Answer> = {
      ...baseRoutes(),
      [PROFILES_PATH]: ok({ status: 'active', profile: { id: '42', name: 'rack-07' } }),
      [FULFIL_PATH]: refused(409, 'configdelivery: store busy'),
    };
    const sent = stubControlPlane(routes);
    await renderPage();

    await submitCustomProfile();
    await screen.findByText(
      'Error creating profile: Profile 42 was created, but the session was not fulfilled: configdelivery: store busy'
    );

    routes[FULFIL_PATH] = ok({ status: 'fulfilled' });
    routes[SESSION_PATH] = storedSession(true);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: SUBMIT }));
    });

    expect(await screen.findByRole('heading', { name: 'Device Provisioned' })).toBeDefined();
    expect(count(sent, 'POST', '/api/v1/device/profiles')).toBe(1);
    expect(count(sent, 'POST', '/api/v1/provisioning/sessions/sess-1/fulfill')).toBe(2);
    const fulfils = sent.filter((r) => r.path === '/api/v1/provisioning/sessions/sess-1/fulfill');
    expect(fulfils.every((r) => (r.body as { profile_id?: string }).profile_id === '42')).toBe(true);
  });

  it('keeps "Device Provisioned" when the read after provisioning fails', async () => {
    const routes: Record<string, Answer> = {
      ...baseRoutes(),
      [PROFILES_PATH]: ok({ status: 'active', profile: { id: '42', name: 'rack-07' } }),
      [FULFIL_PATH]: ok({ status: 'fulfilled' }),
    };
    const sent = stubControlPlane(routes);
    await renderPage();
    const reads = count(sent, 'GET', '/api/v1/provisioning/sessions/sess-1');

    routes[SESSION_PATH] = refused(403, 'role viewer may not read sessions');
    await submitCustomProfile();

    await waitFor(() => expect(count(sent, 'GET', '/api/v1/provisioning/sessions/sess-1')).toBeGreaterThan(reads));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(screen.getByRole('heading', { name: 'Device Provisioned' })).toBeDefined();
    expect(screen.queryByText('Session Not Found')).toBeNull();
    expect(screen.queryByTestId('session-error')).toBeNull();
  });
});
