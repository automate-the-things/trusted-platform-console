import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { toast, push, service } = vi.hoisted(() => ({
  toast: vi.fn(),
  push: vi.fn(),
  service: {
    deleteIDevID: vi.fn(),
    generateIDevID: vi.fn(),
    deleteIDevIDCertificate: vi.fn(),
    getIDevIDCertificate: vi.fn(),
  },
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast }) }));
vi.mock('@/hooks', async () => {
  const sdk = await import('trusted-platform-sdk');
  return { useMutation: sdk.useMutation, useIDevID: () => service };
});

// Radix menus do not open in jsdom; plain buttons keep the items clickable.
vi.mock('@/components/ui/dropdown-menu', () => ({
  DropdownMenu: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DropdownMenuTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
  DropdownMenuContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DropdownMenuLabel: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DropdownMenuSeparator: () => null,
  DropdownMenuItem: ({ children, onClick }: { children: ReactNode; onClick?: () => void }) => (
    <button onClick={onClick}>{children}</button>
  ),
}));

import { IDevIDTable, expiresWithin, isExpiringSoon } from './idevid-table';
import type { IDevID } from '@/types/device';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = Date.parse('2030-06-01T12:00:00Z');

function row(over: Partial<IDevID> = {}): IDevID {
  return {
    id: 'idevid',
    deviceId: '',
    deviceName: 'This node',
    subject: 'node-1',
    serialNumber: '01ab',
    status: 'active',
    issuedAt: '2030-01-01T00:00:00Z',
    expiresAt: '2099-01-01T00:00:00Z',
    ...over,
  } as IDevID;
}

beforeEach(() => {
  toast.mockReset();
  for (const fn of Object.values(service)) fn.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('expiresWithin and isExpiringSoon', () => {
  const at = (ms: number) => new Date(NOW + ms).toISOString();

  it('warns for a certificate that expires in one hour', () => {
    expect(isExpiringSoon(at(HOUR), NOW)).toBe(true);
    expect(expiresWithin(at(HOUR), 7, NOW)).toBe(true);
  });

  it('warns up to the moment of expiry and not after it', () => {
    expect(isExpiringSoon(at(1), NOW)).toBe(true);
    expect(isExpiringSoon(at(0), NOW)).toBe(false);
    expect(isExpiringSoon(at(-HOUR), NOW)).toBe(false);
  });

  it('counts the window in days to the millisecond', () => {
    expect(isExpiringSoon(at(30 * DAY), NOW)).toBe(true);
    expect(isExpiringSoon(at(30 * DAY + 1), NOW)).toBe(false);
    expect(expiresWithin(at(7 * DAY + HOUR), 7, NOW)).toBe(false);
  });

  it('never warns for an expiry that is missing or not a date', () => {
    expect(isExpiringSoon(undefined, NOW)).toBe(false);
    expect(isExpiringSoon('', NOW)).toBe(false);
    expect(isExpiringSoon('soon', NOW)).toBe(false);
  });
});

describe('IDevIDTable', () => {
  it('marks a row that expires in one hour as expiring soon', () => {
    render(<IDevIDTable idevids={[row({ expiresAt: new Date(Date.now() + HOUR).toISOString() })]} />);
    expect(screen.getByLabelText('Expiring soon')).toBeTruthy();
  });

  it('shows the empty line it is given, and its own without one', () => {
    render(<IDevIDTable idevids={[]} emptyMessage="No IDevID certificate matches the filters" />);
    expect(screen.getByText('No IDevID certificate matches the filters')).toBeTruthy();
    cleanup();
    render(<IDevIDTable idevids={[]} />);
    expect(screen.getByText('No IDevID certificates found')).toBeTruthy();
  });

  it('names the menu button of each row for the device it shows, or its serial without one', () => {
    render(
      <IDevIDTable
        idevids={[row({ id: 'a', deviceName: 'node-a' }), row({ id: 'b', deviceName: '', serialNumber: '02cd' })]}
      />,
    );
    expect(screen.getByRole('button', { name: 'Actions for node-a' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Actions for 02cd' })).toBeTruthy();
  });

  it('does not mark a row far from expiry', () => {
    render(<IDevIDTable idevids={[row()]} />);
    expect(screen.queryByLabelText('Expiring soon')).toBeNull();
  });
});

describe('IDevIDTable refused actions', () => {
  let rejections: unknown[];
  const onRejection = (reason: unknown) => {
    rejections.push(reason);
  };

  beforeEach(() => {
    rejections = [];
    process.on('unhandledRejection', onRejection);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
  });

  afterEach(() => {
    process.off('unhandledRejection', onRejection);
  });

  // Lets a rejection nobody handled reach the process listener: Node reports
  // it once the microtask queue drains, before the next check phase.
  const settle = () => new Promise((r) => setImmediate(r));

  it('shows one message and leaves no unhandled rejection when renew is refused', async () => {
    const onChange = vi.fn();
    service.deleteIDevID.mockResolvedValue({ error: { message: 'renew refused' } });
    render(<IDevIDTable idevids={[row()]} onIDevIDChange={onChange} />);
    fireEvent.click(screen.getByText('Renew Certificate'));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    await settle();
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Error', description: 'renew refused', variant: 'destructive' }),
    );
    expect(service.generateIDevID).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
    expect(rejections).toEqual([]);
    await waitFor(() => expect((screen.getByRole('button', { name: 'Actions for This node' }) as HTMLButtonElement).disabled).toBe(false));
  });

  it('shows one message and leaves no unhandled rejection when revoke is refused', async () => {
    const onChange = vi.fn();
    service.deleteIDevIDCertificate.mockResolvedValue({ error: { message: 'revoke refused' } });
    render(<IDevIDTable idevids={[row()]} onIDevIDChange={onChange} />);
    fireEvent.click(screen.getByText('Revoke Certificate'));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    await settle();
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Error', description: 'revoke refused', variant: 'destructive' }),
    );
    expect(onChange).not.toHaveBeenCalled();
    expect(rejections).toEqual([]);
    await waitFor(() => expect((screen.getByRole('button', { name: 'Actions for This node' }) as HTMLButtonElement).disabled).toBe(false));
  });

  const refused = (message: string) => ({ success: true, data: { status: { success: false, message } } });
  const done = { success: true, data: { status: { success: true, message: 'ok' } } };

  // Waits for the action to end and returns the toasts it showed.
  const toastsAfter = async () => {
    await waitFor(() => expect(toast).toHaveBeenCalled());
    await settle();
    await waitFor(() => expect((screen.getByRole('button', { name: 'Actions for This node' }) as HTMLButtonElement).disabled).toBe(false));
    return toast.mock.calls.map(([t]) => t as { title: string; description: string });
  };

  it('stops renew at a delete whose status says it failed, and sends no generate', async () => {
    const onChange = vi.fn();
    service.deleteIDevID.mockResolvedValue(refused('no key to delete'));
    service.generateIDevID.mockResolvedValue(done);
    render(<IDevIDTable idevids={[row()]} onIDevIDChange={onChange} />);
    fireEvent.click(screen.getByText('Renew Certificate'));
    const shown = await toastsAfter();
    expect(shown).toEqual([expect.objectContaining({ title: 'Error', description: 'no key to delete' })]);
    expect(service.generateIDevID).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
    expect(rejections).toEqual([]);
  });

  it('shows the reason, not Success, when the renew generate status says it failed', async () => {
    const onChange = vi.fn();
    service.deleteIDevID.mockResolvedValue(done);
    service.generateIDevID.mockResolvedValue(refused('generate refused by the TPM'));
    render(<IDevIDTable idevids={[row()]} onIDevIDChange={onChange} />);
    fireEvent.click(screen.getByText('Renew Certificate'));
    const shown = await toastsAfter();
    expect(shown).toEqual([expect.objectContaining({ title: 'Error', description: 'generate refused by the TPM' })]);
    expect(service.generateIDevID).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
    expect(rejections).toEqual([]);
  });

  it('shows the reason, not Success, when the revoke status says it failed', async () => {
    const onChange = vi.fn();
    service.deleteIDevIDCertificate.mockResolvedValue(refused('no certificate installed'));
    render(<IDevIDTable idevids={[row()]} onIDevIDChange={onChange} />);
    fireEvent.click(screen.getByText('Revoke Certificate'));
    const shown = await toastsAfter();
    expect(shown).toEqual([expect.objectContaining({ title: 'Error', description: 'no certificate installed' })]);
    expect(onChange).not.toHaveBeenCalled();
    expect(rejections).toEqual([]);
  });

  it('saves no file and shows an error when the download answer says it failed without an error field', async () => {
    const createObjectURL = vi.fn(() => 'blob:x');
    Object.assign(window.URL, { createObjectURL, revokeObjectURL: vi.fn() });
    service.getIDevIDCertificate.mockResolvedValue({
      success: false,
      data: { certificate: { pem: '-----BEGIN CERTIFICATE-----' } },
    });
    render(<IDevIDTable idevids={[row()]} />);
    fireEvent.click(screen.getByText('Download Certificate'));
    expect(await toastsAfter()).toEqual([
      expect.objectContaining({
        title: 'Error',
        description: 'Failed to download certificate: the server refused the request',
        variant: 'destructive',
      }),
    ]);
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(rejections).toEqual([]);
  });

  it('shows Success for a renew and a revoke whose status says they succeeded', async () => {
    const onChange = vi.fn();
    service.deleteIDevID.mockResolvedValue(done);
    service.generateIDevID.mockResolvedValue(done);
    service.deleteIDevIDCertificate.mockResolvedValue(done);
    render(<IDevIDTable idevids={[row()]} onIDevIDChange={onChange} />);
    fireEvent.click(screen.getByText('Renew Certificate'));
    expect(await toastsAfter()).toEqual([expect.objectContaining({ title: 'Success' })]);
    toast.mockReset();
    fireEvent.click(screen.getByText('Revoke Certificate'));
    expect(await toastsAfter()).toEqual([expect.objectContaining({ title: 'Success' })]);
    expect(onChange).toHaveBeenCalledTimes(2);
  });
});
