// Tests of the readiness probes of both end-to-end suites (#1):
// web/e2e/real-server/fixtures/ready-probe.ts and
// test/integration/web/ready-probe.ts. Each runs against a local TLS server
// whose authority and certificate are made here, in memory, with node:crypto
// (the toolchain image has no openssl CLI); no key or certificate file is
// committed. Node strips the modules' types.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

const root = path.resolve(import.meta.dirname, '..');
const realServer = await import(path.join(root, 'web/e2e/real-server/fixtures/ready-probe.ts'));
const integration = await import(path.join(root, 'test/integration/web/ready-probe.ts'));

// --- A minimal DER encoder, enough for an X.509 v3 certificate ---
function derLength(n) {
  if (n < 0x80) return Buffer.from([n]);
  const bytes = [];
  for (let x = n; x > 0; x >>= 8) bytes.unshift(x & 0xff);
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}
const tlv = (tag, ...parts) => {
  const body = Buffer.concat(parts);
  return Buffer.concat([Buffer.from([tag]), derLength(body.length), body]);
};
const seq = (...parts) => tlv(0x30, ...parts);
const set = (...parts) => tlv(0x31, ...parts);
const explicit = (n, ...parts) => tlv(0xa0 | n, ...parts);
const integer = (bytes) => tlv(0x02, bytes[0] & 0x80 ? Buffer.concat([Buffer.from([0]), bytes]) : bytes);
const bitString = (bytes) => tlv(0x03, Buffer.from([0]), bytes);
const octetString = (bytes) => tlv(0x04, bytes);
const TRUE = tlv(0x01, Buffer.from([0xff]));
function oid(dotted) {
  const [a, b, ...rest] = dotted.split('.').map(Number);
  const out = [40 * a + b];
  for (const v of rest) {
    const enc = [v & 0x7f];
    for (let x = v >> 7; x > 0; x >>= 7) enc.unshift(0x80 | (x & 0x7f));
    out.push(...enc);
  }
  return tlv(0x06, Buffer.from(out));
}
const utcTime = (d) => tlv(0x17, Buffer.from(`${d.toISOString().slice(2, 19).replace(/[-:T]/g, '')}Z`));
const name = (cn) => seq(set(seq(oid('2.5.4.3'), tlv(0x0c, Buffer.from(cn)))));
const extension = (id, critical, value) => seq(oid(id), ...(critical ? [TRUE] : []), octetString(value));
const ECDSA_SHA256 = seq(oid('1.2.840.10045.4.3.2'));

/** A PEM certificate for subjectKey, signed by issuerKey; a CA, or a leaf for localhost and 127.0.0.1. */
function certificate({ subject, issuer, subjectKey, issuerKey, ca }) {
  const now = Date.now();
  const extensions = ca
    ? [extension('2.5.29.19', true, seq(TRUE))]
    : [
        extension('2.5.29.19', true, seq()),
        extension('2.5.29.17', false, seq(tlv(0x82, Buffer.from('localhost')), tlv(0x87, Buffer.from([127, 0, 0, 1])))),
      ];
  const serial = crypto.randomBytes(8);
  serial[0] &= 0x7f;
  const tbs = seq(
    explicit(0, integer(Buffer.from([2]))),
    integer(serial),
    ECDSA_SHA256,
    name(issuer),
    seq(utcTime(new Date(now - 3_600_000)), utcTime(new Date(now + 86_400_000))),
    name(subject),
    subjectKey.export({ type: 'spki', format: 'der' }),
    explicit(3, seq(...extensions)),
  );
  const der = seq(tbs, ECDSA_SHA256, bitString(crypto.sign('sha256', tbs, issuerKey)));
  const b64 = der.toString('base64').replace(/.{1,64}/g, '$&\n');
  return `-----BEGIN CERTIFICATE-----\n${b64}-----END CERTIFICATE-----\n`;
}

function authority(cn) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  return { cn, privateKey, pem: certificate({ subject: cn, issuer: cn, subjectKey: publicKey, issuerKey: privateKey, ca: true }) };
}

// --- The local TLS server and the files the probes read ---
const issuer = authority('probe-test root');
const stranger = authority('probe-test other root');
let server;
let base;
let dir;
let issuerFile;
let strangerFile;

before(async () => {
  const leaf = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const cert = certificate({ subject: 'localhost', issuer: issuer.cn, subjectKey: leaf.publicKey, issuerKey: issuer.privateKey, ca: false });
  server = https.createServer({ key: leaf.privateKey.export({ type: 'pkcs8', format: 'pem' }), cert }, (req, res) => {
    res.statusCode = req.url === '/health/ready' ? 200 : 503;
    res.end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `https://localhost:${server.address().port}`;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ready-probe-test-'));
  issuerFile = path.join(dir, 'issuer.pem');
  strangerFile = path.join(dir, 'stranger.pem');
  fs.writeFileSync(issuerFile, issuer.pem);
  fs.writeFileSync(strangerFile, stranger.pem);
});

after(() => {
  server?.close();
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

// --- real-server: the CA bundle platformd writes into its run directory ---
test('real-server: the probe accepts the server with the authority that issued its certificate', async () => {
  const p = await realServer.probeWithCAFile(`${base}/health/ready`, issuerFile);
  assert.deepEqual(p, { status: 200 });
});

test('real-server: the probe refuses the server under another authority and says so', async () => {
  const p = await realServer.probeWithCAFile(`${base}/health/ready`, strangerFile);
  assert.equal(p.status, 0);
  assert.equal(p.certificate, true, p.error);
  const why = realServer.notReady(p, strangerFile);
  assert.match(why, /certificate is not issued by the authority in/);
  assert.ok(why.includes(strangerFile), why);
});

test('real-server: the server is not ready while its CA bundle is not written', async () => {
  const missing = path.join(dir, 'trusted-data', 'tls', 'ca-bundle.crt');
  const p = await realServer.probeWithCAFile(`${base}/health/ready`, missing);
  assert.equal(p.status, 0);
  assert.notEqual(p.certificate, true);
  assert.ok(realServer.notReady(p, missing).includes(`${missing} is not written yet`));
});

test('real-server: the CA bundle is where platformd writes it', () => {
  assert.equal(realServer.SERVER_CA_FILE, path.join('trusted-data', 'tls', 'ca-bundle.crt'));
});

// --- integration: the authority in BACKEND_CA_FILE, or the system's trust store ---
test('integration: the probe accepts the server with the authority in BACKEND_CA_FILE', async () => {
  const env = { [integration.CA_FILE_ENV]: issuerFile };
  assert.equal(integration.CA_FILE_ENV, 'BACKEND_CA_FILE');
  const p = await integration.probe(`${base}/health/ready`, integration.readCA(env));
  assert.deepEqual(p, { status: 200 });
});

test('integration: without BACKEND_CA_FILE the system trust store refuses the server, and the error names the variable', async () => {
  assert.equal(integration.readCA({}), undefined);
  const url = `${base}/health/ready`;
  const p = await integration.probe(url, undefined);
  assert.equal(p.status, 0);
  assert.equal(p.certificate, true, p.error);
  const why = integration.noAnswer(url, p, {});
  assert.match(why, /not trusted by the system's trust store/);
  assert.match(why, /set BACKEND_CA_FILE to the PEM file/);
  assert.doesNotMatch(why, /answered nothing/);
});

test('integration: under another authority the error names the variable and its file', async () => {
  const env = { [integration.CA_FILE_ENV]: strangerFile };
  const url = `${base}/health/ready`;
  const p = await integration.probe(url, integration.readCA(env));
  assert.equal(p.certificate, true, p.error);
  const why = integration.noAnswer(url, p, env);
  assert.ok(why.includes(`BACKEND_CA_FILE=${strangerFile}`), why);
});

test('integration: a BACKEND_CA_FILE that cannot be read stops setup with its path', () => {
  const missing = path.join(dir, 'no-such.pem');
  assert.throws(
    () => integration.readCA({ [integration.CA_FILE_ENV]: missing }),
    (e) => e instanceof Error && e.message.includes(`BACKEND_CA_FILE=${missing} cannot be read`),
  );
});

test('integration: a server that does not answer is not reported as a certificate', async () => {
  const closed = https.createServer();
  await new Promise((resolve) => closed.listen(0, '127.0.0.1', resolve));
  const url = `https://localhost:${closed.address().port}/health/ready`;
  await new Promise((resolve) => closed.close(resolve));
  const p = await integration.probe(url, integration.readCA({ [integration.CA_FILE_ENV]: issuerFile }));
  assert.equal(p.status, 0);
  assert.notEqual(p.certificate, true);
  assert.match(integration.noAnswer(url, p, {}), /answered nothing \(ECONNREFUSED/);
});
