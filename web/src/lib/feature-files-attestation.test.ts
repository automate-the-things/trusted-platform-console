// @vitest-environment node
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// The event logs page and the real-server spec of the manifest reads.

describe('attestation files', () => {
  it('names files that exist', () => {
    const eventLogsPage = path.resolve(process.cwd(), 'src/app/(dashboard)/attestation/eventlogs/page.tsx')
    expect(fs.existsSync(eventLogsPage), 'src/app/(dashboard)/attestation/eventlogs/page.tsx').toBe(true)
    const manifestReadsSpec = path.resolve(process.cwd(), 'e2e/real-server/attestation-manifest-reads.spec.ts')
    expect(fs.existsSync(manifestReadsSpec), 'e2e/real-server/attestation-manifest-reads.spec.ts').toBe(true)
  })
})
