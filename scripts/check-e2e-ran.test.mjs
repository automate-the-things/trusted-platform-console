// Tests for scripts/check-e2e-ran.mjs (issue #1). Run: node --test scripts/check-e2e-ran.test.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const checker = path.join(path.dirname(fileURLToPath(import.meta.url)), 'check-e2e-ran.mjs');

function tmp(t) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'check-e2e-ran-'));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
}

/** Runs the checker on file; returns { code, out }. */
function run(file) {
  try {
    const out = execFileSync(process.execPath, [checker, 'suite', file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return { code: 0, out };
  } catch (err) {
    return { code: err.status, out: `${err.stdout}${err.stderr}` };
  }
}

function report(dir, tests) {
  const file = path.join(dir, 'report.json');
  const specs = tests.map((t, i) => ({ title: `spec ${i}`, tests: [t] }));
  fs.writeFileSync(file, JSON.stringify({ config: {}, suites: [{ title: 'a.spec.ts', specs, suites: [] }], errors: [] }));
  return file;
}

const passed = { status: 'expected', annotations: [], results: [{ status: 'passed' }] };
const skipped = (why) => ({ status: 'skipped', annotations: [{ type: 'skip', description: why }], results: [{ status: 'skipped' }] });

test('fails when the report is missing', (t) => {
  const r = run(path.join(tmp(t), 'none.json'));
  assert.equal(r.code, 1);
  assert.match(r.out, /is missing/);
});

test('fails on a broken report', (t) => {
  const file = path.join(tmp(t), 'report.json');
  fs.writeFileSync(file, '{"suites": [');
  const r = run(file);
  assert.equal(r.code, 1);
  assert.match(r.out, /not a readable JSON report/);
});

test('fails on a report with no tests', (t) => {
  const r = run(report(tmp(t), []));
  assert.equal(r.code, 1);
  assert.match(r.out, /no test ran/);
});

test('fails when every test was skipped, and prints the reasons', (t) => {
  const r = run(report(tmp(t), [skipped('no swtpm'), skipped('server has no DNS')]));
  assert.equal(r.code, 1);
  assert.match(r.out, /0 ran, 2 skipped/);
  assert.match(r.out, /skipped: a\.spec\.ts › spec 0: no swtpm/);
  assert.match(r.out, /no test ran/);
});

test('passes when one test ran, and prints skips and gap annotations', (t) => {
  const gap = { status: 'expected', annotations: [{ type: 'gap', description: 'swtpm missing' }], results: [{ status: 'passed' }] };
  const r = run(report(tmp(t), [passed, skipped('no route'), gap]));
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /2 ran, 1 skipped, of 3/);
  assert.match(r.out, /skipped: .*no route/);
  assert.match(r.out, /gap: a\.spec\.ts › spec 2: swtpm missing/);
});

test('a failed test counts as run: Playwright reports the failure', (t) => {
  const r = run(report(tmp(t), [{ status: 'unexpected', annotations: [], results: [{ status: 'failed' }] }]));
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /1 ran, 0 skipped/);
});
