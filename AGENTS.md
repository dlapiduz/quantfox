# QuantFox: notes for agents and contributors

A Firefox add-on (MV3). What it is and why: `docs/spec.md`. Words:
`CONTEXT.md`. Decisions: `docs/decisions/`. Research behind them:
`docs/research/`.

- **Never infer an answer.** If Firefox didn't report it, it's unknown, with
  the reason.
- `extension/`: TypeScript, no bundler, no runtime dependencies. Decisions
  are pure and tested:
  - `verdict.ts`: facts → verdict and tooltip text
  - `visual.ts`: verdict → colour, glyph, tooltip (the icon is post-quantum only; IPv6 lives in the popup)
  - `connection.ts`: Firefox security info and errors → `TlsInfo`
  - `certs.ts`: certificate chain → issuer, expiry, signature algorithms
    (reads the OID from DER), installed root
  - `details.ts`: the popup's rows
  - `cache.ts`, `site.ts`
  `background.ts` and `popup.ts` are Firefox wiring only; keep logic out.
- `getSecurityInfo` only works inside a blocking `onHeadersReceived`
  listener. Keep that listener to main frames (plus a check's own request
  while it runs): every request it covers waits on the add-on.
- Tests run straight from `.ts` with `node --test` (type stripping): erasable
  syntax only (no enums, namespaces or parameter properties), and imports
  name `.ts` files. Certificate fixtures are in `extension/test/fixtures/`.
- Secrets: `make hooks` enables a gitleaks pre-commit hook; CI scans the
  full history. Never bypass it with `--no-verify`; fix false positives
  narrowly in `.gitleaks.toml`.
- `make check` before every commit (it includes `web-ext lint`, the linter
  addons.mozilla.org runs). `make e2e` after changing the Firefox wiring.
- `scripts/e2e.mjs` drives headless Firefox over WebDriver BiDi with DNS over
  HTTPS (so results don't depend on the local resolver). BiDi can't open
  `moz-extension://` pages, so it installs a copy of `dist/` with an extra
  background script that reports the toolbar state over localhost.
