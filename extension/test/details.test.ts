import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { addressRows, encryptionRows, expiry, tags, tlsVersion } from "../src/details.ts";
import type { TlsInfo } from "../src/types.ts";

const NOW = Date.parse("2026-12-04T12:00:00Z");
const DAY = 86_400_000;
const t: TlsInfo = {
  from: "page",
  origin: "https://www.cloudflare.com",
  version: "TLSv1.3",
  group: "mlkem768x25519",
  postQuantum: true,
  hsts: true,
  ech: false,
  cert: { issuer: "Google Trust Services", expires: Date.parse("2027-02-14T00:00:00Z"), signatures: ["ECDSA"], pqAuth: "classical" },
  at: NOW,
};

describe("popup details", () => {
  it("shows three short rows for an https page", () => {
    assert.deepEqual(encryptionRows(t, false, NOW), [
      ["Key exchange", "mlkem768x25519 · TLS 1.3"],
      ["Signatures", "classical (ECDSA)"],
      ["Certificate", "Google Trust Services · until 14 Feb 2027"],
    ]);
  });

  it("labels the key exchange row HTTPS on http pages, and shows nothing for a failure", () => {
    assert.equal(encryptionRows(t, true, NOW)[0]![0], "HTTPS");
    assert.deepEqual(encryptionRows({ ...t, error: "refused" }, false, NOW), []);
  });

  it("says when a certificate is about to expire", () => {
    assert.equal(expiry(NOW + 3 * DAY + 1000, NOW), "expires in 3 days");
    assert.equal(expiry(NOW + DAY + 1000, NOW), "expires in 1 day");
    assert.equal(expiry(NOW + 1000, NOW), "expires today");
    assert.equal(expiry(NOW - 1, NOW), "expired");
  });

  it("tags ECH and HSTS only when Firefox reported them", () => {
    assert.deepEqual(tags(t).map((x) => x.text), ["HSTS"]);
    assert.deepEqual(tags({ ...t, ech: true }).map((x) => x.text), ["ECH", "HSTS"]);
    assert.deepEqual(tags({ ...t, hsts: false }), []);
  });

  it("keeps address lists short", () => {
    assert.deepEqual(addressRows("192.0.2.1", { aaaa: ["2001:db8::1", "2001:db8::2", "2001:db8::3"], a: [], at: 0 }), [
      ["Connected to", "192.0.2.1"],
      ["AAAA", "2001:db8::1, 2001:db8::2 +1"],
      ["A", "none"],
    ]);
    assert.deepEqual(addressRows(undefined, undefined), [["Connected to", undefined]]);
  });

  it("formats TLS versions", () => {
    assert.equal(tlsVersion("TLSv1.2"), "TLS 1.2");
    assert.equal(tlsVersion(undefined), undefined);
  });
});
