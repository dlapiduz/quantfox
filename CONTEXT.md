# QuantFox domain language

**Site**: the host (and port) of the page in the tab: the main frame only,
never subresources.

**Connection IP**: the server address Firefox loaded the page from, as
`webRequest` reports it.

**Page connection**: the security info Firefox reports for the tab's own
main-frame response (`getSecurityInfo`).

**Check**: QuantFox's own `HEAD` request to a site's https origin through
Firefox, read the same way. Used for `http:` pages, pages without a fresh
response, and *Check again*. _Avoid_: probe, scan.

**Group**: the TLS key exchange group, in Firefox's naming
(`keaGroupName`), e.g. `mlkem768x25519`. _Avoid_: curve, cipher.

**Verdict**: what the icon shows, derived from the URL, the connection IP,
the page connection or check, and DNS. Post-quantum verdicts: _quantum-safe_,
_classical_, _not encrypted_ (http page; the site has HTTPS), _no https_ (no
working HTTPS), _checking_, _unknown_, _not a website_. IPv6 verdicts: _ipv6_
(used it), _ipv6 available_ (site has it, you used IPv4), _no ipv6_,
_unknown_.

**Unknown**: Firefox couldn't tell (offline, timeout). Never a guess.

**Quantum-safe**: the group is a hybrid ML-KEM group. Says nothing about
certificates. _Avoid_: "quantum-proof", "PQC enabled".

**Signatures** (post-quantum authentication): the server's handshake
signature plus every certificate signature below the root. _Quantum-safe_
only if all are ML-DSA or SLH-DSA; _partly_ if some are; _classical_
otherwise. Shown in the popup; never changes the icon.

**Installed root**: the chain ends in a root certificate that isn't built
into Firefox: a TLS-inspecting proxy, security software or a private CA. The
verdict then describes the connection to it. _Avoid_: "MITM" (it's often
legitimate).
