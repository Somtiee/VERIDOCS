#!/usr/bin/env node
/**
 * UI audit capture (Prompt 07 audit). Requires `npm run build` first.
 *
 *   node scripts/ui-audit.mjs [port]
 *
 * For every route in tests/e2e/routes.ts × widths 320/375/390/768/1024/1440 ×
 * light/dark, with the synthetic demo data seeded:
 *  - saves a full-page JPEG to artifacts/ui-audit/<theme>/<width>/<route>.jpg
 *  - measures page-level horizontal overflow, clipped text (overflow hidden
 *    with scrollWidth > clientWidth, excluding intentional truncate/sr-only),
 *    interactive targets smaller than 24×24 CSS px (WCAG 2.2 SC 2.5.8, inline
 *    text links excepted) and controls without an accessible name.
 * Writes artifacts/ui-audit/results.json. Offline: localhost only.
 */
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const PORT = Number(process.argv[2] ?? 3403);
const BASE = `http://localhost:${PORT}`;
const WIDTHS = [320, 375, 390, 768, 1024, 1440];
const THEMES = ["light", "dark"];
const OUT = "artifacts/ui-audit";

const ROUTES = [...readFileSync("tests/e2e/routes.ts", "utf8").matchAll(/^\s*"(\/[^"]*)",?$/gm)].map((m) => m[1]);
const slug = (r) => (r === "/" ? "home" : r.replace(/^\//, "").replace(/[/?=&]+/g, "_"));

const server = spawn(process.platform === "win32" ? "npx.cmd" : "npx", ["next", "start", "-p", String(PORT)], { stdio: "ignore", shell: process.platform === "win32" });
const stop = () => {
  try {
    if (process.platform === "win32") spawn("taskkill", ["/pid", String(server.pid), "/T", "/F"], { stdio: "ignore" });
    else server.kill("SIGTERM");
  } catch {}
};
process.on("exit", stop);

for (let i = 0; i < 120; i++) {
  try {
    if ((await fetch(BASE)).ok) break;
  } catch {}
  await new Promise((r) => setTimeout(r, 1000));
}

const measure = () => {
  const doc = document.documentElement;
  const overflow = doc.scrollWidth - doc.clientWidth;
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && !el.closest("[hidden],[inert],dialog:not([open]),.sr-only");
  };
  const clipped = [];
  for (const el of document.querySelectorAll("body *")) {
    if (!visible(el) || !el.textContent?.trim() || el.children.length > 3) continue;
    const s = getComputedStyle(el);
    if ((s.overflowX === "hidden" || s.overflowX === "clip") && el.scrollWidth > el.clientWidth + 1 && s.textOverflow !== "ellipsis" && !el.classList.contains("truncate") && !el.closest(".truncate,[data-allow-clip]")) {
      clipped.push(`${el.tagName.toLowerCase()}.${[...el.classList].slice(0, 3).join(".")}: "${el.textContent.trim().slice(0, 50)}"`);
    }
  }
  const small = [];
  const unnamed = [];
  for (const el of document.querySelectorAll("a[href],button,input:not([type=hidden]),select,textarea,[role=button],[role=tab],[role=menuitem],[role=radio],[role=checkbox]")) {
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    const inlineLink = el.tagName === "A" && getComputedStyle(el).display === "inline" && el.closest("p,li,dd,td,figcaption,small");
    const isNativeCheck = el.tagName === "INPUT" && ["checkbox", "radio"].includes(el.type) && el.closest("label");
    if (!inlineLink && !isNativeCheck && (r.width < 24 || r.height < 24)) small.push(`${el.tagName.toLowerCase()} "${(el.getAttribute("aria-label") || el.textContent || el.getAttribute("name") || "").trim().slice(0, 40)}" ${Math.round(r.width)}×${Math.round(r.height)}`);
    const name = el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || el.getAttribute("title") || el.textContent?.trim() || (el.id && document.querySelector(`label[for="${el.id}"]`)?.textContent?.trim()) || el.closest("label")?.textContent?.trim() || el.getAttribute("placeholder") || el.querySelector("img[alt],svg[aria-label]");
    if (!name) unnamed.push(`${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}.${[...el.classList].slice(0, 2).join(".")}`);
  }
  return { overflow, clipped: [...new Set(clipped)].slice(0, 10), small: [...new Set(small)].slice(0, 15), unnamed: [...new Set(unnamed)].slice(0, 10) };
};

const browser = await chromium.launch();
const results = [];
for (const theme of THEMES) {
  const context = await browser.newContext({ colorScheme: theme, reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${BASE}/app/settings`);
  await page.waitForSelector("html[data-hydrated]", { state: "attached" });
  await page.getByRole("button", { name: "Seed synthetic demo data" }).click();
  await page.waitForFunction(() => /Issued credentials\s*6$/.test([...document.querySelectorAll('[data-testid="data-inventory"] > div')].map((d) => d.textContent ?? "").find((t) => t.startsWith("Issued credentials")) ?? ""), null, { timeout: 120_000 });
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
    mkdirSync(`${OUT}/${theme}/${width}`, { recursive: true });
    for (const route of ROUTES) {
      try {
        await page.goto(BASE + route, { waitUntil: "load" });
        await page.waitForSelector("html[data-hydrated]", { state: "attached", timeout: 20_000 });
        await page.waitForTimeout(600);
        const m = await page.evaluate(measure);
        const file = `${OUT}/${theme}/${width}/${slug(route)}.jpg`;
        await page.screenshot({ path: file, fullPage: true, type: "jpeg", quality: 55 });
        results.push({ theme, width, route, file, ...m });
      } catch (e) {
        results.push({ theme, width, route, error: String(e).slice(0, 200) });
      }
    }
  }
  await context.close();
}
await browser.close();
writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 2));
const bad = results.filter((r) => r.error || r.overflow > 0 || r.clipped?.length || r.small?.length || r.unnamed?.length);
console.log(JSON.stringify({ captures: results.length, withFindings: bad.length, overflow: results.filter((r) => r.overflow > 0).map((r) => `${r.theme} ${r.width} ${r.route} +${r.overflow}`), errors: results.filter((r) => r.error).map((r) => `${r.theme} ${r.width} ${r.route}`) }, null, 2));
stop();
process.exit(0);
