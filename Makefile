# The extension's commands, from the top of the repository. See extension/Makefile.
# The notes server's are prefixed notes- (make notes-test, make notes-deploy);
# see backend/notes/Makefile.
# make mc-queue [USERID=you] lists, downloads, and prints the Co-Chair "Awaiting AE Assignment" IDs
# (tools/mc-watch/mc_queue.py, run with uv); make mc-watch-test tests mc_store.py.
# make check-all runs every check and test there is; make install-hooks once per checkout.

.DEFAULT_GOAL := help

# Website: ZOLA overrides the executable; SITE_BASE_URL optionally overrides
# the production URL for a preview build. Neither variable contains a secret.
ZOLA ?= zola
SITE_BASE_URL ?=
.PHONY: site-data site-build site-check site-serve site-demo site-demo-build release-check

site-data: ## Generate the website's release data and privacy page from their owning sources
	node website/scripts/prepare.mjs

site-build: site-data ## Build the Zola site into website/public
	$(ZOLA) --root website build $(if $(SITE_BASE_URL),--base-url "$(SITE_BASE_URL)")

site-check: site-build ## Check Markdown links and the built site's links, assets and release content
	$(ZOLA) --root website check --skip-external-links
	node --check website/static/image-viewer.js
	node website/scripts/check.mjs

site-serve: site-data ## Preview the website at http://127.0.0.1:1111
	$(ZOLA) --root website serve --interface 127.0.0.1 --base-url http://127.0.0.1

site-demo-build: site-data ## Build local-only synthetic fixtures using the extension's installed dependencies
	node website/scripts/demo.mjs --build

site-demo: site-data ## Serve synthetic screenshot fixtures at http://127.0.0.1:1112
	node website/scripts/demo.mjs

release-check: site-data ## Check the built app's offline page and real CORS transport
	$(MAKE) --no-print-directory -C extension test-releases

mc-queue:
	@uv run tools/mc-watch/mc_queue.py $(USERID) $(ARGS)

mc-watch-test:
	@uv run --with pytest --with keyring --with playwright --with psutil pytest -q tools/mc-watch

py-check: ## Lint (ruff) and type-check (pyright) the Python tools; settings in pyproject.toml
	uvx ruff check .
	uvx --with playwright --with psutil --with keyring --with pytest --with pillow pyright

check-real-data: ## Look for real MC data in tracked files (and, here, for anything named in var/)
	node tools/privacy/check-no-real-data.mjs

install-hooks: ## Check every commit and commit message for real MC data (git hooks in .githooks/)
	git config core.hooksPath .githooks
	@echo "Hooks installed: pre-commit and commit-msg run tools/privacy/check-no-real-data.mjs"

check-all: ## Everything CI runs (extension: fresh build, Chromium tests, coverage), plus the local-only real-data tests, notes server, Python tools
	@$(MAKE) --no-print-directory -C extension check
	@$(MAKE) --no-print-directory -C backend/notes test
	@$(MAKE) --no-print-directory py-check
	@$(MAKE) --no-print-directory mc-watch-test

notes-%:
	@$(MAKE) --no-print-directory -C backend/notes $*

%:
	@$(MAKE) --no-print-directory -C extension $@
