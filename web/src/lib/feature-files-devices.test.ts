// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// The device list and detail pages and their real-server spec.

describe('device files', () => {
  it('names files that exist', () => {
    expect(fs.existsSync(path.resolve(process.cwd(), 'src/app/(dashboard)/devices/[id]/page.tsx'))).toBe(true);
    expect(fs.existsSync(path.resolve(process.cwd(), 'src/app/(dashboard)/devices/page.tsx'))).toBe(true);
    expect(fs.existsSync(path.resolve(process.cwd(), 'e2e/real-server/devices.spec.ts'))).toBe(true);
  });
});
