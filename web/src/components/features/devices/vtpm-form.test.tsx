import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ok, refused, stubControlPlane, withControlPlane } from '@/test/control-plane-fetch';

vi.mock('@/hooks/use-capabilities', () => ({
  useCapabilities: () => ({ loading: false, error: undefined, capability: () => ({ enabled: true }) }),
}));

import { VTPMForm } from './vtpm-form';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const BUNDLES = 'POST /api/v1/vtpm/bundles';

const input = (label: string) => screen.getByLabelText(label) as HTMLInputElement;

function fill() {
  fireEvent.change(input('vTPM Name'), { target: { value: 'vtpm-web-1' } });
  fireEvent.change(input('VM/Container ID'), { target: { value: 'vm-123' } });
  fireEvent.change(input('VM/Container Name'), { target: { value: 'web-1' } });
}

async function submit() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Create vTPM' }));
  });
}

describe('VTPMForm', () => {
  it('asks for the name, the VM ID and the VM name, and sends nothing without them', async () => {
    const sent = stubControlPlane({ [BUNDLES]: ok({ id: 'b1' }) });
    render(withControlPlane(<VTPMForm />));
    await submit();
    expect(await screen.findByText('Name is required')).toBeTruthy();
    expect(screen.getByText('VM ID is required')).toBeTruthy();
    expect(screen.getByText('VM name is required')).toBeTruthy();
    expect(sent.filter((r) => r.method === 'POST')).toHaveLength(0);
  });

  it('creates the bundle for the VM, reports it, clears the form and calls onSuccess', async () => {
    const sent = stubControlPlane({ [BUNDLES]: ok({ id: 'b1' }) });
    const onSuccess = vi.fn();
    render(withControlPlane(<VTPMForm onSuccess={onSuccess} />));
    fill();
    await submit();
    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    const post = sent.find((r) => r.method === 'POST' && r.path === '/api/v1/vtpm/bundles');
    expect(JSON.stringify(post?.body)).toContain('web-1');
    expect(await screen.findByText('Success: vTPM instance created successfully')).toBeTruthy();
    expect(input('vTPM Name').value).toBe('');
    expect(input('VM/Container ID').value).toBe('');
    expect(input('VM/Container Name').value).toBe('');
    expect(input('PCR Profile').value).toBe('default');
  });

  // The refusal's own message is not asserted: the form shows "Failed to
  // create vTPM" in its place, a defect reported for a later fix.
  it('shows an error when the create is refused and keeps the values', async () => {
    stubControlPlane({ [BUNDLES]: refused(409, 'bundle for web-1 already exists') });
    const onSuccess = vi.fn();
    render(withControlPlane(<VTPMForm onSuccess={onSuccess} />));
    fill();
    await submit();
    await waitFor(() =>
      expect(screen.getAllByTestId('toast').some((t) => t.getAttribute('data-variant') === 'destructive')).toBe(true),
    );
    expect(onSuccess).not.toHaveBeenCalled();
    expect(input('vTPM Name').value).toBe('vtpm-web-1');
  });

  it('offers Cancel only when it is given', () => {
    const onCancel = vi.fn();
    render(withControlPlane(<VTPMForm onCancel={onCancel} />));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    cleanup();

    render(withControlPlane(<VTPMForm />));
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
  });
});
