// @vitest-environment node
import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { webPath } from './web-path'

// The vTPM pages and their real-server template and import specs.

describe('vTPM files', () => {
  it('names files that exist', () => {
    for (const file of [
      'src/app/(dashboard)/devices/vtpm/templates/page.tsx',
      'e2e/real-server/vtpm-templates.spec.ts',
      'src/app/(dashboard)/devices/vtpm/page.tsx',
      'e2e/real-server/vtpm-bundle-import.spec.ts',
    ]) {
      expect(fs.existsSync(webPath(file)), file).toBe(true)
    }
  })
})
