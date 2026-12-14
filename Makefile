# trusted-platform-console — root build (handbook software/conventions/
# gui-projects.md §1, §1.1). Every target lives in build/web.mk, copied
# verbatim from the handbook; this file only names the units.

WEB_NAME := trusted-platform-console

# GUI units (§1.1), at the paths go-trusted-platform keeps them:
#   desktop  cmd/platformctl/frontend, the platformctl desktop GUI
#   web      web/, the web console
WEB_UNITS := cmd/platformctl/frontend:trusted-platform-console-desktop \
             web:trusted-platform-console-web

# web/ imports trusted-platform-sdk, which go-trusted-platform does not
# publish yet (CLAUDE.md, "Pending upstream releases").
WEB_SKIP.trusted-platform-console-web := core-sdk-unpublished

include build/web.mk

# The repository's own check, for what build/web.mk does not check: no unit
# that runs has a file: dependency, and no build output is committed. It
# runs with `make lint`.
.PHONY: check-standalone
check-standalone:
	node --test scripts/check-standalone.test.mjs

lint: check-standalone
