import { afterEach, describe, expect, it } from 'vitest';
import { decodeJWT, getUserFromToken } from './jwt';

/** A JWT whose payload is the UTF-8 JSON of claims, base64url without padding. */
function token(claims: Record<string, unknown>): string {
  const bytes = new TextEncoder().encode(JSON.stringify(claims));
  const binary = Array.from(bytes, (b) => String.fromCharCode(b)).join('');
  const payload = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `e30.${payload}.sig`;
}

describe('decodeJWT', () => {
  afterEach(() => {
    document.cookie = 'jwt=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
  });

  it('decodes an email with accented letters as UTF-8', () => {
    expect(decodeJWT(token({ sub: 'u1', email: 'ü@example.com' }))?.email).toBe('ü@example.com');
  });

  it('gives the signed-in user the accented email', () => {
    document.cookie = `jwt=${token({ sub: 'u1', email: 'ü@example.com' })}; path=/`;
    expect(getUserFromToken()?.email).toBe('ü@example.com');
  });

  it('gives no payload and no user for a malformed token', () => {
    expect(decodeJWT('not-a-token')).toBeNull();
    expect(decodeJWT('a.%%%.c')).toBeNull();
    // Bytes that are not UTF-8.
    expect(decodeJWT(`e30.${btoa('\xff\xfe').replace(/=+$/, '')}.sig`)).toBeNull();
    document.cookie = 'jwt=a.%%%.c; path=/';
    expect(getUserFromToken()).toBeNull();
  });
});
