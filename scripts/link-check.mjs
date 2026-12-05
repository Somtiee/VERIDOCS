#!/usr/bin/env node
/**
 * Internal link check (audit tool). Requires `npm run build` first.
 *
 *   node scripts/link-check.mjs [port]
 *
 * 1. Collects every literal internal href in src/ ("/…" in href= or href:).
 * 2. Starts `next start`, seeds the synthetic demo data in a Chromium context,
 *    visits every known route plus every discovered internal link (BFS), and
 *    collects rendered <a href> targets after hydration.
 * 3. Requests every collected path and reports any non-2xx status.
 * Offline: only localhost is contacted.
 */
import { spawn } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const PORT = Number(process.argv[2] ?? 3401);
const BASE = `http://localhost:${PORT}`;

function walk(dir, out = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(tsx?|mdx?)$/.test(f) && !/\.test\./.test(f)) out.push(p);
  }
  return out;
}

const literal = new Map(); // path -> first source location
for (const file of walk("src")) {
  const text = readFileSync(file, "utf8");
  for (const m of text.matchAll(/(?:href|route)\s*[:=]\s*\{?\s*["'`](\/[^"'`$\s]*)["'`]/g)) {
    const path = m[1].split("#")[0];
    if (path && !literal.has(path)) literal.set(path, file);
  }
}

const server = spawn(process.platform === "win32" ? "npx.cmd" : "npx", ["next", "start", "-p", String(PORT)], { stdio: "ignore", shell: process.platform === "win32" });
const stop = () => {
  try {
    if (process.platform === "win32") spawn("taskkill", ["/pid", String(server.pid), "/T", "/F"], { stdio: "ignore" });
    else server.kill("SIGTERM");
  } catch {}
};
process.on("exit", stop);

async function waitUp() {
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(BASE);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error("server did not start");
}

const ROUTES = (() => {
  const t = readFileSync("tests/e2e/routes.ts", "utf8");
  return [...t.matchAll(/^\s*"(\/[^"]*)",?$/gm)].map((m) => m[1]);
})();

try {
  await waitUp();
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(`${BASE}/app/settings`);
  await page.waitForSelector("html[data-hydrated]", { state: "attached" });
  await page.getByRole("button", { name: "Seed synthetic demo data" }).click();
  await page.waitForFunction(() => /Issued credentials\s*6$/.test([...document.querySelectorAll('[data-testid="data-inventory"] > div')].map((d) => d.textContent ?? "").find((t) => t.startsWith("Issued credentials")) ?? ""), null, { timeout: 120_000 });

  const rendered = new Map(); // path -> page it was found on
  const queue = [...new Set(ROUTES)];
  const visited = new Set();
  while (queue.length && visited.size < 200) {
    const route = queue.shift();
    const key = route.split("#")[0];
    if (visited.has(key)) continue;
    visited.add(key);
    try {
      await page.goto(BASE + route, { waitUntil: "load" });
      await page.waitForSelector("html[data-hydrated]", { state: "attached", timeout: 20_000 });
      await page.waitForTimeout(800); // let local data render its links
    } catch {
      continue;
    }
    const hrefs = await page.$$eval("a[href]", (as) => as.map((a) => a.getAttribute("href")));
    for (const h of hrefs) {
      if (!h || !h.startsWith("/") || h.startsWith("//")) continue;
      const path = h.split("#")[0] || route.split("#")[0];
      if (!rendered.has(path)) rendered.set(path, route);
      if (!visited.has(path) && (path.startsWith("/app") || path.startsWith("/docs") || !path.includes("."))) queue.push(path);
    }
  }
  await browser.close();

  const all = new Map([...[...literal].map(([p, f]) => [p, `source ${f}`]), ...[...rendered].map(([p, r]) => [p, `rendered on ${r}`])]);
  const broken = [];
  for (const [path, where] of all) {
    const r = await fetch(BASE + path, { redirect: "manual" });
    if (r.status >= 400) broken.push({ path, status: r.status, where });
  }
  console.log(JSON.stringify({ literalLinks: literal.size, renderedLinks: rendered.size, pagesVisited: visited.size, checked: all.size, broken }, null, 2));
  stop();
  process.exit(broken.length ? 1 : 0);
} catch (e) {
  console.error(e);
  stop();
  process.exit(2);
}
