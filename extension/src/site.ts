// Pure helpers about URLs and addresses. No browser.* here.

export interface Site {
  host: string;
  port: number;
  https: boolean;
}

/** The site a URL belongs to, or undefined for about:, file:, moz-extension:, etc. */
export function siteOf(url: string): Site | undefined {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return undefined;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return undefined;
  if (!u.hostname) return undefined;
  const https = u.protocol === "https:";
  const host = u.hostname.replace(/^\[|\]$/g, "");
  const port = u.port ? Number(u.port) : https ? 443 : 80;
  return { host, port, https };
}

/** A site's key: the same host over http and https differ. */
export function siteKey(s: Site): string {
  return `${s.https ? "https" : "http"}://${s.host}:${s.port}`;
}

/**
 * The https origin that answers "is this site quantum-safe?" for a page: the
 * page's own origin for https, the same host on port 443 for http (does the
 * site have HTTPS at all?). Undefined for non-websites.
 */
export function httpsOriginOf(url: string): string | undefined {
  const site = siteOf(url);
  if (!site) return undefined;
  const host = site.host.includes(":") ? `[${site.host}]` : site.host;
  return site.https && site.port !== 443 ? `https://${host}:${site.port}` : `https://${host}`;
}

/** Is this host an IP address rather than a name? (No DNS lookup needed.) */
export function isIpLiteral(host: string): boolean {
  return familyOf(host) !== "unknown";
}

/** The https:// version of an http URL (same path, default port). */
export function httpsVersion(url: string): string | undefined {
  try {
    const u = new URL(url);
    if (u.protocol !== "http:") return undefined;
    u.protocol = "https:";
    u.port = "";
    return u.toString();
  } catch {
    return undefined;
  }
}

export type Family = "ipv6" | "ipv4" | "unknown";

/**
 * Which IP family a connection really used. NAT64 addresses (64:ff9b::/96)
 * and IPv4-mapped addresses are IPv4 underneath: the site has no IPv6.
 */
export function familyOf(ip: string | undefined): Family {
  if (!ip) return "unknown";
  const a = ip.replace(/^\[|\]$/g, "").toLowerCase();
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(a)) return "ipv4";
  if (!a.includes(":")) return "unknown";
  if (a.startsWith("::ffff:")) return "ipv4";
  if (a.startsWith("64:ff9b::")) return "ipv4";
  return "ipv6";
}
