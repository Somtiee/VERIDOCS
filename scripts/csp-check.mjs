/** Loads key routes on a running build and reports CSP violations + whether React hydrated. Usage: node scripts/csp-check.mjs http://localhost:3301 */
import { chromium } from "@playwright/test";
const base = process.argv[2];
const routes = ["/", "/verify", "/demo", "/docs/canonicalization", "/app", "/app/issue", "/app/policies/academic-qualification", "/app/settings"];
const b = await chromium.launch();
for (const r of routes) {
  const p = await b.newPage();
  const v = [];
  p.on("console", (m) => { if (/Content.Security.Policy|CSP|Refused/i.test(m.text())) v.push(m.text().slice(0, 160)); });
  await p.goto(base + r, { waitUntil: "networkidle" });
  // React attaches internal keys to hydrated DOM nodes; none appear if hydration scripts were blocked.
  const reactAttached = await p.evaluate(() => Object.keys(document.querySelector("main, body") ?? {}).some((k) => k.startsWith("__react")));
  console.log(r, "violations:", v.length, "react:", reactAttached, v[0] ?? "");
  await p.close();
}
await b.close();
