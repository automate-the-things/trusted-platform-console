// The IDevID issue form reports what the server answered: a refused or
// thrown device list is an error in the form, a refused key generation is an
// error with no success and no certificate request after it, and the chosen
// key size or curve is what is sent.
import * as React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/hooks/use-capabilities', () => ({
  useCapabilities: () => ({ loading: false, error: undefined, capability: () => ({ enabled: true }) }),
}));

const { toast, idevid, device } = vi.hoisted(() => ({
  toast: vi.fn(),
  idevid: { generateIDevID: vi.fn(), createIDevIDCSR: vi.fn() },
  device: { listDevices: vi.fn() },
}));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }));
vi.mock('@/hooks', async () => {
  const sdk = await import('trusted-platform-sdk');
  return {
    useMutation: sdk.useMutation,
    useIDevID: () => idevid,
    useDevice: () => device,
  };
});

// The Radix select does not open in jsdom: a native select stands in for it,
// in the form's order (device, key algorithm, key size or curve).
vi.mock('@/components/ui/select', () => {
  type Ctx = { value?: string; defaultValue?: string; onValueChange?: (v: string) => void; disabled?: boolean };
  const SelectCtx = React.createContext<Ctx>({});
  const Select = ({ children, ...ctx }: Ctx & { children?: React.ReactNode }) => (
    <SelectCtx.Provider value={ctx}>{children}</SelectCtx.Provider>
  );
  const SelectContent = ({ children }: { children?: React.ReactNode }) => {
    const { value, defaultValue, onValueChange, disabled } = React.useContext(SelectCtx);
    const controlled = value !== undefined ? { value } : { defaultValue };
    return (
      <select {...controlled} disabled={disabled} onChange={(e) => onValueChange?.(e.target.value)}>
        <option value="">-</option>
        {children}
      </select>
    );
  };
  const SelectItem = ({ value, children }: { value: string; children?: React.ReactNode }) => (
    <option value={value}>{children}</option>
  );
  const Pass = () => null;
  return { Select, SelectContent, SelectItem, SelectTrigger: Pass, SelectValue: Pass };
});

import { IDevIDForm } from './idevid-form';

function selects() {
  return screen.getAllByRole('combobox') as HTMLSelectElement[];
}

async function chooseDevice() {
  await waitFor(() => expect(selects()[0].disabled).toBe(false));
  await waitFor(() => expect(Array.from(selects()[0].options).map((o) => o.value)).toContain('7'));
  fireEvent.change(selects()[0], { target: { value: '7' } });
}

function submit() {
  fireEvent.click(screen.getByRole('button', { name: 'Issue Certificate' }));
}

beforeEach(() => {
  toast.mockReset();
  idevid.generateIDevID.mockReset();
  idevid.createIDevIDCSR.mockReset();
  device.listDevices.mockReset();
  device.listDevices.mockResolvedValue({ success: true, data: { devices: [{ id: 7, serial: 'dev-7' }] } });
  idevid.generateIDevID.mockResolvedValue({ success: true, data: {} });
  idevid.createIDevIDCSR.mockResolvedValue({ success: true, data: { csrPem: 'csr' } });
});

afterEach(() => {
  cleanup();
});

describe('IDevIDForm device list', () => {
  it('shows a refused device list as an error in the form', async () => {
    device.listDevices.mockResolvedValue({
      success: false,
      error: { code: 'UNAVAILABLE', message: 'device registry offline', status: 409 },
    });
    render(<IDevIDForm />);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('device registry offline');
  });

  it('shows a thrown device list as an error in the form', async () => {
    device.listDevices.mockRejectedValue(new Error('network down'));
    render(<IDevIDForm />);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('network down');
  });
});

describe('IDevIDForm key generation', () => {
  it('shows the refusal, no success and sends no certificate request when key generation is refused', async () => {
    idevid.generateIDevID.mockResolvedValue({
      success: false,
      error: { code: 'CONFLICT', message: 'TPM is busy', status: 409 },
    });
    const onSuccess = vi.fn();
    render(<IDevIDForm onSuccess={onSuccess} />);
    await chooseDevice();
    submit();

    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ variant: 'destructive', description: expect.stringContaining('TPM is busy') }),
      ),
    );
    expect(idevid.createIDevIDCSR).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'Success' }));
  });
});

describe('IDevIDForm key choice', () => {
  it('sends ECC P-384 as ECDSA_P384', async () => {
    render(<IDevIDForm />);
    await chooseDevice();
    fireEvent.change(selects()[1], { target: { value: 'ECC' } });
    fireEvent.change(selects()[2], { target: { value: '384' } });
    submit();

    await waitFor(() => expect(idevid.generateIDevID).toHaveBeenCalled());
    expect(idevid.generateIDevID.mock.calls[0][0].config.algorithm).toBe('ECDSA_P384');
  });

  it('sends RSA 3072 as RSA_3072', async () => {
    render(<IDevIDForm />);
    await chooseDevice();
    fireEvent.change(selects()[2], { target: { value: '3072' } });
    submit();

    await waitFor(() => expect(idevid.generateIDevID).toHaveBeenCalled());
    expect(idevid.generateIDevID.mock.calls[0][0].config.algorithm).toBe('RSA_3072');
  });

  it('leaves no RSA size behind when the key type changes to ECC', async () => {
    render(<IDevIDForm />);
    await chooseDevice();
    fireEvent.change(selects()[2], { target: { value: '3072' } });
    fireEvent.change(selects()[1], { target: { value: 'ECC' } });
    expect(selects()[2].value).toBe('256');
    submit();

    await waitFor(() => expect(idevid.generateIDevID).toHaveBeenCalled());
    expect(idevid.generateIDevID.mock.calls[0][0].config.algorithm).toBe('ECDSA_P256');
  });

  it('offers only the sizes and curves the server takes', async () => {
    render(<IDevIDForm />);
    await chooseDevice();
    expect(Array.from(selects()[2].options).map((o) => o.value).filter(Boolean)).toEqual(['2048', '3072']);
    fireEvent.change(selects()[1], { target: { value: 'ECC' } });
    expect(Array.from(selects()[2].options).map((o) => o.value).filter(Boolean)).toEqual(['256', '384']);
  });
});
