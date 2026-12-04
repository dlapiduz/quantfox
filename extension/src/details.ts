// The popup's detail rows: short, and only what matters. Pure, so tested.
import type { DnsInfo, TlsInfo } from "./types.ts";

export type Row = [label: string, value: string | undefined];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY = 86_400_000;

/** "TLSv1.3" → "TLS 1.3". */
export function tlsVersion(v: string | undefined): string | undefined {
  return v?.replace(/^TLSv/, "TLS ");
}

/** "until 14 Feb 2027", or "expires in 3 days" when it's close, or "expired". */
export function expiry(end: number, now: number): string {
  const days = Math.floor((end - now) / DAY);
  if (end <= now) return "expired";
  if (days < 1) return "expires today";
  if (days < 14) return `expires in ${days} day${days === 1 ? "" : "s"}`;
  const d = new Date(end);
  return `until ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

const AUTH = { "quantum-safe": "quantum-safe", partly: "partly quantum-safe", classical: "classical" } as const;

/** Encryption card: key exchange, signatures, certificate. */
export function encryptionRows(t: TlsInfo, httpPage: boolean, now: number): Row[] {
  if (t.error) return [];
  const kex = t.group ? [t.group, tlsVersion(t.version)].filter(Boolean).join(" · ") : undefined;
  const c = t.cert;
  return [
    [httpPage ? "HTTPS" : "Key exchange", kex],
    ["Signatures", c && c.signatures.length ? `${AUTH[c.pqAuth]} (${c.signatures.join(", ")})` : undefined],
    ["Certificate", c?.issuer ? [c.issuer, c.expires ? expiry(c.expires, now) : undefined].filter(Boolean).join(" · ") : undefined],
  ];
}

/** Small tags for good things Firefox reported, with what they mean. */
export function tags(t: TlsInfo): { text: string; title: string }[] {
  const out: { text: string; title: string }[] = [];
  if (t.ech) out.push({ text: "ECH", title: "Encrypted Client Hello: the site's name was hidden from the network" });
  if (t.hsts) out.push({ text: "HSTS", title: "The site tells Firefox to always use HTTPS" });
  return out;
}

/** "a, b +3" */
function some(list: string[], max = 2): string {
  if (list.length === 0) return "none";
  return list.slice(0, max).join(", ") + (list.length > max ? ` +${list.length - max}` : "");
}

/** IPv6 card: where Firefox connected, and the site's addresses. */
export function addressRows(ip: string | undefined, dns: DnsInfo | undefined): Row[] {
  return [["Connected to", ip], ...(dns ? ([["AAAA", some(dns.aaaa)], ["A", some(dns.a)]] satisfies Row[]) : [])];
}
