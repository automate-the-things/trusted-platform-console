import { FullConfig } from '@playwright/test';
import { CA_FILE_ENV, noAnswer, probe, readCA } from './ready-probe';

/**
 * Global setup for the integration suite: it fails, so that no test runs,
 * when the server or the console cannot be reached (issue #1). The suite is
 * given its server in BACKEND_URL; it does not start the pinned release in
 * CORE_SERVER_DIR itself yet. Both are checked over TLS against the
 * authority in BACKEND_CA_FILE, or the system's trust store without it.
 */
async function globalSetup(config: FullConfig): Promise<void> {
  const backendURL = process.env.BACKEND_URL?.replace(/\/+$/, '');
  if (!backendURL) {
    throw new Error(
      '[integration] BACKEND_URL is not set: give the suite a running platform server. ' +
        `It does not start the pinned release in CORE_SERVER_DIR (${process.env.CORE_SERVER_DIR || 'not set'}) itself yet.`,
    );
  }
  const ca = readCA();
  const ready = `${backendURL}/health/ready`;
  const server = await probe(ready, ca);
  if (server.status !== 200) {
    throw new Error(
      `[integration] the server is not ready: ${server.status ? `${ready} answered ${server.status}` : noAnswer(ready, server)}`,
    );
  }
  console.log(`[integration] server ready at ${backendURL}${ca ? ` (authority ${process.env[CA_FILE_ENV]})` : ''}`);

  const baseURL = config.projects[0]?.use?.baseURL || backendURL;
  const page = await probe(baseURL, ca);
  if (page.status < 200 || page.status >= 400) {
    throw new Error(
      `[integration] the console cannot be reached: ${page.status ? `${baseURL} answered ${page.status}` : noAnswer(baseURL, page)}`,
    );
  }
  console.log(`[integration] console at ${baseURL}`);

  process.env.TEST_BACKEND_URL = backendURL;
  process.env.TEST_FRONTEND_URL = baseURL;
}

export default globalSetup;
