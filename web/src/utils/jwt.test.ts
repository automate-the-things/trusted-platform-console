import { afterEach, describe, expect, it } from 'vitest';

import { decodeJWT, getTokenFromCookie, getUserFromToken } from './jwt';

function b64url(text: string): string {
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function token(claims: unknown): string {
  return `${b64url('{"alg":"none"}')}.${b64url(JSON.stringify(claims))}.sig`;
}

function signIn(value: string) {
  document.cookie = `jwt=${value}; path=/`;
}

afterEach(() => {
  document.cookie = 'jwt=; path=/; max-age=-1';
});

describe('decodeJWT', () => {
  // One claim per length of the omitted padding, and a payload whose base64
  // holds both characters that base64url replaces.
  it.each(['a', 'ab', 'abc', '~~~???>>>'])('decodes the payload of a valid token (%s)', (sub) => {
    expect(decodeJWT(token({ sub, exp: 5 }))).toEqual({ sub, exp: 5 });
  });

  it.each([
    ['one part', 'abc'],
    ['two parts', 'a.b'],
    ['four parts', `${token({ sub: 'x' })}.more`],
    ['a payload that is not base64', 'a.*!*.c'],
    ['a payload that is not JSON', `a.${b64url('not json')}.c`],
  ])('returns null for %s', (_name, value) => {
    expect(decodeJWT(value)).toBeNull();
  });
});

describe('getUserFromToken', () => {
  it('reads every claim of the token in the cookie', () => {
    const value = token({
      sub: 'u-1', email: 'a@example.com', tenant_id: 't-1', is_tenant_owner: true, roles: ['admin'],
    });
    signIn(value);
    expect(getTokenFromCookie()).toBe(value);
    expect(getUserFromToken()).toEqual({
      id: 'u-1', email: 'a@example.com', tenantId: 't-1', isTenantOwner: true, roles: ['admin'],
    });
  });

  it('takes the ID from user_id, and defaults the optional tenant and roles', () => {
    signIn(token({ user_id: 'u-2', email: 'b@example.com' }));
    expect(getUserFromToken()).toEqual({
      id: 'u-2', email: 'b@example.com', tenantId: null, isTenantOwner: false, roles: [],
    });
  });

  it.each([
    ['the ID', token({ email: 'a@example.com' })],
    ['the email', token({ sub: 'u-1' })],
    ['a readable payload', 'a.b'],
  ])('returns null for a token without %s', (_name, value) => {
    signIn(value);
    expect(getUserFromToken()).toBeNull();
  });

  it('returns null without a cookie', () => {
    expect(getTokenFromCookie()).toBeNull();
    expect(getUserFromToken()).toBeNull();
  });
});
