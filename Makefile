# trusted-platform-console — root build (handbook software/conventions/
# gui-projects.md §1, §1.1). Every target lives in build/web.mk, copied
# verbatim from the handbook; this file only names the units.

WEB_NAME := trusted-platform-console

# GUI units (§1.1), at the paths go-trusted-platform keeps them:
#   desktop  cmd/platformctl/frontend, the platformctl desktop GUI
#   web      web/, the web console
WEB_UNITS := cmd/platformctl/frontend:trusted-platform-console-desktop \
             web:trusted-platform-console-web

include build/web.mk

# The repository's own check, for what build/web.mk does not check: no unit
# that runs has a file: dependency, no build output is committed, the SDK and
# the pinned server are one release, and each e2e suite ends with
# scripts/check-e2e-ran.mjs (whose own tests run here too). The suites'
# readiness probes, which check the server's certificate, are tested here
# as well (scripts/ready-probe.test.mjs). It runs with `make lint`.
.PHONY: check-standalone
check-standalone:
	node --test scripts/check-standalone.test.mjs scripts/check-e2e-ran.test.mjs scripts/ready-probe.test.mjs

lint: check-standalone
