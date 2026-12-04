import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { entryFor, isFresh, prune, ttlFor, TTL } from "../src/cache.ts";
import { familyOf, httpsOriginOf, httpsVersion, isIpLiteral, siteKey, siteOf } from "../src/site.ts";
import type { Lookup, TlsInfo } from "../src/types.ts";

describe("siteOf", () => {
  it("takes host and default port from the URL", () => {
    assert.deepEqual(siteOf("https://Example.com/a?b"), { host: "example.com", port: 443, https: true });
    assert.deepEqual(siteOf("http://example.com:8080/"), { host: "example.com", port: 8080, https: false });
    assert.deepEqual(siteOf("https://[2001:db8::1]/"), { host: "2001:db8::1", port: 443, https: true });
    assert.equal(siteOf("about:blank"), undefined);
    assert.equal(siteOf("moz-extension://abc/popup.html"), undefined);
  });

  it("keys http and https apart", () => {
    assert.notEqual(siteKey(siteOf("http://a.test/")!), siteKey(siteOf("https://a.test/")!));
    assert.equal(siteKey(siteOf("https://a.test/x")!), siteKey(siteOf("https://a.test:443/y")!));
  });
});

describe("httpsOriginOf", () => {
  it("is the page's own origin for https", () => {
    assert.equal(httpsOriginOf("https://a.test/x"), "https://a.test");
    assert.equal(httpsOriginOf("https://a.test:8443/x"), "https://a.test:8443");
    assert.equal(httpsOriginOf("https://[2001:db8::1]/"), "https://[2001:db8::1]");
  });

  it("is the same host on 443 for http, whatever the http port", () => {
    assert.equal(httpsOriginOf("http://a.test:8080/x"), "https://a.test");
    assert.equal(httpsOriginOf("http://a.test/"), httpsOriginOf("https://a.test/"));
  });

  it("ignores non-websites", () => {
    assert.equal(httpsOriginOf("about:newtab"), undefined);
  });

  it("builds the https URL for an http page", () => {
    assert.equal(httpsVersion("http://a.test:8080/p?q#h"), "https://a.test/p?q#h");
    assert.equal(httpsVersion("https://a.test/"), undefined);
  });
});

describe("addresses", () => {
  it("classifies families", () => {
    assert.equal(familyOf("192.0.2.1"), "ipv4");
    assert.equal(familyOf("2606:4700::6810:84e5"), "ipv6");
    assert.equal(familyOf("[2606:4700::1]"), "ipv6");
    assert.equal(familyOf("64:ff9b::c000:201"), "ipv4");
    assert.equal(familyOf("::ffff:192.0.2.1"), "ipv4");
    assert.equal(familyOf(undefined), "unknown");
    assert.equal(familyOf(""), "unknown");
  });

  it("knows IP literals need no DNS", () => {
    assert.ok(isIpLiteral("192.0.2.1"));
    assert.ok(isIpLiteral("2001:db8::1"));
    assert.ok(!isIpLiteral("example.com"));
  });
});

describe("cache", () => {
  const ok: Lookup<TlsInfo> = { kind: "done", value: { from: "check", origin: "https://a", postQuantum: true, group: "mlkem768x25519", at: 0 } };
  const noHttps: Lookup<TlsInfo> = { kind: "done", value: { from: "check", origin: "https://a", postQuantum: false, error: "refused", at: 0 } };

  it("keeps answers longer than failures", () => {
    assert.equal(ttlFor(ok, "tls"), TTL.tls.done);
    assert.equal(ttlFor(noHttps, "tls"), TTL.tls.noHttps);
    assert.equal(ttlFor({ kind: "failed", error: "x" }, "tls"), TTL.tls.failed);
    assert.equal(ttlFor({ kind: "done", value: { aaaa: [], a: [], at: 0 } }, "dns"), TTL.dns.done);
    assert.equal(ttlFor({ kind: "pending" }, "tls"), 0);
    assert.equal(entryFor({ kind: "pending" }, "dns", 0), undefined);
  });

  it("expires entries", () => {
    const e = entryFor({ kind: "failed", error: "x" }, "tls", 1000)!;
    assert.ok(isFresh(e, 1000 + TTL.tls.failed - 1));
    assert.ok(!isFresh(e, 1000 + TTL.tls.failed));
  });

  it("prunes expired entries, then the oldest beyond the cap", () => {
    const cache = {
      old: { lookup: ok, expires: 5 },
      a: { lookup: ok, expires: 100 },
      b: { lookup: ok, expires: 300 },
      c: { lookup: ok, expires: 200 },
    };
    assert.deepEqual(Object.keys(prune(cache, 10, 2)).sort(), ["b", "c"]);
  });
});
