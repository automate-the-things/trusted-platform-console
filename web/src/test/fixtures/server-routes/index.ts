import fs from 'node:fs'
import { webPath } from '@/lib/web-path'

// The routes the platform server serves, one `METHOD /path` for each line.
// routes.golden is an unchanged copy from the go-trusted-platform release that
// release.json names. `make check-standalone` fails when that release is not
// the SDK release of web/package.json, or when the copy was edited.
export const servedRoutes: ReadonlySet<string> = new Set(
  fs
    .readFileSync(webPath('src/test/fixtures/server-routes/routes.golden'), 'utf8')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l !== ''),
)
