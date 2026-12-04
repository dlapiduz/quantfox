# Changelog

## 0.1.0 — unreleased

First version.

- Toolbar icon per tab for the post-quantum key exchange: a green lattice
  with a check mark (quantum-safe), a yellow lattice (classical), a red
  padlock (`http:`), with the answer in the tooltip. IPv6 is in the popup.
- `http:` pages: whether the site has working HTTPS, its key exchange, and a
  *Switch to HTTPS* button.
- Popup: key exchange and TLS version, whether the signatures are
  post-quantum, issuer and expiry, ECH and HSTS, the server address and the
  site's AAAA/A records.
- Warns when the certificate chains to a root installed on this computer (a
  proxy, security software or a private CA).
