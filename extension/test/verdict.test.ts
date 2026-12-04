import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import type { DnsInfo, Lookup, TabFacts, TlsInfo } from "../src/types.ts";
import { assess, tlsFor } from "../src/verdict.ts";
import { visualFor, COLORS } from "../src/visual.ts";

const T0 = Date.parse("2026-12-04T00:00:00Z");

function tls(over: Partial<TlsInfo> = {}): TlsInfo {
  return { from: "page", origin: "https://site.test", version: "TLSv1.3", group: "mlkem768x25519", postQuantum: true, at: T0, ...over };
}
const done = <T>(value: T): Lookup<T> => ({ kind: "done", value });
const dns = (aaaa = ["2001:db8::1"], a = ["192.0.2.1"]): Lookup<DnsInfo> => done({ aaaa, a, at: T0 });
const none = { kind: "none" } as const;
const pending = { kind: "pending" } as const;

/** Assess a tab the way the background does: tab facts plus QuantFox's check of the site. */
function judge(facts: TabFacts, check: Lookup<TlsInfo> = none, d: Lookup<DnsInfo> = dns()) {
  return assess(facts, tlsFor(facts, check), d);
}

describe("post-quantum verdict (https pages)", () => {
  it("is quantum-safe when Firefox negotiated ML-KEM", () => {
    const a = judge({ url: "https://site.test/", tls: tls() });
    assert.equal(a.pq, "quantum-safe");
    assert.match(a.pqText, /mlkem768x25519/);
  });

  it("is classical for x25519 and P256", () => {
    for (const group of ["x25519", "P256"]) {
      assert.equal(judge({ url: "https://site.test/", tls: tls({ group, postQuantum: false }) }).pq, "classical", group);
    }
  });

  it("says no working HTTPS, with Firefox's reason, when the page failed", () => {
    const a = judge({ url: "https://site.test/", tls: tls({ group: undefined, postQuantum: false, error: "Peer’s Certificate has expired" }) });
    assert.equal(a.pq, "no-https");
    assert.match(a.pqText, /Certificate has expired/);
  });

  it("checks the site itself when the page brought no security info", () => {
    assert.equal(judge({ url: "https://site.test/" }).pq, "checking");
    assert.equal(judge({ url: "https://site.test/" }, pending).pq, "checking");
    assert.equal(judge({ url: "https://site.test/" }, done(tls({ from: "check" }))).pq, "quantum-safe");
  });

  it("is unknown, with the reason, when Firefox couldn't tell", () => {
    const a = judge({ url: "https://site.test/" }, { kind: "failed", error: "Firefox is offline" });
    assert.equal(a.pq, "unknown");
    assert.match(a.pqText, /offline/);
  });

  it("prefers a newer check (Check again) over the page's own connection, never an older one", () => {
    const page = tls({ group: "x25519", postQuantum: false, at: T0 });
    const newer = done(tls({ from: "check", at: T0 + 1 }));
    const older = done(tls({ from: "check", at: T0 - 1 }));
    assert.equal(judge({ url: "https://site.test/", tls: page }, newer).pq, "quantum-safe");
    assert.equal(judge({ url: "https://site.test/", tls: page }, older).pq, "classical");
  });

  it("is not-a-website for browser pages", () => {
    for (const url of ["about:preferences", "moz-extension://x/popup.html", "file:///tmp/x.html", "", "not a url"]) {
      assert.equal(judge({ url }).pq, "not-a-website", url);
    }
  });
});

describe("http pages", () => {
  it("say the site has HTTPS, and offer it, when Firefox's check connected", () => {
    const a = judge({ url: "http://site.test/path?q=1" }, done(tls({ from: "check" })));
    assert.equal(a.pq, "not-encrypted");
    assert.match(a.pqText, /but the site has HTTPS \(quantum-safe, mlkem768x25519\)/);
    assert.equal(a.httpsUrl, "https://site.test/path?q=1");
  });

  it("ignore any page TLS (there is none for http) and use the check", () => {
    assert.equal(judge({ url: "http://site.test/", tls: tls() }).pq, "not-encrypted");
    assert.equal(judge({ url: "http://site.test/", tls: tls() }).httpsUrl, undefined);
  });

  it("say there's no working HTTPS when the check failed for a reason about the site", () => {
    const a = judge({ url: "http://site.test/" }, done(tls({ from: "check", group: undefined, postQuantum: false, error: "the server refused the connection" })));
    assert.equal(a.pq, "no-https");
    assert.match(a.pqText, /refused/);
    assert.equal(a.httpsUrl, undefined);
  });

  it("stay plain not-encrypted, with no offer, until we know", () => {
    for (const check of [none, pending, { kind: "failed", error: "timed out" }] as const) {
      const a = judge({ url: "http://site.test/" }, check);
      assert.equal(a.pq, "not-encrypted", check.kind);
      assert.equal(a.httpsUrl, undefined, check.kind);
    }
  });
});

describe("IPv6 verdict", () => {
  it("is ipv6 when Firefox connected over IPv6, before DNS answers", () => {
    assert.equal(judge({ url: "https://site.test/", ip: "2606:4700::1" }, none, pending).v6, "ipv6");
  });

  it("treats NAT64 and IPv4-mapped addresses as IPv4", () => {
    assert.equal(judge({ url: "https://site.test/", ip: "64:ff9b::c000:201" }, none, dns([])).v6, "no-ipv6");
    assert.equal(judge({ url: "https://site.test/", ip: "::ffff:192.0.2.1" }, none, dns([])).v6, "no-ipv6");
  });

  it("is ipv6-available when the site has AAAA but you used IPv4", () => {
    const a = judge({ url: "https://site.test/", ip: "192.0.2.1" });
    assert.equal(a.v6, "ipv6-available");
    assert.match(a.v6Text, /connected over IPv4/);
  });

  it("is no-ipv6 only when DNS answered without AAAA", () => {
    const noAAAA = judge({ url: "https://site.test/", ip: "192.0.2.1" }, none, dns([]));
    assert.equal(noAAAA.v6, "no-ipv6");
    assert.match(noAAAA.v6Text, /your DNS returned no IPv6 address/);
    const failed = judge({ url: "https://site.test/", ip: "192.0.2.1" }, none, { kind: "failed", error: "Firefox is offline" });
    assert.equal(failed.v6, "unknown");
    assert.match(failed.v6Text, /offline/);
  });

  it("works for plain http sites too", () => {
    assert.equal(judge({ url: "http://site.test:8080/", ip: "192.0.2.1" }).v6, "ipv6-available");
  });
});

describe("toolbar look", () => {
  it("is a lattice with a check when quantum-safe, a plain yellow lattice when classical", () => {
    const safe = visualFor(judge({ url: "https://site.test/", ip: "2001:db8::1", tls: tls() }));
    assert.deepEqual([safe.color, safe.glyph], [COLORS.quantumSafe, "lattice-check"]);
    const classical = visualFor(judge({ url: "https://site.test/", tls: tls({ group: "x25519", postQuantum: false }) }));
    assert.deepEqual([classical.color, classical.glyph], [COLORS.classical, "lattice"]);
  });

  it("is a red padlock when the page isn't encrypted: open if the site has HTTPS, struck through if not", () => {
    const http = visualFor(judge({ url: "http://site.test/" }, done(tls({ from: "check" }))));
    assert.deepEqual([http.color, http.glyph], [COLORS.notEncrypted, "open-lock"]);
    const noHttps = visualFor(judge({ url: "http://site.test/" }, done(tls({ group: undefined, error: "refused" }))));
    assert.deepEqual([noHttps.color, noHttps.glyph], [COLORS.notEncrypted, "no-lock"]);
  });

  it("is grey while checking or when Firefox couldn't tell, faint for non-websites", () => {
    assert.equal(visualFor(judge({ url: "https://site.test/" }, pending)).color, COLORS.quiet);
    assert.equal(visualFor(judge({ url: "https://site.test/" }, { kind: "failed", error: "offline" })).color, COLORS.unknown);
    assert.equal(visualFor(judge({ url: "about:preferences" })).glyph, "faint");
  });

  it("says the post-quantum answer in the tooltip, so colour is never the only signal; IPv6 is in the popup only", () => {
    const v = visualFor(judge({ url: "https://site.test/", ip: "2001:db8::1", tls: tls() }));
    assert.equal(v.title, "QuantFox · site.test\nQuantum-safe key exchange (mlkem768x25519)");
    assert.doesNotMatch(v.title, /IPv6/);
  });

  it("adds a line when a root installed on this computer is in the path", () => {
    const cert = { issuer: "Homelab CA", signatures: ["ECDSA"], pqAuth: "classical" as const, installedRoot: "Homelab CA" };
    const v = visualFor(judge({ url: "https://nas.test/", ip: "192.0.2.1", tls: tls({ cert }) }));
    assert.equal(v.title.split("\n").length, 3);
    assert.match(v.title, /root installed on this computer \(Homelab CA\)/);
  });
});
