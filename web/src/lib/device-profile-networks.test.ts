import { describe, expect, it } from 'vitest';
import type { DeviceProfile } from 'trusted-platform-sdk';

import { networkPhaseRows, profileOverrides } from './device-profile-networks';

const profile = (over: Partial<DeviceProfile>) => over as DeviceProfile;

describe('networkPhaseRows', () => {
  it('lists the phases by name, each with the roles it is selected for', () => {
    const rows = networkPhaseRows(
      profile({
        networks: { spare: {}, prod: { static_ip: '192.0.2.5' }, onboard: {} },
        enrollment_network: 'onboard',
        post_enrollment_network: 'prod',
        failure_network: 'onboard',
      }),
    );
    expect(rows).toEqual([
      { name: 'onboard', config: {}, roles: ['enrollment', 'failure'] },
      { name: 'prod', config: { static_ip: '192.0.2.5' }, roles: ['post-enrollment'] },
      { name: 'spare', config: {}, roles: [] },
    ]);
  });

  it('is empty for a profile without networks', () => {
    expect(networkPhaseRows(profile({}))).toEqual([]);
  });
});

describe('profileOverrides', () => {
  const blank = { staticIp: '', ekSerial: '  ', macAddress: '' };

  it('is undefined when every input is blank', () => {
    expect(profileOverrides(blank)).toBeUndefined();
  });

  it('puts the static IP under the network the profile then uses after enrollment', () => {
    const overrides = profileOverrides({ ...blank, staticIp: ' 192.0.2.9 ' });
    expect(Object.keys(overrides ?? {}).sort()).toEqual(['networks', 'post_enrollment_network']);
    const rows = networkPhaseRows(profile(overrides ?? {}));
    expect(rows).toHaveLength(1);
    expect(rows[0].config).toEqual({ static_ip: '192.0.2.9' });
    expect(rows[0].roles).toContain('post-enrollment');
  });

  it('sends only the identifiers that are given, trimmed', () => {
    expect(profileOverrides({ ...blank, ekSerial: ' 01ab ' })).toEqual({ ek_serial: '01ab' });
    expect(profileOverrides({ ...blank, macAddress: ' 02:00:00:00:00:01 ' })).toEqual({
      mac_address: '02:00:00:00:00:01',
    });
  });
});
