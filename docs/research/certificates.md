# Certificates: what Firefox reports, and post-quantum signatures

**Date:** 2026-12-04

## What `getSecurityInfo` gives about the chain

With `{ certificateChain: true, rawDER: true }`, per connection:

- `signatureSchemeName`: the server's handshake signature, e.g.
  `ECDSA-P256-SHA256`, `RSA-PSS-SHA256`, `RSA-PKCS1-SHA512`.
- `certificates[]`: leaf first, root last, each with `subject`, `issuer`,
  `validity`, `isBuiltInRoot` and the DER, from which QuantFox reads each
  certificate's signature algorithm OID.
- `usedEch`, `hsts`, `certificateTransparencyStatus`, `usedOcsp`,
  `usedDelegatedCredentials`, `isExtendedValidation`.

Observed in Firefox 161 (headless, 2026-12-04):

| Site | Handshake signature | Chain | Notes |
|---|---|---|---|
| www.cloudflare.com | ECDSA-P256-SHA256 | Google Trust Services WE1 → GTS Root R4 (built in) | CT compliant |
| crypto.cloudflare.com | ECDSA-P256-SHA256 | same | `usedEch: true` |
| github.com | ECDSA-P256-SHA256 | Sectigo DV E36 → Sectigo Root E46 | |
| defo.ie | RSA-PSS-SHA256 | Let's Encrypt YR1 → Root YR → ISRG Root X1 | |
| rsa4096.badssl.com | RSA-PKCS1-SHA512 | Let's Encrypt YR1 → … | |

## What QuantFox shows (and why)

- **Signatures: classical / partly / quantum-safe.** Authentication is
  post-quantum only if the server's handshake signature *and* every
  certificate signature below the root are post-quantum (ML-DSA, SLH-DSA).
  The root's self-signature proves nothing, so it's skipped. Today every
  site is classical. That doesn't weaken the key exchange verdict:
  harvest-now-decrypt-later needs only the key exchange broken, while forging
  signatures needs a quantum computer at the time of the connection.
- **Certificate:** issuer organisation and expiry; "expires in N days" under
  two weeks (lifetimes are shrinking toward 47 days, so short is normal).
- **Root installed on this computer:** the last certificate isn't one of
  Firefox's built-in roots. A corporate TLS-inspection proxy, security
  software or a private CA is in the path, so every other answer describes the
  connection to it. Shown as a warning and in the tooltip.
- **ECH and HSTS** as small tags, only when present.
- Not shown: CT status (Firefox enforces it anyway), OCSP, delegated
  credentials, EV.

## Post-quantum signatures in browsers

- **ML-DSA certificates:** Firefox support is fixed for Firefox 162
  ([bug 2092696](https://bugzilla.mozilla.org/show_bug.cgi?id=2092696);
  moz::pkix: [bug 2068282](https://bugzilla.mozilla.org/show_bug.cgi?id=2068282)).
  QuantFox recognises the ML-DSA OIDs (2.16.840.1.101.3.4.3.17–19) and
  SLH-DSA, tested with a real ML-DSA-65 certificate made by OpenSSL 4.1.
  The exact `signatureSchemeName` Firefox will use for ML-DSA is not yet
  confirmed; `schemeAlg` accepts the plausible spellings.
- **Merkle Tree Certificates (MTC)**, the IETF approach to avoid huge PQ
  chains: Chrome has run experiments with Cloudflare and plans a rollout;
  Firefox has no support
  ([bug 2049089](https://bugzilla.mozilla.org/show_bug.cgi?id=2049089),
  unconfirmed). Since Firefox can't negotiate MTCs, no Firefox connection
  uses one, so there is nothing for QuantFox to detect yet. When Firefox adds
  them, `getSecurityInfo` should show a new signature scheme or certificate
  type, and QuantFox should label it then, from what Firefox reports.
