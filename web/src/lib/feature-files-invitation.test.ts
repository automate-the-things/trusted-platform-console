// @vitest-environment node
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// The invitation pages and their real-server specs.

describe('invitation files', () => {
  it('names files that exist', () => {
    const tenantPage = path.resolve(process.cwd(), 'src/app/(dashboard)/tenant/invitations/page.tsx')
    expect(fs.existsSync(tenantPage), 'src/app/(dashboard)/tenant/invitations/page.tsx').toBe(true)
    const joinPage = path.resolve(process.cwd(), 'src/app/auth/webauthn/page.tsx')
    expect(fs.existsSync(joinPage), 'src/app/auth/webauthn/page.tsx').toBe(true)
    const listSpec = path.resolve(process.cwd(), 'e2e/real-server/invitations.spec.ts')
    expect(fs.existsSync(listSpec), 'e2e/real-server/invitations.spec.ts').toBe(true)
    const acceptSpec = path.resolve(process.cwd(), 'e2e/real-server/invitation-accept.spec.ts')
    expect(fs.existsSync(acceptSpec), 'e2e/real-server/invitation-accept.spec.ts').toBe(true)
  })
})
