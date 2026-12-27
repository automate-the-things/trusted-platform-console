import { FullConfig } from '@playwright/test';
import http from 'http';
import https from 'https';

/** GET url and return its status; 0 when it cannot be reached. Self-signed certificates pass. */
function status(url: string): Promise<number> {
  return new Promise((resolve) => {
    const get = url.startsWith('https://') ? https.get : http.get;
    const req = get(url, { rejectUnauthorized: false }, (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    });
    req.on('error', () => resolve(0));
    req.setTimeout(10_000, () => {
      req.destroy();
      resolve(0);
    });
  });
}

/**
 * Global setup for the integration suite: it fails, so that no test runs,
 * when the server or the console cannot be reached (issue #1). The suite is
 * given its server in BACKEND_URL; it does not start the pinned release in
 * CORE_SERVER_DIR itself yet.
 */
async function globalSetup(config: FullConfig): Promise<void> {
  const backendURL = process.env.BACKEND_URL?.replace(/\/+$/, '');
  if (!backendURL) {
    throw new Error(
      '[integration] BACKEND_URL is not set: give the suite a running platform server. ' +
        `It does not start the pinned release in CORE_SERVER_DIR (${process.env.CORE_SERVER_DIR || 'not set'}) itself yet.`,
    );
  }
  const ready = `${backendURL}/health/ready`;
  const code = await status(ready);
  if (code !== 200) {
    throw new Error(`[integration] the server is not ready: ${ready} answered ${code || 'nothing'}`);
  }
  console.log(`[integration] server ready at ${backendURL}`);

  const baseURL = config.projects[0]?.use?.baseURL || backendURL;
  const page = await status(baseURL);
  if (page < 200 || page >= 400) {
    throw new Error(`[integration] the console cannot be reached: ${baseURL} answered ${page || 'nothing'}`);
  }
  console.log(`[integration] console at ${baseURL}`);

  process.env.TEST_BACKEND_URL = backendURL;
  process.env.TEST_FRONTEND_URL = baseURL;
}

export default globalSetup;
