# Firefox prototype: exact answers from browser APIs alone

**Date:** 2026-12-04 · **Question:** can a Firefox add-on tell, deterministically
(no "likely"), whether the page's connection is quantum-safe and whether the
site has IPv6, with nothing but browser APIs?

**Answer: yes.** Every case below came from Firefox's own data about the
connection it used. Nothing was inferred.

## How

- `webRequest.onHeadersReceived` (registered with `"blocking"`, which
  `getSecurityInfo` requires; the listener never blocks anything) →
  `webRequest.getSecurityInfo(requestId)` → `protocolVersion`,
  `keaGroupName`, `state`, `hsts`, certificate chain.
- `dns.resolve(host, ["disable_ipv4"])` / `["disable_ipv6"]` → AAAA / A from
  Firefox's own resolver (DoH included, if the user has it on). No AAAA comes
  back as `NS_ERROR_UNKNOWN_HOST`.
- `http:` pages: the add-on makes its own `HEAD https://host/` request. Firefox
  shows the add-on that request in `webRequest` too, so the same
  `getSecurityInfo` call answers "does the site have HTTPS, and is it
  quantum-safe?". Certificate failures arrive in `onErrorOccurred` with the
  exact reason.
- Permissions: `webRequest`, `webRequestBlocking`, `dns`, host access. MV3.

The prototype was a throwaway add-on driven over WebDriver BiDi
(`webExtension.install`) in headless Firefox; `extension/scripts/e2e.mjs`
grew out of it.

## Results (Firefox 161, headless, macOS)

| Page | Firefox reported |
|---|---|
| https://www.cloudflare.com/ | TLSv1.3, `mlkem768x25519`, HTTP/3; AAAA yes |
| https://example.com/ | TLSv1.3, `mlkem768x25519`; AAAA yes |
| https://www.google.com/ | TLSv1.3, `mlkem768x25519`, HTTP/3; AAAA yes |
| https://discord.com/ | TLSv1.3, `mlkem768x25519` (the an inference from the CDN couldn't have answered this one); no AAAA |
| https://aws.amazon.com/ (CloudFront) | TLSv1.3, `mlkem768x25519` |
| https://www.fastly.com/ | TLSv1.3, `mlkem768x25519` |
| https://github.com/ | TLSv1.3, `x25519` (classical; matches Chrome); no AAAA |
| https://www.wikipedia.org/ | TLSv1.3, `x25519`: classical. CDN inference would have had nothing to say here. |
| https://tls-v1-2.badssl.com:1012/ | TLSv1.2, `P256` |
| https://www.wikipedia.org/ again, `fromCache: true` | same `x25519`: Firefox keeps the connection's security info with the cache entry |
| http://example.com/ | page `insecure`; own HEAD to https: `mlkem768x25519` → "not encrypted, but the site has quantum-safe HTTPS" |
| http://info.cern.ch/ | page `insecure`; own HEAD to https: "Peer's Certificate has expired." |
| https://expired.badssl.com/, https://self-signed.badssl.com/ | `onErrorOccurred` with the exact certificate error |

## What stays "unknown" (still deterministic: Firefox has no answer)

- Pages restored from the back/forward cache fire no `webRequest` events; the
  add-on keeps the answer it already had for that tab.
- Pages served entirely by a service worker have no connection of their own.
- Tabs open before the add-on was installed, until they're reloaded.

## Consequences

- A Firefox add-on needs **no helper program, no debugger, no guessing**: it
  reports Firefox's own connection.
- Group names differ from Chrome's: Firefox says `mlkem768x25519`, `x25519`,
  `P256`. Quantum-safe = name contains `mlkem` (or `kyber`/`xyber` for old
  drafts).
