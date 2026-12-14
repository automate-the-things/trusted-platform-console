// The repository's own check (issue #1), for what build/web.mk does not
// check. Run with `make check-standalone`; `make lint` runs it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function run(cmd, args) {
  return execFileSync(cmd, args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

// The directories of the units that are not skipped, from the Makefile.
function unitsOn() {
  const units = run('make', ['-s', '--no-print-directory', '--eval',
    'print-units-on: ; @echo $(ALL_DIRS)', 'print-units-on']);
  return units.trim().split(/\s+/).filter(Boolean);
}

function fileDeps(dir) {
  const pkg = JSON.parse(readFileSync(path.join(root, dir, 'package.json'), 'utf8'));
  const deps = { ...pkg.dependencies, ...pkg.devDependencies, ...pkg.optionalDependencies };
  return Object.entries(deps)
    .filter(([, spec]) => typeof spec === 'string' && spec.startsWith('file:'))
    .map(([name, spec]) => `${name}@${spec}`);
}

test('the Makefile builds at least one unit', () => {
  assert.notDeepEqual(unitsOn(), []);
});

test('no unit that runs has a file: dependency (gui-projects.md §3)', () => {
  for (const dir of unitsOn()) {
    assert.deepEqual(fileDeps(dir), [], `${dir}/package.json`);
  }
});

test('no build output is committed', () => {
  const output = /(^|\/)(node_modules|\.next|out|playwright-report|test-results|\.core)\/|(^|\/)dist\/(?!\.gitkeep$)|^build\/.*\.tar\.gz/;
  const tracked = run('git', ['ls-files']).split('\n').filter(Boolean);
  assert.deepEqual(tracked.filter((f) => output.test(f)), []);
});
