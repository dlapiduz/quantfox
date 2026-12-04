# QuantFox

**Is my connection to this site quantum-safe? Does the site have IPv6?**
QuantFox is a Firefox add-on that answers both in the toolbar, for every tab,
from what Firefox itself measured: the icon shows the first, the popup
both. Nothing is guessed and nothing is sent
anywhere.

<p>
  <img src="docs/images/popup-quantum-safe.png" alt="QuantFox popup on www.cloudflare.com: quantum-safe key exchange (mlkem768x25519)" width="300">
  <img src="docs/images/popup-classical.png" alt="QuantFox popup on github.com: classical key exchange (x25519)" width="300">
</p>

## Why

Traffic recorded today can be decrypted later, once quantum computers are
big enough ("harvest now, decrypt later"). The fix is a post-quantum key
exchange: Firefox already offers hybrid ML-KEM (`mlkem768x25519`), but
whether you get it depends on each site's servers. You can't see it without
digging through developer tools. QuantFox puts it next to the address bar,
along with IPv6, the other "is this site keeping up?" signal.

## The icon

The icon is a lattice, as in the lattice-based ML-KEM that makes a key
exchange quantum-safe. Its colour and shape are the post-quantum answer.

| Icon | Meaning |
|---|---|
| green lattice with a check mark | Quantum-safe key exchange |
| yellow lattice | Classical key exchange: not quantum-safe |
| red open padlock | This page is `http:`, but the site has HTTPS (the popup offers to switch) |
| red padlock, struck through | The site has no working HTTPS (Firefox's reason is in the popup) |
| grey lattice | Checking, or Firefox couldn't tell (offline, timed out) |

Hover for the answer in words. Click for IPv6 and the details: key exchange and TLS
version, whether the certificate signatures are post-quantum, who issued the
certificate and until when, ECH and HSTS, and the site's addresses. If the
certificate chains to a root installed on your computer (a corporate proxy,
security software or your own CA), QuantFox says so: the answer is then about
the connection to that middlebox, not to the site.

## How it knows

- **Key exchange and certificates:** Firefox's
  [`webRequest.getSecurityInfo`](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/webRequest/getSecurityInfo)
  for the page's own connection.
- **IPv6:** the address Firefox connected to, and the site's AAAA records
  from Firefox's own resolver
  ([`dns.resolve`](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/dns/resolve)).
- **`http:` pages** (and tabs opened before installing): QuantFox asks
  Firefox to send one cookieless `HEAD` request to the site's `https://`
  address and reads that connection the same way.

Why Firefox only: Chrome doesn't let extensions see a connection's key
exchange ([decision 0001](docs/decisions/0001-firefox-only-exact-answers.md)).

**Quantum-safe means the key exchange.** Certificates on today's web are
still signed with classical algorithms (the popup shows this). That's fine
for harvest-now-decrypt-later, which only needs the key exchange broken;
post-quantum signatures (ML-DSA, Merkle Tree Certificates) are on their way
and the popup will show them when Firefox negotiates them.

## Privacy

QuantFox collects nothing and has no server. See [PRIVACY.md](PRIVACY.md).

## Install

Not on addons.mozilla.org yet. To try it from source (Node ≥ 23.6):

```sh
make package
```

Then in Firefox: `about:debugging#/runtime/this-firefox` → **Load Temporary
Add-on…** → `bin/quantfox-0.1.0.zip`. It stays until Firefox restarts.

## Develop

```sh
make check   # type-check, unit tests, build, Mozilla's add-on linter
make e2e     # headless Firefox against real sites; screenshots the popup into bin/e2e
```

See [CONTRIBUTING.md](CONTRIBUTING.md) and the [spec](docs/spec.md).

## Building from source (for addons.mozilla.org reviewers)

The add-on is plain `tsc` output: no bundler, no minifier, no runtime
dependencies. On macOS or Linux, with Node 24 (any Node ≥ 23.6) and npm:

```sh
cd extension
npm ci
npm run build    # writes extension/dist/, which is exactly what's in the package
```

`npm run package` then zips `extension/dist/` with `web-ext build`.

## License

[MIT](LICENSE)
