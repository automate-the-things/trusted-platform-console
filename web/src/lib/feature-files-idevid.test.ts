// @vitest-environment node
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// The IAK and identity pages and their real-server specs.

describe('IDevID files', () => {
  it('names files that exist', () => {
    const iakPageFile = path.resolve(process.cwd(), 'src/app/(dashboard)/devices/idevid/iak/page.tsx')
    expect(fs.existsSync(iakPageFile), 'src/app/(dashboard)/devices/idevid/iak/page.tsx').toBe(true)
    const identityPageFile = path.resolve(process.cwd(), 'src/app/(dashboard)/devices/idevid/identity/page.tsx')
    expect(fs.existsSync(identityPageFile), 'src/app/(dashboard)/devices/idevid/identity/page.tsx').toBe(true)
    const iakSpecFile = path.resolve(process.cwd(), 'e2e/real-server/idevid-iak.spec.ts')
    expect(fs.existsSync(iakSpecFile), 'e2e/real-server/idevid-iak.spec.ts').toBe(true)
    const identitySpecFile = path.resolve(process.cwd(), 'e2e/real-server/idevid-identity.spec.ts')
    expect(fs.existsSync(identitySpecFile), 'e2e/real-server/idevid-identity.spec.ts').toBe(true)
  })
})
