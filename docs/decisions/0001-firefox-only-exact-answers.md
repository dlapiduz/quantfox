# 0001 — Firefox only, exact answers from Firefox itself

**Status:** accepted, 2026-12-04

## Context

QuantFox has to show the key exchange of the connection to the page you're
on. A browser extension can only show what the browser tells it.

- **Chrome** doesn't tell extensions. `webRequest`'s `securityInfo` (Chrome
  144+) carries the connection state and the certificate, not the key
  exchange group, although Chrome has it internally (`net::SSLInfo`). See
  [research](../research/chrome-extension-apis.md). The workarounds all fail
  a requirement: the `debugger` permission shows a warning bar; a local
  helper program re-doing the handshake has to be installed per OS; a remote
  service sees everyone's browsing; inferring from the CDN is a guess.
- **Firefox** does: `webRequest.getSecurityInfo()` returns `keaGroupName`,
  the certificate chain and more, and `dns.resolve` gives the site's
  addresses. A prototype got exact answers for every case tried
  ([research](../research/firefox-prototype.md)).

## Decision

- QuantFox is a Firefox add-on; Firefox is the only target.
- Every answer is something Firefox reported: for the page's own connection,
  or for QuantFox's own cookieless request to the site through Firefox
  (`http:` pages, pages without a fresh response, *Check again*).
- When Firefox can't tell (offline, timeout), the answer is "unknown" with
  the reason. Never a guess.
- Nothing leaves the computer; no server, no analytics.

## Consequences

- No native program to install, sign or notarize.
- Needs `webRequestBlocking`: Firefox only answers `getSecurityInfo` inside a
  blocking `onHeadersReceived` listener. QuantFox reads and never blocks or
  changes anything; the listener covers main frames only, plus QuantFox's own
  request while a check runs.
- Chrome users aren't served until Chrome exposes the key exchange group to
  extensions.
