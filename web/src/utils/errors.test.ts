import { describe, expect, it } from 'vitest';

import { errorMessage } from './errors';

describe('errorMessage', () => {
  it.each([
    ['an Error', new TypeError('disk full'), 'disk full'],
    ['a string', 'refused', 'refused'],
    ['an Error without a message', new Error(''), 'fallback'],
    ['an empty string', '', 'fallback'],
    ['undefined', undefined, 'fallback'],
    ['null', null, 'fallback'],
    ['another object', { message: 'not an Error' }, 'fallback'],
  ])('renders %s', (_name, err, want) => {
    expect(errorMessage(err, 'fallback')).toBe(want);
  });
});
