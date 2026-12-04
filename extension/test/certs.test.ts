import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { certInfo, dnPart, schemeAlg, signatureOid, type FirefoxCert } from "../src/certs.ts";

const fixture = (name: string) => [...readFileSync(new URL(`fixtures/${name}`, import.meta.url))];
const cloudflareLeaf = fixture("cloudflare-leaf.der");
const mldsa = fixture("mldsa65-selfsigned.der");

/** A minimal DER "certificate": SEQUENCE { SEQUENCE {}, SEQUENCE { OID }, BIT STRING }. */
function fakeCert(oidBytes: number[]): number[] {
  const alg = [0x30, oidBytes.length + 2, 0x06, oidBytes.length, ...oidBytes];
  const body = [0x30, 0x00, ...alg, 0x03, 0x01, 0x00];
  return [0x30, body.length, ...body];
}
const ECDSA_SHA256 = [0x2a, 0x86, 0x48, 0xce, 0x3d, 0x04, 0x03, 0x02];
const ML_DSA_65 = [0x60, 0x86, 0x48, 0x01, 0x65, 0x03, 0x04, 0x03, 0x12];

describe("reading a certificate's signature algorithm", () => {
  it("reads real certificates: ECDSA (cloudflare.com) and ML-DSA-65 (OpenSSL 4.1)", () => {
    assert.equal(signatureOid(cloudflareLeaf), "1.2.840.10045.4.3.2");
    assert.equal(signatureOid(mldsa), "2.16.840.1.101.3.4.3.18");
  });

  it("returns undefined for things that aren't certificates", () => {
    assert.equal(signatureOid([]), undefined);
    assert.equal(signatureOid([0x04, 0x01, 0x00]), undefined);
    assert.equal(signatureOid(cloudflareLeaf.slice(0, 100)), undefined);
  });

  it("names the server's handshake signature", () => {
    assert.deepEqual(schemeAlg("ECDSA-P256-SHA256"), { name: "ECDSA", pq: false });
    assert.deepEqual(schemeAlg("RSA-PSS-SHA256"), { name: "RSA", pq: false });
    assert.deepEqual(schemeAlg("ED25519"), { name: "Ed25519", pq: false });
    assert.deepEqual(schemeAlg("ML-DSA-65"), { name: "ML-DSA-65", pq: true });
    assert.deepEqual(schemeAlg("mldsa44"), { name: "ML-DSA-44", pq: true });
  });

  it("reads distinguished names", () => {
    assert.equal(dnPart("CN=WE1,O=Google Trust Services,C=US", "O"), "Google Trust Services");
    assert.equal(dnPart("CN=WE1,O=Google Trust Services,C=US", "CN"), "WE1");
    assert.equal(dnPart('CN=x,O="Acme, Inc.",C=US', "O"), "Acme, Inc.");
    assert.equal(dnPart("CN=x", "O"), undefined);
  });
});

describe("summarising the chain", () => {
  const cf: FirefoxCert[] = [
    { subject: "CN=www.cloudflare.com", issuer: "CN=WE1,O=Google Trust Services,C=US", validity: { start: 0, end: Date.parse("2027-02-14") }, isBuiltInRoot: false, rawDER: cloudflareLeaf },
    { subject: "CN=WE1,O=Google Trust Services,C=US", issuer: "CN=GTS Root R4", isBuiltInRoot: false, rawDER: fakeCert(ECDSA_SHA256) },
    { subject: "CN=GTS Root R4,O=Google Trust Services LLC,C=US", issuer: "CN=GTS Root R4", isBuiltInRoot: true, rawDER: fakeCert(ECDSA_SHA256) },
  ];

  it("gives issuer, expiry and classical signatures for today's web", () => {
    assert.deepEqual(certInfo(cf, "ECDSA-P256-SHA256"), {
      issuer: "Google Trust Services",
      expires: Date.parse("2027-02-14"),
      signatures: ["ECDSA"],
      pqAuth: "classical",
    });
  });

  it("is quantum-safe only when every signature that authenticates the server is post-quantum", () => {
    const all = cf.map((c) => ({ ...c, rawDER: fakeCert(ML_DSA_65) }));
    assert.equal(certInfo(all, "ML-DSA-65")?.pqAuth, "quantum-safe");
    // The root's own self-signature doesn't count: a classical root is fine.
    const classicalRoot = [...all.slice(0, 2), cf[2]!];
    assert.equal(certInfo(classicalRoot, "ML-DSA-65")?.pqAuth, "quantum-safe");
    // An ML-DSA leaf under a classical intermediate signature is only partly.
    const mixed = [{ ...cf[0]!, rawDER: fakeCert(ML_DSA_65) }, cf[1]!, cf[2]!];
    const m = certInfo(mixed, "ML-DSA-65");
    assert.equal(m?.pqAuth, "partly");
    assert.deepEqual(m?.signatures, ["ML-DSA-65", "ECDSA"]);
  });

  it("names a root installed on this computer (proxy, security software, private CA)", () => {
    const homelab: FirefoxCert[] = [
      { subject: "CN=nas.home.arpa", issuer: "CN=Homelab CA", isBuiltInRoot: false },
      { subject: "CN=Homelab CA", issuer: "CN=Homelab CA", isBuiltInRoot: false },
    ];
    assert.equal(certInfo(homelab, "ECDSA-P256-SHA256")?.installedRoot, "Homelab CA");
    assert.equal(certInfo(cf, "ECDSA-P256-SHA256")?.installedRoot, undefined);
  });

  it("works without DER (handshake signature only) and with no chain", () => {
    const noDer = cf.map(({ rawDER: _, ...c }) => c);
    assert.deepEqual(certInfo(noDer, "RSA-PSS-SHA256")?.signatures, ["RSA"]);
    assert.equal(certInfo([], "ECDSA-P256-SHA256"), undefined);
  });
});
