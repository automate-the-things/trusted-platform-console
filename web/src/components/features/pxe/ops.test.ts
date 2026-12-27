import { describe, expect, it } from 'vitest';

import { pxeErrorMessage } from './ops';

describe('pxeErrorMessage', () => {
  it.each([
    ['a thrown error', new Error('connection refused'), 'connection refused'],
    ['a refusal with a message', { success: false, error: { code: 409, message: 'already enrolled' } }, 'already enrolled'],
    ['a refusal with a text', { success: false, error: 'not found' }, 'not found'],
    ['a refusal without a message', { success: false, error: {} }, 'Unknown error'],
    ['a refusal without an error', { success: false }, 'Unknown error'],
    ['nothing', undefined, 'Unknown error'],
  ])('gives the text of %s', (_form, res, text) => {
    expect(pxeErrorMessage(res)).toBe(text);
  });
});
