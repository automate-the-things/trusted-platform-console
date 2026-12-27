import { describe, expect, it } from 'vitest';

import { isRecordType, toRecordType, UnsupportedRecordTypeError } from './dns-record-type';

describe('toRecordType', () => {
  it.each([
    'UNSPECIFIED', 'A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT', 'SRV', 'SOA', 'CAA',
    'TLSA', 'DNSKEY', 'DS', 'RRSIG', 'NSEC', 'NSEC3', 'NSEC3PARAM',
  ])('accepts %s', (type) => {
    expect(isRecordType(type)).toBe(true);
    expect(toRecordType(type)).toBe(type);
  });

  it.each(['PTR', 'a', ''])('throws the typed error for "%s"', (type) => {
    expect(isRecordType(type)).toBe(false);
    let thrown: unknown;
    try {
      toRecordType(type);
    } catch (err) {
      thrown = err;
    }
    expect(thrown).toBeInstanceOf(UnsupportedRecordTypeError);
    expect(thrown).toMatchObject({
      name: 'UnsupportedRecordTypeError',
      recordType: type,
      message: `record type ${type} is not in the DNS SDK contract`,
    });
  });
});
