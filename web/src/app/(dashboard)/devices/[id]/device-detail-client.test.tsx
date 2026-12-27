import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// #2033: every op served; the gate itself is device-detail-client.capability-gate.test.tsx.
vi.mock('@/hooks/use-capabilities', () => ({
  useCapabilities: () => ({ loading: false, error: undefined, capability: () => ({ enabled: true }) }),
}));

import { ok, refused, stubControlPlane, withControlPlane, type Answer } from '@/test/control-plane-fetch';
import DeviceDetailPage from './device-detail-client';

// #250: the detail page's Enable / Disable button sends the control plane's
// lifecycle transition and re-reads the device, so the badge follows the
// recorded state; a refusal reaches the operator as a destructive toast.

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: '7' }),
  usePathname: () => '/devices/7',
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
}));

const DEVICE_PATH = 'GET /api/v1/devices/7';

function storedDevice(state: string): Answer {
  return ok({ id: 7, serial: 'node-07', model: 'X10', state, created_at: '2026-10-01T00:00:00Z' });
}

async function renderPage() {
  render(withControlPlane(<DeviceDetailPage />));
  await screen.findByRole('heading', { level: 1, name: 'node-07' });
}

async function click(name: string) {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });
}

describe('DeviceDetailPage Enable / Disable', () => {
  beforeEach(() => {
    vi.stubGlobal('confirm', vi.fn(() => true));
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('disables through POST /devices/{id}/disable and shows the Disabled badge it re-reads', async () => {
    const routes: Record<string, Answer> = {
      [DEVICE_PATH]: storedDevice('attested'),
      'POST /api/v1/devices/7/disable': ok({
        device_id: '7',
        state: 'suspended',
        previous_state: 'attested',
        reattestation_requested: false,
      }),
    };
    const sent = stubControlPlane(routes);
    await renderPage();

    // The control plane records the transition; the re-read returns it.
    routes[DEVICE_PATH] = storedDevice('suspended');
    await click('Disable');

    expect(sent).toContainEqual({ method: 'POST', path: '/api/v1/devices/7/disable', body: {} });
    expect(sent.some((r) => r.method === 'PUT')).toBe(false);
    expect(await screen.findByRole('button', { name: 'Enable' })).toBeDefined();
    expect(screen.getByText('disabled')).toBeDefined();
  });

  it('shows the control plane refusal as a destructive toast and keeps the device as it was', async () => {
    stubControlPlane({
      [DEVICE_PATH]: storedDevice('attested'),
      'POST /api/v1/devices/7/disable': refused(400, 'device 7 has no network port on record'),
    });
    await renderPage();

    await click('Disable');

    const toast = await screen.findByText('Disable refused: device 7 has no network port on record');
    expect(toast.getAttribute('data-variant')).toBe('destructive');
    expect(screen.getByRole('button', { name: 'Disable' })).toBeDefined();
  });

  it('enables a suspended device through POST /devices/{id}/enable', async () => {
    const sent = stubControlPlane({
      [DEVICE_PATH]: storedDevice('suspended'),
      'POST /api/v1/devices/7/enable': ok({
        device_id: '7',
        state: 'quarantined',
        previous_state: 'suspended',
        reattestation_requested: true,
      }),
    });
    await renderPage();

    await click('Enable');

    await waitFor(() =>
      expect(sent).toContainEqual({ method: 'POST', path: '/api/v1/devices/7/enable', body: {} })
    );
    expect(vi.mocked(confirm)).not.toHaveBeenCalled();
  });

  it('offers no transition for a revoked device', async () => {
    stubControlPlane({ [DEVICE_PATH]: storedDevice('revoked') });
    await renderPage();

    const button = screen.getByRole('button', { name: 'Disable' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.title).toMatch(/revocation is terminal/);
  });

  it('shows the model edit card with the stored model', async () => {
    stubControlPlane({ [DEVICE_PATH]: storedDevice('active') });
    await renderPage();

    expect((screen.getByLabelText('Model') as HTMLInputElement).value).toBe('X10');
  });
});

// #14: a failed read is said as a failure; "not found" only for a miss.
describe('DeviceDetailPage read failures', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('says "Device not found" for a 404 answer', async () => {
    stubControlPlane({ [DEVICE_PATH]: refused(404, 'device 7 not found') });
    render(withControlPlane(<DeviceDetailPage />));
    expect(await screen.findByText('Device not found')).toBeDefined();
    expect(screen.queryByTestId('device-error')).toBeNull();
  });

  it('shows a refused read as the server message with Retry, not "not found"', async () => {
    const routes: Record<string, Answer> = { [DEVICE_PATH]: refused(403, 'role viewer may not read device 7') };
    stubControlPlane(routes);
    render(withControlPlane(<DeviceDetailPage />));
    const failure = await screen.findByTestId('device-error');
    expect(screen.getByTestId('device-error-message').textContent).toBe('role viewer may not read device 7');
    expect(screen.queryByText('Device not found')).toBeNull();

    routes[DEVICE_PATH] = storedDevice('active');
    await act(async () => {
      fireEvent.click(within(failure).getByRole('button', { name: /Retry/ }));
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'node-07' })).toBeDefined();
  });

  it('shows a thrown read (lost connection) as an error with Retry, not "not found"', async () => {
    stubControlPlane({ [DEVICE_PATH]: storedDevice('active') });
    const answer = globalThis.fetch;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.pathname === '/api/v1/devices/7') throw new TypeError('connection lost');
      return answer(input, init);
    });
    render(withControlPlane(<DeviceDetailPage />));
    const failure = await screen.findByTestId('device-error');
    expect(within(failure).getByRole('button', { name: /Retry/ })).toBeDefined();
    expect(screen.getByTestId('device-error-message').textContent).not.toBe('');
    expect(screen.queryByText('Device not found')).toBeNull();
  });

  it('never shows "Invalid Date" on the Endorsement Key card', async () => {
    stubControlPlane({
      [DEVICE_PATH]: ok({ id: 7, serial: 'node-07', state: 'active', ek_cert: 'EKCERT', created_at: '2026-10-01T00:00:00Z' }),
    });
    await renderPage();
    expect(screen.getByText('Endorsement Key')).toBeDefined();
    expect(document.body.textContent).not.toContain('Invalid Date');
    cleanup();

    stubControlPlane({ [DEVICE_PATH]: ok({ id: 7, serial: 'node-07', state: 'active', ek_cert: 'EKCERT' }) });
    await renderPage();
    expect(screen.getByText('Endorsement Key')).toBeDefined();
    expect(document.body.textContent).not.toContain('Invalid Date');
  });

  it('does not claim there are no attestation records or certificates it never read', async () => {
    stubControlPlane({ [DEVICE_PATH]: storedDevice('active') });
    await renderPage();
    expect(screen.queryByText('No attestation records found')).toBeNull();
    await act(async () => {
      fireEvent.mouseDown(screen.getByRole('tab', { name: /Certificates/ }));
    });
    await waitFor(() => expect(screen.getByRole('tab', { name: /Certificates/ }).getAttribute('data-state')).toBe('active'));
    expect(screen.queryByText('No certificates found')).toBeNull();
  });
});

// #14: the device read carries neither list, so neither tab draws a table
// whose empty body would read as "there are none".
describe('DeviceDetailPage attestation and certificate tabs', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('says the page does not read them and draws no table, whatever the payload holds', async () => {
    stubControlPlane({
      [DEVICE_PATH]: ok({
        id: 7,
        serial: 'node-07',
        state: 'active',
        attestationHistory: [{ id: 'a1', timestamp: '2026-10-01T00:00:00Z', status: 'passed', pcrValues: {} }],
        certificates: [{ id: 'c1', type: 'EK', subject: 'CN=x', serialNumber: 'EK-1', status: 'active' }],
      }),
    });
    await renderPage();

    expect(screen.getByTestId('attestation-history-not-read')).toBeDefined();
    expect(screen.queryByRole('columnheader', { name: 'PCR Count' })).toBeNull();
    await act(async () => {
      fireEvent.mouseDown(screen.getByRole('tab', { name: /Certificates/ }));
    });
    await waitFor(() => expect(screen.getByTestId('certificates-not-read')).toBeDefined());
    expect(screen.queryByRole('columnheader', { name: 'Serial Number' })).toBeNull();
    expect(screen.queryByText('EK-1')).toBeNull();
  });
});

// #14: a failed first load is said once, on the page; a failed refresh keeps
// the device on the page and is said in a toast, or nobody would notice it.
describe('DeviceDetailPage failure notices', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('says a failed first load on the page only, not in a toast as well', async () => {
    stubControlPlane({ [DEVICE_PATH]: refused(403, 'role viewer may not read device 7') });
    render(withControlPlane(<DeviceDetailPage />));
    await screen.findByTestId('device-error');
    // Let a toast, if any, render.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(screen.getAllByText(/role viewer may not read device 7/)).toHaveLength(1);
  });

  it('says a failed refresh in a toast and keeps the device on the page', async () => {
    vi.stubGlobal('confirm', vi.fn(() => true));
    const routes: Record<string, Answer> = {
      [DEVICE_PATH]: storedDevice('attested'),
      'POST /api/v1/devices/7/disable': ok({
        device_id: '7',
        state: 'suspended',
        previous_state: 'attested',
        reattestation_requested: false,
      }),
    };
    stubControlPlane(routes);
    await renderPage();

    // A refusal, not a 5xx: the SDK retries a 5xx read before it answers.
    routes[DEVICE_PATH] = refused(403, 'role viewer may not read device 7');
    await click('Disable');

    const toast = await screen.findByText(/^Error refreshing device/);
    expect(toast.textContent).toContain('role viewer may not read device 7');
    expect(toast.getAttribute('data-variant')).toBe('destructive');
    expect(screen.getByRole('heading', { level: 1, name: 'node-07' })).toBeDefined();
    expect(screen.queryByTestId('device-error')).toBeNull();
  });
});

// Codex round 2 (#2364): a card action re-reads the device; the re-read must
// not unmount the page, or the Activate result is lost right after it shows.
describe('DeviceDetailPage refresh after a card action', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('keeps the Activate result on screen after the device is re-read', async () => {
    const routes: Record<string, Answer> = {
      [DEVICE_PATH]: storedDevice('attested'),
      'GET /api/v1/capabilities': ok({
        capabilities: [{ op: 'POST /api/v1/device/activate-json', kind: 'route', enabled: true }],
        total: 1,
        enabled: 1,
      }),
      'POST /api/v1/device/activate-json': ok({
        status: 'activated',
        vlan: 101,
        transitioned_at: '2026-01-01T00:00:00Z',
      }),
    };
    const sent = stubControlPlane(routes);

    // Hold the re-read open so the page is observed while it is in flight;
    // an instant answer would let React batch the loading flag away.
    const answer = globalThis.fetch;
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let deviceReads = 0;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      const method = (init?.method ?? 'GET').toUpperCase();
      if (`${method} ${url.pathname}` === DEVICE_PATH && ++deviceReads === 2) {
        await held;
      }
      return answer(input, init);
    });
    await renderPage();

    await waitFor(() => {
      const button = screen.getByRole('button', { name: 'Check activation' }) as HTMLButtonElement;
      expect(button.disabled).toBe(false);
    });
    await click('Check activation');

    const result = await screen.findByTestId('device-activate-result');
    expect(result.textContent).toContain('Profile matched');
    expect(result.textContent).toContain('VLAN 101');

    // The card asked for the re-read; while it is in flight the page stays.
    await waitFor(() => expect(deviceReads).toBe(2));
    expect(screen.queryByText('Loading device details...')).toBeNull();
    expect(screen.getByTestId('device-activate-result').textContent).toContain('VLAN 101');

    await act(async () => {
      release();
      await held;
    });
    await waitFor(() =>
      expect(sent.filter((r) => r.method === 'GET' && r.path === '/api/v1/devices/7')).toHaveLength(2)
    );
    expect(screen.queryByText('Loading device details...')).toBeNull();
    expect(screen.getByTestId('device-activate-result').textContent).toContain('VLAN 101');
    expect(screen.getByRole('heading', { level: 1, name: 'node-07' })).toBeDefined();
  });

  // Codex round 5 (#2364): the server refuses a disabled device, so the
  // admitted VLAN from an earlier check must not stay on screen.
  it('a disable after an activation check clears the result', async () => {
    vi.stubGlobal('confirm', vi.fn(() => true));
    const routes: Record<string, Answer> = {
      [DEVICE_PATH]: storedDevice('attested'),
      'GET /api/v1/capabilities': ok({
        capabilities: [{ op: 'POST /api/v1/device/activate-json', kind: 'route', enabled: true }],
        total: 1,
        enabled: 1,
      }),
      'POST /api/v1/device/activate-json': ok({
        status: 'activated',
        vlan: 101,
        transitioned_at: '2026-01-01T00:00:00Z',
      }),
      'POST /api/v1/devices/7/disable': ok({
        device_id: '7',
        state: 'suspended',
        previous_state: 'attested',
        reattestation_requested: false,
      }),
    };
    stubControlPlane(routes);
    await renderPage();

    await waitFor(() => {
      const button = screen.getByRole('button', { name: 'Check activation' }) as HTMLButtonElement;
      expect(button.disabled).toBe(false);
    });
    await click('Check activation');
    expect((await screen.findByTestId('device-activate-result')).textContent).toContain('VLAN 101');

    routes[DEVICE_PATH] = storedDevice('suspended');
    await click('Disable');

    expect(await screen.findByRole('button', { name: 'Enable' })).toBeDefined();
    await waitFor(() => expect(screen.queryByTestId('device-activate-result')).toBeNull());
  });
});
