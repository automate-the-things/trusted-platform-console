// @vitest-environment node
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { webPath } from './web-path';

// The browser specs that cover the server operations of the console. A spec
// that is renamed or deleted here takes the coverage of its page with it.

const mocked = [
  'kms',
  'networking',
  'platform',
  'tenant-management',
  'tenant',
  'tpm-attestation',
  'vtpm-runtime',
];

const realServer = [
  'attest-cert-record',
  'attestation-callers',
  'attestation-collect',
  'attestation-manifest-reads',
  'attestation-manifests',
  'attestation-quotes',
  'attestation-reports',
  'attestation-verdicts',
  'attestation-verify',
  'auth-port',
  'bmc',
  'ca-port',
  'compute-containers',
  'compute-migrations',
  'compute-port',
  'compute-vm-detail',
  'compute',
  'dashboard',
  'device-activate',
  'device-attestation',
  'device-find-config',
  'device-idevid-port',
  'device-lookup',
  'device-profile-assign',
  'device-profiles-port',
  'device-profiles',
  'device-templates',
  'device-vtpm-port',
  'devices-port',
  'devices',
  'dns',
  'eab',
  'gateway',
  'iam-access-port',
  'iam-apps-port',
  'iam-group-edit',
  'iam-groups-members',
  'iam-policies-apps',
  'iam-tokens-port',
  'iam-users-port',
  'idevid-iak',
  'idevid-identity',
  'invitation-accept',
  'invitations',
  'networking-zones',
  'ntp',
  'overlay-vnis',
  'overlay-vteps',
  'platform-config',
  'platform-daemon',
  'provisioning-sessions',
  'proxy-pools',
  'proxy-routes',
  'pxe',
  'registry-seeded',
  'sdn-bridges',
  'sdn-policies',
  'sdn-port-actions',
  'switch-harness',
  'tpm-admin',
  'tpm-ops',
  'vpn',
  'vtpm-bundle-detail',
  'vtpm-bundle-import',
  'vtpm-runtime',
  'vtpm-templates',
];

describe('browser spec files', () => {
  it('names only specs that exist', () => {
    const specs = [...mocked, ...realServer.map((name) => `real-server/${name}`)].map((name) => `e2e/${name}.spec.ts`);
    expect(specs.filter((file) => !fs.existsSync(webPath(file)))).toEqual([]);
  });
});
