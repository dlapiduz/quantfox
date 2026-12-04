# Can a Chrome extension see the key exchange?

**Date:** 2026-12-03 · **Answer:** no, not without the `debugger` permission.

- `chrome.webRequest` with `extraInfoSpec: ["securityInfo"]` (Chrome 144+)
  reports only the connection `state` and the leaf certificate's fingerprint
  (plus raw DER with `securityInfoRawDer`). Chromium's
  `WebRequestEventDetails::SetSecurityInfo` fills in nothing else;
  `protocolVersion` and `cipherSuite` are behind the
  `kWebRequestSecurityInfo` feature, disabled by default, and there is no key
  exchange group at all, though Chrome has it in `net::SSLInfo::key_exchange_group`.
  Tested in Chrome 156 with the feature on: still state and fingerprint only.
- Page-side web APIs (`PerformanceResourceTiming.nextHopProtocol` and
  friends) expose the HTTP version, never TLS parameters.
- `chrome.debugger` + the DevTools protocol (`Network.responseReceived` →
  `securityDetails.keyExchangeGroup`) works, but needs the `debugger`
  permission and shows "started debugging this browser" on every use.
- Workarounds considered and rejected: a local helper program repeating the
  handshake with Chrome's settings (an install step per OS, and an
  approximation of Chrome's connection, not the connection itself); a remote
  lookup service (sees browsing); inferring from the CDN or from
  `/cdn-cgi/trace` on Cloudflare sites (not exact for everyone).

The real fix would be one field, `keyExchangeGroup`, in `securityInfo`
(discussion: [w3c/webextensions#882](https://github.com/w3c/webextensions/issues/882)).
Firefox already has it, so QuantFox is a Firefox add-on.
