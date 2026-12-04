# Contributing

Issues and pull requests are welcome.

## The one rule

**Never infer.** Every answer QuantFox shows must be something Firefox
reported for a real connection or lookup. If Firefox didn't say, the answer
is "unknown", with the reason. No guessing from CDNs, headers or lists.

## Setup

Needs Node ≥ 23.6, Firefox and [gitleaks](https://github.com/gitleaks/gitleaks).

```sh
make hooks   # once per clone: refuse commits that contain secrets (API keys, tokens, private keys)
make check   # type-check, unit tests, build, Mozilla's add-on linter (web-ext lint)
make e2e     # installs QuantFox in a throwaway headless Firefox, visits real sites,
             # prints each tab's verdict and screenshots the popup into bin/e2e
```

Load your build in Firefox: `about:debugging#/runtime/this-firefox` →
**Load Temporary Add-on…** → `extension/dist/manifest.json`.

## Code layout

See [AGENTS.md](AGENTS.md). In short: decisions are pure functions with unit
tests (`verdict.ts`, `visual.ts`, `connection.ts`, `certs.ts`, `details.ts`,
`cache.ts`, `site.ts`); `background.ts` and `popup.ts` only wire them to
Firefox. Words we use: [CONTEXT.md](CONTEXT.md).

- TypeScript with erasable syntax only (no enums or namespaces); imports name
  `.ts` files. Tests run straight from source with `node --test`.
- No runtime dependencies and no bundler: the shipped code is `tsc` output,
  so reviewers can rebuild it exactly.
- Never commit credentials. The pre-commit hook and CI run gitleaks; if it
  flags something that isn't a secret, add a narrow allowance to
  `.gitleaks.toml` rather than skipping the hook.
- Run `make check` before pushing; run `make e2e` if you touched
  `background.ts` or `popup.ts`.
