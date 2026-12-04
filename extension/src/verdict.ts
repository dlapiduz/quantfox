// Facts in, verdict out. Everything the icon and popup show is decided here.
import type { Assessment, DnsInfo, Lookup, PqVerdict, TabFacts, TlsInfo, V6Verdict } from "./types.ts";
import { familyOf, httpsVersion, siteOf } from "./site.ts";

/**
 * Which TLS answer speaks for a tab. An https page's own connection, unless
 * QuantFox has checked the site since (the "Check again" button). An http page
 * only has QuantFox's check of the site's https origin.
 */
export function tlsFor(facts: TabFacts, check: Lookup<TlsInfo>): Lookup<TlsInfo> {
  const site = siteOf(facts.url);
  if (!site) return { kind: "none" };
  const page = site.https ? facts.tls : undefined;
  if (!page) return check;
  if (check.kind === "done" && check.value.at > page.at) return check;
  if (check.kind === "pending") return check;
  return { kind: "done", value: page };
}

export function assess(facts: TabFacts, tls: Lookup<TlsInfo>, dns: Lookup<DnsInfo>): Assessment {
  const site = siteOf(facts.url);
  if (!site) {
    return { pq: "not-a-website", v6: "unknown", pqText: "Not a website", v6Text: "" };
  }
  const [pq, pqText] = site.https ? httpsVerdict(tls) : httpVerdict(tls);
  const [v6, v6Text] = v6Verdict(facts.ip, dns);
  const a: Assessment = { host: site.host, pq, v6, pqText, v6Text };
  if (pq === "not-encrypted" && tls.kind === "done") a.httpsUrl = httpsVersion(facts.url);
  const root = tls.kind === "done" ? tls.value.cert?.installedRoot : undefined;
  if (root) {
    a.note = `Certificate from a root installed on this computer (${root}): a proxy, security software or private CA is in the path, and this is about the connection to it`;
  }
  return a;
}

function kex(t: TlsInfo): string {
  return t.postQuantum ? `quantum-safe, ${t.group}` : `classical, ${t.group}`;
}

/** An https page: how good is its key exchange? */
function httpsVerdict(tls: Lookup<TlsInfo>): [PqVerdict, string] {
  switch (tls.kind) {
    case "none":
    case "pending":
      return ["checking", "Checking key exchange…"];
    case "failed":
      return ["unknown", `Couldn't check key exchange: ${tls.error}`];
  }
  const t = tls.value;
  if (t.error) return ["no-https", `No working HTTPS: ${t.error}`];
  if (!t.group) return ["unknown", "Couldn't check key exchange: Firefox didn't report one"];
  if (t.postQuantum) return ["quantum-safe", `Quantum-safe key exchange (${t.group})`];
  return ["classical", `Classical key exchange (${t.group}), not quantum-safe`];
}

/** An http page: does the site have working HTTPS at all, and how good is it? */
function httpVerdict(tls: Lookup<TlsInfo>): [PqVerdict, string] {
  switch (tls.kind) {
    case "none":
    case "pending":
      return ["not-encrypted", "Not encrypted (HTTP); checking whether the site has HTTPS…"];
    case "failed":
      return ["not-encrypted", `Not encrypted (HTTP); couldn't check for HTTPS: ${tls.error}`];
  }
  const t = tls.value;
  if (t.error) return ["no-https", `No working HTTPS: ${t.error}`];
  if (!t.group) return ["not-encrypted", "Not encrypted: this page is HTTP, but the site has HTTPS"];
  return ["not-encrypted", `Not encrypted: this page is HTTP, but the site has HTTPS (${kex(t)})`];
}

function v6Verdict(ip: string | undefined, dns: Lookup<DnsInfo>): [V6Verdict, string] {
  const family = familyOf(ip);
  if (family === "ipv6") return ["ipv6", `IPv6: connected over IPv6 (${ip})`];
  if (dns.kind === "done") {
    if (dns.value.aaaa.length > 0) {
      return family === "ipv4"
        ? ["ipv6-available", "IPv6: the site has it, but you connected over IPv4"]
        : ["ipv6-available", "IPv6: the site has it"];
    }
    // Only what was observed: some resolvers (e.g. Tailscale MagicDNS on a
    // network without IPv6) drop AAAA records the site does publish.
    return ["no-ipv6", "IPv6: your DNS returned no IPv6 address for the site"];
  }
  if (dns.kind === "failed") return ["unknown", `IPv6: couldn't look up the site's addresses (${dns.error})`];
  return ["unknown", "IPv6: checking…"];
}
