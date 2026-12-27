import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ok, stubControlPlane, withControlPlane } from '@/test/control-plane-fetch';
import { ContainerForm } from './container-form';

// #14: Create container splits the command as a shell would (splitCommand),
// refuses an open quote and 0 CPU shares with a message, and sends maxCpus as
// a whole number or leaves it out and says so.

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const CREATE_PATH = '/api/v1/compute/containers';

function renderForm() {
  const sent = stubControlPlane({
    'GET /api/v1/capabilities': ok({
      capabilities: [{ op: `POST ${CREATE_PATH}`, kind: 'route', enabled: true }],
      total: 1,
      enabled: 1,
    }),
    [`POST ${CREATE_PATH}`]: ok({ container: { id: 'ct-new' } }),
  });
  render(withControlPlane(<ContainerForm open onOpenChange={vi.fn()} onSuccess={vi.fn()} />));
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'api-1' } });
  fireEvent.change(screen.getByLabelText('Image'), { target: { value: 'registry.example/api:1' } });
  return sent;
}

function type(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

async function submit() {
  const button = screen.getByRole('button', { name: 'Create Container' }) as HTMLButtonElement;
  await waitFor(() => expect(button.disabled).toBe(false));
  await act(async () => {
    fireEvent.click(button);
  });
}

type Sent = { method: string; path: string; body?: unknown }[];
const creates = (sent: Sent) => sent.filter((r) => r.method === 'POST' && r.path === CREATE_PATH);
const config = (sent: Sent) =>
  (creates(sent)[0]?.body as { config: { command?: string[]; resources?: { maxCpus?: number } } }).config;

async function expectNoCreate(sent: Sent) {
  await new Promise((r) => setTimeout(r, 50));
  expect(creates(sent)).toHaveLength(0);
}

describe('ContainerForm command', () => {
  it.each([
    ['sh -c "a b"', ['sh', '-c', 'a b']],
    ['sh  -c "echo hi"', ['sh', '-c', 'echo hi']],
  ])('sends %s as three arguments', async (typed, argv) => {
    const sent = renderForm();
    type('Command (Optional)', typed);
    await submit();

    await waitFor(() => expect(creates(sent)).toHaveLength(1));
    expect(config(sent).command).toEqual(argv);
  });

  it('shows a message for an open quote and sends nothing', async () => {
    const sent = renderForm();
    type('Command (Optional)', 'sh -c "echo hi');
    await submit();

    expect(await screen.findByText('The command has an open quote or a trailing backslash')).toBeTruthy();
    await expectNoCreate(sent);
  });
});

describe('ContainerForm CPU shares', () => {
  it('submits the default form, leaves out maxCpus for 512 shares and says so', async () => {
    const sent = renderForm();
    expect(screen.getByText(/No CPU limit is sent/)).toBeTruthy();
    await submit();

    await waitFor(() => expect(creates(sent)).toHaveLength(1));
    expect(config(sent).resources).not.toHaveProperty('maxCpus');
  });

  it('sends 1024 shares as one whole CPU', async () => {
    const sent = renderForm();
    type('CPU Shares', '1024');
    expect(screen.queryByText(/No CPU limit is sent/)).toBeNull();
    await submit();

    await waitFor(() => expect(creates(sent)).toHaveLength(1));
    expect(config(sent).resources?.maxCpus).toBe(1);
  });

  it('refuses 0 shares with a message and sends nothing', async () => {
    const sent = renderForm();
    type('CPU Shares', '0');
    await submit();

    expect(await screen.findByText('CPU shares must be between 1 and 1024')).toBeTruthy();
    await expectNoCreate(sent);
  });
});
