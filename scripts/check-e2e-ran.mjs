#!/usr/bin/env node
// Checks that a Playwright suite ran tests (issue #1). Each e2e script calls
// it after its suite with that suite's JSON report:
//
//   node scripts/check-e2e-ran.mjs <suite name> <report.json>
//
// It fails when the report is missing or unreadable, or when no test ran (a
// skipped test did not run). It prints the numbers of run and skipped tests,
// each skip reason, and every `gap` annotation: such a test passes without
// its main check. It does not judge pass or fail: the e2e script keeps
// Playwright's own exit status for that.

import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

/** Every test in a Playwright JSON report, with its spec's title path. */
function collect(suites, titles, out) {
  for (const suite of suites || []) {
    const path = suite.title ? [...titles, suite.title] : titles;
    for (const spec of suite.specs || []) {
      for (const test of spec.tests || []) {
        out.push({ title: [...path, spec.title].join(' › '), test });
      }
    }
    collect(suite.suites, path, out);
  }
  return out;
}

function annotations(test) {
  const all = [...(test.annotations || [])];
  for (const r of test.results || []) all.push(...(r.annotations || []));
  const seen = new Set();
  return all.filter((a) => {
    const key = `${a.type}\u0000${a.description ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Reads the report at file and returns { ok, lines }: lines is what to print,
 * ok is false when the report is missing, unreadable or holds no test that ran.
 */
export function checkReport(suite, file) {
  let report;
  try {
    report = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    const why = err.code === 'ENOENT' ? 'is missing' : `is not a readable JSON report (${err.message})`;
    return { ok: false, lines: [`e2e ${suite}: ${file} ${why}: the suite did not report`] };
  }
  if (!report || typeof report !== 'object' || !Array.isArray(report.suites)) {
    return { ok: false, lines: [`e2e ${suite}: ${file} is not a Playwright JSON report (no suites)`] };
  }
  const tests = collect(report.suites, [], []);
  const skipped = tests.filter((t) => t.test.status === 'skipped');
  const ran = tests.length - skipped.length;
  const lines = [`e2e ${suite}: ${ran} ran, ${skipped.length} skipped, of ${tests.length}`];
  for (const t of skipped) {
    const reasons = annotations(t.test).filter((a) => a.type === 'skip' || a.type === 'fixme');
    const why = reasons.map((a) => a.description).filter(Boolean).join('; ') || 'no reason given';
    lines.push(`  skipped: ${t.title}: ${why}`);
  }
  for (const t of tests) {
    for (const a of annotations(t.test).filter((x) => x.type === 'gap')) {
      lines.push(`  gap: ${t.title}: ${a.description || 'no description'}`);
    }
  }
  if (ran === 0) {
    lines.push(`e2e ${suite}: no test ran`);
    return { ok: false, lines };
  }
  return { ok: true, lines };
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const [suite, file] = process.argv.slice(2);
  if (!suite || !file) {
    console.error('usage: check-e2e-ran.mjs <suite name> <report.json>');
    process.exit(2);
  }
  const { ok, lines } = checkReport(suite, file);
  for (const l of lines) (ok ? console.log : console.error)(l);
  process.exit(ok ? 0 : 1);
}
