# make check    everything CI runs: types, unit tests, build, Mozilla's add-on linter
# make e2e      installs QuantFox in a throwaway headless Firefox, visits real sites, screenshots the popup into bin/e2e
# make package  unsigned add-on zip in bin/ (for about:debugging → Load Temporary Add-on)
# make hooks    once per clone: the pre-commit hook that refuses commits containing secrets (needs gitleaks)
# make secrets  scan the whole history and working tree for secrets
# make sign     signed .xpi in bin/ via addons.mozilla.org, unlisted: needs WEB_EXT_API_KEY and WEB_EXT_API_SECRET

.PHONY: check e2e package sign hooks secrets

check:
	cd extension && npm ci && npm run check

e2e:
	cd extension && npm run e2e

package:
	cd extension && npm run package

sign:
	@test -n "$$WEB_EXT_API_KEY" -a -n "$$WEB_EXT_API_SECRET" || { echo "set WEB_EXT_API_KEY and WEB_EXT_API_SECRET (addons.mozilla.org → Developer Hub → API keys)"; exit 1; }
	cd extension && npm run build && npx web-ext sign --channel unlisted --source-dir dist --artifacts-dir ../bin

hooks:
	git config core.hooksPath .githooks
	@command -v gitleaks >/dev/null || echo "now install gitleaks: brew install gitleaks"

secrets:
	gitleaks git --redact --no-banner .
	gitleaks dir --redact --no-banner .
