import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { deriveDeviceStatus, HEARTBEAT_FRESHNESS_MS } from './device-status';

const NOW = new Date('2026-12-27T12:00:00Z');
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

describe('deriveDeviceStatus', () => {
  it.each(['quarantined', 'suspended', 'revoked'])('is disabled when %s, whatever the heartbeat', (state) => {
    for (const heartbeat of [ago(0), ago(HEARTBEAT_FRESHNESS_MS * 2), undefined]) {
      expect(deriveDeviceStatus(state, heartbeat)).toBe('disabled');
    }
  });

  it.each([
    ['unknown', 'a missing heartbeat', undefined],
    ['unknown', 'an unreadable heartbeat', 'yesterday-ish'],
    ['online', 'a heartbeat now', ago(0)],
    ['online', 'a heartbeat just inside five minutes', ago(5 * 60_000 - 1)],
    ['offline', 'a heartbeat five minutes old', ago(5 * 60_000)],
    ['offline', 'an old heartbeat', ago(24 * 3600_000)],
  ])('is %s for %s', (want, _name, heartbeat) => {
    expect(deriveDeviceStatus('active', heartbeat)).toBe(want);
  });
});
