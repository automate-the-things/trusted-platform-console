import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import DNSZoneDetailPage from '@/app/(dashboard)/networking/dns/[zone]/dns-zone-detail-client';
import { ok, refused, stubControlPlane, withControlPlane, type Answer } from '@/test/control-plane-fetch';
import type { DNSRecord } from '@/types/infrastructure';

import { DNSRecordForm } from './dns-record-form';

vi.mock('next/navigation', () => ({
  useParams: () => ({ zone: 'example.com' }),
  usePathname: () => '/networking/dns/example.com',
  useRouter: () => ({ back: vi.fn(), push: vi.fn() }),
}));

// An open Radix menu stalls later awaits in jsdom (see dns-record-table.test.tsx),
// so the menu renders as plain elements that are always shown.
vi.mock('@/components/ui/dropdown-menu', async () => {
  const { createElement, Fragment } = await import('react');
  type Props = { children?: ReactNode } & Record<string, unknown>;
  const passthrough = ({ children }: Props) => createElement(Fragment, null, children);
  return {
    DropdownMenu: passthrough,
    DropdownMenuTrigger: passthrough,
    DropdownMenuContent: ({ children }: Props) => createElement('div', { role: 'menu' }, children),
    DropdownMenuItem: ({ children, disabled, onSelect }: Props) =>
      createElement(
        'button',
        { role: 'menuitem', disabled: disabled as boolean | undefined, onClick: onSelect as (() => void) | undefined },
        children,
      ),
    DropdownMenuLabel: passthrough,
    DropdownMenuSeparator: () => createElement('hr'),
  };
});

const RECORDS = '/api/v1/dns/zones/example.com/records';
const OPS = [
  'GET /api/v1/dns/zones/{zone}',
  'POST /api/v1/dns/zones/{zone}/records',
  'PUT /api/v1/dns/zones/{zone}/records',
  'DELETE /api/v1/dns/zones/{zone}/records/{type}/{name}',
];

function routes(extra: Record<string, Answer> = {}): Record<string, Answer> {
  const capabilities = OPS.map((op) => ({ op, kind: 'route', enabled: true }));
  return {
    'GET /api/v1/capabilities': ok({ capabilities, total: OPS.length, enabled: OPS.length }),
    'GET /api/v1/dns/zones/example.com': ok({
      zone: {
        id: '1',
        name: 'example.com.',
        ttl: 3600,
        records: {
          aRecords: [{ name: 'www', value: '192.0.2.10', ttl: 300 }],
          mxRecords: [{ name: 'mail', value: 'mx.example.com', ttl: 600, priority: 5 }],
          soa: { name: 'root', mname: 'ns1.example.com', rname: 'admin.example.com', serial: 7, ttl: 900 },
        },
      },
    }),
    [`POST ${RECORDS}`]: ok({}),
    [`PUT ${RECORDS}`]: ok({}),
    ...extra,
  };
}

const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
const type = (label: string, value: string) => fireEvent.change(field(label), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
// Radix mirrors its select in a native one for forms; a change there is a choice.
const typeSelect = () => screen.getByRole('dialog').querySelector('select') as HTMLSelectElement;
const chooseType = (value: string) => fireEvent.change(typeSelect(), { target: { value } });

function shown() {
  return {
    name: field('Name').value,
    type: screen.getByRole('combobox', { name: 'Type' }).textContent,
    value: field('Value').value,
    ttl: field('TTL (seconds)').value,
  };
}
const EMPTY = { name: '', type: 'A', value: '', ttl: '3600' };

const dialogGone = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

async function openPage(extra?: Record<string, Answer>) {
  const sent = stubControlPlane(routes(extra));
  render(withControlPlane(<DNSZoneDetailPage />));
  const add = await screen.findByRole<HTMLButtonElement>('button', { name: 'Add Record' });
  await waitFor(() => expect(add.disabled).toBe(false));
  return sent;
}

function edit(recordName: string) {
  const row = screen.getByText(recordName).closest('tr') as HTMLElement;
  fireEvent.click(within(row).getByRole('menuitem', { name: 'Edit' }));
}

// The page puts the record menus behind an open dialog out of reach of roles,
// so the empty SRV fields are read after the type is chosen.
function expectEmptyForm() {
  expect(shown()).toEqual(EMPTY);
  chooseType('SRV');
  expect([field('Priority').value, field('Weight').value, field('Port').value]).toEqual(['', '', '']);
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('DNSRecordForm on the zone page', () => {
  it('opens empty after an edit that was saved', async () => {
    const sent = await openPage();
    edit('mail');
    expect(shown()).toEqual({ name: 'mail', type: 'MX', value: 'mx.example.com', ttl: '600' });
    type('Value', 'mx2.example.com');
    press('Update');
    await dialogGone();
    const put = sent.filter((r) => r.method === 'PUT');
    expect(put).toHaveLength(1);
    expect(JSON.stringify(put[0].body)).toContain('mx2.example.com');

    press('Add Record');
    expectEmptyForm();
  });

  it('opens empty after an edit that was cancelled', async () => {
    const sent = await openPage();
    edit('mail');
    type('Value', 'typed.example.com');
    press('Cancel');
    await dialogGone();

    press('Add Record');
    expectEmptyForm();
    expect(sent.some((r) => r.method === 'PUT')).toBe(false);
  });

  it('opens empty after a create', async () => {
    const sent = await openPage();
    press('Add Record');
    type('Name', 'new');
    type('Value', '192.0.2.99');
    type('TTL (seconds)', '120');
    press('Create');
    await dialogGone();
    expect(sent.filter((r) => r.method === 'POST')).toHaveLength(1);

    press('Add Record');
    expectEmptyForm();
  });

  it('shows the values of the second record after an edit of the first', async () => {
    await openPage();
    edit('www');
    expect(shown()).toEqual({ name: 'www', type: 'A', value: '192.0.2.10', ttl: '300' });
    press('Cancel');
    await dialogGone();

    edit('mail');
    expect(shown()).toEqual({ name: 'mail', type: 'MX', value: 'mx.example.com', ttl: '600' });
    expect(field('Priority').value).toBe('5');
  });

  it('offers no Edit for the SOA record', async () => {
    await openPage();
    const row = screen.getByText('root').closest('tr') as HTMLElement;
    expect(within(row).queryByRole('menuitem', { name: 'Edit' })).toBeNull();
    expect(row.textContent).toContain('SOA records cannot be edited here');
  });
});

const srv: DNSRecord = {
  id: 'SRV-_sip._tcp',
  name: '_sip._tcp',
  type: 'SRV',
  value: 'sip.example.com',
  ttl: 300,
  priority: 10,
  weight: 20,
};

function renderForm(record?: DNSRecord, extra?: Record<string, Answer>) {
  const sent = stubControlPlane(routes(extra));
  const onOpenChange = vi.fn();
  const onSuccess = vi.fn();
  const form = (r?: DNSRecord) =>
    withControlPlane(
      <DNSRecordForm zoneName="example.com" open onOpenChange={onOpenChange} onSuccess={onSuccess} record={r} />,
    );
  const { rerender } = render(form(record));
  return { sent, onOpenChange, onSuccess, show: (r: DNSRecord) => rerender(form(r)) };
}

const writes = (sent: { method: string }[]) => sent.filter((r) => r.method !== 'GET');

describe('DNSRecordForm SRV port', () => {
  it.each([
    ['create without a port', undefined, 'Create', ''],
    ['create with port 0', undefined, 'Create', '0'],
    ['edit without a port', srv, 'Update', ''],
    ['edit with port 0', srv, 'Update', '0'],
  ])('shows a message at the field and sends nothing on %s', async (_case, record, submit, port) => {
    const { sent } = renderForm(record);
    if (!record) {
      type('Name', '_sip._tcp');
      type('Value', 'sip.example.com');
      chooseType('SRV');
    }
    if (port) type('Port', port);
    fireEvent.submit(screen.getByRole('button', { name: submit }).closest('form') as HTMLFormElement);

    const message = await screen.findByText('An SRV record needs a port from 1 to 65535');
    expect(field('Port').getAttribute('aria-describedby')).toContain(message.id);
    expect(writes(sent)).toEqual([]);
  });

  it.each([
    ['create', undefined, 'Create', 'POST'],
    ['edit', srv, 'Update', 'PUT'],
  ])('on %s sends a valid port as typed', async (_mode, record, submit, method) => {
    const { sent, onSuccess } = renderForm(record);
    if (!record) {
      type('Name', '_sip._tcp');
      type('Value', 'sip.example.com');
      chooseType('SRV');
    }
    type('Port', '5060');
    press(submit);

    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    const [write] = writes(sent) as typeof sent;
    expect(write.method).toBe(method);
    expect(JSON.stringify(write.body)).toContain('"port":5060');
  });

  it('does not hold back another type for a port typed before', async () => {
    const { sent, onSuccess } = renderForm();
    type('Name', 'www');
    type('Value', '192.0.2.10');
    chooseType('SRV');
    type('Port', '0');
    chooseType('A');
    press('Create');

    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1));
    expect(writes(sent)).toHaveLength(1);
  });
});

describe('DNSRecordForm', () => {
  it('shows the values of a record that replaces another while open', () => {
    const { show } = renderForm({ id: 'a', name: 'www', type: 'A', value: '192.0.2.10', ttl: 300 });
    type('Value', '192.0.2.77');
    show({ id: 'b', name: 'alias', type: 'CNAME', value: 'www.example.com', ttl: 60 });
    expect(shown()).toEqual({ name: 'alias', type: 'CNAME', value: 'www.example.com', ttl: '60' });
  });

  it.each(['PTR', 'SOA'] as const)('does not open for a %s record', (recordType) => {
    renderForm({ id: 'x', name: 'root', type: recordType, value: 'v', ttl: 60 });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it("keeps the form open with the server's message when a create is refused", async () => {
    const { onOpenChange, onSuccess } = renderForm(undefined, { [`POST ${RECORDS}`]: refused(409, 'record exists') });
    type('Name', 'www');
    type('Value', '192.0.2.10');
    press('Create');

    expect(await screen.findByText(/record exists/)).toBeTruthy();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(onSuccess).not.toHaveBeenCalled();
    expect(field('Value').value).toBe('192.0.2.10');
  });
});
