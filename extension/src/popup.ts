// The popup: the same verdict as the icon, with the details behind it.
import type { PopupRequest, PopupState } from "./background.ts";
import { addressRows, encryptionRows, tags, type Row } from "./details.ts";
import { drawIcon } from "./icon.ts";
import { visualFor } from "./visual.ts";

const SITES = ["http://*/*", "https://*/*"];
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

async function activeTabId(): Promise<number | undefined> {
  // popup.html?tab=N shows tab N: for screenshots and debugging in a tab.
  const forced = new URLSearchParams(location.search).get("tab");
  if (forced) return Number(forced);
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  return tab?.id;
}

/** Fills a <dl> with label/value pairs, skipping empty values. */
function rows(id: string, items: Row[]): void {
  $(id).replaceChildren(
    ...items.filter((r): r is [string, string] => !!r[1]).flatMap(([label, value]) => {
      const dt = document.createElement("dt");
      const dd = document.createElement("dd");
      dt.textContent = label;
      dd.textContent = value;
      return [dt, dd];
    }),
  );
}

function ago(at: number): string {
  const s = Math.round((Date.now() - at) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return `${Math.round(s / 3600)} h ago`;
}

function show(st: PopupState): void {
  const a = st.assessment;
  const v = a ? visualFor(a) : undefined;
  const canvas = $<HTMLCanvasElement>("icon");
  const dpr = window.devicePixelRatio || 1;
  canvas.width = canvas.height = 40 * dpr;
  if (v) drawIcon(canvas.getContext("2d")!, 40 * dpr, v.color, v.glyph);

  $("host").textContent = a?.host ?? "This page";
  $("pq-verdict").textContent = a?.pqText ?? "Not a website";
  $("pq-card").dataset.verdict = a?.pq ?? "not-a-website";
  const v6 = (a?.v6Text ?? "").replace(/^IPv6: /, "");
  $("v6-verdict").textContent = v6 ? v6[0]!.toUpperCase() + v6.slice(1) : "—";
  $("v6-card").dataset.verdict = a?.v6 ?? "unknown";

  const t = st.tls.kind === "done" ? st.tls.value : undefined;
  const http = st.facts?.url.startsWith("http:");
  rows("pq-details", t ? encryptionRows(t, !!http, Date.now()) : []);
  $("pq-tags").replaceChildren(
    ...(t ? tags(t) : []).map(({ text, title }) => {
      const span = document.createElement("span");
      span.className = "tag";
      span.textContent = text;
      span.title = title;
      return span;
    }),
  );
  $("pq-note").textContent = a?.note ?? "";
  $("pq-note").hidden = !a?.note;
  rows("v6-details", addressRows(st.facts?.ip, st.dns.kind === "done" ? st.dns.value : undefined));

  $("checked").textContent = t
    ? t.from === "page"
      ? `From Firefox's connection for this page · ${ago(t.at)}`
      : `From QuantFox's check of ${t.origin} · ${ago(t.at)}`
    : "";

  $("access").hidden = st.hasAccess;
  const upgrade = $<HTMLButtonElement>("upgrade");
  upgrade.hidden = !a?.httpsUrl;
  upgrade.onclick = async () => {
    const tabId = await activeTabId();
    if (tabId !== undefined && a?.httpsUrl) await browser.tabs.update(tabId, { url: a.httpsUrl });
    window.close();
  };
  $<HTMLButtonElement>("recheck").hidden = !a?.host;
}

async function ask(type: PopupRequest["type"]): Promise<void> {
  const tabId = await activeTabId();
  if (tabId === undefined) return;
  const button = $<HTMLButtonElement>("recheck");
  button.disabled = true;
  button.textContent = type === "recheck" ? "Checking…" : "Check again";
  try {
    show((await browser.runtime.sendMessage({ type, tabId } satisfies PopupRequest)) as PopupState);
  } finally {
    button.disabled = false;
    button.textContent = "Check again";
  }
}

$("recheck").addEventListener("click", () => void ask("recheck"));
$("allow").addEventListener("click", () => {
  // Must be called straight from the click.
  void browser.permissions.request({ origins: SITES }).then((ok) => {
    if (ok) void ask("state");
  });
});
void ask("state");
