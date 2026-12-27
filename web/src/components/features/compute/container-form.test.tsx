import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ok, refused, stubControlPlane, withControlPlane, type SentRequest } from '@/test/control-plane-fetch';

vi.mock('@/hooks/use-capabilities', () => ({
  useCapabilities: () => ({ loading: false, error: undefined, capability: () => ({ enabled: true }) }),
}));

import { ContainerForm } from './container-form';

// The command and the CPU share value the form sends are left out here:
// #14 changes both.

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const CREATE = 'POST /api/v1/compute/containers';

const input = (label: string) => screen.getByLabelText(label) as HTMLInputElement;

function renderForm() {
  const onOpenChange = vi.fn();
  const onSuccess = vi.fn();
  render(withControlPlane(<ContainerForm open onOpenChange={onOpenChange} onSuccess={onSuccess} />));
  return { onOpenChange, onSuccess };
}

function fillRequired() {
  fireEvent.change(input('Name'), { target: { value: 'web' } });
  fireEvent.change(input('Image'), { target: { value: 'nginx:1.27' } });
}

async function submit() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Create Container' }));
  });
}

function created(sent: SentRequest[]) {
  return sent.find((r) => r.method === 'POST' && r.path === '/api/v1/compute/containers');
}

function removeButtons() {
  return screen.getAllByRole('button').filter((b) => b.textContent === '' && b.closest('form'));
}

describe('ContainerForm', () => {
  it('asks for a name and an image, and sends nothing without them', async () => {
    const sent = stubControlPlane({ [CREATE]: ok({ id: 'c1' }) });
    renderForm();
    await submit();
    expect(await screen.findByText('Name is required')).toBeTruthy();
    expect(screen.getByText('Image is required')).toBeTruthy();
    expect(created(sent)).toBeUndefined();
  });

  it('adds and removes port rows', () => {
    stubControlPlane({});
    renderForm();
    expect(screen.queryByPlaceholderText('Host')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add Port' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add Port' }));
    const hosts = screen.getAllByPlaceholderText('Host') as HTMLInputElement[];
    expect(hosts).toHaveLength(2);
    expect(hosts[0].value).toBe('8080');
    expect((screen.getAllByPlaceholderText('Container')[0] as HTMLInputElement).value).toBe('80');
    fireEvent.change(hosts[1], { target: { value: '9090' } });
    fireEvent.click(removeButtons()[0]);
    const left = screen.getAllByPlaceholderText('Host') as HTMLInputElement[];
    expect(left).toHaveLength(1);
    expect(left[0].value).toBe('9090');
  });

  it('sends the name, the image, the ports and the memory, then closes', async () => {
    const sent = stubControlPlane({ [CREATE]: ok({ id: 'c1', name: 'web' }) });
    const { onOpenChange, onSuccess } = renderForm();
    fillRequired();
    fireEvent.click(screen.getByRole('button', { name: 'Add Port' }));
    fireEvent.change(screen.getByPlaceholderText('Host'), { target: { value: '8443' } });
    fireEvent.change(screen.getByPlaceholderText('Container'), { target: { value: '443' } });
    fireEvent.change(input('Memory (MB)'), { target: { value: '1024' } });
    await submit();
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(created(sent)?.body).toMatchObject({
      config: {
        name: 'web',
        image: 'nginx:1.27',
        ports: [{ containerPort: 443, hostPort: 8443, protocol: 'tcp' }],
        resources: { maxMemoryMb: 1024 },
      },
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(await screen.findByText('Success: Container created successfully')).toBeTruthy();
  });

  it('shows the server message when the create is refused and stays open', async () => {
    stubControlPlane({ [CREATE]: refused(409, 'container web already exists') });
    const { onOpenChange, onSuccess } = renderForm();
    fillRequired();
    await submit();
    expect(await screen.findByText('Error: Failed to create container: container web already exists')).toBeTruthy();
    expect(onSuccess).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(screen.getByRole('dialog', { name: 'Create Container' })).toBeTruthy();
    expect(input('Name').value).toBe('web');
  });

  it('closes on Cancel', () => {
    stubControlPlane({});
    const { onOpenChange } = renderForm();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
