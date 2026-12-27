import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { lost, ok, refused, stubControlPlane, withControlPlane, type Answer } from '@/test/control-plane-fetch';
import { VMMigrateButton } from './vm-migrate-dialog';

// #2044: the VM detail page's Migrate button opens a dialog that sends
// MigrateVM through the SDK ComputeService (useVMMigration), behind the
// server's capability gate; a refusal reaches the operator as a destructive
// toast and leaves the dialog open.

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'vm-1' }),
  usePathname: () => '/compute/vms/vm-1',
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const MIGRATE_OP = 'POST /api/v1/compute/vms/{id}/migrate';
const MIGRATE_PATH = 'POST /api/v1/compute/vms/vm-1/migrate';

// The server's capabilities listing: the migrate op enabled unless off.
function caps(off = false): Answer {
  const capabilities = [
    off
      ? { op: MIGRATE_OP, kind: 'route', enabled: false, reason: 'not-configured: compute' }
      : { op: MIGRATE_OP, kind: 'route', enabled: true },
  ];
  return ok({ capabilities, total: capabilities.length, enabled: capabilities.filter((c) => c.enabled).length });
}

function renderButton(onMigrated: () => void) {
  render(withControlPlane(<VMMigrateButton vmId="vm-1" onMigrated={onMigrated} />));
}

async function openDialog() {
  await waitFor(() => {
    expect(screen.getByRole('button', { name: 'Migrate' }).getAttribute('data-capability-enabled')).toBe('true');
  });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Migrate' }));
  });
  return screen.findByRole('dialog');
}

describe('VMMigrateButton', () => {
  it('migrates the VM through POST /compute/vms/{id}/migrate', async () => {
    const sent = stubControlPlane({
      'GET /api/v1/capabilities': caps(),
      [MIGRATE_PATH]: ok({ migrationId: 'mig-1' }),
    });
    const onMigrated = vi.fn();
    renderButton(onMigrated);

    const dialog = await openDialog();
    fireEvent.change(within(dialog).getByLabelText('Destination host'), { target: { value: 'host-b' } });
    fireEvent.click(within(dialog).getByLabelText('Live migration'));
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Start migration' }));
    });

    await waitFor(() => {
      expect(sent).toContainEqual({
        method: 'POST',
        path: '/api/v1/compute/vms/vm-1/migrate',
        body: { destinationHost: 'host-b', liveMigration: true },
      });
    });
    await waitFor(() => {
      const toasts = screen.getAllByTestId('toast');
      expect(toasts.some((t) => t.getAttribute('data-variant') === 'success')).toBe(true);
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(onMigrated).toHaveBeenCalledTimes(1);
  });

  it('does not send without a destination host', async () => {
    const sent = stubControlPlane({
      'GET /api/v1/capabilities': caps(),
      [MIGRATE_PATH]: ok({ migrationId: 'mig-1' }),
    });
    renderButton(vi.fn());

    const dialog = await openDialog();
    const start = within(dialog).getByRole('button', { name: 'Start migration' }) as HTMLButtonElement;
    expect(start.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText('Destination host'), { target: { value: '   ' } });
    expect(start.disabled).toBe(true);
    await act(async () => {
      fireEvent.click(start);
    });
    expect(sent.some((r) => r.method === 'POST' && r.path === '/api/v1/compute/vms/vm-1/migrate')).toBe(false);
  });

  it('withholds Migrate when the server does not offer it', async () => {
    stubControlPlane({ 'GET /api/v1/capabilities': caps(true) });
    renderButton(vi.fn());

    await waitFor(() => {
      const button = screen.getByRole('button', { name: 'Migrate' }) as HTMLButtonElement;
      expect(button.getAttribute('title')).toBe('not-configured: compute');
      expect(button.disabled).toBe(true);
      expect(button.getAttribute('data-capability-enabled')).toBe('false');
    });
  });

  it('disables Migrate for a guest with a vTPM', async () => {
    const reason = 'Live migration of a guest with a vTPM is not supported';
    stubControlPlane({ 'GET /api/v1/capabilities': caps() });
    render(withControlPlane(<VMMigrateButton vmId="vm-1" onMigrated={vi.fn()} unsupportedReason={reason} />));

    await waitFor(() => {
      const button = screen.getByRole('button', { name: 'Migrate' }) as HTMLButtonElement;
      expect(button.getAttribute('data-capability-enabled')).toBe('true');
      expect(button.disabled).toBe(true);
    });
    expect(screen.getByText(reason)).toBeDefined();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Migrate' }));
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows a refused migration as a destructive toast and keeps the dialog open', async () => {
    stubControlPlane({
      'GET /api/v1/capabilities': caps(),
      [MIGRATE_PATH]: refused(409, 'compute: destination unreachable'),
    });
    const onMigrated = vi.fn();
    renderButton(onMigrated);

    const dialog = await openDialog();
    fireEvent.change(within(dialog).getByLabelText('Destination host'), { target: { value: 'host-b' } });
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Start migration' }));
    });

    await waitFor(() => {
      const toasts = screen.getAllByTestId('toast');
      expect(
        toasts.some(
          (t) => t.getAttribute('data-variant') === 'destructive' && t.textContent?.includes('unreachable'),
        ),
      ).toBe(true);
    });
    expect(screen.getByRole('dialog')).toBeDefined();
    expect(onMigrated).not.toHaveBeenCalled();
  });
});

// #14 item 22: the dialog says the migration started while MigrateVM is open
// and that it finished only after the call returns; a failed call says
// neither "finished" nor success.
describe('VMMigrateButton progress', () => {
  // holdMigrate keeps the MigrateVM request open until release is called.
  function holdMigrate(): () => void {
    const answer = globalThis.fetch;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(input instanceof Request ? input.url : String(input));
        if ((init?.method ?? 'GET').toUpperCase() === 'POST' && url.pathname === '/api/v1/compute/vms/vm-1/migrate') {
          await gate;
        }
        return answer(input, init);
      }),
    );
    return () => release();
  }

  // Toasts outlive a test, so each test uses its own host and counts only
  // the toasts that name it.
  function heldToasts(host: string) {
    return screen.queryAllByTestId('toast').filter((t) => t.textContent?.includes(host));
  }

  function expectNoFinish(host: string) {
    expect(screen.getByRole('dialog').textContent).not.toContain('finished');
    expect(heldToasts(host)).toHaveLength(0);
  }

  async function startHeld(migrate: Answer, host: string) {
    stubControlPlane({ 'GET /api/v1/capabilities': caps(), [MIGRATE_PATH]: migrate });
    const release = holdMigrate();
    const onMigrated = vi.fn();
    renderButton(onMigrated);
    const dialog = await openDialog();
    fireEvent.change(within(dialog).getByLabelText('Destination host'), { target: { value: host } });
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Start migration' }));
    });
    const status = await screen.findByTestId('migrate-status');
    expect(status.textContent).toContain(`Migration to ${host} started`);
    expectNoFinish(host);
    expect(onMigrated).not.toHaveBeenCalled();
    return { release, onMigrated };
  }

  it('says started while the call is open and finished after it returns', async () => {
    const { release, onMigrated } = await startHeld(ok({ migrationId: 'mig-1' }), 'host-ok');

    await act(async () => {
      release();
    });
    await waitFor(() => {
      const success = heldToasts('host-ok').filter((t) => t.getAttribute('data-variant') === 'success');
      expect(success.some((t) => t.textContent?.includes('Migration finished'))).toBe(true);
    });
    expect(onMigrated).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['refused', refused(409, 'compute: destination unreachable')],
    ['thrown', lost()],
  ])('says neither finished nor success when the call is %s', async (kind, answer) => {
    const { release, onMigrated } = await startHeld(answer, `host-${kind}`);

    await act(async () => {
      release();
    });
    await waitFor(() => {
      expect(screen.getAllByTestId('toast').some((t) => t.getAttribute('data-variant') === 'destructive' && t.textContent?.startsWith('Migration failed'))).toBe(true);
    });
    expectNoFinish(`host-${kind}`);
    expect(screen.queryByTestId('migrate-status')).toBeNull();
    expect(onMigrated).not.toHaveBeenCalled();
  });
});
