import { describe, expect, it } from 'vitest';

import { baselineAge, baselineRegisters, baselineSourceLabel } from './pcr-baseline';

describe('baselineSourceLabel', () => {
  it.each([
    ['signed', 'Signed manifest'],
    ['tofu', 'Trust on first use'],
    ['imported', 'imported'],
  ])('labels %s', (source, want) => {
    expect(baselineSourceLabel(source)).toBe(want);
  });
});

describe('baselineAge', () => {
  const now = new Date('2026-12-27T12:00:00Z');

  it.each([
    ['2026-12-24T12:00:00Z', '3 days'],
    ['2026-12-27T10:00:00Z', '2 hours'],
  ])('gives the age of a baseline recorded at %s', (recordedAt, want) => {
    expect(baselineAge(recordedAt, now)).toBe(want);
  });

  it.each([undefined, '', 'not-a-date'])('gives a dash for %s', (recordedAt) => {
    expect(baselineAge(recordedAt, now)).toBe('—');
  });
});

describe('baselineRegisters', () => {
  it('lists the covered registers in number order', () => {
    expect(baselineRegisters({ values: { '14': 'cc', '0': 'aa', '7': 'bb' } })).toBe('PCR 0, 7, 14');
  });

  it('says so when no register is covered', () => {
    expect(baselineRegisters({ values: {} })).toBe('no PCRs');
  });
});
