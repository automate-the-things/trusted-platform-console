import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ok, stubControlPlane, withControlPlane } from '@/test/control-plane-fetch';
import { VMForm } from './vm-form';

// #14: Create VM sends every value the form shows, and only those: the typed
// description, the vCPUs, the memory and the storage size as shown. The SDK
// has no field for an operating system type, so the form has no such control.

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const CREATE_PATH = '/api/v1/compute/vms';

function renderForm() {
  const sent = stubControlPlane({
    [`POST ${CREATE_PATH}`]: ok({ vm: { id: 'vm-new' } }),
  });
  render(withControlPlane(<VMForm open onOpenChange={vi.fn()} onSuccess={vi.fn()} />));
  return sent;
}

function type(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

async function submit() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Create VM' }));
  });
}

const creates = (sent: { method: string; path: string }[]) =>
  sent.filter((r) => r.method === 'POST' && r.path === CREATE_PATH);

describe('VMForm request', () => {
  it('sends the typed description', async () => {
    const sent = renderForm();
    type('Name', 'web-1');
    type('Description', 'front end for the shop');
    await submit();

    await waitFor(() => expect(creates(sent)).toHaveLength(1));
    const body = creates(sent)[0]?.body as { config: { description?: string } };
    expect(body.config.description).toBe('front end for the shop');
  });

  it('sends every field it shows and has no operating system control', async () => {
    const sent = renderForm();
    expect(screen.queryByText('Operating System')).toBeNull();
    type('Name', 'web-1');
    type('vCPUs', '4');
    type('Memory (MB)', '4096');
    type('Storage (GB)', '25');
    await submit();

    await waitFor(() => expect(creates(sent)).toHaveLength(1));
    const { config } = creates(sent)[0]?.body as {
      config: {
        name: string;
        cpu: { cores: number };
        memory: { sizeMb: number };
        disks: { sizeGb: number }[];
        networks: unknown[];
      };
    };
    expect(config.name).toBe('web-1');
    expect(config.cpu.cores).toBe(4);
    expect(config.memory.sizeMb).toBe(4096);
    expect(config.disks.map((d) => d.sizeGb)).toEqual([25]);
    expect(config.networks).toEqual([]);
  });

  it('sends the storage size it shows, in whole gigabytes, and rejects a fraction', async () => {
    const sent = renderForm();
    type('Name', 'web-1');
    type('Storage (GB)', '1.5');
    await submit();

    expect(await screen.findByText('Storage must be a whole number of gigabytes')).toBeTruthy();
    await new Promise((r) => setTimeout(r, 50));
    expect(creates(sent)).toHaveLength(0);
  });
});
