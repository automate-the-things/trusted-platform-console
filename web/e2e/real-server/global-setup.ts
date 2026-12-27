import { execFileSync, spawn } from 'child_process';
import { randomInt } from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { generateAttestationCA, loadAttestation, type AttestationMaterial } from './fixtures/soft-authenticator';
import { manifestSeedDir, SEED_DIR_ENV, seedManifests } from './fixtures/seed-manifests';
import { pickPorts, renderConfig } from './ports';
import { notReady, probeWithCAFile, SERVER_CA_FILE, type Probe } from './fixtures/ready-probe';

/**
 * Real-server Playwright global setup (#2034, epic #1665).
 *
 * Starts the pinned platform server (findPlatformd: the release
 * scripts/core-pins.sh names, unpacked into CORE_SERVER_DIR) in a fresh
 * temporary directory, serving this repository's built console (web/dist,
 * copied into the run directory's trusted-data/www), on the in-process TPM
 * simulator and the embedded in-memory quicbaas that platformd.test.yaml
 * configures, and waits until /health/ready answers 200. global-teardown.ts
 * stops it and removes the directory.
 *
 * If the daemon exits or never becomes ready, setup throws with the tail of
 * its log: the suite must fail on a server that does not start, never fall
 * back to mocks.
 */

export const DEFAULT_PORT = 18443;

/**
 * The variable that carries this run's TPM owner-hierarchy password to the
 * specs. `serve --init` clears the TPM and sets the owner-hierarchy auth to
 * the Security Officer PIN (its log: "Setting new Lockout, Endorsement and
 * Owner Hierarchy Authorizations"), which platformd.test.yaml would otherwise
 * generate and keep to itself. Setup passes a fresh PIN with
 * the documented --raw-so-pin flag, so a spec can give it where the TPM asks
 * for owner auth (NV define). Never a fixed value.
 */
export const OWNER_AUTH_ENV = 'E2E_TPM_OWNER_AUTH';

/** A fresh eight-digit PIN, the form platformd.test.yaml gives platform.so-pin. */
function runSoPin(): string {
  return String(randomInt(0, 100_000_000)).padStart(8, '0');
}

/** The TLS port the test daemon listens on; E2E_PORT overrides it. */
export function e2ePort(): number {
  const raw = process.env.E2E_PORT;
  const port = raw ? Number(raw) : DEFAULT_PORT;
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`E2E_PORT=${raw} is not a TCP port`);
  }
  return port;
}

/** Where setup records the daemon's pid and directory for teardown. */
export function stateFile(port: number): string {
  return path.join(os.tmpdir(), `platformd-e2e-${port}.json`);
}

export interface ServerState {
  pid: number;
  dir: string;
  log: string;
}

/** Where setup generates the WebAuthn attestation CA in a run directory. */
export function attestationDir(runDir: string): string {
  return path.join(runDir, 'webauthn-attestation');
}

/**
 * Where global setup puts the static e2e-init helper the compute specs pack
 * into their container image (fixtures/e2e-init, #2045).
 */
export function e2eInitPath(runDir: string): string {
  return path.join(runDir, 'e2e-init');
}

/** Where global setup records why the e2e-init helper could not be built. */
export function e2eInitErrorPath(runDir: string): string {
  return path.join(runDir, 'e2e-init.error');
}

/**
 * Builds the e2e-init helper with CGO_ENABLED=0 into the run directory. A
 * failed build does not stop the suite: its reason is written beside the
 * path, and the live container tests skip with it.
 */
function buildInitHelper(runDir: string): void {
  const src = path.join(import.meta.dirname, 'fixtures', 'e2e-init', 'main.go');
  try {
    execFileSync('go', ['build', '-trimpath', '-o', e2eInitPath(runDir), src], {
      cwd: REPO_ROOT,
      env: { ...process.env, CGO_ENABLED: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    const e = err as { stderr?: Buffer; message?: string };
    const reason = (e.stderr?.toString() || e.message || String(err)).trim();
    fs.writeFileSync(e2eInitErrorPath(runDir), `could not build the e2e-init helper: ${reason}`);
  }
}

/**
 * The attestation material of the daemon setup started on port, for a
 * test's SoftAuthenticator.
 */
export function runAttestation(port: number = e2ePort()): AttestationMaterial {
  const file = stateFile(port);
  if (!fs.existsSync(file)) {
    throw new Error(`[real-server] ${file} is missing: global-setup did not start platformd`);
  }
  const state = JSON.parse(fs.readFileSync(file, 'utf8')) as ServerState;
  return loadAttestation(attestationDir(state.dir));
}

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..', '..');

/** The console build the server serves: `npm run build` in web/ writes it. */
export const CONSOLE_DIST = path.join(REPO_ROOT, 'web', 'dist');

/**
 * The platformd binary to start. PLATFORMD_BIN wins when set. Otherwise the
 * release `make e2e` unpacks into CORE_SERVER_DIR: the .tar.gz holds one top
 * directory with bin/platformd, a bare-binary asset is CORE_SERVER_DIR/platformd.
 * None or more than one is an error that names CORE_SERVER_DIR.
 */
export function findPlatformd(env: NodeJS.ProcessEnv = process.env): string {
  if (env.PLATFORMD_BIN) {
    if (!fs.existsSync(env.PLATFORMD_BIN)) {
      throw new Error(`[real-server] PLATFORMD_BIN=${env.PLATFORMD_BIN} does not exist`);
    }
    return env.PLATFORMD_BIN;
  }
  const dir = env.CORE_SERVER_DIR;
  if (!dir) {
    throw new Error(
      '[real-server] CORE_SERVER_DIR is not set: `make e2e` sets it to .core/server, where CI unpacks the server release scripts/core-pins.sh pins (or set PLATFORMD_BIN)',
    );
  }
  const found: string[] = [];
  const bare = path.join(dir, 'platformd');
  if (fs.existsSync(bare) && fs.statSync(bare).isFile()) found.push(bare);
  let entries: fs.Dirent[] = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    throw new Error(`[real-server] CORE_SERVER_DIR=${dir} is not a readable directory`);
  }
  for (const e of entries) {
    const bin = path.join(dir, e.name, 'bin', 'platformd');
    if (e.isDirectory() && fs.existsSync(bin)) found.push(bin);
  }
  if (found.length !== 1) {
    throw new Error(
      `[real-server] CORE_SERVER_DIR=${dir} holds ${found.length === 0 ? 'no' : found.length} platformd (want exactly one */bin/platformd or platformd)${found.length ? ': ' + found.join(', ') : ''}`,
    );
  }
  return found[0];
}

/**
 * Copies the console build into the server's `home` (platformd.test.yaml:
 * trusted-data/www). The released server has no console of its own and
 * writes a default index page into an empty home, which would hide a
 * missing build: so a missing web/dist/index.html is an error.
 */
export function installConsole(runDir: string, dist: string = CONSOLE_DIST): void {
  requireConsole(dist);
  fs.cpSync(dist, path.join(runDir, 'trusted-data', 'www'), { recursive: true });
}

/** Throws when dist holds no console build (index.html). */
export function requireConsole(dist: string = CONSOLE_DIST): void {
  if (!fs.existsSync(path.join(dist, 'index.html'))) {
    throw new Error(`[real-server] ${dist}/index.html is missing: run \`npm run build\` in web/ first (\`npm run e2e\` does)`);
  }
}

const READY_TIMEOUT_MS = Number(process.env.E2E_READY_TIMEOUT_MS || 240_000);

function tail(file: string, lines = 40): string {
  try {
    return fs.readFileSync(file, 'utf8').split('\n').slice(-lines).join('\n');
  } catch {
    return '(no log)';
  }
}

async function globalSetup(): Promise<void> {
  const port = e2ePort();
  const binary = findPlatformd();
  requireConsole();

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'platformd-e2e-'));
  for (const sub of ['trusted-data/etc', 'trusted-data/log', 'trusted-data/quicbaas/wal', 'trusted-data/www', 'trusted-data/ovmf']) {
    fs.mkdirSync(path.join(dir, sub), { recursive: true });
  }
  // Blank firmware files platformd.test.yaml names as vtpm.ovmf-code and
  // vtpm.ovmf-vars: the runner has no OVMF package, and createBundle only
  // copies the vars template (Secure Boot off), so blank files are enough.
  for (const name of ['OVMF_CODE.fd', 'OVMF_VARS.fd']) {
    fs.writeFileSync(path.join(dir, 'trusted-data', 'ovmf', name), Buffer.alloc(4096));
  }
  installConsole(dir);
  // The WebAuthn attestation CA platformd.test.yaml names as
  // quicbaas.webauthn-attestation-roots-file (relative to dir).
  generateAttestationCA(attestationDir(dir));
  // BuildManifest needs a daemon-managed TPM session this daemon has not
  // (pkg/attestation/service/service.go:73-74), so the harness stores the
  // manifests the verify and delete specs act on as JSON files the daemon
  // seeds from SEED_DIR_ENV. Only a platformd built with the e2e_seed tag
  // reads that variable; the released binary (0.2.99-alpha) is not, so the
  // attestation-manifests, attestation-manifest-reads and attestation-verify
  // specs fail on it until the core project ships a way to seed them.
  seedManifests(dir);
  // The static binary the compute specs' container image runs (#2045).
  buildInitHelper(dir);
  const template = fs.readFileSync(path.join(import.meta.dirname, 'platformd.test.yaml'), 'utf8');
  // The public port from E2E_PORT and an internal port of its own, so the
  // two TLS listeners never bind one address.
  fs.writeFileSync(path.join(dir, 'config.yaml'), renderConfig(template, pickPorts(port)));

  const log = path.join(dir, 'platformd.log');
  const out = fs.openSync(log, 'a');
  // `serve` explicitly: --socket-path is a serve flag. The socket lives in
  // the run directory, never the daemon default under /run (#2034). gRPC
  // and QUIC off: the console uses REST only, and both gRPC TCP and QUIC
  // over the embedded quicbaas refuse to start without platform tokens or
  // mTLS (the IAM policy enforcement point is not implemented there).
  const socket = path.join(dir, 'platformd.sock');
  const soPin = runSoPin();
  const args = ['serve', '--config', 'config.yaml', '--init', '--raw-so-pin', soPin, '--socket-path', socket, '--enable-grpc=false', '--enable-quic=false'];
  // Workers start after global setup and inherit its environment.
  process.env[OWNER_AUTH_ENV] = soPin;
  const child = spawn(binary, args, {
    cwd: dir,
    env: { ...process.env, [SEED_DIR_ENV]: manifestSeedDir(dir) },
    detached: true,
    stdio: ['ignore', out, out],
  });
  fs.closeSync(out);
  child.unref();
  child.on('error', (err) => {
    fs.appendFileSync(log, `[real-server] spawn ${binary}: ${err.message}\n`);
  });
  if (!child.pid) {
    throw new Error(`[real-server] could not spawn ${binary}`);
  }
  // An object, not a let: the exit handler writes it from a callback.
  const status: { exited: number | null } = { exited: null };
  child.on('exit', (code, sig) => {
    status.exited = code ?? (sig ? 128 : -1);
  });

  const state: ServerState = { pid: child.pid, dir, log };
  fs.writeFileSync(stateFile(port), JSON.stringify(state));
  console.log(`[real-server] platformd pid ${child.pid} in ${dir}, waiting for /health/ready on ${port}`);

  // The probe trusts only the CAs platformd writes into its run directory;
  // until that file exists the server is not ready.
  const ready = `https://localhost:${port}/health/ready`;
  const caFile = path.join(dir, SERVER_CA_FILE);
  let last: Probe | undefined;
  const deadline = Date.now() + READY_TIMEOUT_MS;
  let failure: string;
  for (;;) {
    if (status.exited !== null) {
      // 127: the loader could not start it; the log names the library
      // (the release needs libcrypto.so.3 and glibc 2.34 or newer).
      failure = `platformd exited with ${status.exited} before ready${status.exited === 127 ? ' (a missing shared library? see the log)' : ''}`;
      break;
    }
    last = await probeWithCAFile(ready, caFile);
    if (last.status === 200) {
      console.log('[real-server] platformd ready');
      return;
    }
    if (Date.now() >= deadline) {
      failure = `${ready} not 200 after ${READY_TIMEOUT_MS} ms (${notReady(last, caFile)})`;
      break;
    }
    await new Promise((r) => setTimeout(r, 1_000));
  }
  const logTail = tail(log);
  await stopServer(port, { keepDir: true });
  throw new Error(`[real-server] ${failure}; log ${log}, tail:\n${logTail}`);
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/**
 * Stops the daemon setup started on port: SIGTERM to its process group, then
 * SIGKILL after 15 s, and removes its directory unless keepDir (a failed start
 * keeps it so the log can be read).
 */
export async function stopServer(port: number, opts: { keepDir?: boolean } = {}): Promise<void> {
  const file = stateFile(port);
  if (!fs.existsSync(file)) {
    return;
  }
  const state = JSON.parse(fs.readFileSync(file, 'utf8')) as ServerState;
  const signal = (sig: NodeJS.Signals) => {
    try {
      process.kill(-state.pid, sig);
    } catch {
      try {
        process.kill(state.pid, sig);
      } catch {
        // already gone
      }
    }
  };
  signal('SIGTERM');
  const deadline = Date.now() + 15_000;
  while (alive(state.pid) && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 250));
  }
  if (alive(state.pid)) {
    signal('SIGKILL');
  }
  fs.rmSync(file, { force: true });
  if (!opts.keepDir && !process.env.E2E_KEEP_DATA) {
    fs.rmSync(state.dir, { recursive: true, force: true });
  } else {
    console.log(`[real-server] kept ${state.dir}`);
  }
}

export default globalSetup;
