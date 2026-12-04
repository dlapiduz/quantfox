# QuantFox — product spec

**Status:** v2, 2026-12-04

**Goal:** a Firefox add-on that gives exact answers from Firefox's own data,
with nobody's browsing leaving their machine
([decision 0001](decisions/0001-firefox-only-exact-answers.md)).

## In one line

A Firefox add-on whose toolbar icon tells you, for the page you're on,
whether your connection to the site is **quantum-safe** and whether the site
**supports IPv6**, without having to open anything.

## Why

- **Post-quantum key exchange** is rolling out quietly. Firefox offers the
  hybrid ML-KEM group (`mlkem768x25519`) by default. Whether a site uses it
  depends entirely on the site's servers and CDN. Traffic recorded today with
  classical key exchange can be decrypted later by a quantum computer
  ("harvest now, decrypt later").
- **IPv6** is in the same spot: invisible unless you go looking.
- Both are "is this site keeping up?" signals that people who run sites,
  security people and the curious want to see in passing.

## Who it's for

Engineers, SREs, security people and the curious who want to see the state of
the sites they use and run, in passing.

## What it answers

| Question | Answer shown | Where the answer comes from |
|---|---|---|
| Is my connection quantum-safe? | **Quantum-safe** / **Classical** / **No working HTTPS** / **Unknown** | The key exchange group Firefox negotiated for this page's connection (`getSecurityInfo().keaGroupName`). Quantum-safe = a hybrid ML-KEM group. |
| On an `http:` page: does the site have HTTPS at all? | **Not encrypted, but the site has HTTPS** (+ its key exchange, + *Switch to HTTPS*) / **No working HTTPS** (+ Firefox's reason) | QuantFox's own request to `https://host/` through Firefox, and the security info or error Firefox reports for it. |
| Does the site support IPv6? | **IPv6** (you used it) / **IPv6 available** (you used IPv4) / **No IPv6** / **Unknown** | The server address of the page's connection, and AAAA records from Firefox's own resolver (`dns.resolve`). |

Every answer is something Firefox measured. There is no inference: when
Firefox can't tell (offline, timeout), the answer is Unknown with the reason.

**Out of scope on purpose:** post-quantum *certificates/signatures*. The web
PKI doesn't have them yet, and harvest-now-decrypt-later is about key
exchange. The popup says "key exchange" so nobody reads more into it.

## At a glance: the toolbar icon

Drawn per tab. **Colour and glyph = post-quantum. Badge = IPv6.**

The glyph is a lattice (3×3 nodes, grid plus one diagonal), after the
lattice-based ML-KEM, drawn as vectors in `icon.ts` so it's sharp at 16 px.

| State | Icon | Tooltip line |
|---|---|---|
| Quantum-safe | green lattice `#03bf31` | Quantum-safe key exchange (mlkem768x25519) |
| Classical | yellow lattice `#fbbc01` | Classical key exchange (x25519), not quantum-safe |
| Not encrypted (`http:` page) | red lattice `#fb101c` | Not encrypted: this page is HTTP, but the site has HTTPS (quantum-safe, mlkem768x25519) |
| No working HTTPS | red lattice, struck through | No working HTTPS: Peer's Certificate has expired |
| Checking | light grey lattice | Checking key exchange… |
| Unknown (Firefox couldn't tell) | grey lattice | Couldn't check key exchange: *reason* |
| Not a website (`about:`, `file:`, add-on pages) | faint grey lattice | Not a website |

| IPv6 | Badge |
|---|---|
| Site has IPv6 **and** this connection used it | `v6` on blue |
| Site has IPv6, connection used IPv4 | `v6` on slate grey |
| No IPv6 / unknown | no badge |

The tooltip always spells out both lines, so colour is never the only signal.

## The popup

- Host name; where the answer came from ("Firefox's connection for this page"
  or "QuantFox's check of https://host") and when.
- **Encryption:** verdict, then three short rows: key exchange and TLS
  version; signatures (classical / partly / quantum-safe, and which
  algorithms); certificate issuer and expiry. Tags for ECH and HSTS when
  present. A warning when the chain ends in a root installed on this computer
  (see [certificates](research/certificates.md)). *Switch to HTTPS* on
  `http:` pages whose site has it.
- **IPv6:** verdict, the address Firefox connected to, AAAA and A records
  (first two, then "+N").
- **Check again:** a fresh request to the site and fresh DNS lookups.
- If the user hasn't granted access to websites: an *Allow* button.

## How it works

```
page load ──main_frame onHeadersReceived (blocking, read only)──▶ background
                       getSecurityInfo → group, TLS version, HSTS; d.ip
                                              │
http page / no info ──▶ HEAD https://host/ (no cookies) through Firefox
                       its onHeadersReceived → getSecurityInfo, or
                       onErrorOccurred → Firefox's exact reason
                                              │
                       dns.resolve(host) → AAAA, A
                                              ▼
                       verdict ▶ icon + badge + tooltip (per tab)
```

- `getSecurityInfo` only answers inside a **blocking** `onHeadersReceived`
  listener. QuantFox's listener is limited to main frames (plus its own check
  request while one runs) and lets every response through unchanged.
- **The page's own connection** is the answer whenever Firefox gives one. It
  covers HTTP/3 and responses from the cache (Firefox keeps the connection's
  security info with the cache entry).
- **QuantFox's check** is used for `http:` pages (does the site have HTTPS?),
  pages with no fresh response (opened before install, restored from
  history), and *Check again*. It's a `HEAD` to the https origin through
  Firefox's own network stack, without cookies, so the answer is what Firefox
  negotiates with that server.
- **Errors:** certificate errors, refused and reset connections mean "no
  working HTTPS", in Firefox's words. Offline, unknown host, timeouts and
  cancellations mean "couldn't tell".
- Cached in `storage.session` (memory only, cleared when Firefox quits):
  checks 30 min, "no HTTPS" 2 min, failures 1 min; DNS 10 min. A page load
  always brings fresh facts for its own tab.

## Privacy and security

- **Nothing is sent anywhere.** The only network traffic QuantFox causes is a
  cookieless `HEAD` request to a site you're visiting (when the page itself
  doesn't answer the question) and DNS lookups for that site.
- No page content is read. Permissions: `webRequest` + `webRequestBlocking`
  (connection details and certificate chain of the main page), `dns` (AAAA/A), `storage` (session
  cache), host access to `http://*/*` and `https://*/*`.
- Manifest declares `data_collection_permissions: none`.

## Accuracy and known limits

| Case | What happens |
|---|---|
| Server supports ML-KEM but picks X25519 | Classical, which is right: that's what Firefox got. |
| Proxy / VPN / TLS inspection | The verdict describes the hop Firefox actually has. |
| NAT64 (`64:ff9b::/96`) | Treated as IPv4: the site doesn't really have IPv6. |
| DNS over HTTPS | `dns.resolve` uses Firefox's resolver, DoH included: the same answers Firefox uses. |
| Resolver drops AAAA (e.g. Tailscale MagicDNS on a network without IPv6) | Shown as "your DNS returned no IPv6 address", which is what was observed. |
| TLS-inspecting proxy, security software, private CA | Detected from the root (not built into Firefox) and called out; the verdict describes that hop. |
| Page restored from back/forward cache | No new response: same-site facts carry over; otherwise QuantFox checks the site. |
| Service-worker pages | No connection of their own: QuantFox checks the site. |

## Non-goals (v1)

PQ signatures/certificates. Grading TLS in general. History or stats across
sites. Chrome and Safari (Chrome has no API for this; see decision 0001). Subresources
(only the main page's server).

## Milestones

1. **M1 — Firefox add-on works end to end** *(2026-12-04, `make e2e` in
   headless Firefox 161)*, including certificate checks.
2. **M2 — daily use:** signed unlisted build (`make sign`); fix what daily
   use shows.
3. **M3 — publish on addons.mozilla.org (listed):** listing text and
   screenshots, a justification for `webRequestBlocking`, a privacy policy,
   source upload (the build is plain `tsc`, so reviewers can rebuild it).

## Candidate checks (not decided)

The icon stays two signals; these would go in the popup.

| Check | What it tells you | How in Firefox |
|---|---|---|
| **TLS 1.2 only** | Can never be quantum-safe | `protocolVersion`, already read |
| **HSTS preload** | Downgrade to http impossible | `hsts` already shown; preload needs a list |
| **IPv6 actually works** | AAAA exists but doesn't answer | a check over IPv6 (needs a way to force the family) |

| **HTTP/3** | Site speaks QUIC | `statusLine` shows `HTTP/3.0` |
| **Merkle Tree Certificates** | PQ authentication without huge chains | Firefox doesn't support them yet (bug 2049089) |
| **Subresources** | Third parties that aren't quantum-safe | `getSecurityInfo` on every response; scope creep |

## Open questions

1. Listed on addons.mozilla.org, or unlisted?
2. Colour-blind check: every state but "no working HTTPS" is the same
   lattice in a different colour (the tooltip always says it in words).
   Should quantum-safe and classical differ in shape too?
