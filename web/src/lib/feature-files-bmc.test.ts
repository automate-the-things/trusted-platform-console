// @vitest-environment node
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// The BMC page, its real-server spec and the desktop BMC view.

describe('BMC files', () => {
  it('names files that exist', () => {
    const bmcPage = path.resolve(process.cwd(), 'src/app/(dashboard)/devices/bmc/page.tsx')
    expect(fs.existsSync(bmcPage), 'src/app/(dashboard)/devices/bmc/page.tsx').toBe(true)
    const bmcSpec = path.resolve(process.cwd(), 'e2e/real-server/bmc.spec.ts')
    expect(fs.existsSync(bmcSpec), 'e2e/real-server/bmc.spec.ts').toBe(true)
    const bmcView = path.resolve(process.cwd(), '..', 'cmd/platformctl/frontend/src/views/BMC.svelte')
    expect(fs.existsSync(bmcView), 'cmd/platformctl/frontend/src/views/BMC.svelte').toBe(true)
  })
})
