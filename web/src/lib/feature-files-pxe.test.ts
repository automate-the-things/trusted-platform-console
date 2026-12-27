// @vitest-environment node
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// The PXE page, its device dialog and the real-server spec.

describe('PXE files', () => {
  it('names files that exist', () => {
    expect(fs.existsSync(path.resolve(process.cwd(), 'src/app/(dashboard)/networking/pxe/page.tsx'))).toBe(true)
    expect(fs.existsSync(path.resolve(process.cwd(), 'src/components/features/pxe/pxe-device-dialog.tsx'))).toBe(true)
    expect(fs.existsSync(path.resolve(process.cwd(), 'e2e/real-server/pxe.spec.ts'))).toBe(true)
  })
})
