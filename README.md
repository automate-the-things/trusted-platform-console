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

Alpha. The console does not yet build or test from this repository alone: it still expects the JavaScript SDK at `sdk/javascript` and a platform server built from source.
