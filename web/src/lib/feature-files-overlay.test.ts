// @vitest-environment node
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// The VTEP and VNI pages and their real-server specs.

describe('overlay files', () => {
  it('names files that exist', () => {
    expect(
      fs.existsSync(path.resolve(process.cwd(), 'src/app/(dashboard)/networking/overlays/vteps/page.tsx')),
    ).toBe(true)
    expect(fs.existsSync(path.resolve(process.cwd(), 'e2e/real-server/overlay-vteps.spec.ts'))).toBe(true)
    expect(fs.existsSync(path.resolve(process.cwd(), 'src/app/(dashboard)/networking/overlays/page.tsx'))).toBe(true)
    expect(fs.existsSync(path.resolve(process.cwd(), 'e2e/real-server/overlay-vnis.spec.ts'))).toBe(true)
  })
})
