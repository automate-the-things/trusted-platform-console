# Agent Identity — load first

**This project's agent is [`.claude/agents/trusted-platform-console.md`](.claude/agents/trusted-platform-console.md).
Load it before doing anything else.** It is the ONLY identity used in this
repository: every session, teammate, or subagent working here — including
cross-repo visitors — assumes the `agent-trusted-platform-console` identity for all git and
Gitea actions, exactly as if started locally in this project. The agent file
states where the signing key, token, and company standards live; the
handbook's conventions are the source of truth and are never duplicated here.

# Company Standards (AutomateTheThings)

This repository follows the AutomateTheThings handbook (`../handbook`). Its
conventions bind every change here; this file only adds what is specific to
this project.

# Engineering Standards

All coding, testing, error, API, SDK, configuration, observability and
security standards live in the handbook and BIND this project — read
them there; never copy them here:

- `../handbook/software/conventions/clean-code.md` — Clean-code principles (all
  languages): KISS/DRY/YAGNI/Boy Scout as bounded here, naming, function
  shape, comments, absence and failure
- `../handbook/software/conventions/go-style.md` — Go style (supersedes any local list)
- `../handbook/software/conventions/testing-guidelines.md` — TDD, coverage, mutation
  verification, race/timing rules
- `../handbook/software/conventions/errors.md`, `api-conventions.md`,
  `sdk-conventions.md`, `configuration.md`, `observability.md`,
  `security-review.md`
- `../handbook/software/conventions/sdlc.md` — GitHub Flow, §2a local review before
  every push, merge + both-sided branch deletion

# This project

The web console and the desktop GUI of go-trusted-platform, moved here at the
paths they had there (README, Provenance).

| Unit | What | Tooling |
|---|---|---|
| `web/` | Web console | Next.js, vitest (unit), Playwright (e2e) |
| `cmd/platformctl/frontend/` | Desktop GUI front end | Svelte, Vite, vitest |
| `test/integration/web/` | Second Playwright suite | needs a running server |

## Build and test

Everything goes through the root `Makefile`, which names the units and
includes `build/web.mk` (handbook `software/conventions/gui-projects.md` §1,
§1.1, copied verbatim; never edit it here). CI and `lane-verify` run the same
targets in the toolchain image.

- Units: `cmd/platformctl/frontend` (`trusted-platform-console-desktop`) and
  `web` (`trusted-platform-console-web`, skipped: `core-sdk-unpublished`).
- In the toolchain image: `make deps`, `lint`, `typecheck`, `test`, `build`,
  `e2e`, `dist VERSION=<v>`; `make lock` is the only way a
  `package-lock.json` changes.
- With no Node: `make web-check`, `make web-skips`,
  `make web-assets VERSION=<v>`, `make toolchain-hash`.
- `make check-standalone` (run by `make lint`): no unit that runs has a
  `file:` dependency, and no build output is committed.

Node, npm and Playwright are pinned in `scripts/tool-pins.sh` (copied
verbatim); each unit's `package.json` repeats them in `engines.node`,
`packageManager` and `@playwright/test`, and `make deps` checks they agree.

## Rules specific to this repository

- Nothing reaches outside this repository at build time. A dependency on
  go-trusted-platform (its SDK, its server) is a pinned released package,
  tarball, binary or image — never a `file:` path into a sibling checkout and
  never a vendored copy.
- A unit that cannot build yet is skipped with `WEB_SKIP.<name> :=
  core-sdk-unpublished` in the `Makefile`, the one reason (§1.1). "Pending upstream releases"
  below lists what go-trusted-platform must publish to remove it.
- Never commit build output (`node_modules/`, `.next/`, `dist/` beyond its
  `.gitkeep`, Playwright reports); `.gitignore` covers them.

## Pending upstream releases

What go-trusted-platform must publish before every unit and suite runs here:

| Needed by | Artefact | Today |
|---|---|---|
| `web/` (deps, lint, typecheck, test, build) | `trusted-platform-sdk` (its JavaScript SDK, `sdk/javascript`, v0.1.0 when imported) as a versioned npm package or a release tarball with its sha256 | none: `web` is skipped (`WEB_SKIP.trusted-platform-console-web`) |
| `web/e2e/` and `test/integration/web/` | a released `platformd` binary or container image, pinned by version and digest | none |
