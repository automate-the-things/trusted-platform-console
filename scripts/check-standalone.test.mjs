// The repository's own check (issue #1), for what build/web.mk does not
// check. Run with `make check-standalone`; `make lint` runs it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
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

function tracked(...paths) {
  return run('git', ['ls-files', '--', ...paths]).split('\n').filter(Boolean);
}

const read = (file) => readFileSync(path.join(root, file), 'utf8');

// A dependency spec npm takes from the disk: file:, link: or a bare path.
const localSpec = /^(?:file|link|portal):|^(?:\.{1,2}|~)?\//;

// The local specs of a package.json, or of one entry of a lock file.
function localDeps(pkg) {
  const found = [];
  const walk = (specs) => {
    for (const [name, spec] of Object.entries(specs ?? {})) {
      if (spec && typeof spec === 'object') walk(spec);
      else if (typeof spec === 'string' && localSpec.test(spec)) found.push(`${name}@${spec}`);
    }
  };
  for (const kind of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies', 'overrides']) {
    walk(pkg[kind]);
  }
  return found;
}

// The packages a lock file takes from the disk.
function localLocked(lock) {
  return Object.entries(lock.packages ?? {}).flatMap(([at, entry]) => {
    const found = localDeps(entry);
    if (at !== '' && !at.startsWith('node_modules/')) found.push(at);
    if (entry.link || (entry.resolved && !/^https?:/.test(entry.resolved))) found.push(`${at} -> ${entry.resolved}`);
    return found;
  });
}

// The repository paths a relative path from the directory `from` names
// outside the unit `dir`; none when it stays inside the unit.
function outside(dir, from, relative) {
  const target = path.posix.join(from, relative);
  return target === dir || target.startsWith(`${dir}/`) ? [] : [target];
}

// A comment or a string literal of JavaScript; the second group is the string.
const literal = /\/\*[\s\S]*?\*\/|\/\/[^\n]*|(['"`])((?:\\.|(?!\1)[^\\])*)\1/g;
const withoutComments = (text) => text.replace(literal, (m, quote) => (quote ? m : ''));
const strings = (code) => [...code.matchAll(literal)].map((m) => m[2]);

// Whether the repository holds no file at a path given from its root.
const missing = (p) => p.startsWith('..') || tracked(p).length === 0;

// The paths outside the unit that a configuration file at the unit's root
// names, in a string or in the arguments of path.join and path.resolve, and
// that the repository does not hold. Comments do not count.
function missingConfigPaths(dir, text) {
  const code = withoutComments(text);
  const joined = [...code.matchAll(/\b(?:join|resolve)\(([^()]*)\)/g)]
    .map((m) => path.posix.join(...strings(m[1])));
  const named = [...strings(code), ...joined].filter((p) => /^\.{1,2}(?:\/|$)/.test(p));
  return [...new Set(named.flatMap((p) => outside(dir, dir, p)))]
    .filter(missing);
}

// The paths outside the unit that a unit test joins to its working directory,
// the unit's root, and that the repository does not hold.
function missingTestPaths(dir, text) {
  const call = /\b(?:join|resolve)\(\s*process\.cwd\(\)((?:(['"`])(?:\\.|(?!\2)[^\\])*\2|[^()'"`])*)\)/g;
  const joined = [...withoutComments(text).matchAll(call)].map((m) => path.posix.join(...strings(m[1])));
  return [...new Set(joined.flatMap((p) => outside(dir, dir, p)))].filter(missing);
}

// The go-trusted-platform release that a package.json takes the SDK from.
function sdkRelease(pkg) {
  return /\/releases\/download\/([^/]+)\//.exec(pkg.dependencies?.['trusted-platform-sdk'] ?? '')?.[1];
}

// The CORE_SERVER_VERSION scripts/core-pins.sh sets.
function serverVersion(pins) {
  return /^export CORE_SERVER_VERSION=(\S*)$/m.exec(pins)?.[1];
}

// Why the SDK release of a package.json and the pinned server differ, or
// undefined: they are one release (gui-projects.md:81).
function versionMismatch(pkg, pins) {
  const sdk = sdkRelease(pkg);
  const server = serverVersion(pins);
  return sdk === `v${server}` ? undefined : `the SDK is ${sdk}, the server ${server}`;
}

// The e2e scripts that do not end their suite with scripts/check-e2e-ran.mjs:
// every script `npm run e2e` reaches through `npm run <name>` that runs
// `playwright test` must call the checker, and at least one must run.
function uncheckedSuites(pkg) {
  const scripts = pkg.scripts ?? {};
  if (!scripts.e2e) return ['e2e: no e2e script'];
  const seen = new Set();
  const queue = ['e2e'];
  while (queue.length) {
    const name = queue.shift();
    if (seen.has(name) || scripts[name] === undefined) continue;
    seen.add(name);
    for (const m of scripts[name].matchAll(/\bnpm run ([\w:.-]+)/g)) queue.push(m[1]);
  }
  const suites = [...seen].filter((n) => /\bplaywright test\b/.test(scripts[n]));
  if (suites.length === 0) return ['e2e: runs no playwright test'];
  return suites.filter((n) => !/check-e2e-ran\.mjs/.test(scripts[n])).map((n) => `${n}: does not call check-e2e-ran.mjs`);
}

// The directories whose package.json defines e2e: the units that run, and the
// integration suite (a test unit once its lock file exists, issue #1).
function e2eDirs() {
  return [...new Set([...unitsOn(), 'test/integration/web'])]
    .filter((dir) => JSON.parse(read(`${dir}/package.json`)).scripts?.e2e);
}

// The imports of a source file that leave the unit.
function importsOutside(dir, file, text) {
  const specifier = /(?:\b(?:from|import|require)|\.(?:mock|doMock|unmock|importActual|importMock))\s*\(?\s*(['"`])([^'"`\n]+)\1/g;
  return [...text.matchAll(specifier)].map((m) => m[2]).flatMap((spec) => {
    if (/^(?:file:|\/)/.test(spec)) return [spec];
    return /^\.{1,2}(?:\/|$)/.test(spec) ? outside(dir, path.posix.dirname(file), spec) : [];
  });
}

test('the Makefile builds at least one unit', () => {
  assert.notDeepEqual(unitsOn(), []);
});

test('no unit that runs has a dependency on a local path (gui-projects.md §3)', () => {
  for (const dir of unitsOn()) {
    assert.deepEqual(localDeps(JSON.parse(read(`${dir}/package.json`))), [], `${dir}/package.json`);
    assert.deepEqual(localLocked(JSON.parse(read(`${dir}/package-lock.json`))), [], `${dir}/package-lock.json`);
  }
});

test('no build or test configuration names a path the repository does not hold', () => {
  for (const dir of unitsOn()) {
    const configs = tracked(dir).filter((f) => path.posix.dirname(f) === dir
      && /^(?:.*\.config\.[cm]?[jt]s|tsconfig.*\.json)$/.test(path.posix.basename(f)));
    assert.notDeepEqual(configs, [], dir);
    for (const f of configs) assert.deepEqual(missingConfigPaths(dir, read(f)), [], f);
  }
});

test('no unit test reads a path the repository does not hold', () => {
  for (const dir of unitsOn()) {
    for (const f of tracked(dir).filter((f) => /\.test\.[cm]?[jt]sx?$/.test(f))) {
      assert.deepEqual(missingTestPaths(dir, read(f)), [], f);
    }
  }
});

test('the server routes fixture is the unchanged copy of the SDK release', () => {
  const fixture = 'web/src/test/fixtures/server-routes';
  const { release, sha256 } = JSON.parse(read(`${fixture}/release.json`));
  assert.equal(release, sdkRelease(JSON.parse(read('web/package.json'))),
    `${fixture} is not from the SDK release: copy routes.golden of that release and update release.json`);
  assert.equal(createHash('sha256').update(read(`${fixture}/routes.golden`)).digest('hex'), sha256,
    `${fixture}/routes.golden is not the file release.json names`);
});

test('the SDK and the pinned server are one release', () => {
  const pins = read('scripts/core-pins.sh');
  for (const dir of unitsOn()) {
    const pkg = JSON.parse(read(`${dir}/package.json`));
    if (sdkRelease(pkg)) assert.equal(versionMismatch(pkg, pins), undefined, `${dir}/package.json`);
  }
});

test('each e2e suite ends with the check that tests ran', () => {
  const dirs = e2eDirs();
  assert.ok(dirs.includes('web'), 'web/package.json defines no e2e script');
  for (const dir of dirs) {
    assert.deepEqual(uncheckedSuites(JSON.parse(read(`${dir}/package.json`))), [], `${dir}/package.json`);
  }
});

test('the release and e2e checks report what is wrong', async (t) => {
  const pkg = (v) => ({ dependencies: { 'trusted-platform-sdk': `https://github.com/o/r/releases/download/v${v}/sdk-${v}.tgz` } });
  const pins = (v) => `export CORE_REPO=o/r\nexport CORE_SERVER_VERSION=${v}\n`;
  await t.test('one release', () => assert.equal(versionMismatch(pkg('0.2.99-alpha'), pins('0.2.99-alpha')), undefined));
  await t.test('SDK and server differ', () => {
    assert.equal(versionMismatch(pkg('0.2.99-alpha'), pins('0.2.98-alpha')), 'the SDK is v0.2.99-alpha, the server 0.2.98-alpha');
    assert.notEqual(versionMismatch(pkg('0.2.99-alpha'), pins('none')), undefined);
  });
  const check = 'node ../scripts/check-e2e-ran.mjs mocked r.json';
  await t.test('every suite checked', () => {
    assert.deepEqual(uncheckedSuites({ scripts: {
      e2e: 'npm run e2e:a && npm run e2e:b', 'e2e:a': `playwright test; s=$?; ${check} || exit 1; exit $s`, 'e2e:b': `playwright test -c b.ts; ${check}`,
    } }), []);
  });
  await t.test('a suite without the check', () => {
    assert.deepEqual(uncheckedSuites({ scripts: { e2e: 'playwright test' } }), ['e2e: does not call check-e2e-ran.mjs']);
    assert.deepEqual(uncheckedSuites({ scripts: { e2e: 'npm run e2e:a && npm run e2e:b', 'e2e:a': `playwright test; ${check}`, 'e2e:b': 'playwright test -c b.ts' } }),
      ['e2e:b: does not call check-e2e-ran.mjs']);
  });
  await t.test('no suite at all', () => {
    assert.deepEqual(uncheckedSuites({ scripts: { e2e: 'echo none' } }), ['e2e: runs no playwright test']);
    assert.deepEqual(uncheckedSuites({ scripts: {} }), ['e2e: no e2e script']);
  });
});

test('no source file imports from outside its unit', () => {
  for (const dir of unitsOn()) {
    const sources = tracked(dir).filter((f) => /\.(?:[cm]?[jt]sx?|svelte|css)$/.test(f));
    assert.notDeepEqual(sources, [], dir);
    for (const f of sources) assert.deepEqual(importsOutside(dir, f, read(f)), [], f);
  }
});

// One fixture per kind of path: each check above must report it.
test('the checks report each kind of local path', async (t) => {
  const sdk = 'trusted-platform-sdk';
  const url = 'https://github.com/o/r/releases/download/v1.0.0/sdk-1.0.0.tgz';
  for (const spec of ['file:../sdk/javascript', 'link:../sdk/javascript', '../sdk/javascript', './sdk', '/opt/sdk', '~/sdk']) {
    await t.test(`package.json: ${spec}`, () => {
      assert.deepEqual(localDeps({ dependencies: { [sdk]: spec } }), [`${sdk}@${spec}`]);
      assert.deepEqual(localDeps({ overrides: { a: { [sdk]: spec } } }), [`${sdk}@${spec}`]);
    });
  }
  await t.test('package-lock.json: the root entry', () => {
    assert.deepEqual(localLocked({ packages: { '': { dependencies: { [sdk]: 'file:../sdk/javascript' } } } }),
      [`${sdk}@file:../sdk/javascript`]);
  });
  await t.test('package-lock.json: a linked package', () => {
    assert.deepEqual(localLocked({ packages: { [`node_modules/${sdk}`]: { resolved: '../sdk/javascript', link: true } } }),
      [`node_modules/${sdk} -> ../sdk/javascript`]);
  });
  await t.test('package-lock.json: a package outside node_modules', () => {
    assert.deepEqual(localLocked({ packages: { '../sdk/javascript': { version: '0.1.0' } } }), ['../sdk/javascript']);
  });
  await t.test('next.config.mjs: an alias', () => {
    assert.deepEqual(missingConfigPaths('web', 'const sdkPath = path.resolve(__dirname, "../sdk/javascript");'),
      ['sdk/javascript']);
  });
  await t.test('vitest.config.ts: an alias in path segments', () => {
    assert.deepEqual(missingConfigPaths('web', "alias: { sdk: path.resolve(__dirname, '..', 'sdk', 'javascript') }"),
      ['sdk/javascript']);
  });
  await t.test('a configuration path outside the repository', () => {
    assert.deepEqual(missingConfigPaths('web', "testDir: '../../go-trusted-platform/web'"), ['../go-trusted-platform/web']);
  });
  for (const code of ["path.resolve(process.cwd(), '..', 'docs', 'ui', 'matrix.md')",
    "path.join(process.cwd(), '../docs/ui/matrix.md')", "path.resolve(process.cwd(), 'src/(a)/../../../docs/ui/matrix.md')"]) {
    await t.test(`a unit test's read: ${code}`, () => {
      assert.deepEqual(missingTestPaths('web', code), ['docs/ui/matrix.md']);
    });
  }
  await t.test('the SDK release', () => {
    assert.equal(sdkRelease({ dependencies: { [sdk]: url } }), 'v1.0.0');
    assert.equal(sdkRelease({ dependencies: { [sdk]: '^1.0.0' } }), undefined);
  });
  for (const code of ["import { a } from '../../sdk/javascript/src';", "import '../../sdk/javascript/src';",
    "await import('../../sdk/javascript/src');", "vi.mock('../../sdk/javascript/src');"]) {
    await t.test(`a source import: ${code}`, () => {
      assert.deepEqual(importsOutside('web', 'web/src/a.ts', code), ['sdk/javascript/src']);
    });
  }
  await t.test('what is allowed is not reported', () => {
    const pinned = { dependencies: { [sdk]: url, a: '^1.0.0' }, overrides: { [sdk]: `$${sdk}` } };
    assert.deepEqual(localDeps(pinned), []);
    assert.deepEqual(localLocked({ packages: { '': pinned, [`node_modules/${sdk}`]: { resolved: url } } }), []);
    assert.deepEqual(missingConfigPaths('web', "// '../sdk/javascript'\na: './src', b: '../test/integration/web'"), []);
    assert.deepEqual(missingTestPaths('web', "// path.resolve(process.cwd(), '../x')\npath.resolve(process.cwd(), 'src/(a)/b.ts'); path.join(process.cwd(), '..', 'cmd/platformctl/frontend/src')"), []);
    assert.deepEqual(importsOutside('web', 'web/src/a/b.ts', "import x from '../c'; import y from '@/d';"), []);
  });
});

// .gitignore is the one list of build output; these are paths the units and
// build/web.mk write, which it must cover.
const buildOutput = [
  'node_modules/x',
  'cmd/platformctl/frontend/dist/index.html',
  'web/.next/x',
  'web/out/index.html',
  'web/dist/index.html',
  'playwright-report/index.html',
  'test-results/x',
  'build/trusted-platform-console-desktop-0.0.0.tar.gz',
  'build/trusted-platform-console-desktop-0.0.0.tar.gz.sha256',
  '.core/server/platformd',
];

test('.gitignore covers the build output', () => {
  for (const f of buildOutput) {
    assert.doesNotThrow(() => run('git', ['check-ignore', '-q', '--no-index', f]), f);
  }
});

test('no build output is committed', () => {
  const committed = run('git', ['ls-files', '-ci', '--exclude-standard']).split('\n').filter(Boolean);
  assert.deepEqual(committed, []);
});
