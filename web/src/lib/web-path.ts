import path from 'node:path'

// webPath resolves rel against the working directory (web/ when the unit
// tests run) and throws when the result is not strictly inside it. A test that
// reads a web/ file through a variable path calls it, so that no test depends on
// a file outside this unit.
export function webPath(rel: string): string {
  const cwd = process.cwd()
  const result = path.resolve(cwd, rel)
  const r = path.relative(cwd, result)
  if (r === '' || r === '..' || r.startsWith('..' + path.sep) || path.isAbsolute(r)) {
    throw new Error(`webPath: ${JSON.stringify(rel)} does not resolve inside ${cwd}`)
  }
  return result
}
