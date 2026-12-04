# Everyday commands for the Electric MC extension. Run "make" for the list.
# PLAYWRIGHT_BROWSERS_PATH optionally selects the browser cache; no secret.

.DEFAULT_GOAL := help
.PHONY: help update install install-browser build test test-real test-releases lint coverage typecheck check dev zip store clean ae-profiles install-log-host uninstall-log-host

help: ## List the commands
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | awk -F ':.*## ' '{printf "  make %-20s %s\n", $$1, $$2}'

update: ## Pull the latest code, install packages, and build
	git pull
	$(MAKE) build

# npm rewrites node_modules/.package-lock.json on every install, so packages
# are reinstalled only when package.json or the lock file changed.
node_modules/.package-lock.json: package.json package-lock.json
	npm install
	@touch $@

install: node_modules/.package-lock.json ## Install packages if they changed

install-browser: install ## Install the Chromium version used by browser checks
	npx playwright install chromium

build: install ## Build into build/chrome-mv3 (then reload it in chrome://extensions)
	npm run build

test: install ## Run the tests, then the local-only tests on real MC data in ../var (skipped without it)
	npm test
	npm run test:real

test-real: install ## Only the local tests on real MC data in ../var (tests-real/README.md)
	npm run test:real

test-releases: build ## Packaged release page and ordinary CORS; run make release-check at repository root
	node tools/e2e/release-check.mjs

lint: install ## Oxlint with type-aware rules (tsgolint, .oxlintrc.json)
	npm run lint

coverage: install ## Run the tests and write a coverage report to coverage/index.html
	npm run coverage

typecheck: install ## Check the TypeScript types
	npm run typecheck

check: typecheck lint coverage test-real build ## What CI checks: types, lint, tests with coverage floors, a fresh build and its checks, Chromium load and page tests, real data
	npm run -s check:remote-code
	npm run -s check:permissions
	npm run test:load
	npm run test:page
	node ../tools/privacy/check-no-real-data.mjs

dev: install ## Run WXT in watch mode
	npm run dev

zip: install ## Zip a test build into build/
	npm run zip

store: install ## Zip the Chrome Web Store package into build/
	npm run zip:store

ae-profiles: install ## Build AE expertise profiles: make ae-profiles ROSTER=roster.json [IDS=ids.json] [ARGS=--all]
	node scripts/fetch-model.mjs
	npx tsx tools/ae-profiles/build.ts $(ROSTER) $(if $(IDS),--ids $(IDS)) $(ARGS)

install-log-host: ## Let test builds write the live log to ../var/electric-mc.log (macOS Chrome)
	python3 tools/log-host/install.py $(if $(EXT_ID),--ext-id $(EXT_ID))

uninstall-log-host: ## Unregister the live log helper
	python3 tools/log-host/install.py --uninstall

clean: ## Remove build output
	rm -rf build .wxt
