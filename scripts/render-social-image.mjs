/**
 * Renders the 1200×630 social preview image (src/app/opengraph-image.png)
 * from an inline HTML composition using the self-hosted brand fonts.
 * Run: node scripts/render-social-image.mjs   (requires Playwright Chromium)
 */
import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const font = (p) => readFileSync(resolve(root, "node_modules/@fontsource-variable", p)).toString("base64");
const fraunces = font("fraunces/files/fraunces-latin-wght-normal.woff2");
const frauncesItalic = font("fraunces/files/fraunces-latin-wght-italic.woff2");
const instrument = font("instrument-sans/files/instrument-sans-latin-wght-normal.woff2");
const mark = readFileSync(resolve(root, "public/brand/veridocs-mark.svg"), "utf8");

const html = `<!doctype html><html><head><style>
@font-face{font-family:F;src:url(data:font/woff2;base64,${fraunces}) format('woff2');font-weight:100 900}
@font-face{font-family:F;font-style:italic;src:url(data:font/woff2;base64,${frauncesItalic}) format('woff2');font-weight:100 900}
@font-face{font-family:I;src:url(data:font/woff2;base64,${instrument}) format('woff2');font-weight:400 700}
*{margin:0;box-sizing:border-box}
body{width:1200px;height:630px;background:#F6F4EE;color:#10263A;font-family:I;position:relative;overflow:hidden}
.rule{position:absolute;top:0;bottom:0;width:1px;background:#DDD7C9}
.lines{position:absolute;inset:0;background-image:linear-gradient(to bottom,rgba(221,215,201,.55) 1px,transparent 1px);background-size:100% 28px}
.wrap{position:absolute;left:96px;top:84px;right:96px}
.brand{display:flex;align-items:center;gap:16px;font-family:F;font-weight:600;font-size:30px;letter-spacing:.14em}
.brand svg{width:52px;height:52px}
h1{font-family:F;font-weight:420;font-size:84px;line-height:1.02;letter-spacing:-.035em;margin-top:64px;max-width:900px}
h1 em{color:#087F73}
p{margin-top:28px;font-size:28px;color:#4A5A6A}
.seal{position:absolute;right:96px;bottom:84px;display:flex;gap:10px;font-size:18px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:#75602F}
.dot{width:14px;height:14px;border-radius:99px;background:#B89A5E;margin-top:3px}
</style></head><body><div class="lines"></div><div class="rule" style="left:64px"></div><div class="rule" style="right:64px"></div>
<div class="wrap"><div class="brand">${mark}VERIDOCS</div>
<h1>Trust the proof, <em>not just</em> the document.</h1>
<p>Issue with confidence. Verify with evidence. Share with privacy.</p></div>
<div class="seal"><span class="dot"></span>Educational · Synthetic data only</div></body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html);
await page.evaluate(() => document.fonts.ready);
writeFileSync(resolve(root, "src/app/opengraph-image.png"), await page.screenshot({ type: "png" }));
writeFileSync(resolve(root, "src/app/opengraph-image.alt.txt"), "VERIDOCS — Trust the proof, not just the document. Educational credential verification with synthetic data.");
await browser.close();
console.log("wrote src/app/opengraph-image.png");
