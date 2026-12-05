# Deployment

VERIDOCS is a Next.js 16 app with **no backend, database, secrets or API keys**. All data stays in the visitor's browser (IndexedDB + localStorage). Nothing in this repository deploys, publishes or pushes automatically, and nothing has been deployed.

There are two ways to host it. For the public educational demo, the **static export** is recommended: it needs no server at all.

## Requirements

- Node.js ≥ 20.9 (tested locally on Node 25.3).
- `npm ci`, then `npm run validate` (typecheck, lint, unit tests, production build), which must be green.
- `npm run test:e2e` (Playwright, port 3217) after the build.

## Option A — static export (recommended for the public demo)

```bash
npm ci
NEXT_PUBLIC_APP_ORIGIN=https://your-demo.example npm run build:static   # writes out/
```

PowerShell: `$env:NEXT_PUBLIC_APP_ORIGIN="https://your-demo.example"; npm run build:static`

What `npm run build:static` (`scripts/build-static.mjs`) does:

- sets `VERIDOCS_STATIC=1`, which makes `next.config.ts` use `output: "export"` and `distDir: "out"`;
- turns off Cache Components and Partial Prerendering, which cannot run in export mode, so every page is rendered fully at build time (no code relies on Cache Components APIs);
- moves `src/proxy.ts` aside for the duration of the build and always restores it. Next.js does not support a proxy in export mode;
- flattens segment-prefetch files. On Windows, Next 16.4.6 writes `__next.a.b.__PAGE__.txt` as nested folders `__next.a/b/__PAGE__.txt` (it replaces only `/` in a path that contains `\`), so the client router's prefetches would return 404. On Linux, e.g. Vercel's builders, there is nothing to flatten and the step does nothing (AUDIT_REPORT A-17).

What is different in a static deployment:

| Concern | Next server (`npm run build`) | Static export (`out/`) |
| --- | --- | --- |
| Security headers | `next.config.ts` `headers()` | `vercel.json` `headers` (the same values; `src/lib/deploy-config.test.ts` fails if they diverge) |
| Unknown `/docs/:slug`, `/app/policies/:id` | 404 via `src/proxy.ts` | No file, so the host serves `404.html` with status 404 |
| Clean URLs (`/verify` → `verify.html`) | Built in | `vercel.json` `cleanUrls: true` |

**Vercel (Hobby, free).** Import the repository. `vercel.json` already sets:

- build command `npm run build:static`;
- output directory `out`;
- no framework preset;
- `cleanUrls`;
- the headers.

Set `NEXT_PUBLIC_APP_ORIGIN` to the deployment URL in the project's environment variables, and optionally `NEXT_PUBLIC_TAPEOUT_PROCESSOR` to the TapeOut processor address on X Layer that the app should use by default. Neither is a secret. Both are baked in at build time: redeploy after changing them. No paid feature is used: no Edge Config, KV, analytics, image optimisation or serverless functions.

**Other static hosts.** Serve `out/` with the same headers, clean URLs and `404.html` as the 404 page. `scripts/serve-static.mjs` is a dependency-free local reference implementation of exactly that behaviour.

**Testing the static build locally.** Bash:

```bash
npm run build:static
E2E_STATIC=1 E2E_PORT=3218 npx playwright test --project=desktop-chromium
```

PowerShell:

```powershell
npm run build:static; $env:E2E_STATIC="1"; $env:E2E_PORT="3218"; npx playwright test --project=desktop-chromium
```

## Option B — Next.js server

```bash
npm ci
npm run build
npx next start -p 3000
```

On Vercel you would remove `buildCommand`, `outputDirectory` and `framework` from `vercel.json` and use the Next.js preset. The headers then come from `next.config.ts`.

## `NEXT_PUBLIC_APP_ORIGIN`

QR codes, printed certificate PDFs and social-preview metadata use this origin. If it is unset:

- QR codes and PDFs use the origin the app is running on, read in the browser;
- social metadata falls back to `http://localhost:3000`.

VERIDOCS deliberately has **no hard-coded public domain**. Before the audit, QR codes pointed at `https://veridocs.vercel.app`, a domain this project does not control (AUDIT_REPORT A-02).

QR codes printed by one deployment resolve only in a browser that holds the credential's package (see "Device-local data" in KNOWN_LIMITATIONS.md). A QR code is never a link to a central record.

## HTTP security headers

| Header | Value |
| --- | --- |
| Content-Security-Policy | `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' https://rpc.xlayer.tech https://xlayerrpc.okx.com; media-src 'self' blob:; worker-src 'self' blob:; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'` (development adds `'unsafe-eval'` and `ws:` for HMR) |
| Strict-Transport-Security | `max-age=63072000; includeSubDomains` (ignored by browsers over plain-HTTP localhost) |
| X-Content-Type-Options | `nosniff` |
| Referrer-Policy | `no-referrer` |
| X-Frame-Options | `DENY` |
| Permissions-Policy | `camera=(self), microphone=(), geolocation=(), payment=(), usb=()` |
| Cross-Origin-Opener-Policy | `same-origin` |
| Cross-Origin-Resource-Policy | `same-origin` |

No wildcard or remote sources are used anywhere in the policy.

### Why `script-src` includes `'unsafe-inline'`

Next.js streams the React Server Component payload as inline `<script>` tags. The theme bootstrap, which prevents a light/dark flash, is also inline. Strict alternatives:

- **Nonces** via `proxy.ts`. These force every page to render per request, which is impossible for a static export and incompatible with the Partial Prerender server build.
- **Experimental SRI** (`experimental.sri`). This adds `integrity` hashes to *external* scripts only.

**Measured result (2026-12-04, Chromium, production build).** With `VERIDOCS_CSP_STRICT=1` (`script-src 'self'` plus SRI), `scripts/csp-check.mjs` reported 16–26 inline-script CSP violations per route, and React hydrated on none of the 8 routes. The shipped policy reported 0 violations and hydrated on all 8.

**Residual risk.** An HTML-injection bug could execute inline script. Mitigations:

- the only `dangerouslySetInnerHTML` is the static theme bootstrap;
- React escapes all rendered values;
- untrusted inputs are schema-validated and size-limited before they are read;
- `connect-src` allows only `'self'` and the two official X Layer RPCs (for TapeOut reads), blocking `fetch`/XHR exfiltration elsewhere;
- private keys are non-extractable.

See THREAT_MODEL T-12.

## Checklist before any public deployment

- [ ] `npm run validate` green; `npm audit` reports 0 vulnerabilities.
- [ ] `npm run test:e2e` green against the server build, plus the static-export run above.
- [ ] `NEXT_PUBLIC_APP_ORIGIN` set to the deployment URL.
- [ ] `NEXT_PUBLIC_TAPEOUT_PROCESSOR` set to the processor that holds the taped-out policy circuits (optional; users can choose one in the app).
- [ ] Response headers checked on the deployed URL (`curl -sI https://…/`).
- [ ] The secret scan in docs/TEST_EVIDENCE.md re-run on the exact commit.
- [ ] The LICENSE holder and choice confirmed by the project owner.
- [ ] The pending manual accessibility review (docs/ACCESSIBILITY.md) understood: it is **not** complete.
- [ ] The `@context` URI decision in AUDIT_REPORT A-09 made: it names `veridocs.vercel.app`, which this project does not control.
