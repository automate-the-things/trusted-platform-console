// @vitest-environment node
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { webPath } from './web-path';

// The platform pages and their real-server specs.

describe('platform files', () => {
  it('names files that exist', () => {
    for (const f of [
      'src/app/(dashboard)/platform/health/page.tsx',
      'src/app/(dashboard)/platform/services/page.tsx',
      'src/app/(dashboard)/platform/config/page.tsx',
      'e2e/real-server/platform-daemon.spec.ts',
      'e2e/real-server/platform-config.spec.ts',
    ]) {
      expect(fs.existsSync(webPath(f)), f).toBe(true);
    }
  });
});
