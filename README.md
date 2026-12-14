# trusted-platform-console

The web console and the desktop GUI of [go-trusted-platform](https://github.com/automate-the-things/go-trusted-platform).

| Path | What |
|---|---|
| `web/` | The web console (Next.js), its unit tests and its Playwright suites |
| `test/integration/web/` | The second Playwright suite |
| `cmd/platformctl/frontend/` | The desktop GUI front end (Svelte) |

The paths are the ones these directories have in go-trusted-platform, so a change written there applies here unchanged.

## Provenance

Imported from go-trusted-platform at commit `e3db832c0173a6e9253e3f961a20678068c06a52`. The history of these files before the import is in that repository.

## Status

Alpha. `make deps lint typecheck test build` builds and tests every unit that stands alone. The web console is skipped until go-trusted-platform releases its JavaScript SDK, and the end-to-end suites still need a released platform server (see Pending upstream releases).

## Build and test

The root `Makefile` names the units and includes `build/web.mk`, copied verbatim from the handbook templates (`software/conventions/gui-projects.md` §1, §1.1). Node, npm and Playwright are pinned in `scripts/tool-pins.sh`; each unit's `package.json` repeats them in `engines.node`, `packageManager` and `@playwright/test`.

| Unit | Directory | §1.1 scripts |
|---|---|---|
| `trusted-platform-console-desktop` | `cmd/platformctl/frontend/` | `lint`, `typecheck`, `test` (vitest), `build` |
| `trusted-platform-console-web` | `web/` (skipped: `core-sdk-unpublished`) | `lint` (ESLint), `typecheck`, `test`, `build`, `e2e` |

- The desktop unit's `lint` is `svelte-check --threshold warning`, a stopgap: the unit has no ESLint yet, and adding it means a lockfile change through `make lock`.
- Web's `npm test` now runs vitest (the unit tests). Its Playwright suite moved to `npm run e2e` (also `test:e2e`), which `make e2e` runs.
- `test/integration/web/` defines `e2e` but is not yet a `WEB_TEST_UNITS` entry: it has no `package-lock.json`, and `make lock` cannot create one while `make web-check` rejects a unit without it.
- In the toolchain image: `make deps lint typecheck test build e2e`, `make dist VERSION=<v>`, and `make lock`, the only way a `package-lock.json` changes. With no Node: `make web-check`, `make web-skips`, `make web-assets VERSION=<v>`, `make toolchain-hash`.
- `make check-standalone` (run by `make lint`): no unit that runs has a `file:` dependency, `.gitignore` covers the build output, and nothing tracked is ignored.

## Pending upstream releases

What go-trusted-platform must publish before every unit and suite runs here:

| Needed by | Artefact | Today |
|---|---|---|
| `web/` (deps, lint, typecheck, test, build) | `trusted-platform-sdk` (its JavaScript SDK, `sdk/javascript`, v0.1.0 when imported) as a versioned npm package or a release tarball with its sha256 | none: `web` is skipped (`core-sdk-unpublished`) |
| `web/e2e/` and `test/integration/web/` | a released `platformd` binary or container image, pinned by version and digest | none |

The `file:../sdk/javascript` dependency is gone from `web/package.json`, because that path does not exist here. `web/package-lock.json` still records it, and web's sources and e2e fixtures still import `trusted-platform-sdk`. Both wait for the published SDK package: once it exists, `web/package.json` names it by version or release URL, `make lock` regenerates `web/package-lock.json`, and the skip is removed. Until then `make lock` does not touch `web/`, because it runs only for units that are not skipped.
