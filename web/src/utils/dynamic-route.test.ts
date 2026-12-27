import { describe, expect, it } from 'vitest';

import { resolveDynamicId } from './dynamic-route';

const PLACEHOLDER = '__placeholder__';

describe('resolveDynamicId', () => {
  it('returns the real parameter without reading the address', () => {
    expect(resolveDynamicId({ id: 'u-1' }, '/iam/users/other', 'users')).toBe('u-1');
  });

  it('returns the first value of an array parameter', () => {
    expect(resolveDynamicId({ zone: ['example.com', 'more'] }, '/x', 'dns', 'zone')).toBe('example.com');
  });

  it.each([
    ['the placeholder', { id: PLACEHOLDER }],
    ['an array with the placeholder', { id: [PLACEHOLDER] }],
    ['no parameter', {}],
    ['no parameters', null],
  ])('reads the segment after the parent from the address for %s', (_name, params) => {
    expect(resolveDynamicId(params, '/iam/users/u-2/edit', 'users')).toBe('u-2');
  });

  it('decodes a valid escape in the address', () => {
    expect(resolveDynamicId({ id: PLACEHOLDER }, '/iam/users/a%20b%2Fc', 'users')).toBe('a b/c');
  });

  it.each(['100%', '%zz', 'a%E0%A4%A'])('returns the malformed segment %s as it stands', (segment) => {
    expect(resolveDynamicId({ id: PLACEHOLDER }, `/iam/users/${segment}`, 'users')).toBe(segment);
  });

  it.each([
    ['the parent is not in the address', '/iam/groups/g-1'],
    ['nothing follows the parent', '/iam/users'],
    ['the address holds the placeholder too', `/iam/users/${PLACEHOLDER}`],
    ['there is no address', null],
  ])('returns an empty string when %s', (_name, pathname) => {
    expect(resolveDynamicId({ id: PLACEHOLDER }, pathname, 'users')).toBe('');
  });
});
