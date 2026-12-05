import type { NextConfig } from "next";

/**
 * Security headers (Prompt 06B, PART 10). The app makes no network requests at
 * runtime (no CDN, no fonts, no analytics), so everything is pinned to 'self'.
 *
 * script-src: Next.js streams the RSC payload as inline <script> tags and the
 * theme bootstrap is inline, so a static/PPR build cannot use nonces (nonces
 * force dynamic rendering). Set VERIDOCS_CSP_STRICT=1 to try `script-src 'self'`
 * with experimental SRI; see docs/DEPLOYMENT.md for the measured result.
 * 'unsafe-eval' is only added in development (React debugging needs it).
 */
const isDev = process.env.NODE_ENV === "development";
const strict = process.env.VERIDOCS_CSP_STRICT === "1";
/**
 * Static export (`npm run build:static` → `out/`), for hosts that serve files
 * only (e.g. Vercel with vercel.json). Next cannot emit headers or run the
 * proxy in this mode: the same headers are declared in vercel.json (kept in
 * sync by src/lib/deploy-config.test.ts) and unknown docs/policy ids have no
 * file, so the host serves 404.html with status 404.
 */
const staticExport = process.env.VERIDOCS_STATIC === "1";

/**
 * The only remote origins the app may contact: the official X Layer public RPC endpoints
 * (TapeOut reads and eth_call evaluation). Must equal XLAYER_RPC_URLS in
 * src/domain/tapeout/contracts.ts (asserted in src/lib/deploy-config.test.ts).
 * Wallet transactions go through the wallet extension, not through the page.
 */
export const XLAYER_RPC_ORIGINS = ["https://rpc.xlayer.tech", "https://xlayerrpc.okx.com"];

export const csp = [
  "default-src 'self'",
  `script-src 'self'${strict ? "" : " 'unsafe-inline'"}${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src 'self' ${XLAYER_RPC_ORIGINS.join(" ")}${isDev ? " ws: wss:" : ""}`,
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

export const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Permissions-Policy",
    value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=()",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  // PPR (enabled by Cache Components) cannot run in export mode; the static
  // export renders every page fully at build time instead. No code uses
  // Cache Components APIs ("use cache", cacheLife, connection()).
  cacheComponents: !staticExport,
  partialPrefetching: !staticExport,
  reactCompiler: true,
  poweredByHeader: false,
  // In export mode Next writes the site into distDir; "out" keeps it apart from the server build in .next.
  ...(staticExport ? { output: "export" as const, distDir: "out" } : {}),
  ...(strict ? { experimental: { sri: { algorithm: "sha256" as const } } } : {}),
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  ...(staticExport
    ? {}
    : {
        async headers() {
          return [{ source: "/:path*", headers: securityHeaders }];
        },
      }),
};

export default nextConfig;
