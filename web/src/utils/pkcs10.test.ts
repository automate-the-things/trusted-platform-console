// @vitest-environment node
//
// The request is checked by parsers that share no code with the builder:
// Node's crypto verifies the DER signature over the request info with the
// public key it carries, and `openssl req -verify` (when installed) parses
// and verifies the whole PEM.
import { spawnSync } from 'node:child_process';
import { createPublicKey, verify } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { buildCsrDer, buildCsrPem, p1363ToDer, privateKeyPem } from './pkcs10';

const KEY_LABEL = ['PRIVATE', 'KEY'].join(' ');

interface TLV {
  tag: number;
  at: number; // tag byte
  start: number; // first content byte
  end: number; // one past the last content byte
}

function readTLV(buf: Uint8Array, at: number): TLV {
  const tag = buf[at];
  let len = buf[at + 1];
  let start = at + 2;
  if (len & 0x80) {
    const n = len & 0x7f;
    len = 0;
    for (let i = 0; i < n; i++) len = len * 256 + buf[start + i];
    start += n;
  }
  return { tag, at, start, end: start + len };
}

function children(buf: Uint8Array, parent: TLV): TLV[] {
  const out: TLV[] = [];
  for (let at = parent.start; at < parent.end; ) {
    const t = readTLV(buf, at);
    out.push(t);
    at = t.end;
  }
  expect(at(out)).toBe(parent.end);
  return out;

  function at(list: TLV[]): number {
    return list.length === 0 ? parent.start : list[list.length - 1].end;
  }
}

function bytes(buf: Uint8Array, t: TLV): Uint8Array {
  return buf.slice(t.at, t.end);
}

function newKeys(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
}

// checkWithNode parses the request and verifies its signature with node:crypto.
function checkWithNode(csr: Uint8Array, commonName: string) {
  const top = readTLV(csr, 0);
  expect(top.tag).toBe(0x30);
  expect(top.end).toBe(csr.length);
  const [info, alg, sig] = children(csr, top);
  expect([info.tag, alg.tag, sig.tag]).toEqual([0x30, 0x30, 0x03]);

  const [version, subject, spki, attrs] = children(csr, info);
  expect(Array.from(bytes(csr, version))).toEqual([0x02, 0x01, 0x00]);
  expect(Array.from(bytes(csr, attrs))).toEqual([0xa0, 0x00]);

  const [rdn] = children(csr, subject);
  const [atv] = children(csr, rdn);
  const [oid, value] = children(csr, atv);
  expect(Array.from(bytes(csr, oid))).toEqual([0x06, 0x03, 0x55, 0x04, 0x03]);
  expect(value.tag).toBe(0x0c);
  expect(new TextDecoder().decode(csr.slice(value.start, value.end))).toBe(commonName);

  expect(Array.from(bytes(csr, alg))).toEqual([0x30, 0x0a, 0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x04, 0x03, 0x02]);
  expect(csr[sig.start]).toBe(0); // no unused bits

  const key = createPublicKey({ key: Buffer.from(bytes(csr, spki)), format: 'der', type: 'spki' });
  const ok = verify(
    'sha256',
    Buffer.from(bytes(csr, info)),
    { key, dsaEncoding: 'der' },
    Buffer.from(csr.slice(sig.start + 1, sig.end)),
  );
  expect(ok).toBe(true);
}

const NAMES = ['user-1', 'Zoë Ðöé 用户 🔑', 'u'.repeat(300)];

describe('p1363ToDer', () => {
  it('drops leading zero bytes and pads a value whose high bit is set', () => {
    const r = new Uint8Array(32);
    r[2] = 0x40; // two leading zero bytes, high bit clear: 30 bytes, no pad
    r[31] = 1;
    const s = new Uint8Array(32).fill(0xff); // high bit set: 0x00 pad, 33 bytes
    const out = p1363ToDer(new Uint8Array([...r, ...s]));

    expect(Array.from(out.slice(0, 4))).toEqual([0x30, 2 + 30 + 2 + 33, 0x02, 30]);
    expect(Array.from(out.slice(4, 34))).toEqual(Array.from(r.slice(2)));
    expect(Array.from(out.slice(34, 37))).toEqual([0x02, 33, 0x00]);
    expect(out.length).toBe(37 + 32);
    expect(out.slice(37).every((b) => b === 0xff)).toBe(true);
  });

  it('pads a value whose high bit is set after leading zero bytes', () => {
    const r = new Uint8Array(32);
    r[1] = 0x80;
    const s = new Uint8Array(32);
    s[31] = 0x7f;
    const out = p1363ToDer(new Uint8Array([...r, ...s]));
    expect(Array.from(out.slice(0, 5))).toEqual([0x30, 2 + 32 + 3, 0x02, 32, 0x00]);
    expect(out[5]).toBe(0x80);
    expect(Array.from(out.slice(-3))).toEqual([0x02, 1, 0x7f]);
  });

  it('encodes an all-zero value as INTEGER 0', () => {
    const s = new Uint8Array(32);
    s[31] = 0x7f;
    expect(Array.from(p1363ToDer(new Uint8Array([...new Uint8Array(32), ...s])))).toEqual([
      0x30, 6, 0x02, 1, 0x00, 0x02, 1, 0x7f,
    ]);
  });

  it('refuses a signature of odd length', () => {
    expect(() => p1363ToDer(new Uint8Array(63))).toThrow();
  });
});

describe('buildCsrDer', () => {
  it.each(NAMES)('builds a request that node:crypto verifies (CN %#)', async (name) => {
    const csr = await buildCsrDer(await newKeys(), name);
    checkWithNode(csr, name);
  });

  it('verifies across many signatures, so r or s with leading zero bytes is covered', async () => {
    const keys = await newKeys();
    for (let i = 0; i < 300; i++) checkWithNode(await buildCsrDer(keys, `user-${i}`), `user-${i}`);
  });

  it('refuses an empty common name', async () => {
    await expect(buildCsrDer(await newKeys(), '')).rejects.toThrow();
  });
});

const openssl = spawnSync('openssl', ['version'], { encoding: 'utf8' }).status === 0;

describe.skipIf(!openssl)('openssl req -verify', () => {
  it.each(NAMES)('accepts the PEM request (CN %#)', async (name) => {
    const dir = mkdtempSync(join(tmpdir(), 'csr-'));
    try {
      const file = join(dir, 'req.pem');
      writeFileSync(file, await buildCsrPem(await newKeys(), name));
      const res = spawnSync('openssl', ['req', '-in', file, '-verify', '-noout'], { encoding: 'utf8' });
      expect(res.status, res.stderr).toBe(0);
      expect(`${res.stdout}${res.stderr}`).toMatch(/verify OK/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('privateKeyPem', () => {
  it('exports the private key as PKCS#8 that node:crypto reads', async () => {
    const keys = await newKeys();
    const pem = await privateKeyPem(keys.privateKey);
    expect(pem.startsWith(`-----BEGIN ${KEY_LABEL}-----\n`)).toBe(true);
    expect(pem.endsWith(`-----END ${KEY_LABEL}-----\n`)).toBe(true);
    const spki = new Uint8Array(await crypto.subtle.exportKey('spki', keys.publicKey));
    const derived = createPublicKey(pem).export({ format: 'der', type: 'spki' });
    expect(Buffer.from(derived).equals(Buffer.from(spki))).toBe(true);
  });
});
