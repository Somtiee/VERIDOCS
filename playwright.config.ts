import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3217);
/** Functional suites that run in every engine; the width/axe sweep runs once in Chromium. */
const CROSS_BROWSER = /(smoke|navigation|features|issuance|verification-ux|privacy-pass|policy-engine|journey|qr-scan|guided-demo|audit|wallet)\.spec\.ts/;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: [["list"]],
  // Realistic budgets for Firefox/WebKit under parallel load on a developer machine.
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile-chromium", use: { ...devices["Pixel 7"] }, testMatch: CROSS_BROWSER },
    // Firefox and Playwright's Windows WebKit build are much slower at IndexedDB and Web Crypto
    // (WebKit: ~85 ms per IndexedDB write transaction vs < 1 ms in Chromium, measured 2026-12-04),
    // so their default waits are longer. Assertions are identical in every engine.
    { name: "desktop-firefox", use: { ...devices["Desktop Firefox"] }, testMatch: CROSS_BROWSER, expect: { timeout: 20_000 } },
    { name: "mobile-webkit", use: { ...devices["iPhone 14"] }, testMatch: CROSS_BROWSER, expect: { timeout: 30_000 } },
  ],
  // Requires `npm run build` first (or `npm run build:static` with E2E_STATIC=1, which serves
  // out/ the way vercel.json configures Vercel). Runs fully offline against localhost.
  webServer: {
    command: process.env.E2E_STATIC === "1" ? `node scripts/serve-static.mjs ${PORT}` : `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false, // never attach to another project's server on the same port
    timeout: 120_000,
  },
});
