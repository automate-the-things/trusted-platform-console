// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// The bridge and port pages and their real-server specs.

const sdnPage = '(dashboard)/networking/sdn/page.tsx';
const portsPage = '(dashboard)/networking/ports/page.tsx';
const portActionsSpec = 'real-server/sdn-port-actions.spec.ts';
const bridgesSpec = 'real-server/sdn-bridges.spec.ts';

describe('SDN files', () => {
  it('names files that exist', () => {
    const sdnPagePath = path.resolve(process.cwd(), 'src/app/(dashboard)/networking/sdn/page.tsx');
    expect(fs.existsSync(sdnPagePath), sdnPage).toBe(true);
    const portsPagePath = path.resolve(process.cwd(), 'src/app/(dashboard)/networking/ports/page.tsx');
    expect(fs.existsSync(portsPagePath), portsPage).toBe(true);
    const portActionsSpecPath = path.resolve(process.cwd(), 'e2e/real-server/sdn-port-actions.spec.ts');
    expect(fs.existsSync(portActionsSpecPath), portActionsSpec).toBe(true);
    const bridgesSpecPath = path.resolve(process.cwd(), 'e2e/real-server/sdn-bridges.spec.ts');
    expect(fs.existsSync(bridgesSpecPath), bridgesSpec).toBe(true);
  });
});
