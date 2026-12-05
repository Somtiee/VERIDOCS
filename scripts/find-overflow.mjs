/** Lists elements wider than the viewport. Usage: node scripts/find-overflow.mjs <url> [width] */
import { chromium } from "@playwright/test";
const [url, w = "320"] = process.argv.slice(2);
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: Number(w), height: 800 } });
await p.goto(url, { waitUntil: "networkidle" });
const out = await p.evaluate(() => {
  const vw = document.documentElement.clientWidth;
  return [...document.querySelectorAll("body *")]
    .filter((e) => e.getBoundingClientRect().right > vw + 0.5)
    .slice(0, 12)
    .map((e) => `${e.tagName.toLowerCase()}.${String(e.className).slice(0, 90)} right=${Math.round(e.getBoundingClientRect().right)} text=${(e.textContent ?? "").trim().slice(0, 40)}`);
});
console.log(out.join("\n"));
await b.close();
