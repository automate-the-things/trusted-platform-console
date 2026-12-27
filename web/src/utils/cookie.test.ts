import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { deleteCookie, getCookie, setCookie } from './cookie';

function clearCookies() {
  for (const pair of document.cookie.split('; ')) {
    document.cookie = `${pair.split('=')[0]}=; path=/; max-age=-1`;
  }
}

/** What setCookie hands the browser: a cookie's attributes cannot be read back. */
function written(...args: Parameters<typeof setCookie>): string {
  const write = vi.spyOn(document, 'cookie', 'set').mockImplementation(() => {});
  setCookie(...args);
  expect(write).toHaveBeenCalledTimes(1);
  return write.mock.calls[0][0];
}

beforeEach(clearCookies);
afterEach(() => {
  vi.restoreAllMocks();
  clearCookies();
});

describe('getCookie', () => {
  it('reads one cookie among several', () => {
    document.cookie = 'first=1; path=/';
    document.cookie = 'jwt=a.b.c; path=/';
    document.cookie = 'last=3; path=/';
    expect(getCookie('first')).toBe('1');
    expect(getCookie('jwt')).toBe('a.b.c');
    expect(getCookie('last')).toBe('3');
  });

  it('returns null for a missing cookie, also when another name ends with it', () => {
    expect(getCookie('jwt')).toBeNull();
    document.cookie = 'old_jwt=x; path=/';
    expect(getCookie('jwt')).toBeNull();
  });
});

describe('setCookie', () => {
  it('stores a cookie that getCookie reads', () => {
    setCookie('theme', 'dark');
    expect(getCookie('theme')).toBe('dark');
  });

  const expires = new Date('2027-01-02T03:04:05Z');
  it.each([
    ['no option', {}, 'n=v; path=/'],
    ['expires', { expires }, 'n=v; expires=Sat, 02 Jan 2027 03:04:05 GMT; path=/'],
    ['max-age', { 'max-age': 60 }, 'n=v; max-age=60; path=/'],
    ['a max-age of 0', { 'max-age': 0 }, 'n=v; max-age=0; path=/'],
    ['path', { path: '/admin' }, 'n=v; path=/admin'],
    ['domain', { domain: 'example.com' }, 'n=v; path=/; domain=example.com'],
    ['secure', { secure: true }, 'n=v; path=/; secure'],
    ['sameSite', { sameSite: 'Strict' as const }, 'n=v; path=/; samesite=Strict'],
  ])('writes the cookie with %s', (_name, options, want) => {
    expect(written('n', 'v', options)).toBe(want);
  });

  it('encodes the name and the value', () => {
    expect(written('a b', 'c;d=e')).toBe('a%20b=c%3Bd%3De; path=/');
  });
});

describe('deleteCookie', () => {
  it('removes that cookie and leaves the others', () => {
    setCookie('gone', '1');
    setCookie('kept', '2');
    deleteCookie('gone');
    expect(getCookie('gone')).toBeNull();
    expect(getCookie('kept')).toBe('2');
  });
});
