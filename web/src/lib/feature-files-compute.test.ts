// @vitest-environment node
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { webPath } from './web-path'

// The compute pages, and the operations their real-server specs check.

const vmDetailSpecPath = path.resolve(process.cwd(), 'e2e/real-server/compute-vm-detail.spec.ts')
const containersSpecPath = path.resolve(process.cwd(), 'e2e/real-server/compute-containers.spec.ts')

function readSpec(name: string): string {
  const file = name === 'compute-vm-detail.spec.ts' ? vmDetailSpecPath : containersSpecPath
  return fs.readFileSync(file, 'utf8')
}

describe('compute files', () => {
  it('names page files that exist', () => {
    for (const page of [
      'src/app/(dashboard)/compute/vms/[id]/page.tsx',
      'src/app/(dashboard)/compute/snapshots/page.tsx',
      'src/app/(dashboard)/compute/snapshots/[snapshotId]/page.tsx',
      'src/app/(dashboard)/compute/migrations/page.tsx',
    ]) {
      expect(fs.existsSync(webPath(page)), page).toBe(true)
    }
  })

  it('each real-server spec checks the operations of its page', () => {
    const vmDetail = readSpec('compute-vm-detail.spec.ts')
    expect(vmDetail).toContain("'POST /api/v1/compute/vms/{id}/attest/verify'")
    const containers = readSpec('compute-containers.spec.ts')
    for (const op of [
      'GET /api/v1/compute/containers/{id}',
      'GET /api/v1/compute/containers/{id}/metrics',
      'POST /api/v1/compute/containers/{id}/exec',
      'POST /api/v1/compute/containers/{id}/attest',
    ]) {
      expect(containers, op).toContain(`'${op}'`)
    }
  })

  it('names the container detail page file', () => {
    const page = path.resolve(process.cwd(), 'src/app/(dashboard)/compute/containers/[id]/page.tsx')
    expect(fs.existsSync(page), 'src/app/(dashboard)/compute/containers/[id]/page.tsx').toBe(true)
  })
})
