import { describe, expect, it } from 'vitest';
import { formatPermissions, parsePermissions } from './permissions-text';

describe('parsePermissions', () => {
  it('trims entries and drops empty and repeated ones', () => {
    expect(parsePermissions(' read, write ,, read ,  , *')).toEqual(['read', 'write', '*']);
  });

  it('reads an empty or blank field as no permissions', () => {
    expect(parsePermissions('')).toEqual([]);
    expect(parsePermissions(' , ')).toEqual([]);
  });

  it('reads back the text it formats', () => {
    const permissions = ['iam:read', 'iam:write'];
    expect(parsePermissions(formatPermissions(permissions))).toEqual(permissions);
  });
});
