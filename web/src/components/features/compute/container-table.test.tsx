import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ok, refused, stubControlPlane, withControlPlane } from '@/test/control-plane-fetch';
import type { Container } from '@/types/infrastructure';

const off = vi.hoisted(() => new Set<string>());

vi.mock('@/hooks/use-capabilities', () => ({
  useCapabilities: () => ({
    loading: false,
    error: undefined,
    capability: (op: string) =>
      off.has(op) ? { enabled: false, reason: 'Not offered by this server' } : { enabled: true },
  }),
}));
vi.mock('@/components/ui/dropdown-menu', () => import('@/test/plain-dropdown-menu'));

import { ContainerTable } from './container-table';

// Stop and Delete are only checked for presence and gating: #14 changes
// what one click on them does.

afterEach(() => {
  cleanup();
  off.clear();
  vi.unstubAllGlobals();
});

const START = 'POST /api/v1/compute/containers/{id}/start';
const STOP = 'POST /api/v1/compute/containers/{id}/stop';
const DELETE = 'DELETE /api/v1/compute/containers/{id}';

const running: Container = {
  id: 'c-run',
  name: 'web',
  image: 'nginx:1.27',
  status: 'running',
  ports: [
    { host: 8080, container: 80, protocol: 'tcp' },
    { host: 5353, container: 53, protocol: 'udp' },
  ],
  createdAt: '2026-01-01T00:00:00Z',
};

const stopped: Container = {
  id: 'c-stop',
  name: 'batch',
  image: 'alpine:3.20',
  status: 'stopped',
  ports: [],
  createdAt: '2026-01-01T00:00:00Z',
};

function renderTable(props: Partial<Parameters<typeof ContainerTable>[0]> = {}) {
  const onRefresh = vi.fn();
  render(
    withControlPlane(<ContainerTable containers={[running, stopped]} onRefresh={onRefresh} {...props} />),
  );
  return { onRefresh };
}

function row(name: string) {
  return screen.getByText(name).closest('tr') as HTMLElement;
}

function actions(name: string): string[] {
  return within(row(name))
    .queryAllByRole('menuitem')
    .map((b) => b.textContent ?? '');
}

function item(name: string, label: string) {
  return within(row(name)).getByRole('menuitem', { name: label }) as HTMLButtonElement;
}

describe('ContainerTable', () => {
  it('says so when there are no containers', () => {
    stubControlPlane({});
    renderTable({ containers: [] });
    expect(screen.getByText('No containers found')).toBeTruthy();
  });

  it('shows each container with its image, status, ports and a link to its page', () => {
    stubControlPlane({});
    renderTable();
    const web = row('web');
    expect(within(web).getByText('nginx:1.27')).toBeTruthy();
    expect(within(web).getByText('running')).toBeTruthy();
    expect(within(web).getByText('8080:80/tcp, 5353:53/udp')).toBeTruthy();
    expect(within(web).getByRole('link', { name: 'web' }).getAttribute('href')).toBe(
      '/compute/containers/c-run',
    );
    const batch = row('batch');
    expect(within(batch).getByText('stopped')).toBeTruthy();
    expect(within(batch).getByText('-')).toBeTruthy();
  });

  it('offers Start only when the container is not running', () => {
    stubControlPlane({});
    renderTable({ onLogs: vi.fn(), onShell: vi.fn() });
    expect(actions('batch')).toEqual(['Start', 'Delete']);
    expect(actions('web')).not.toContain('Start');
  });

  it('offers Logs and Shell only for a running container and only when given', () => {
    stubControlPlane({});
    const onLogs = vi.fn();
    const onShell = vi.fn();
    renderTable({ onLogs, onShell });
    expect(actions('web')).toEqual(['Stop', 'Logs', 'Shell', 'Delete']);
    fireEvent.click(item('web', 'Logs'));
    expect(onLogs).toHaveBeenCalledWith(running);
    fireEvent.click(item('web', 'Shell'));
    expect(onShell).toHaveBeenCalledWith(running);
  });

  it('leaves out Logs and Shell when they are not given', () => {
    stubControlPlane({});
    renderTable();
    expect(actions('web')).toEqual(['Stop', 'Delete']);
  });

  it('disables the actions the server does not offer and says why', () => {
    off.add(START);
    off.add(STOP);
    off.add(DELETE);
    stubControlPlane({});
    renderTable();
    for (const [name, label] of [
      ['batch', 'Start'],
      ['web', 'Stop'],
      ['web', 'Delete'],
      ['batch', 'Delete'],
    ]) {
      const b = item(name, label);
      expect(b.disabled).toBe(true);
      expect(b.title).toBe('Not offered by this server');
    }
  });

  it('keeps the actions the server offers enabled', () => {
    off.add(STOP);
    stubControlPlane({});
    renderTable();
    expect(item('batch', 'Start').disabled).toBe(false);
    expect(item('web', 'Delete').disabled).toBe(false);
    expect(item('web', 'Stop').disabled).toBe(true);
  });

  it('starts a stopped container, reports it and refreshes', async () => {
    const sent = stubControlPlane({ 'POST /api/v1/compute/containers/c-stop/start': ok({}) });
    const { onRefresh } = renderTable();
    await act(async () => {
      fireEvent.click(item('batch', 'Start'));
    });
    await waitFor(() => expect(onRefresh).toHaveBeenCalledTimes(1));
    expect(sent.some((r) => r.method === 'POST' && r.path === '/api/v1/compute/containers/c-stop/start')).toBe(
      true,
    );
    expect(await screen.findByText('Success: Container started successfully')).toBeTruthy();
  });

  it('shows the server message when a start is refused and does not refresh', async () => {
    stubControlPlane({
      'POST /api/v1/compute/containers/c-stop/start': refused(409, 'image alpine:3.20 not pulled'),
    });
    const { onRefresh } = renderTable();
    await act(async () => {
      fireEvent.click(item('batch', 'Start'));
    });
    const toast = await screen.findByText('Error: Failed to start container: image alpine:3.20 not pulled');
    expect(toast.getAttribute('data-variant')).toBe('destructive');
    expect(onRefresh).not.toHaveBeenCalled();
  });
});
