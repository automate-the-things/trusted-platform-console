import { test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

/*
 * The host programs some real-server specs need and the CI runner may not
 * have. global-setup starts platformd with this process's PATH, so a program
 * this process cannot find on PATH is one the server cannot run either.
 *
 * A test that needs one calls skipWithout with the reason returned here,
 * before it asks the server for the work the program does. When the program
 * is on PATH the test runs, and any failure stays a failure.
 */

const found = new Map<string, boolean>();

/** Whether an executable file `name` is in one of PATH's directories; checked once per name. */
export function onPath(name: string): boolean {
  let hit = found.get(name);
  if (hit === undefined) {
    hit = (process.env.PATH ?? '')
      .split(path.delimiter)
      .filter(Boolean)
      .some((dir) => {
        try {
          fs.accessSync(path.join(dir, name), fs.constants.X_OK);
          return fs.statSync(path.join(dir, name)).isFile();
        } catch {
          return false;
        }
      });
    found.set(name, hit);
  }
  return hit;
}

/** Why a vTPM bundle cannot be created on this host, or undefined when swtpm and swtpm_setup are on PATH. */
export function missingSwtpm(): string | undefined {
  const missing = ['swtpm', 'swtpm_setup'].filter((name) => !onPath(name));
  return missing.length ? `${missing.join(' and ')} not on PATH: the server cannot create a vTPM` : undefined;
}

/** Why a container cannot run on this host, or undefined when docker or podman is on PATH. */
export function missingContainerEngine(): string | undefined {
  return onPath('docker') || onPath('podman')
    ? undefined
    : 'neither docker nor podman on PATH: the server cannot run a container';
}

/** Skips the running test with reason when a host program it needs is missing; does nothing when reason is undefined. */
export function skipWithout(reason: string | undefined): void {
  test.skip(reason !== undefined, reason ?? '');
}
