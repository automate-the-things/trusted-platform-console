import fs from 'fs';
import https from 'https';
import path from 'path';

/**
 * The readiness probe of the real-server global setup (#1). It checks the
 * server's certificate against the authority platformd writes into its own
 * run directory: SERVER_CA_FILE holds the platform's issuing and root CA
 * (certificate-authority in platformd.test.yaml), the CAs that issue the
 * public webservice's certificate for localhost.
 */

/** Where platformd writes its CA bundle, relative to the directory it runs in. */
export const SERVER_CA_FILE = path.join('trusted-data', 'tls', 'ca-bundle.crt');

export interface Probe {
  /** The HTTP status; 0 when nothing answered. */
  status: number;
  /** Why nothing answered. */
  error?: string;
  /** The TLS handshake refused the server's certificate. */
  certificate?: boolean;
}

// The codes Node gives a refused peer certificate: OpenSSL's verify results
// (UNABLE_TO_VERIFY_LEAF_SIGNATURE, SELF_SIGNED_CERT_IN_CHAIN,
// CERT_HAS_EXPIRED, ...) and ERR_TLS_CERT_ALTNAME_INVALID for the host name.
const CERTIFICATE_CODE = /CERT|SELF_SIGNED|UNABLE_TO_(?:GET_ISSUER|VERIFY)|ALTNAME/;

/** GET url over HTTPS, trusting only the authority certificates in ca. */
export function probe(url: string, ca: string | Buffer, timeoutMs = 5_000): Promise<Probe> {
  return new Promise((resolve) => {
    const req = https.get(url, { ca }, (res) => {
      res.resume();
      resolve({ status: res.statusCode ?? 0 });
    });
    req.on('error', (err: NodeJS.ErrnoException) => {
      const code = err.code ?? '';
      resolve({ status: 0, error: code ? `${code}: ${err.message}` : err.message, certificate: CERTIFICATE_CODE.test(code) });
    });
    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`no answer within ${timeoutMs} ms`));
    });
  });
}

/**
 * probe against the CA bundle in caFile. While platformd has not written
 * the file yet the server is not ready: status 0, and the caller tries again.
 */
export async function probeWithCAFile(url: string, caFile: string, timeoutMs = 5_000): Promise<Probe> {
  let ca: Buffer;
  try {
    ca = fs.readFileSync(caFile);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    return { status: 0, error: code === 'ENOENT' ? `${caFile} is not written yet` : `${caFile}: ${(err as Error).message}` };
  }
  return probe(url, ca, timeoutMs);
}

/** The reason a probe that never answered 200 gives in setup's error. */
export function notReady(p: Probe | undefined, caFile: string): string {
  if (!p) return 'no probe ran';
  if (p.status) return `last answer ${p.status}`;
  if (p.certificate) return `the server's certificate is not issued by the authority in ${caFile}: ${p.error}`;
  return p.error ?? 'nothing answered';
}
