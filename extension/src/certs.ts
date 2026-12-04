// What a certificate chain says about authentication. Pure: reads the
// certificate info Firefox's getSecurityInfo returns (with rawDER).
import type { CertInfo, PqAuth } from "./types.ts";

/** The part of Firefox's CertificateInfo we read. */
export interface FirefoxCert {
  subject: string;
  issuer: string;
  validity?: { start: number; end: number };
  isBuiltInRoot: boolean;
  rawDER?: ArrayLike<number>;
}

interface Alg {
  name: string;
  pq: boolean;
}

// Signature algorithm OIDs seen on certificates.
const OIDS: Record<string, Alg> = {
  "1.2.840.113549.1.1.5": { name: "RSA", pq: false },
  "1.2.840.113549.1.1.10": { name: "RSA", pq: false },
  "1.2.840.113549.1.1.11": { name: "RSA", pq: false },
  "1.2.840.113549.1.1.12": { name: "RSA", pq: false },
  "1.2.840.113549.1.1.13": { name: "RSA", pq: false },
  "1.2.840.10045.4.3.2": { name: "ECDSA", pq: false },
  "1.2.840.10045.4.3.3": { name: "ECDSA", pq: false },
  "1.2.840.10045.4.3.4": { name: "ECDSA", pq: false },
  "1.3.101.112": { name: "Ed25519", pq: false },
  "1.3.101.113": { name: "Ed448", pq: false },
  // FIPS 204 ML-DSA and FIPS 205 SLH-DSA (NIST CSOR, 2.16.840.1.101.3.4.3.x)
  "2.16.840.1.101.3.4.3.17": { name: "ML-DSA-44", pq: true },
  "2.16.840.1.101.3.4.3.18": { name: "ML-DSA-65", pq: true },
  "2.16.840.1.101.3.4.3.19": { name: "ML-DSA-87", pq: true },
  ...Object.fromEntries(
    Array.from({ length: 12 }, (_, i) => [`2.16.840.1.101.3.4.3.${20 + i}`, { name: "SLH-DSA", pq: true }]),
  ),
};

/** The server's handshake signature, from getSecurityInfo().signatureSchemeName. */
export function schemeAlg(scheme: string): Alg {
  const ml = scheme.match(/ML-?DSA-?(\d+)/i);
  if (ml) return { name: `ML-DSA-${ml[1]}`, pq: true };
  if (/SLH-?DSA/i.test(scheme)) return { name: "SLH-DSA", pq: true };
  if (/^ECDSA/i.test(scheme)) return { name: "ECDSA", pq: false };
  if (/^RSA/i.test(scheme)) return { name: "RSA", pq: false };
  if (/^ED25519/i.test(scheme)) return { name: "Ed25519", pq: false };
  return { name: scheme, pq: false };
}

/** A DER element: tag, and where its content starts and ends. */
function element(der: ArrayLike<number>, at: number): { tag: number; start: number; end: number } {
  const tag = der[at]!;
  let len = der[at + 1]!;
  let start = at + 2;
  if (len & 0x80) {
    const n = len & 0x7f;
    if (n === 0 || n > 4) throw new Error("unsupported DER length");
    len = 0;
    for (let i = 0; i < n; i++) len = len * 256 + der[start + i]!;
    start += n;
  }
  const end = start + len;
  if (end > der.length) throw new Error("truncated DER");
  return { tag, start, end };
}

function oidString(der: ArrayLike<number>, start: number, end: number): string {
  const parts: number[] = [];
  let v = 0;
  for (let i = start; i < end; i++) {
    v = v * 128 + (der[i]! & 0x7f);
    if (!(der[i]! & 0x80)) {
      parts.push(v);
      v = 0;
    }
  }
  const first = parts.shift() ?? 0;
  const head = first < 80 ? [Math.floor(first / 40), first % 40] : [2, first - 80];
  return [...head, ...parts].join(".");
}

/**
 * The algorithm a certificate was signed with: Certificate ::= SEQUENCE {
 * tbsCertificate, signatureAlgorithm AlgorithmIdentifier, signature }.
 * Returns the OID, or undefined if the DER doesn't look like a certificate.
 */
export function signatureOid(der: ArrayLike<number>): string | undefined {
  try {
    const cert = element(der, 0);
    if (cert.tag !== 0x30) return undefined;
    const tbs = element(der, cert.start);
    const alg = element(der, tbs.end);
    if (alg.tag !== 0x30) return undefined;
    const oid = element(der, alg.start);
    return oid.tag === 0x06 ? oidString(der, oid.start, oid.end) : undefined;
  } catch {
    return undefined;
  }
}

/** One attribute of a distinguished name string like "CN=WE1,O=Google Trust Services,C=US". */
export function dnPart(dn: string, key: string): string | undefined {
  for (const part of dn.split(/,(?=\s*[A-Za-z.0-9]+=)/)) {
    const [k, ...v] = part.split("=");
    if (k?.trim().toUpperCase() === key) return v.join("=").trim().replace(/^"|"$/g, "");
  }
  return undefined;
}

/**
 * Summarises the chain: issuer, expiry, the signatures that authenticate the
 * server (its handshake signature plus each certificate below the root; the
 * root's self-signature proves nothing) and whether the root is one the user
 * installed rather than one built into Firefox.
 */
export function certInfo(chain: FirefoxCert[], signatureScheme: string | undefined): CertInfo | undefined {
  const leaf = chain[0];
  if (!leaf) return undefined;
  const algs: Alg[] = [];
  if (signatureScheme) algs.push(schemeAlg(signatureScheme));
  const root = chain.length > 1 ? chain[chain.length - 1] : undefined;
  for (const c of root ? chain.slice(0, -1) : chain) {
    const oid = c.rawDER && signatureOid(c.rawDER);
    if (oid) algs.push(OIDS[oid] ?? { name: oid, pq: false });
  }
  const pqCount = algs.filter((a) => a.pq).length;
  const pqAuth: PqAuth = algs.length > 0 && pqCount === algs.length ? "quantum-safe" : pqCount > 0 ? "partly" : "classical";
  const info: CertInfo = {
    issuer: dnPart(leaf.issuer, "O") ?? dnPart(leaf.issuer, "CN") ?? leaf.issuer,
    expires: leaf.validity?.end,
    signatures: [...new Set(algs.map((a) => a.name))],
    pqAuth,
  };
  const top = chain[chain.length - 1]!;
  if (!top.isBuiltInRoot) info.installedRoot = dnPart(top.subject, "CN") ?? dnPart(top.subject, "O") ?? top.subject;
  return info;
}
