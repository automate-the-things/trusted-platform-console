import { describe, expect, it } from 'vitest';
import { isNotFound } from './not-found';

describe('isNotFound', () => {
  it('is true for a 404 status', () => {
    expect(isNotFound({ status: 404, message: 'device 7 not found' })).toBe(true);
  });

  it('is false for any other status, whatever the message or code says', () => {
    expect(isNotFound({ status: 500, message: 'not found' })).toBe(false);
    expect(isNotFound({ status: 503, code: 'NOT_FOUND' })).toBe(false);
    expect(isNotFound({ status: 403, message: 'denied' })).toBe(false);
  });

  it('reads the NOT_FOUND code when no status came with the error', () => {
    expect(isNotFound({ code: 'NOT_FOUND' })).toBe(true);
    expect(isNotFound({ code: 'INTERNAL' })).toBe(false);
    expect(isNotFound({ message: 'not found' })).toBe(false);
  });

  it('is false for a thrown Error, a string, null and undefined', () => {
    expect(isNotFound(new Error('not found'))).toBe(false);
    expect(isNotFound('not found')).toBe(false);
    expect(isNotFound(null)).toBe(false);
    expect(isNotFound(undefined)).toBe(false);
  });
});
