/**
 * Local performance measurement against a running production server.
 *   npm run build && npx next start -p 3217 &  node scripts/measure-performance.mjs
 * Chromium via Playwright; CPU throttled 4× (CDP) to approximate a modest phone.
 * Measures: LCP and CLS (PerformanceObserver, buffered), an INP proxy (max
 * Event Timing duration over scripted interactions), JS decoded size and
 * compressed transfer (Resource Timing encodedBodySize), font transfer.
 * These are lab numbers on one machine — not field data.
 */
import { chromium, devices } from "@playwright/test";
import { writeFileSync } from "node:fs";

const BASE = process.env.BASE ?? "http://localhost:3217";
const RUNS = Number(process.env.RUNS ?? 3);
const ROUTES = [
  { route: "/", interact: async (p) => { await p.getByRole("radio", { name: "Modified" }).first().click(); await p.getByRole("tab", { name: /PrivacyPass/ }).click(); } },
  { route: "/app", interact: async (p) => { await p.getByRole("button", { name: /Notifications/ }).first().click(); await p.keyboard.press("Escape"); } },
  { route: "/app/credentials", interact: async (p) => { await p.getByRole("link", { name: "Issue a credential" }).first().hover(); } },
  { route: "/app/verify", interact: async (p) => { await p.getByRole("tab", { name: "Teaching scenarios" }).click(); } },
  { route: "/app/policies/academic-qualification", interact: async (p) => { await p.getByRole("tab", { name: "Truth table" }).click(); } },
  { route: "/app/circuits", interact: async (p) => { await p.getByRole("button", { name: "Reset" }).click(); await p.getByRole("button", { name: "Step", exact: true }).click(); } },
  { route: "/demo", interact: async (p) => { await p.getByRole("button", { name: /Start the guided demo/ }).click(); } },
  { route: "/docs/canonicalization", interact: async (p) => { await p.getByLabel("JSON input").fill('{"b":1,"a":2}'); } },
  { route: "/app/settings", interact: async (p) => { await p.getByRole("radio", { name: /Dark/ }).check(); } },
];

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

async function measure(browser, profile, { route, interact }) {
  const ctx = await browser.newContext(profile === "mobile" ? { ...devices["Pixel 7"] } : { viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: profile === "mobile" ? 4 : 1 });
  let jsBytes = 0;
  page.on("response", async (r) => {
    if (r.request().resourceType() === "script") {
      const len = Number(r.headers()["content-length"] ?? 0) || (await r.body().catch(() => Buffer.alloc(0))).length;
      jsBytes += len;
    }
  });
  await page.addInitScript(() => {
    window.__lcp = 0; window.__cls = 0; window.__inp = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lcp = e.startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: "layout-shift", buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.interactionId) window.__inp = Math.max(window.__inp, e.duration); }).observe({ type: "event", buffered: true, durationThreshold: 16 });
  });
  await page.goto(BASE + route, { waitUntil: "load" });
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(600);
  await interact(page);
  await page.waitForTimeout(800);
  const m = await page.evaluate(() => ({
    lcp: window.__lcp,
    cls: window.__cls,
    inp: window.__inp,
    jsTransfer: performance.getEntriesByType("resource").filter((e) => e.initiatorType === "script" || e.name.endsWith(".js")).reduce((s, e) => s + (e.encodedBodySize || 0), 0),
    fontTransfer: performance.getEntriesByType("resource").filter((e) => e.name.endsWith(".woff2")).reduce((s, e) => s + (e.encodedBodySize || 0), 0),
  }));
  await ctx.close();
  return { ...m, jsKB: Math.round(jsBytes / 1024), jsTransferKB: Math.round(m.jsTransfer / 1024), fontKB: Math.round(m.fontTransfer / 1024) };
}

const browser = await chromium.launch();
const results = [];
for (const profile of ["desktop", "mobile"]) {
  for (const r of ROUTES) {
    const runs = [];
    for (let i = 0; i < RUNS; i++) runs.push(await measure(browser, profile, r));
    const row = {
      profile,
      route: r.route,
      lcpMs: Math.round(median(runs.map((x) => x.lcp))),
      cls: +median(runs.map((x) => x.cls)).toFixed(3),
      inpProxyMs: Math.round(median(runs.map((x) => x.inp))),
      jsDecodedKB: median(runs.map((x) => x.jsKB)),
      jsTransferKB: median(runs.map((x) => x.jsTransferKB)),
      fontKB: median(runs.map((x) => x.fontKB)),
    };
    results.push(row);
    console.log(JSON.stringify(row));
  }
}
await browser.close();
writeFileSync("artifacts/performance-results.json", JSON.stringify({ measuredAt: new Date().toISOString(), base: BASE, runs: RUNS, results }, null, 2));
