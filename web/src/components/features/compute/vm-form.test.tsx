import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ok, refused, stubControlPlane, withControlPlane, type SentRequest } from '@/test/control-plane-fetch';

import { VMForm } from './vm-form';

// The description, the OS and the storage size the form sends are left out
// here: #14 changes them.

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const CREATE = 'POST /api/v1/compute/vms';

const input = (label: string) => screen.getByLabelText(label) as HTMLInputElement;

function renderForm() {
  const onOpenChange = vi.fn();
  const onSuccess = vi.fn();
  render(withControlPlane(<VMForm open onOpenChange={onOpenChange} onSuccess={onSuccess} />));
  return { onOpenChange, onSuccess };
}

async function submit() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Create VM' }));
  });
}

function created(sent: SentRequest[]) {
  return sent.find((r) => r.method === 'POST' && r.path === '/api/v1/compute/vms');
}

describe('VMForm', () => {
  it('asks for a name and sends nothing without one', async () => {
    const sent = stubControlPlane({ [CREATE]: ok({ id: 'vm1' }) });
    const { onSuccess } = renderForm();
    await submit();
    expect(await screen.findByText('Name is required')).toBeTruthy();
    expect(created(sent)).toBeUndefined();
    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('sends the name, the vCPUs and the memory, then closes', async () => {
    const sent = stubControlPlane({ [CREATE]: ok({ id: 'vm1', name: 'db-1' }) });
    const { onOpenChange, onSuccess } = renderForm();
    fireEvent.change(input('Name'), { target: { value: 'db-1' } });
    fireEvent.change(input('vCPUs'), { target: { value: '4' } });
    fireEvent.change(input('Memory (MB)'), { target: { value: '8192' } });
    await submit();
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(created(sent)?.body).toMatchObject({
      config: { name: 'db-1', cpu: { cores: 4 }, memory: { sizeMb: 8192 } },
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(await screen.findByText('Success: Virtual machine created successfully')).toBeTruthy();
  });

  it('shows the server message when the create is refused and keeps the dialog open', async () => {
    stubControlPlane({ [CREATE]: refused(409, 'vm db-1 already exists') });
    const { onOpenChange, onSuccess } = renderForm();
    fireEvent.change(input('Name'), { target: { value: 'db-1' } });
    await submit();
    const toast = await screen.findByText('Error: Failed to create VM: vm db-1 already exists');
    expect(toast.getAttribute('data-variant')).toBe('destructive');
    expect(onSuccess).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(screen.getByRole('dialog', { name: 'Create Virtual Machine' })).toBeTruthy();
    expect(input('Name').value).toBe('db-1');
  });

  it('closes on Cancel', () => {
    stubControlPlane({});
    const { onOpenChange } = renderForm();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
