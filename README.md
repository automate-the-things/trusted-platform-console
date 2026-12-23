# trusted-platform-console

The web console and the desktop GUI of [go-trusted-platform](https://github.com/automate-the-things/go-trusted-platform).

| Path | What |
|---|---|
| `web/` | The web console (Next.js), its unit tests and its two Playwright suites |
| `test/integration/web/` | A further Playwright suite, run against a platform server |
| `cmd/platformctl/frontend/` | The front end of the desktop GUI (Svelte, Vite) |
| `build/`, `scripts/` | The build targets, the toolchain image and the tool pins |
| `docs/` | The specification and the feature documentation |

The three source directories have the same paths in go-trusted-platform, so a change written there applies here unchanged. The Go half of the desktop GUI, a Wails application, is in go-trusted-platform.

## Status

Alpha. The desktop front end builds and is tested here on its own. The web console is skipped and no end-to-end suite runs, because this repository does not pin the published JavaScript SDK and platform server yet. See [Pending upstream releases](#pending-upstream-releases).

## Build and test

You need Docker with BuildKit, `make` and `git`. The toolchain image holds the pinned Node, npm and the libraries the Playwright browsers need.

```sh
make docker-build-toolchain
IN_IMAGE_NETWORK=bridge scripts/in-toolchain-image.sh "$(make -s toolchain-image)" \
  make deps lint typecheck test build
```

The script copies the checkout into the container and removes the container when the command ends. Give it every target in one command, because installed packages do not survive to the next one.

With the Node and npm versions of `scripts/tool-pins.sh` installed, run the targets directly:

```sh
make deps lint typecheck test build
```

| Unit | Directory | Runs today |
|---|---|---|
| `trusted-platform-console-desktop` | `cmd/platformctl/frontend/` | yes |
| `trusted-platform-console-web` | `web/` | no: skipped as `core-sdk-unpublished` |

[Standalone build](docs/standalone-build/engineering.md) lists every target, the pins, the workflows and the release files.

### Build inputs

Both variables are optional and are read by `make docker-build-toolchain`. They reach the image build as secrets and are not stored in the image.

| Variable | Purpose | Default | Required |
|---|---|---|---|
| `APT_PROXY` | Proxy for the Ubuntu package downloads | none: the public archive | no |
| `NPM_REGISTRY` | npm registry used during the image build | none: the public registry | no |

## Documentation

| Document | For |
|---|---|
| [docs/SPEC.md](docs/SPEC.md) | The features and their status |
| [docs/standalone-build/engineering.md](docs/standalone-build/engineering.md) | Contributors: build, checks, releases |
| [docs/desktop/user.md](docs/desktop/user.md) | Users of the desktop GUI |
| [docs/desktop/engineering.md](docs/desktop/engineering.md) | Contributors to the desktop front end |
| Web console: [keys](docs/kms/user.md), [storage](docs/storage/user.md) | Users of the web console |
| Web console: [keys](docs/kms/engineering.md), [storage](docs/storage/engineering.md), [compute](docs/compute/engineering.md), [platform operations](docs/platform-operations/engineering.md) | Contributors to the web console |

## Pending upstream releases

go-trusted-platform publishes both artefacts below on its [GitHub releases](https://github.com/automate-the-things/go-trusted-platform/releases), from v0.2.1-alpha on. This repository pins neither yet. [Issue #1](https://github.com/automate-the-things/trusted-platform-console/issues/1) tracks their adoption.

| Needed by | Artefact | Published as | Here today |
|---|---|---|---|
| `web/` (deps, lint, typecheck, test, build) | `trusted-platform-sdk`, the JavaScript SDK (`sdk/javascript`, v0.1.0 when imported) | `go-trusted-platform-sdk-<version>.tgz` with its `.sha256`. It is not in the npm registry | not pinned: `web/` is skipped (`core-sdk-unpublished`) |
| `web/e2e/real-server/` and `test/integration/web/` | the `platformd` server, linux-amd64 | `go-trusted-platform-server-<version>-linux-amd64.tar.gz` and `platformd-<version>-linux-amd64`, each with its `.sha256` | not pinned: `CORE_SERVER_VERSION` is `none` in `scripts/core-pins.sh` |

`web/package.json` does not name the SDK, but the sources and the end-to-end fixtures in `web/` import it, and `web/package-lock.json` records it as a path that does not exist here. To adopt the SDK:

1. Name it in `web/package.json` by its release URL, at one exact version: `https://github.com/automate-the-things/go-trusted-platform/releases/download/v<version>/go-trusted-platform-sdk-<version>.tgz`.
2. Remove the aliases of `trusted-platform-sdk` and `trusted-platform-sdk/react` to `../sdk/javascript` in `web/next.config.mjs`.
3. Remove the `WEB_SKIP` line from the `Makefile`. `make lock` runs only for units that are not skipped.
4. Run `make lock` to regenerate `web/package-lock.json`.

Before the first release with the web console, make the release step find its build: `make dist` packs `dist/` of each unit (`DIST_DIR`), and `web/` exports to `web/out/`.

To adopt the server, set `CORE_SERVER_VERSION` and `CORE_SERVER_SHA256_X64` in `scripts/core-pins.sh`, and add `CORE_SERVER_ASSET` there with the name of the release file. Adopt the SDK first or in the same change: `make e2e` fails while `web/` is skipped. Take the server and the SDK from the same release.

## Provenance

Imported from go-trusted-platform at commit `e3db832c0173a6e9253e3f961a20678068c06a52`. The history of these files before the import is in that repository.

## License

Dual-licensed under AGPL-3.0 and a commercial license. The AGPL text is in [LICENSE](LICENSE).
