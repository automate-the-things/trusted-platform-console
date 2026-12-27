// @vitest-environment node
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

import { webPath } from './web-path'

// The TPM pages and their browser specs. The EK/SRK writes run on the simulator
// with the confirm accepted, in a serial block of real-server/tpm-admin.spec.ts
// that puts the EK, its certificate and the SRK back.

const ekSrkSpec = path.resolve(process.cwd(), 'e2e', 'real-server', 'tpm-admin.spec.ts')

const pages = ['admin', 'credential', 'eventlog', 'keys', 'lockout', 'nvram', 'pcrs', 'quote', 'seal', 'status']
const specs = ['real-server/tpm-admin.spec.ts', 'real-server/tpm-ops.spec.ts', 'tpm-attestation.spec.ts']

describe('TPM files', () => {
  it('runs the EK/SRK writes for real in tpm-admin.spec.ts, with the confirm accepted', () => {
    const spec = fs.readFileSync(ekSrkSpec, 'utf8')
    expect(spec).toMatch(/test\.describe\('TPM admin EK and SRK writes on the simulator'/)
    expect(spec).toMatch(/mode: 'serial'/)
    expect(spec).toMatch(/test\.afterAll\(/)
    expect(spec).toMatch(/d\.accept\(\)/)
  })

  it('names pages and specs that exist', () => {
    for (const p of pages) {
      expect(fs.existsSync(webPath(`src/app/(dashboard)/tpm/${p}/page.tsx`)), p).toBe(true)
    }
    for (const s of specs) {
      expect(fs.existsSync(webPath(`e2e/${s}`)), s).toBe(true)
    }
  })
})
