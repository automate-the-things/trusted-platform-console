# Standalone build: engineering

> **Status: NORMATIVE** · Scope: building, checking and releasing this repository · Last verified: 2026-12-27
> Conflicts with this document are defects. Fix them here first.

This repository builds, tests and releases its user interfaces without a checkout of go-trusted-platform.

## Units

A unit is a directory with its own `package.json` and `package-lock.json`. The `Makefile` lists the units in `WEB_UNITS`, each as `<directory>:<name>`, and includes `build/web.mk`, which defines the targets.

| Unit | Directory | State |
|---|---|---|
| `trusted-platform-console-desktop` | `cmd/platformctl/frontend` | runs |
| `trusted-platform-console-web` | `web` | runs |

- A GUI unit is named after the repository, or after the repository and a suffix. Its name is also the name of its release file.
- `WEB_SKIP.<unit>` skips a unit. The only accepted value is `core-sdk-unpublished`. `make web-skips` prints every skip with its reason. No unit is skipped.
- Each unit builds into its own `dist/`, which `make dist` packs. `web/next.config.mjs` sets `distDir` for this: with `output: 'export'` it names the directory of the export, and the build itself stays in `web/.next/`.
- `WEB_TEST_UNITS` lists units that hold only tests. It is empty.
- `test/integration/web/` is not a unit yet. It has its own `package.json` with `lint`, `typecheck` and `e2e` scripts, but no lock file, and `make web-check` rejects a unit without one. It becomes `WEB_TEST_UNITS := test/integration/web:<name>` once its first lock file is committed ([issue #1](https://github.com/automate-the-things/trusted-platform-console/issues/1)).

## Targets

### Without Node

| Target | Does |
|---|---|
| `make web-check` | Checks the unit list, the unit names, the skips, and that each running unit has both package files |
| `make web-name` | Prints the repository name, which every GUI unit's name starts with |
| `make web-skips` | Prints each skipped unit and the reason |
| `make web-assets VERSION=<v>` | Prints the release file names for a version |
| `make toolchain-hash` | Prints the hash of the toolchain image's inputs |
| `make toolchain-image` | Prints the local image tag, `trusted-platform-console-toolchain:<hash>` |
| `make docker-build-toolchain` | Builds the toolchain image under that tag |

### With the pinned toolchain

These run for every unit that is not skipped.

| Target | Does |
|---|---|
| `make deps` | Runs `web-check`, compares the installed Node and npm and each `package.json` with the pins, then runs `npm ci` |
| `make lint` | Runs `check-standalone`, then each unit's `lint` script |
| `make typecheck` | Runs each unit's `typecheck` script |
| `make test` | Runs each GUI unit's `test` script |
| `make build` | Runs each GUI unit's `build` script |
| `make e2e` | Installs the pinned Playwright browsers and runs each `e2e` script |
| `make lock` | Regenerates each `package-lock.json` |
| `make dist VERSION=<v>` | Builds, then writes the release files to `build/` |
| `make deps-tar` | Runs `deps` and writes the `node_modules` directories to stdout as a tar stream |
| `make dist-tar VERSION=<v>` | Runs `dist` and writes the release files to stdout as a tar stream |
| `make check-standalone` | Checks that the repository stands alone |

`VERSION` is the release tag without its `v`.

`make e2e` runs `npm run e2e` in `web/`: the mocked suite, then `npm run build` and the real-server suite against the pinned server. After each suite, `scripts/check-e2e-ran.mjs` reads that suite's Playwright JSON report under `test-results/`, prints the numbers of run and skipped tests, each skip reason and each `gap` annotation, and fails when the report is missing or unreadable or no test ran. A failed test counts as run. The script fails when either suite fails. The desktop unit has no `e2e` script.

`make check-standalone` runs `scripts/check-standalone.test.mjs`, `scripts/check-e2e-ran.test.mjs` (the tests of that script) and `scripts/ready-probe.test.mjs` (the tests of the suites' readiness probes, which check the server's certificate). `scripts/check-standalone.test.mjs` requires that:

- at least one unit runs;
- no running unit takes a dependency from a local path (`file:`, `link:` or a bare path), in `package.json` or in `package-lock.json`;
- no build or test configuration at a unit's root names a path outside the unit that the repository does not hold;
- no source file imports from outside its unit;
- no unit test reads a path that the repository does not hold;
- the server routes fixture is unchanged and comes from the SDK release that `web/package.json` names;
- the SDK and the server in `scripts/core-pins.sh` are one release;
- each `e2e` suite calls `scripts/check-e2e-ran.mjs`;
- `.gitignore` covers the build output;
- no tracked file is ignored, so no build output is committed.

## Toolchain image

`build/docker/devcontainer/Dockerfile` defines the image, for amd64 and arm64. It holds Ubuntu, Node with its npm, `make`, `git`, Trivy and the system libraries of the Playwright browsers. It holds neither the browsers nor Go.

```sh
make docker-build-toolchain
IN_IMAGE_NETWORK=bridge scripts/in-toolchain-image.sh "$(make -s toolchain-image)" \
  make deps lint typecheck test build
```

`scripts/in-toolchain-image.sh <image> <command...>` runs a command in the image and returns its exit status:

- It copies the checkout, `.git` included, into the container and removes the container afterwards. A file written in the container does not come back. The targets ending in `-tar` exist for this reason.
- The command runs as an unprivileged user with every capability dropped.
- The container has no network unless `IN_IMAGE_NETWORK=bridge` is set. `make deps` needs it.
- The arguments are joined with spaces and run by `sh`. Pass a command that holds shell syntax as one quoted argument.
- `IN_IMAGE_CPUS` and `IN_IMAGE_MEMORY` limit the container.

To get the release files out of the container:

```sh
IN_IMAGE_NETWORK=bridge scripts/in-toolchain-image.sh "$(make -s toolchain-image)" \
  'make -s deps >&2 && make -s dist-tar VERSION=0.1.0' > dist.tar
```

`make lock` writes to the checkout, so its result is lost in this script. Run it with the pinned Node and npm installed, or in a container that mounts the checkout.

## Tool pins

| Tool | Version | Pinned in |
|---|---|---|
| Node | 26.15.0 | `scripts/tool-pins.sh`, with a sha256 per architecture |
| npm | 11.21.3 | `scripts/tool-pins.sh`; it comes with Node |
| Playwright | 1.66.0 | `scripts/tool-pins.sh` |
| Base image | `ubuntu:24.04`, by digest | `scripts/tool-pins.sh` |
| Trivy | 0.77.0 | `.trivy-version`; installed by `scripts/install-trivy.sh` |

Each running unit repeats the pins in `package.json`: `engines.node`, `packageManager`, and `@playwright/test` where it is used. `make deps` fails when they differ.

The image hash is the first 16 characters of the sha256 over `build/docker/devcontainer/Dockerfile`, `scripts/tool-pins.sh`, `scripts/install-trivy.sh` and `.trivy-version`. A change to any of them gives a new image.

`scripts/core-pins.sh` pins the go-trusted-platform server for the end-to-end job: release 0.2.99-alpha, the SDK's, as `go-trusted-platform-server-0.2.99-alpha-linux-amd64.tar.gz` with its SHA-256. [The server pin](#the-server-pin) says how the suites use it.

## The SDK pin

`web/package.json` names `trusted-platform-sdk`, the JavaScript SDK of go-trusted-platform, by its release URL at one exact version, v0.2.99-alpha. The `overrides` entry makes every other use of the package resolve to the same URL. `web/package-lock.json` records the integrity of the file, and `npm ci` refuses any other. The SDK is not in the npm registry.

`web/src/test/fixtures/server-routes/` holds the routes that the server of the same release serves: `routes.golden` is an unchanged copy of `pkg/webservice/v1/testdata/routes.golden` in go-trusted-platform, and `release.json` records its release and sha256. The unit tests compare the console's gates with it.

To take a new release, in one commit:

1. Change the URL in `web/package.json` and run `make lock`.
2. Copy `routes.golden` from the tag of that release, and update the release and the sha256 in `release.json`.
3. Run `make check-standalone` and `make test`. `web/src/lib/capability-gate-coverage.test.ts` lists the operations that the console gates but the server does not serve; it fails when the new release serves one of them.

The SDK has no method to start, stop or restart a daemon service. `web/src/hooks/use-platform-services.ts` sends those requests through the SDK's `ApiClient`. The v0.2.99-alpha server does not serve the routes either, so it does not offer the three controls.

## Open failures in the web unit

`web/` installs, type-checks, passes its unit tests and builds. One target does not pass for it yet ([issue #1](https://github.com/automate-the-things/trusted-platform-console/issues/1)):

| Target | Cause |
|---|---|
| `make lint` | The React hooks rules of `eslint-config-next` report errors in the pages, components and hooks, most of them `react-hooks/set-state-in-effect` |

## The server pin

go-trusted-platform publishes the `platformd` server for linux-amd64 on its [GitHub releases](https://github.com/automate-the-things/go-trusted-platform/releases), as `go-trusted-platform-server-<version>-linux-amd64.tar.gz` and `platformd-<version>-linux-amd64`. This repository pins the `.tar.gz` of the SDK's release: only its `platformd` has the TPM simulator. The e2e job checks its SHA-256 and unpacks it into `.core/server`; `make e2e` passes that directory as `CORE_SERVER_DIR`. To take a new release, change `CORE_SERVER_VERSION`, `CORE_SERVER_ASSET` and `CORE_SERVER_SHA256_X64` with the SDK URL: `make check-standalone` fails when the SDK and the server are not one release.

- `web/e2e/real-server/global-setup.ts` starts `platformd` itself, not through Playwright's `webServer`, because it needs a run directory and a rendered configuration. It takes the binary from `PLATFORMD_BIN`, else the one `*/bin/platformd` (or `platformd`) in `CORE_SERVER_DIR`, and fails naming `CORE_SERVER_DIR` otherwise. It does not use the archive's `start.sh`, which deletes `trusted-data` in its own directory.
- The released server has no console built in. It serves the files of its `home`, so global setup copies `web/dist` into the run directory's `trusted-data/www` and fails when `web/dist/index.html` is missing.
- The server needs `libcrypto.so.3` and glibc 2.34 or newer. When it cannot start, global setup fails with the end of its log.
- The released server is not built with the `e2e_seed` tag, so the specs `attestation-manifests`, `attestation-manifest-reads` and `attestation-verify` do not find their seeded manifests and fail.
- The toolchain image has neither Go, `swtpm` nor a container engine: the live container specs skip, and the vTPM specs that need `swtpm` skip or record a `gap`.
- `test/integration/web/` is given its server in `BACKEND_URL` (the console URL `FRONTEND_URL` defaults to it), and its global setup fails when either cannot be reached. It checks both over TLS against the authority in `BACKEND_CA_FILE`, or the system's trust store when that is not set. It does not start the pinned release itself yet, and no target runs it: it waits for its first lock file ([issue #1](https://github.com/automate-the-things/trusted-platform-console/issues/1)).

## Pending upstream releases

What the suites need from go-trusted-platform that its 0.2.99-alpha release does not give ([issue #1](https://github.com/automate-the-things/trusted-platform-console/issues/1)):

- The SDK package's `dist/cjs/` has no `package.json` with `"type": "commonjs"`, so Node loads its CommonJS build as an ES module and fails (0.2.104-alpha has the same layout). The real-server suite does not need it: `web/e2e/real-server/package.json` sets `"type": "module"`, so Playwright loads the specs, fixtures and global setup as ES modules and the SDK resolves through its `"import"` condition to `dist/esm`. Code that `require`s the SDK still fails.
- A way to seed the attestation manifests in a released server (the `e2e_seed` tag).
- The `e2e-init` helper of the live container specs, which global setup builds with Go.

## Configuration

| Variable | Read by | Purpose | Default |
|---|---|---|---|
| `APT_PROXY` | `make docker-build-toolchain` | Proxy for Ubuntu packages | none |
| `NPM_REGISTRY` | `make docker-build-toolchain` | npm registry for the image build | none |
| `VERSION` | `dist`, `dist-tar`, `web-assets` | Release version | none; required |
| `DIST_DIR` | `dist` | Build output directory inside each unit | `dist` |
| `IN_IMAGE_NETWORK` | `scripts/in-toolchain-image.sh` | Container network | `none` |
| `IN_IMAGE_CPUS` | `scripts/in-toolchain-image.sh` | CPUs of the container | the CPU quota of the calling cgroup, rounded up, else the number of CPUs |
| `IN_IMAGE_MEMORY` | `scripts/in-toolchain-image.sh` | Memory of the container, with no swap | the memory limit of the calling cgroup, else `8g` |
| `PLATFORMD_BIN` | `web/e2e/real-server/global-setup.ts` | The `platformd` binary to start | the one in `CORE_SERVER_DIR`, which `make e2e` sets to `.core/server` |
| `BACKEND_URL` | `test/integration/web/` | The server's base URL | none; required |
| `FRONTEND_URL` | `test/integration/web/` | The console's URL | `BACKEND_URL` |
| `BACKEND_CA_FILE` | `test/integration/web/` | PEM file of the authority that issued the server's certificate | the system's trust store |

`APT_PROXY` and `NPM_REGISTRY` reach the image build as BuildKit secrets. They do not appear on a command line or in the image.

## Workflows

### Checks

`.github/workflows/ci.yml` runs for a pull request to `main`, a push to `main`, a merge queue entry, and by hand.

| Job | Runs |
|---|---|
| Toolchain image | Uses the published image, or builds it when there is none for the hash |
| Dependencies | `make deps-tar` |
| lint | `make lint` |
| typecheck | `make typecheck` |
| unit | `make test` |
| build | `make build` |
| e2e | `make e2e` against the pinned server; would print a skip notice if `CORE_SERVER_VERSION` were `none` |
| CI Gate | Succeeds only when every other job succeeded |

Only the dependency and end-to-end jobs give the container a network.

### Toolchain image

`.github/workflows/toolchain-image.yml` runs for a push to `main` and by hand. It publishes the image as `ghcr.io/<owner>/<repository>/toolchain:<hash>-main`, once per hash.

It refuses an image in which Trivy finds a critical or high vulnerability that has a fix. The one exception is the `tar` package inside npm, recorded in `scripts/npm-tar-exception.json`. The exception ends when npm ships the fix.

### Release

`.github/workflows/release.yml` runs for a tag `v<major>.<minor>.<patch>`, with an optional pre-release suffix, on a commit that is on `main`. It builds the files in the toolchain image, compares their names with `make web-assets`, checks each sha256, and creates the GitHub release.

A release holds two files per GUI unit that is not skipped:

- `trusted-platform-console-desktop-<version>.tar.gz`
- `trusted-platform-console-desktop-<version>.tar.gz.sha256`
- `trusted-platform-console-web-<version>.tar.gz`
- `trusted-platform-console-web-<version>.tar.gz.sha256`

The archive has one top directory, `<name>-<version>/`, with the unit's build output. Entries are sorted, owned by user 0 and dated with the commit time, so the same build output gives the same archive.

To check a download for corruption:

```sh
sha256sum -c trusted-platform-console-desktop-<version>.tar.gz.sha256
```

The checksum does not prove who made the file: releases are not signed.

### Other workflows

| Workflow | Does |
|---|---|
| `.github/workflows/code-review.yml` | Runs the automated review of the code a pull request changes. It needs no label |
| `.github/workflows/code-review-claude.yml` | Runs the fallback review of a given pull request and commit. `code-review.yml` starts it; it can also be started by hand |
| `.github/workflows/failure-issue.yml` | Keeps one open issue while the calling workflow fails and closes it when the workflow passes. Only `toolchain-image.yml` calls it |

## Errors

| Message | Cause | Fix |
|---|---|---|
| `node <version> is not the pin <version>: run in the toolchain image` | Another Node is installed | Use the toolchain image or install the pinned version |
| `npm <version> is not the pin <version>` | Another npm is installed | Use the npm that comes with the pinned Node |
| `engines.node is not <version>` | `package.json` and `scripts/tool-pins.sh` differ | Change them together |
| `packageManager is not npm@<version>` | `package.json` and `scripts/tool-pins.sh` differ | Change them together |
| `@playwright/test is not <version>` | `package.json` and `scripts/tool-pins.sh` differ | Pin `@playwright/test` to exactly the Playwright version |
| `<directory>/package-lock.json is missing` | A running unit has no lock file | Commit one; `make lock` updates a lock file but cannot create the first |
| `VERSION is not set (the release tag without its v)` | `dist`, `dist-tar` or `web-assets` ran without a version | Pass `VERSION=<v>` |
| `no unit defines an e2e script` | No running unit has end-to-end tests | Define an `e2e` script in a unit that runs |
