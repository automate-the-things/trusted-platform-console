/**
 * PKCS#10 certificate request builder for an ECDSA P-256 key made with
 * WebCrypto. The browser has no CSR API, so the request is DER-encoded here:
 *
 *   CertificationRequest ::= SEQUENCE {
 *     certificationRequestInfo SEQUENCE {
 *       version       INTEGER 0,
 *       subject       Name (one RDN: CN as UTF8String),
 *       subjectPKInfo SubjectPublicKeyInfo (WebCrypto "spki" export),
 *       attributes    [0] IMPLICIT SET OF Attribute (empty) },
 *     signatureAlgorithm AlgorithmIdentifier (ecdsa-with-SHA256, no parameters),
 *     signature          BIT STRING (DER Ecdsa-Sig-Value) }
 */

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

// der returns a DER TLV with the given tag and the concatenated body.
function der(tag: number, ...body: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const content = concat(...body);
  let len: number[];
  if (content.length < 0x80) {
    len = [content.length];
  } else {
    const bytes: number[] = [];
    for (let n = content.length; n > 0; n = Math.floor(n / 256)) bytes.unshift(n % 256);
    len = [0x80 | bytes.length, ...bytes];
  }
  return concat(new Uint8Array([tag, ...len]), content);
}

// derUnsignedInteger encodes a big-endian unsigned value as a minimal DER INTEGER.
function derUnsignedInteger(raw: Uint8Array): Uint8Array {
  let i = 0;
  while (i < raw.length - 1 && raw[i] === 0) i++;
  const v = raw.slice(i);
  return der(0x02, v[0] & 0x80 ? concat(new Uint8Array([0]), v) : v);
}

/**
 * p1363ToDer converts a WebCrypto ECDSA signature (r || s, each the size of
 * the curve order) to the DER SEQUENCE { r INTEGER, s INTEGER } X.509 uses.
 */
export function p1363ToDer(sig: Uint8Array): Uint8Array {
  if (sig.length === 0 || sig.length % 2 !== 0) {
    throw new Error("ECDSA signature has an odd or zero length");
  }
  const half = sig.length / 2;
  return der(0x30, derUnsignedInteger(sig.slice(0, half)), derUnsignedInteger(sig.slice(half)));
}

function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function toPem(label: string, bytes: Uint8Array): string {
  const lines = toBase64(bytes).match(/.{1,64}/g) ?? [];
  return `-----BEGIN ${label}-----\n${lines.join("\n")}\n-----END ${label}-----\n`;
}

// AlgorithmIdentifier { ecdsa-with-SHA256 (1.2.840.10045.4.3.2) }, parameters absent (RFC 5758 §3.2).
const ECDSA_SHA256 = der(0x30, new Uint8Array([0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x04, 0x03, 0x02]));
// OBJECT IDENTIFIER id-at-commonName (2.5.4.3).
const OID_CN = new Uint8Array([0x06, 0x03, 0x55, 0x04, 0x03]);

/** buildCsrDer returns a DER PKCS#10 request for keys.publicKey with subject CN=commonName, signed with keys.privateKey. */
export async function buildCsrDer(keys: CryptoKeyPair, commonName: string): Promise<Uint8Array> {
  if (commonName.length === 0) throw new Error("certificate request needs a common name");
  const spki = new Uint8Array(await crypto.subtle.exportKey("spki", keys.publicKey));
  const cn = new TextEncoder().encode(commonName);
  const subject = der(0x30, der(0x31, der(0x30, OID_CN, der(0x0c, cn))));
  const info = der(0x30, new Uint8Array([0x02, 0x01, 0x00]), subject, spki, new Uint8Array([0xa0, 0x00]));
  const sig = new Uint8Array(
    await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, keys.privateKey, info),
  );
  const bitString = der(0x03, new Uint8Array([0]), p1363ToDer(sig));
  return der(0x30, info, ECDSA_SHA256, bitString);
}

/** buildCsrPem returns buildCsrDer as a PEM CERTIFICATE REQUEST. */
export async function buildCsrPem(keys: CryptoKeyPair, commonName: string): Promise<string> {
  return toPem("CERTIFICATE REQUEST", await buildCsrDer(keys, commonName));
}

/** privateKeyPem returns the key as an unencrypted PKCS#8 PEM. The key must be extractable. */
export async function privateKeyPem(key: CryptoKey): Promise<string> {
  return toPem("PRIVATE KEY", new Uint8Array(await crypto.subtle.exportKey("pkcs8", key)));
}
