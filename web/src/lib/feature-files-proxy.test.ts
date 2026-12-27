// @vitest-environment node
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// The proxy routes and pools pages and their real-server specs.

describe('proxy files', () => {
  it('names files that exist', () => {
    const proxyPage = path.resolve(process.cwd(), 'src/app/(dashboard)/networking/proxy/page.tsx')
    expect(fs.existsSync(proxyPage), 'src/app/(dashboard)/networking/proxy/page.tsx').toBe(true)
    const proxyPoolsPage = path.resolve(process.cwd(), 'src/app/(dashboard)/networking/proxy/pools/page.tsx')
    expect(fs.existsSync(proxyPoolsPage), 'src/app/(dashboard)/networking/proxy/pools/page.tsx').toBe(true)
    const proxyRoutesSpec = path.resolve(process.cwd(), 'e2e/real-server/proxy-routes.spec.ts')
    expect(fs.existsSync(proxyRoutesSpec), 'e2e/real-server/proxy-routes.spec.ts').toBe(true)
    const proxyPoolsSpec = path.resolve(process.cwd(), 'e2e/real-server/proxy-pools.spec.ts')
    expect(fs.existsSync(proxyPoolsSpec), 'e2e/real-server/proxy-pools.spec.ts').toBe(true)
  })
})
