#!/usr/bin/env node
/**
 * Serves the static export (out/) the way vercel.json configures Vercel:
 * cleanUrls (/verify → verify.html), the vercel.json headers on every
 * response, and 404.html with status 404 for anything else. Local testing
 * only; no dependencies.
 *
 *   node scripts/serve-static.mjs [port]
 */
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";

const PORT = Number(process.argv[2] ?? process.env.PORT ?? 3218);
const ROOT = resolve("out");
const headers = JSON.parse(readFileSync("vercel.json", "utf8")).headers[0].headers;
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
};

function resolveFile(pathname) {
  const clean = normalize(decodeURIComponent(pathname)).replace(/^([/\\])+/, "");
  const base = join(ROOT, clean);
  if (!base.startsWith(ROOT)) return null; // path traversal
  const candidates = pathname.endsWith("/") ? [join(base, "index.html")] : [base, `${base}.html`, join(base, "index.html")];
  return candidates.find((c) => existsSync(c) && statSync(c).isFile()) ?? null;
}

createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  for (const h of headers) res.setHeader(h.key, h.value);
  if (url.pathname.endsWith(".html") && url.pathname !== "/404.html") {
    // cleanUrls: /x.html → /x
    res.writeHead(308, { Location: url.pathname.replace(/(index)?\.html$/, "") || "/" });
    return res.end();
  }
  const file = resolveFile(url.pathname === "/" ? "/index.html" : url.pathname);
  const target = file ?? join(ROOT, "404.html");
  res.writeHead(file ? 200 : 404, { "Content-Type": TYPES[extname(target)] ?? "application/octet-stream" });
  createReadStream(target).pipe(res);
}).listen(PORT, () => console.log(`static export on http://localhost:${PORT}`));
