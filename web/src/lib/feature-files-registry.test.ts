// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { webPath } from './web-path';

// The real-server registry spec and the desktop registry view.

describe('registry files', () => {
  it('names files that exist', () => {
    expect(fs.existsSync(webPath('e2e/real-server/registry-seeded.spec.ts'))).toBe(true);
    const view = path.resolve(process.cwd(), '..', 'cmd', 'platformctl', 'frontend', 'src', 'views', 'Registry.svelte');
    expect(fs.existsSync(view), view).toBe(true);
  });
});
