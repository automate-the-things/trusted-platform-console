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

Alpha. `make deps lint typecheck test build` builds and tests every unit that stands alone (see `CLAUDE.md`). The web console is skipped until go-trusted-platform releases its JavaScript SDK, and the end-to-end suites still need a released platform server (`CLAUDE.md`, Pending upstream releases).
