import { strict as assert } from "node:assert";
import { describe, it } from "node:test";
import { friendlyError, isPostQuantumGroup, lookupFromError, tlsFromSecurityInfo } from "../src/connection.ts";

const meta = { from: "page" as const, origin: "https://site.test", at: 1 };

describe("reading Firefox's security info", () => {
  it("recognises hybrid ML-KEM groups (and the old Kyber drafts) as quantum-safe", () => {
    for (const g of ["mlkem768x25519", "MLKEM768", "xyber768d00", "x25519kyber768"]) assert.ok(isPostQuantumGroup(g), g);
    for (const g of ["x25519", "P256", "P384", "", undefined]) assert.ok(!isPostQuantumGroup(g), String(g));
  });

  it("takes the values the prototype saw from real sites", () => {
    // https://www.cloudflare.com/ in Firefox 161
    const cf = tlsFromSecurityInfo({ state: "secure", protocolVersion: "TLSv1.3", keaGroupName: "mlkem768x25519", hsts: true }, { ...meta, ip: "104.16.123.96" });
    assert.deepEqual(cf, { ...meta, ip: "104.16.123.96", version: "TLSv1.3", group: "mlkem768x25519", postQuantum: true, hsts: true, ech: undefined, cert: undefined });
    // https://tls-v1-2.badssl.com:1012/
    const tls12 = tlsFromSecurityInfo({ state: "secure", protocolVersion: "TLSv1.2", keaGroupName: "P256" }, meta);
    assert.deepEqual([tls12?.version, tls12?.group, tls12?.postQuantum], ["TLSv1.2", "P256", false]);
  });

  it("reads ECH and the certificate chain", () => {
    const t = tlsFromSecurityInfo(
      {
        state: "secure",
        keaGroupName: "mlkem768x25519",
        usedEch: true,
        signatureSchemeName: "ECDSA-P256-SHA256",
        certificates: [
          { subject: "CN=crypto.cloudflare.com", issuer: "CN=WE1,O=Google Trust Services,C=US", isBuiltInRoot: false },
          { subject: "CN=GTS Root R4", issuer: "CN=GTS Root R4", isBuiltInRoot: true },
        ],
      },
      meta,
    );
    assert.equal(t?.ech, true);
    assert.deepEqual([t?.cert?.issuer, t?.cert?.pqAuth, t?.cert?.installedRoot], ["Google Trust Services", "classical", undefined]);
  });

  it("has nothing to say about plain http or a response without a group", () => {
    assert.equal(tlsFromSecurityInfo({ state: "insecure" }, meta), undefined);
    assert.equal(tlsFromSecurityInfo({ state: "secure" }, meta), undefined);
  });
});

describe("reading Firefox's errors", () => {
  it("treats certificate and connection errors as 'no working HTTPS', in Firefox's words", () => {
    for (const [error, text] of [
      ["Peer’s Certificate has expired.", "Peer’s Certificate has expired"],
      ["The certificate is not trusted because it is self-signed.", "The certificate is not trusted because it is self-signed"],
      ["NS_ERROR_CONNECTION_REFUSED", "the server refused the connection"],
      ["NS_ERROR_NET_RESET", "the server reset the connection"],
    ] as const) {
      const l = lookupFromError(error, meta);
      assert.equal(l.kind, "done", error);
      assert.equal(l.kind === "done" && l.value.error, text);
    }
  });

  it("treats offline, unknown host, timeouts and cancellations as 'couldn't tell'", () => {
    for (const error of ["NS_ERROR_OFFLINE", "NS_ERROR_UNKNOWN_HOST", "NS_ERROR_NET_TIMEOUT", "NS_BINDING_ABORTED", "timed out"]) {
      assert.equal(lookupFromError(error, meta).kind, "failed", error);
    }
  });

  it("names NS_ERROR codes and leaves sentences alone", () => {
    assert.equal(friendlyError("NS_ERROR_OFFLINE"), "Firefox is offline");
    assert.equal(friendlyError("NS_ERROR_SOMETHING_NEW"), "NS_ERROR_SOMETHING_NEW");
  });
});
