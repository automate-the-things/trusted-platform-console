import type { Page, Route } from '@playwright/test';

/**
 * A mocked DNS service for the /api/v1/dns REST routes.
 *
 * It answers in the wire shape the trusted-platform-sdk reads: the platform
 * envelope `{ success, payload }` around the DNSService response message in
 * the proto JSON mapping. A zone id is a uint64 and so a decimal string, each
 * record type is its own camelCase list of the zone's RecordSet
 * (`aRecords`, `mxRecords`, ...), and a Record is `{ type: 'RECORD_TYPE_A',
 * a: { name, value, ttl } }`.
 *
 * The zones' RecordSets are the one source of truth: GetZone, ListRecords,
 * Resolve and the zone list read them, and AddRecord, UpdateRecord,
 * DeleteRecord and Register change them, so a page shows a write only when
 * it sent it and read it back.
 */

/** A record body of the proto RecordSet lists. */
export interface WireRecordBody {
  name: string;
  ttl: number;
  value?: string;
  priority?: number;
  weight?: number;
  port?: number;
  target?: string;
  [field: string]: unknown;
}

export interface WireSOA {
  name: string;
  mname: string;
  rname: string;
  serial: number;
  refresh: number;
  retry: number;
  expire: number;
  minimumTtl: number;
  ttl: number;
}

/** A proto RecordSet: `soa` and one list per record type (`aRecords`, ...). */
export interface WireRecordSet {
  soa?: WireSOA | null;
  [list: `${string}Records`]: WireRecordBody[] | undefined;
}

export interface WireZone {
  id: string;
  name: string;
  ttl: number;
  description?: string;
  internal: boolean;
  records: WireRecordSet | null;
}

export interface WireDNSSECStatus {
  enabled: boolean;
  zoneSigned: boolean;
  algorithm?: string;
  keySize?: string;
}

/** A proto Record: its type and one typed body, e.g. `{ type, a: {...} }`. */
export interface WireRecord {
  type: string;
  [body: string]: unknown;
}

export interface DNSMockState {
  zones: WireZone[];
  /** DNSSEC status per zone name; a zone without one answers unsigned. */
  dnssec: Record<string, WireDNSSECStatus>;
}

/** A zone `name` with an SOA, one NS record and the given lists. */
export function wireZone(
  name: string,
  records: Omit<WireRecordSet, 'soa'> = {},
  overrides: Partial<Omit<WireZone, 'records'>> = {},
): WireZone {
  return {
    id: '7',
    name,
    ttl: 3600,
    description: `Zone ${name}`,
    internal: true,
    records: {
      soa: {
        name,
        mname: `ns1.${name}`,
        rname: `hostmaster.${name}`,
        serial: 2026122701,
        refresh: 7200,
        retry: 900,
        expire: 1209600,
        minimumTtl: 300,
        ttl: 3600,
      },
      nsRecords: [{ name: '@', value: `ns1.${name}`, ttl: 3600 }],
      ...records,
    },
    ...overrides,
  };
}

/** The bare type of a proto RecordType name: 'RECORD_TYPE_MX' → 'MX'. */
function bareType(type: string): string {
  return type.replace(/^RECORD_TYPE_/, '');
}

function sameName(a: string, b: string): boolean {
  return a.replace(/\.$/, '').toLowerCase() === b.replace(/\.$/, '').toLowerCase();
}

/** The fully qualified name of record `name` in zone `zone`. */
function fqdnOf(name: string, zone: string): string {
  return name === '@' || name === '' ? zone : sameName(name.slice(-zone.length), zone) ? name : `${name}.${zone}`;
}

/** Every record of a RecordSet as proto Records, SOA excluded. */
export function wireRecords(set: WireRecordSet | null): WireRecord[] {
  if (!set) return [];
  const out: WireRecord[] = [];
  for (const [key, list] of Object.entries(set)) {
    if (key === 'soa' || !Array.isArray(list)) continue;
    const field = key.replace(/Records$/, '');
    for (const body of list) out.push({ type: `RECORD_TYPE_${field.toUpperCase()}`, [field]: body });
  }
  return out;
}

/** The RecordSet list key and body of a proto Record, or undefined. */
function recordParts(rec: WireRecord | undefined): { key: `${string}Records`; body: WireRecordBody } | undefined {
  if (!rec || typeof rec.type !== 'string') return undefined;
  const field = bareType(rec.type).toLowerCase();
  const body = rec[field];
  if (!body || typeof body !== 'object') return undefined;
  return { key: `${field}Records`, body: body as WireRecordBody };
}

function sameBody(a: WireRecordBody, b: WireRecordBody): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    if ((a[k] ?? 0) !== (b[k] ?? 0)) return false;
  }
  return true;
}

function ok(route: Route, payload: unknown): Promise<void> {
  return route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ code: 'OK', success: true, error: null, payload }),
  });
}

function fail(route: Route, status: number, code: string, error: string): Promise<void> {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify({ code, success: false, error }),
  });
}

const done = (message: string) => ({ success: true, message });

/**
 * Routes every /api/v1/dns/* request of `page` to a DNS service holding
 * `state`, and returns the state so a test can read what the writes did.
 */
export async function mockDNSApi(page: Page, state: DNSMockState): Promise<DNSMockState> {
  await page.route(
    (url) => url.pathname.startsWith('/api/v1/dns/'),
    async (route) => {
      const request = route.request();
      const method = request.method();
      const url = new URL(request.url());
      const parts = url.pathname
        .slice('/api/v1/dns/'.length)
        .split('/')
        .map((p) => decodeURIComponent(p));
      const body = (method === 'POST' || method === 'PUT' ? request.postDataJSON() : undefined) as
        | Record<string, unknown>
        | undefined;

      if (parts[0] === 'zones' && parts.length === 1 && method === 'GET') {
        return ok(route, { zones: state.zones });
      }

      if (parts[0] === 'zones' && parts.length === 1 && method === 'POST') {
        const name = String(body?.name ?? '');
        if (!name) return fail(route, 400, 'INVALID_ARGUMENT', 'zone name is required');
        if (state.zones.some((z) => sameName(z.name, name))) {
          return fail(route, 409, 'ALREADY_EXISTS', `zone ${name} already exists`);
        }
        const zone = wireZone(name, {}, {
          id: String(state.zones.length + 1),
          ttl: typeof body?.ttl === 'number' ? body.ttl : 3600,
          internal: body?.internal !== false,
        });
        state.zones = [...state.zones, zone];
        return ok(route, { status: done('zone created'), zone });
      }

      if (parts[0] === 'resolve' && method === 'GET') {
        const fqdn = url.searchParams.get('fqdn') ?? '';
        const type = url.searchParams.get('type') ?? '';
        const records = state.zones.flatMap((z) =>
          wireRecords(z.records).filter((r) => {
            const p = recordParts(r);
            return p && r.type === type && sameName(fqdnOf(p.body.name, z.name), fqdn);
          }),
        );
        return ok(route, { records, authoritative: records.length > 0 });
      }

      if (parts[0] === 'register' && method === 'POST') {
        const fqdn = String(body?.fqdn ?? '');
        const ip = String(body?.ip ?? '');
        const zone = state.zones
          .filter((z) => sameName(fqdn.slice(-z.name.replace(/\.$/, '').length), z.name))
          .sort((a, b) => b.name.length - a.name.length)[0];
        if (!zone || !ip) return fail(route, 400, 'INVALID_ARGUMENT', `no zone for ${fqdn}`);
        const label = fqdn.replace(/\.$/, '').slice(0, -zone.name.replace(/\.$/, '').length).replace(/\.$/, '');
        zone.records = zone.records ?? {};
        zone.records.aRecords = [...(zone.records.aRecords ?? []), { name: label || '@', value: ip, ttl: zone.ttl }];
        return ok(route, { status: done('registered'), zone });
      }

      if (parts[0] !== 'zones' || parts.length < 2) {
        return fail(route, 404, 'NOT_FOUND', `no DNS route ${method} ${url.pathname}`);
      }
      const zone = state.zones.find((z) => sameName(z.name, parts[1]));
      if (!zone) return fail(route, 404, 'NOT_FOUND', `zone ${parts[1]} not found`);
      const rest = parts.slice(2);

      if (rest.length === 0 && method === 'GET') return ok(route, { zone });

      if (rest.length === 0 && method === 'PUT') {
        if (typeof body?.ttl === 'number') zone.ttl = body.ttl;
        if (typeof body?.description === 'string') zone.description = body.description;
        return ok(route, { status: done('zone updated'), zone });
      }

      if (rest.length === 0 && method === 'DELETE') {
        state.zones = state.zones.filter((z) => z !== zone);
        return ok(route, { status: done('zone deleted') });
      }

      if (rest[0] === 'records' && rest.length === 1 && method === 'GET') {
        const type = url.searchParams.get('type');
        const records = wireRecords(zone.records).filter((r) => !type || r.type === type);
        return ok(route, { records });
      }

      if (rest[0] === 'records' && rest.length === 1 && method === 'POST') {
        const p = recordParts(body?.record as WireRecord | undefined);
        if (!p) return fail(route, 400, 'INVALID_ARGUMENT', 'record has no typed body');
        zone.records = zone.records ?? {};
        zone.records[p.key] = [...(zone.records[p.key] ?? []), p.body];
        return ok(route, { status: done('record added'), zone });
      }

      if (rest[0] === 'records' && rest.length === 1 && method === 'PUT') {
        const oldP = recordParts(body?.oldRecord as WireRecord | undefined);
        const newP = recordParts(body?.newRecord as WireRecord | undefined);
        if (!oldP || !newP) return fail(route, 400, 'INVALID_ARGUMENT', 'old and new record need a typed body');
        const list = zone.records?.[oldP.key] ?? [];
        const at = list.findIndex((b) => sameBody(b, oldP.body));
        if (at < 0 || !zone.records) return fail(route, 404, 'NOT_FOUND', 'old record not found');
        zone.records[oldP.key] = list.filter((_, i) => i !== at);
        zone.records[newP.key] = [...(zone.records[newP.key] ?? []), newP.body];
        return ok(route, { status: done('record updated'), zone });
      }

      if (rest[0] === 'records' && rest.length === 3 && method === 'DELETE') {
        const key = `${bareType(rest[1]).toLowerCase()}Records` as const;
        const list = zone.records?.[key] ?? [];
        const kept = list.filter((b) => !sameName(b.name, rest[2]));
        if (kept.length === list.length || !zone.records) {
          return fail(route, 404, 'NOT_FOUND', `no ${rest[1]} record ${rest[2]}`);
        }
        zone.records[key] = kept;
        return ok(route, { status: done('record deleted'), zone });
      }

      if (rest[0] === 'dnssec' && rest.length === 1 && method === 'GET') {
        return ok(route, { status: state.dnssec[zone.name] ?? { enabled: false, zoneSigned: false } });
      }

      if (rest[0] === 'sign' && rest.length === 1 && method === 'POST') {
        state.dnssec[zone.name] = { enabled: true, zoneSigned: true, algorithm: 'ECDSAP256SHA256', keySize: '256' };
        return ok(route, { status: done('zone signed'), zone });
      }

      return fail(route, 404, 'NOT_FOUND', `no DNS route ${method} ${url.pathname}`);
    },
  );
  return state;
}
