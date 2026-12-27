import { describe, expect, it } from 'vitest';

import { buildPolicyYaml, type PolicyYamlInput } from './policy-yaml';

const base: PolicyYamlInput = {
  name: 'read-devices',
  tenantId: 'tenant-1',
  description: 'Lets operators read devices',
  effect: 'allow',
  actions: 'devices:read, devices:list',
  resources: 'devices/*',
};

describe('buildPolicyYaml', () => {
  it('writes a one-rule policy', () => {
    expect(buildPolicyYaml(base)).toBe(
      [
        'apiVersion: v1',
        'kind: Policy',
        'metadata:',
        '  name: "read-devices"',
        '  tenant: "tenant-1"',
        '  description: "Lets operators read devices"',
        'spec:',
        '  rules:',
        '    - name: rule-1',
        '      effect: allow',
        '      actions: ["devices:read", "devices:list"]',
        '      resources: ["devices/*"]',
      ].join('\n'),
    );
  });

  it('quotes a value with a colon, a hash or a quote so it cannot break the YAML', () => {
    const yaml = buildPolicyYaml({ ...base, name: 'a: b', description: 'say "hi" # not a comment' });
    expect(yaml).toContain('  name: "a: b"');
    expect(yaml).toContain('  description: "say \\"hi\\" # not a comment"');
  });

  it('writes an empty description as an empty string', () => {
    expect(buildPolicyYaml({ ...base, description: '' })).toContain('  description: ""');
  });

  it('trims each list entry and drops the empty ones', () => {
    const yaml = buildPolicyYaml({ ...base, actions: ' a , ,b,, ', resources: ' , ' });
    expect(yaml).toContain('      actions: ["a", "b"]');
    expect(yaml).toContain('      resources: []');
  });
});
