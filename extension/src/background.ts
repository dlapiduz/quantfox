// Background script (event page). Records what Firefox reports about each
// tab's own connection, checks a site's HTTPS itself when the page can't say
// (http pages, tabs opened before install, pages restored from history), looks
// up the site's addresses, and keeps every tab's icon in step.
// Decisions live in verdict.ts / visual.ts / cache.ts / connection.ts; this
// file is only Firefox wiring.
import { entryFor, isFresh, prune, type Entry } from "./cache.ts";
import { friendlyError, lookupFromError, SECURITY_INFO_OPTIONS, tlsFromSecurityInfo } from "./connection.ts";
import { iconImages } from "./icon.ts";
import { httpsOriginOf, isIpLiteral, siteKey, siteOf } from "./site.ts";
import type { Assessment, DnsInfo, Lookup, TabFacts, TlsInfo } from "./types.ts";
import { assess, tlsFor } from "./verdict.ts";
import { visualFor } from "./visual.ts";

export const SITES = ["http://*/*", "https://*/*"];
const CHECK_TIMEOUT = 15_000;
const OWN = browser.runtime.getURL("");

// The event page can be unloaded when idle, so state is mirrored to
// storage.session (memory only, cleared when Firefox quits).
interface State {
  tabs: Record<string, TabFacts>;
  tls: Record<string, Entry<TlsInfo>>; // by https origin: QuantFox's own checks
  dns: Record<string, Entry<DnsInfo>>; // by host
}
let state: Promise<State> | undefined;
function load(): Promise<State> {
  state ??= browser.storage.session.get(["tabs", "tls", "dns"]).then((s) => ({
    tabs: (s.tabs as State["tabs"]) ?? {},
    tls: (s.tls as State["tls"]) ?? {},
    dns: (s.dns as State["dns"]) ?? {},
  }));
  return state;
}
async function save(s: State): Promise<void> {
  const now = Date.now();
  s.tls = prune(s.tls, now);
  s.dns = prune(s.dns, now);
  await browser.storage.session.set({ tabs: s.tabs, tls: s.tls, dns: s.dns });
}

/** Firefox sends the server address with response headers; the types leave it out. */
type HeadersDetails = browser.webRequest._OnHeadersReceivedDetails & { ip?: string };

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

// --- The page's own connection -------------------------------------------

// getSecurityInfo only works inside a *blocking* onHeadersReceived listener.
// QuantFox never blocks or changes anything: it reads, and lets the response
// through. Main frames only, so ordinary page traffic never waits on us.
browser.webRequest.onHeadersReceived.addListener(
  async (d: HeadersDetails) => {
    if (d.tabId < 0) return {};
    let tls: TlsInfo | undefined;
    const origin = httpsOriginOf(d.url);
    if (origin && d.url.startsWith("https:")) {
      try {
        const sec = await browser.webRequest.getSecurityInfo(d.requestId, SECURITY_INFO_OPTIONS);
        tls = tlsFromSecurityInfo(sec, { from: "page", origin, ip: d.ip, at: d.timeStamp });
      } catch {
        // No security info (e.g. served by a service worker): we'll check the site instead.
      }
    }
    void setPageFacts(d.tabId, { url: d.url, ip: d.ip, tls, at: d.timeStamp });
    return {};
  },
  { urls: SITES, types: ["main_frame"] },
  ["blocking"],
);

// A main page that failed over HTTPS: certificate errors, refused, reset.
browser.webRequest.onErrorOccurred.addListener(
  (d) => {
    const origin = httpsOriginOf(d.url);
    if (d.tabId < 0 || !origin || !d.url.startsWith("https:")) return;
    const lookup = lookupFromError(d.error, { from: "page", origin, at: d.timeStamp });
    if (lookup.kind === "done") void setPageFacts(d.tabId, { url: d.url, tls: lookup.value, at: d.timeStamp });
  },
  { urls: SITES, types: ["main_frame"] },
);

async function setPageFacts(tabId: number, facts: TabFacts): Promise<void> {
  const s = await load();
  const prev = s.tabs[tabId];
  // A redirect chain reports each hop; answers can land out of order.
  if (prev?.at !== undefined && facts.at !== undefined && prev.at > facts.at) return;
  await setFacts(tabId, facts);
}

async function setFacts(tabId: number, facts: TabFacts): Promise<void> {
  const s = await load();
  s.tabs[tabId] = facts;
  await save(s);
  await render(tabId);
  ensure(facts);
}

// --- QuantFox's own checks -----------------------------------------------

const inflightTls = new Map<string, Promise<Lookup<TlsInfo>>>();
const inflightDns = new Map<string, Promise<Lookup<DnsInfo>>>();

/** Starts whatever this tab's verdict still needs. */
function ensure(facts: TabFacts, force = false): Promise<unknown> {
  const site = siteOf(facts.url);
  const origin = httpsOriginOf(facts.url);
  if (!site || !origin) return Promise.resolve();
  const jobs: Promise<unknown>[] = [ensureDns(site.host, force)];
  if (force || !site.https || !facts.tls) jobs.push(ensureTls(origin, force));
  return Promise.all(jobs);
}

function ensureTls(origin: string, force: boolean): Promise<Lookup<TlsInfo>> {
  return once(inflightTls, origin, async (s) => {
    const cached = s.tls[origin];
    if (!force && isFresh(cached, Date.now())) return cached.lookup;
    const lookup = await checkHttps(origin);
    const entry = entryFor(lookup, "tls", Date.now());
    if (entry) s.tls[origin] = entry;
    return lookup;
  });
}

function ensureDns(host: string, force: boolean): Promise<Lookup<DnsInfo>> {
  return once(inflightDns, host, async (s) => {
    const cached = s.dns[host];
    if (!force && isFresh(cached, Date.now())) return cached.lookup;
    const lookup = await lookupDns(host);
    const entry = entryFor(lookup, "dns", Date.now());
    if (entry) s.dns[host] = entry;
    return lookup;
  });
}

/** Runs one job per key at a time, saves, and re-renders every tab when it lands. */
function once<T>(inflight: Map<string, Promise<T>>, key: string, job: (s: State) => Promise<T>): Promise<T> {
  const running = inflight.get(key);
  if (running) return running;
  const p = (async () => {
    const s = await load();
    const result = await job(s);
    await save(s);
    return result;
  })().finally(() => {
    inflight.delete(key);
    void renderAll();
  });
  inflight.set(key, p);
  return p;
}

/**
 * One HEAD request to the site's https origin, without cookies, and read the
 * security info Firefox reports for it. It's Firefox's own TLS stack, so the
 * answer is what Firefox negotiates with that server, exactly.
 */
function checkHttps(origin: string): Promise<Lookup<TlsInfo>> {
  const url = `${origin}/`;
  const at = Date.now();
  return new Promise((resolve) => {
    let settled = false;
    const mine = (d: { tabId: number; url: string; originUrl?: string }) =>
      d.tabId === -1 && d.url === url && (d.originUrl ?? "").startsWith(OWN);
    const onHeaders = async (d: HeadersDetails) => {
      if (!mine(d)) return {};
      try {
        const sec = await browser.webRequest.getSecurityInfo(d.requestId, SECURITY_INFO_OPTIONS);
        const tls = tlsFromSecurityInfo(sec, { from: "check", origin, ip: d.ip, at });
        finish(tls ? { kind: "done", value: tls } : { kind: "failed", error: "Firefox didn't report the key exchange" });
      } catch (e) {
        finish({ kind: "failed", error: errorText(e) });
      }
      return {};
    };
    const onError = (d: browser.webRequest._OnErrorOccurredDetails) => {
      if (mine(d)) finish(lookupFromError(d.error, { from: "check", origin, at }));
    };
    const finish = (lookup: Lookup<TlsInfo>) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      browser.webRequest.onHeadersReceived.removeListener(onHeaders);
      browser.webRequest.onErrorOccurred.removeListener(onError);
      resolve(lookup);
    };
    const filter = { urls: SITES, types: ["xmlhttprequest" as const], tabId: -1 };
    browser.webRequest.onHeadersReceived.addListener(onHeaders, filter, ["blocking"]);
    browser.webRequest.onErrorOccurred.addListener(onError, filter);
    const timer = setTimeout(() => finish({ kind: "failed", error: "timed out" }), CHECK_TIMEOUT);
    // The listeners above give the exact answer; the fetch's own outcome only
    // matters if Firefox never reported the request (give it a moment).
    fetch(url, { method: "HEAD", cache: "no-store", credentials: "omit", redirect: "manual" }).then(
      () => setTimeout(() => finish({ kind: "failed", error: "Firefox didn't report the connection" }), 1000),
      (e) => setTimeout(() => finish({ kind: "failed", error: friendlyError(errorText(e)) }), 1000),
    );
  });
}

/** AAAA and A records from Firefox's own resolver (DNS over HTTPS too, if it's on). */
async function lookupDns(host: string): Promise<Lookup<DnsInfo>> {
  const at = Date.now();
  if (isIpLiteral(host)) {
    const v6 = host.includes(":");
    return { kind: "done", value: { aaaa: v6 ? [host] : [], a: v6 ? [] : [host], at } };
  }
  const resolve = async (flags: browser.dns.ResolveFlags) => {
    try {
      return (await browser.dns.resolve(host, flags)).addresses;
    } catch (e) {
      if (/NS_ERROR_UNKNOWN_HOST/.test(errorText(e))) return []; // no records of that type
      throw e;
    }
  };
  try {
    const [aaaa, a] = await Promise.all([resolve(["disable_ipv4"]), resolve(["disable_ipv6"])]);
    if (aaaa.length === 0 && a.length === 0) return { kind: "failed", error: "the name doesn't resolve" };
    return { kind: "done", value: { aaaa, a, at } };
  } catch (e) {
    return { kind: "failed", error: friendlyError(errorText(e)) };
  }
}

// --- Rendering -----------------------------------------------------------

function lookupOf<T>(cache: Record<string, Entry<T>>, inflight: Map<string, unknown>, key: string | undefined): Lookup<T> {
  if (!key) return { kind: "none" };
  if (inflight.has(key)) return { kind: "pending" };
  const e = cache[key];
  return e ? e.lookup : { kind: "none" };
}

interface View {
  facts: TabFacts;
  tls: Lookup<TlsInfo>;
  dns: Lookup<DnsInfo>;
  assessment: Assessment;
}

async function view(tabId: number): Promise<View | undefined> {
  const s = await load();
  const facts = s.tabs[tabId];
  if (!facts) return undefined;
  const check = lookupOf(s.tls, inflightTls, httpsOriginOf(facts.url));
  const tls = tlsFor(facts, check);
  const dns = lookupOf(s.dns, inflightDns, siteOf(facts.url)?.host);
  return { facts, tls, dns, assessment: assess(facts, tls, dns) };
}

async function render(tabId: number): Promise<View | undefined> {
  const v = await view(tabId);
  if (!v) return undefined;
  const look = visualFor(v.assessment);
  try {
    await Promise.all([
      browser.action.setIcon({ tabId, imageData: iconImages(look.color, look.glyph) as never }),
      browser.action.setBadgeText({ tabId, text: look.badgeText }),
      browser.action.setBadgeBackgroundColor({ tabId, color: look.badgeColor }),
      browser.action.setBadgeTextColor({ tabId, color: "#ffffff" }),
      browser.action.setTitle({ tabId, title: look.title }),
    ]);
  } catch {
    // The tab closed while we were working.
  }
  return v;
}

async function renderAll(): Promise<void> {
  const s = await load();
  await Promise.all(Object.keys(s.tabs).map((id) => render(Number(id))));
}

// --- Tabs ----------------------------------------------------------------

// URL changes without a new response: in-page navigation, history restores,
// tabs that predate QuantFox. Keep the connection facts only within one site.
// Without host access to a page (about:, add-on pages), Firefox gives no URL:
// that's not a website.
browser.tabs.onUpdated.addListener((tabId, change, tab) => {
  if (!change.url && change.status !== "complete") return;
  const url = tab.url ?? "";
  void (async () => {
    const s = await load();
    const prev = s.tabs[tabId];
    if (prev?.url === url) return;
    const prevSite = prev && siteOf(prev.url);
    const site = siteOf(url);
    const same = prevSite && site && siteKey(prevSite) === siteKey(site);
    await setFacts(tabId, same ? { ...prev, url } : { url });
  })();
});

browser.tabs.onRemoved.addListener((tabId) => {
  void (async () => {
    const s = await load();
    delete s.tabs[tabId];
    await save(s);
  })();
});

/** Covers tabs that were already open (install, startup, access just granted). */
async function adoptOpenTabs(): Promise<void> {
  const tabs = await browser.tabs.query({});
  const s = await load();
  for (const t of tabs) {
    if (t.id === undefined) continue;
    const url = t.url ?? "";
    if (s.tabs[t.id]?.url !== url) await setFacts(t.id, { url });
  }
}
browser.runtime.onInstalled.addListener(() => void adoptOpenTabs());
browser.runtime.onStartup.addListener(() => void adoptOpenTabs());
browser.permissions.onAdded.addListener(() => void adoptOpenTabs());

// --- Popup ---------------------------------------------------------------

export interface PopupState {
  facts?: TabFacts;
  assessment?: Assessment;
  tls: Lookup<TlsInfo>;
  dns: Lookup<DnsInfo>;
  /** Has the user granted QuantFox access to websites? Without it Firefox tells us nothing. */
  hasAccess: boolean;
}

export type PopupRequest = { type: "state" | "recheck"; tabId: number };

browser.runtime.onMessage.addListener(async (msg: PopupRequest): Promise<PopupState> => {
  const hasAccess = await browser.permissions.contains({ origins: SITES });
  const s = await load();
  let facts = s.tabs[msg.tabId];
  if (!facts) {
    const tab = await browser.tabs.get(msg.tabId).catch(() => undefined);
    if (tab) {
      facts = { url: tab.url ?? "" };
      await setFacts(msg.tabId, facts);
    }
  }
  if (facts && msg.type === "recheck") await ensure(facts, true);
  const v = await render(msg.tabId);
  return {
    facts: v?.facts,
    assessment: v?.assessment,
    tls: v?.tls ?? { kind: "none" },
    dns: v?.dns ?? { kind: "none" },
    hasAccess,
  };
});
