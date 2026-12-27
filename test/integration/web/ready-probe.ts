import fs from 'fs';
import http from 'http';
import https from 'https';

/**
 * The reachability probe of the integration global setup (#1). The suite is
 * given a running server, so it checks that server's certificate against
 * the authority named in CA_FILE_ENV, or, when that is unset, against the
 * system's trust store.
 */

/** The environment variable with the path of a PEM file holding the certificate of the authority that issued the server's certificate. */
export const CA_FILE_ENV = 'BACKEND_CA_FILE';

export interface Probe {
  /** The HTTP status; 0 when nothing answered. */
  status: number;
  /** Why nothing answered. */
  error?: string;
  /** The TLS handshake refused the server's certificate. */
  certificate?: boolean;
}

/**
 * The content of the CA_FILE_ENV file; undefined when the variable is unset,
 * so that the system's trust store decides. Throws naming the path when the
 * file cannot be read.
 */
export function readCA(env: NodeJS.ProcessEnv = process.env): Buffer | undefined {
  const file = env[CA_FILE_ENV];
  if (!file) return undefined;
  try {
    return fs.readFileSync(file);
  } catch (err) {
    throw new Error(`[integration] ${CA_FILE_ENV}=${file} cannot be read: ${(err as Error).message}`);
  }
}

// The codes Node gives a refused peer certificate: OpenSSL's verify results
// (UNABLE_TO_VERIFY_LEAF_SIGNATURE, SELF_SIGNED_CERT_IN_CHAIN,
// CERT_HAS_EXPIRED, ...) and ERR_TLS_CERT_ALTNAME_INVALID for the host name.
const CERTIFICATE_CODE = /CERT|SELF_SIGNED|UNABLE_TO_(?:GET_ISSUER|VERIFY)|ALTNAME/;

/** GET url; over HTTPS the certificate is checked against ca, or the system's trust store without it. */
export function probe(url: string, ca?: Buffer, timeoutMs = 10_000): Promise<Probe> {
  return new Promise((resolve) => {
    const onResponse = (res: http.IncomingMessage) => {
      res.resume();
      resolve({ status: res.statusCode ?? 0 });
    };
    const req = url.startsWith('https://') ? https.get(url, ca ? { ca } : {}, onResponse) : http.get(url, onResponse);
    req.on('error', (err: NodeJS.ErrnoException) => {
      const code = err.code ?? '';
      resolve({ status: 0, error: code ? `${code}: ${err.message}` : err.message, certificate: CERTIFICATE_CODE.test(code) });
    });
    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`no answer within ${timeoutMs} ms`));
    });
  });
}

/** Why url gave no answer, for the error setup throws: a refused certificate names CA_FILE_ENV. */
export function noAnswer(url: string, p: Probe, env: NodeJS.ProcessEnv = process.env): string {
  if (p.certificate) {
    const file = env[CA_FILE_ENV];
    return file
      ? `the certificate of ${url} is not issued by the authority in ${CA_FILE_ENV}=${file} (${p.error})`
      : `the certificate of ${url} is not trusted by the system's trust store (${p.error}); set ${CA_FILE_ENV} to the PEM file of the authority that issued it`;
  }
  return `${url} answered nothing (${p.error ?? 'no error'})`;
}
