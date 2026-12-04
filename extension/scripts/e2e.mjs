// End-to-end check in a throwaway headless Firefox: installs a copy of dist/
// as a temporary add-on over WebDriver BiDi, opens real sites, then prints
// what QuantFox's toolbar button says for each tab and screenshots the popup.
//
// BiDi can't open moz-extension:// pages, so the copy gets one extra
// background script (the hook below) that reports the toolbar state to this
// script over localhost and opens the popups as tabs to screenshot.
//
//   node scripts/e2e.mjs [--out DIR] [URL…]
import { spawn } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

const FIREFOX = process.env.FIREFOX ?? "/Applications/Firefox.app/Contents/MacOS/firefox";
const DIST = new URL("../dist/", import.meta.url).pathname;

const args = process.argv.slice(2);
const outIdx = args.indexOf("--out");
const out = outIdx >= 0 ? args.splice(outIdx, 2)[1] : new URL("../../bin/e2e/", import.meta.url).pathname;
const SITES = args.length
  ? args
  : [
      "https://www.cloudflare.com/",
      "https://research.cloudflare.com/", // ECH
      "https://github.com/",
      "https://www.wikipedia.org/",
      "http://example.com/",
      "http://info.cern.ch/",
      "https://expired.badssl.com/",
    ];

// The hook polls us for a command, runs it, and posts the answer.
let command = "wait";
let answer;
const server = createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    if (req.method === "POST") answer = JSON.parse(body);
    res.setHeader("content-type", "text/plain");
    res.end(req.method === "GET" ? command : "ok");
  });
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const HOOK = `http://127.0.0.1:${server.address().port}/`;

const work = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), "quantfox-e2e-"));
const profile = join(work, "profile");
const ext = join(work, "ext");
mkdirSync(profile);
// Firefox's default DNS-over-HTTPS resolver, so results don't depend on the
// local resolver (some drop AAAA records on networks without IPv6).
writeFileSync(
  join(profile, "user.js"),
  'user_pref("network.trr.mode", 3);\nuser_pref("network.trr.uri", "https://mozilla.cloudflare-dns.com/dns-query");\n',
);
cpSync(DIST, ext, { recursive: true });
writeFileSync(
  join(ext, "e2e-hook.js"),
  `const HOOK = ${JSON.stringify(HOOK)};
async function report() {
  const tabs = [];
  for (const t of await browser.tabs.query({})) {
    if (t.url?.startsWith("moz-extension:")) continue;
    tabs.push({ id: t.id, url: t.url ?? "", title: await browser.action.getTitle({ tabId: t.id }), badge: await browser.action.getBadgeText({ tabId: t.id }) });
  }
  const hasAccess = await browser.permissions.contains({ origins: ["http://*/*", "https://*/*"] });
  for (const t of tabs) await browser.tabs.create({ url: "popup.html?tab=" + t.id, active: false });
  await fetch(HOOK, { method: "POST", body: JSON.stringify({ hasAccess, tabs }) });
}
(async function poll() {
  try {
    if ((await (await fetch(HOOK)).text()) === "report") return report();
  } catch {}
  setTimeout(poll, 500);
})();
`,
);
const manifest = JSON.parse(readFileSync(join(ext, "manifest.json"), "utf8"));
manifest.background.scripts.push("e2e-hook.js");
writeFileSync(join(ext, "manifest.json"), JSON.stringify(manifest));

const ff = spawn(FIREFOX, ["-headless", "-no-remote", "-profile", profile, "--remote-debugging-port", "0"], {
  stdio: ["ignore", "ignore", "pipe"],
  // Lets BiDi screenshot moz-extension:// pages. Throwaway profile only.
  env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: "1" },
});
const wsUrl = await new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error("Firefox didn't start WebDriver BiDi")), 30_000);
  ff.stderr.on("data", (c) => {
    const m = String(c).match(/WebDriver BiDi listening on (ws:\/\/\S+)/);
    if (m) {
      clearTimeout(t);
      resolve(m[1]);
    }
  });
});

const ws = new WebSocket(wsUrl.replace(/\/?$/, "/session"));
await new Promise((r, j) => {
  ws.addEventListener("open", r);
  ws.addEventListener("error", j);
});
let nextId = 0;
const pending = new Map();
ws.addEventListener("message", (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) {
    pending.get(m.id)(m);
    pending.delete(m.id);
  }
});
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, (m) => (m.type === "error" ? reject(new Error(`${method}: ${m.error}: ${m.message}`)) : resolve(m.result)));
    ws.send(JSON.stringify({ id, method, params }));
  });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let failed = false;
try {
  await send("session.new", { capabilities: {} });
  await send("webExtension.install", { extensionData: { type: "path", path: ext } });
  await sleep(1000);

  for (const url of SITES) {
    const { context } = await send("browsingContext.create", { type: "tab" });
    await send("browsingContext.navigate", { context, url, wait: "complete" }).catch((e) =>
      console.error(`  (${url}: ${e.message.split("\n")[0]})`),
    );
  }
  await sleep(5000); // QuantFox's own checks and DNS lookups

  command = "report";
  for (let i = 0; i < 40 && !answer; i++) await sleep(250);
  if (!answer) throw new Error("the add-on never reported (did it load?)");
  if (!answer.hasAccess) {
    console.log("QuantFox has no access to websites in this profile");
    failed = true;
  }
  await sleep(1500); // let the popups render

  const { contexts } = await send("browsingContext.getTree");
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  for (const t of answer.tabs) {
    const lines = t.title.split("\n");
    console.log(`\n${t.url || "(no url)"}  [badge: ${t.badge || "none"}]\n  ${(lines.length > 1 ? lines.slice(1) : lines).join("\n  ")}`);
    if (/^https?:/.test(t.url) && t.title === "QuantFox") failed = true; // never got facts for this tab
    const popup = contexts.find((c) => c.url.endsWith(`popup.html?tab=${t.id}`));
    if (!popup || !/^https?:/.test(t.url)) continue;
    const size = await send("script.evaluate", {
      target: { context: popup.context },
      expression: "JSON.stringify([document.body.scrollWidth, document.body.scrollHeight])",
      awaitPromise: false,
    });
    const [width, height] = JSON.parse(size.result.value);
    const { data } = await send("browsingContext.captureScreenshot", {
      context: popup.context,
      origin: "document",
      clip: { type: "box", x: 0, y: 0, width, height },
    });
    writeFileSync(join(out, new URL(t.url).hostname.replace(/[^a-z0-9.-]/gi, "_") + ".png"), Buffer.from(data, "base64"));
  }
  console.log(`\nPopup screenshots: ${out}`);
} catch (e) {
  console.error(e);
  failed = true;
} finally {
  ws.close();
  ff.kill();
  server.close();
  rmSync(work, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
