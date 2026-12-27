import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getBaseUrl } from './getBaseUrl';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('getBaseUrl in the browser', () => {
  it.each([
    ['with a port', 'https://console.example.com:8443/admin?x=1', 'https://console.example.com:8443'],
    ['without a port', 'http://console.example.com/admin', 'http://console.example.com'],
  ])('returns the origin %s', (_name, address, want) => {
    vi.stubGlobal('window', { location: new URL(address) });
    expect(getBaseUrl()).toBe(want);
  });
});

describe('getBaseUrl on the server', () => {
  beforeEach(() => {
    vi.stubGlobal('window', undefined);
    for (const name of ['VERCEL_URL', 'HOSTNAME', 'PORT']) vi.stubEnv(name, undefined);
    vi.stubEnv('NODE_ENV', 'test');
  });

  it.each([
    ['nothing', {}, 'http://localhost'],
    ['PORT', { PORT: '3000' }, 'http://localhost:3000'],
    ['HOSTNAME', { HOSTNAME: 'web-1' }, 'http://web-1'],
    ['NODE_ENV production', { NODE_ENV: 'production' }, 'https://localhost'],
    ['VERCEL_URL, before HOSTNAME', { VERCEL_URL: 'app.example.com', HOSTNAME: 'web-1' }, 'https://app.example.com'],
  ])('reads %s', (_name, env, want) => {
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
    expect(getBaseUrl()).toBe(want);
  });
});
