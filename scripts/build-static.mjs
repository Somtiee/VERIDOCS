#!/usr/bin/env node
/**
 * Static export for file-only hosting: `npm run build:static` → out/.
 *
 * Next.js does not support the proxy (src/proxy.ts) or next.config headers in
 * `output: "export"` mode. For this build only, the proxy file is moved aside
 * and always restored afterwards (even if the build fails). Headers come from
 * vercel.json instead (kept equal by src/lib/deploy-config.test.ts); unknown
 * docs and policy ids have no file, so the host's 404.html is served.
 *
 * Windows fix-up: Next 16's exporter names segment-prefetch files with
 * `segmentPath.replace(/\//g, ".")`, but on Windows the collected paths use
 * `\`, so `__next.a.b.__PAGE__.txt` is written as `__next.a/b/__PAGE__.txt`
 * and the client router's flat request 404s. flattenSegmentDirs() renames
 * them to the flat names the client requests. On Linux (e.g. Vercel) there
 * is nothing to flatten and it is a no-op.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";

const PROXY = "src/proxy.ts";
const ASIDE = "src/proxy.ts.static-build-aside";
if (existsSync(ASIDE)) {
  console.error(`${ASIDE} exists: a previous static build did not finish. Restore it to ${PROXY} first.`);
  process.exit(2);
}

function filesUnder(dir, prefix = "") {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...filesUnder(p, `${prefix}${name}.`));
    else out.push({ src: p, flat: `${prefix}${name}` });
  }
  return out;
}

/** Returns the number of files moved. */
function flattenSegmentDirs(root) {
  let moved = 0;
  for (const name of readdirSync(root)) {
    const p = join(root, name);
    if (!statSync(p).isDirectory()) continue;
    if (name.startsWith("__next.")) {
      for (const f of filesUnder(p)) {
        const dest = join(root, `${name}.${f.flat}`);
        if (existsSync(dest)) throw new Error(`Refusing to overwrite ${dest}`);
        renameSync(f.src, dest);
        moved++;
      }
      rmSync(p, { recursive: true });
    } else if (name !== "_next") {
      moved += flattenSegmentDirs(p);
    }
  }
  return moved;
}

rmSync("out", { recursive: true, force: true });
renameSync(PROXY, ASIDE);
let status = 1;
try {
  const r = spawnSync(process.platform === "win32" ? "npx.cmd" : "npx", ["next", "build"], {
    stdio: "inherit",
    shell: process.platform === "win32",
    env: { ...process.env, VERIDOCS_STATIC: "1" },
  });
  status = r.status ?? 1;
} finally {
  renameSync(ASIDE, PROXY);
}
if (status === 0 && !existsSync("out/index.html")) {
  console.error("Static export finished but out/index.html is missing.");
  status = 1;
}
if (status === 0) {
  const moved = flattenSegmentDirs("out");
  if (moved) console.log(`Flattened ${moved} nested segment-prefetch file(s) (Windows path separator fix-up).`);
}
process.exit(status);
