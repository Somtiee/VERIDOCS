/**
 * Visual QA capture (opt-in, not part of the default run):
 *   SCREENSHOTS=1 npx playwright test screenshots --project=desktop-chromium
 * Writes to artifacts/ui/{desktop,tablet,mobile,dark-mode,light-mode}/.
 */
import { type Page } from "@playwright/test";
import { test } from "./fixtures";

test.skip(!process.env.SCREENSHOTS, "set SCREENSHOTS=1 to capture");
test.describe.configure({ mode: "parallel" });

const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  tablet: { width: 820, height: 1180 },
  mobile: { width: 390, height: 844 },
} as const;
type VP = keyof typeof VIEWPORTS;

type Shot = { name: string; route: string; full?: boolean; seed?: boolean; act?: (p: Page) => Promise<void> };

/** Real synthetic records via the app's own seeding (no bundled demo records exist any more). */
async function seed(page: Page) {
  await page.goto("/app/settings");
  await page.waitForSelector("html[data-hydrated]", { state: "attached" });
  await page.getByRole("button", { name: "Seed synthetic demo data" }).click();
  await page.waitForFunction(() => /Issued credentials\s*6$/.test([...document.querySelectorAll('[data-testid="data-inventory"] > div')].map((d) => d.textContent ?? "").find((t) => t.startsWith("Issued credentials")) ?? ""), null, { timeout: 60_000 });
}

const SHOTS: Shot[] = [
  { name: "landing", route: "/", full: true },
  { name: "dashboard", route: "/app", full: true },
  { name: "credentials", route: "/app/credentials", full: true, seed: true },
  { name: "credentials-row-menu", route: "/app/credentials", seed: true, act: async (p) => { await p.getByRole("button", { name: /^Actions for / }).last().click(); await p.getByRole("menuitem").first().waitFor(); } },
  { name: "organizations", route: "/app/organizations", full: true, seed: true },
  { name: "wallet", route: "/app/wallet", full: true },
  { name: "verify-qr", route: "/verify", full: true },
  { name: "docs-index", route: "/docs", full: true },
  { name: "docs-article", route: "/docs/canonicalization", full: true },
  { name: "guided-demo-intro", route: "/demo", full: true },
  { name: "guided-demo-step4", route: "/demo", full: true, act: async (p) => { await p.getByRole("button", { name: /Start the guided demo/ }).click(); for (let n = 1; n <= 4; n++) { await p.getByTestId("guided-run").click(); await p.getByTestId("guided-next").and(p.locator(":enabled")).waitFor({ timeout: 30_000 }); if (n < 4) await p.getByTestId("guided-next").click(); } } },
  { name: "not-found", route: "/no-such-page" },
  { name: "issue-form", route: "/app/issue", full: true },
  { name: "verify-valid", route: "/app/verify", full: true, act: async (p) => p.getByRole("tab", { name: "Teaching scenarios" }).click() },
  { name: "verify-invalid", route: "/app/verify", full: true, act: async (p) => { await p.getByRole("tab", { name: "Teaching scenarios" }).click(); await p.getByRole("radio", { name: "Modified", exact: true }).click(); } },
  { name: "verify-revoked", route: "/app/verify", act: async (p) => { await p.getByRole("tab", { name: "Teaching scenarios" }).click(); await p.getByRole("radio", { name: "Revoked", exact: true }).click(); } },
  { name: "privacy-pass", route: "/app/privacy-pass", full: true },
  { name: "policy-library", route: "/app/policies", full: true },
  { name: "policy-editor", route: "/app/policies/academic-qualification", full: true, act: async (p) => { await p.getByRole("tab", { name: "Visual canvas" }).click(); await p.locator(".react-flow__node").first().waitFor(); } },
  { name: "policy-structured", route: "/app/policies/academic-qualification", act: async (p) => p.getByRole("tab", { name: "Structured editor" }).click() },
  {
    name: "policy-demo",
    route: "/app/policies/demo",
    full: true,
    act: async (p) => {
      for (let n = 1; n <= 6; n++) {
        await p.getByTestId(`demo-step-${n}`).click();
        await p.getByTestId(`demo-step-${n}`).waitFor({ state: "hidden", timeout: 20_000 });
      }
    },
  },
  { name: "circuit-explorer", route: "/app/circuits", full: true, act: async (p) => { await p.getByRole("button", { name: "Reset" }).click(); for (let i = 0; i < 3; i++) await p.getByRole("button", { name: "Step", exact: true }).click(); } },
  { name: "reports-empty", route: "/app/reports" },
  { name: "settings", route: "/app/settings", full: true, seed: true },
  { name: "empty-search", route: "/app/credentials", seed: true, act: async (p) => { await p.getByRole("searchbox").fill("no-such-credential"); } },
  {
    name: "error-state",
    route: "/app/verify",
    act: async (p) => {
      await p.getByRole("tab", { name: "Paste credential JSON" }).click();
      await p.getByRole("button", { name: "Check credential" }).click();
    },
  },
];

async function capture(page: Page, s: Shot, vp: VP, theme: "light" | "dark", dir: string) {
  await page.addInitScript((t) => localStorage.setItem("veridocs-theme", t), theme);
  await page.setViewportSize(VIEWPORTS[vp]);
  if (s.seed) await seed(page);
  await page.goto(s.route);
  await page.waitForSelector("html[data-hydrated]", { state: "attached" }).catch(() => undefined);
  await page.waitForLoadState("networkidle");
  if (s.act) await s.act(page);
  await page.waitForTimeout(500); // let entrance/state transitions settle
  await page.screenshot({ path: `artifacts/ui/${dir}/${s.name}.jpg`, fullPage: !!s.full, type: "jpeg", quality: 70 });
}

for (const vp of Object.keys(VIEWPORTS) as VP[]) {
  for (const s of SHOTS) {
    test(`${vp} light ${s.name}`, async ({ page }) => capture(page, s, vp, "light", vp));
  }
}

const THEME_SET = ["landing", "dashboard", "verify-valid", "verify-invalid", "privacy-pass", "policy-editor", "policy-demo", "credentials", "circuit-explorer", "organizations", "docs-article", "guided-demo-step4", "settings", "verify-qr", "not-found"];
for (const vp of ["desktop", "mobile"] as VP[]) {
  for (const s of SHOTS.filter((x) => THEME_SET.includes(x.name))) {
    test(`${vp} dark ${s.name}`, async ({ page }) => capture(page, s, vp, "dark", `dark-mode/${vp}`));
    test(`${vp} light-compare ${s.name}`, async ({ page }) => capture(page, s, vp, "light", `light-mode/${vp}`));
  }
}

test("mobile navigation surfaces", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.waitForTimeout(450);
  await page.screenshot({ path: "artifacts/ui/mobile/nav-marketing-drawer.jpg", type: "jpeg", quality: 70 });
  await page.keyboard.press("Escape");
  await page.goto("/app");
  await page.getByRole("navigation", { name: "Primary" }).getByRole("button", { name: "More" }).click();
  await page.waitForTimeout(450);
  await page.screenshot({ path: "artifacts/ui/mobile/nav-app-more-sheet.jpg", type: "jpeg", quality: 70 });
  await page.keyboard.press("Escape");
  await seed(page);
  await page.goto("/app/credentials");
  await page.getByRole("button", { name: "Bachelor of Science in Applied Computing" }).first().click();
  await page.waitForTimeout(450);
  await page.screenshot({ path: "artifacts/ui/mobile/credential-bottom-sheet.jpg", type: "jpeg", quality: 70 });
  await page.keyboard.press("Escape");
  await page.goto("/app/policies/academic-qualification");
  await page.getByRole("tab", { name: "Visual canvas" }).click();
  await page.getByRole("button", { name: "Full screen" }).click();
  await page.waitForTimeout(900);
  await page.screenshot({ path: "artifacts/ui/mobile/policy-fullscreen-circuit.jpg", type: "jpeg", quality: 70 });
  await page.keyboard.press("Escape");
  await page.goto("/");
  await page.setViewportSize({ width: 320, height: 720 });
  await page.screenshot({ path: "artifacts/ui/mobile/landing-320.jpg", fullPage: true, type: "jpeg", quality: 60 });
});

test("desktop dialogs and menus", async ({ page }) => {
  await page.setViewportSize(VIEWPORTS.desktop);
  await page.goto("/app");
  await page.locator("body").press("Control+k");
  await page.getByRole("combobox").fill("degree");
  await page.waitForTimeout(400);
  await page.screenshot({ path: "artifacts/ui/desktop/command-palette.jpg", type: "jpeg", quality: 70 });
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /Notifications/ }).first().click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: "artifacts/ui/desktop/notifications-panel.jpg", type: "jpeg", quality: 70 });
  await page.keyboard.press("Escape");
  await page.goto("/");
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Solutions" }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: "artifacts/ui/desktop/solutions-dropdown.jpg", type: "jpeg", quality: 70 });
});

test("loading state (delayed navigation)", async ({ page }) => {
  await page.setViewportSize(VIEWPORTS.desktop);
  await page.goto("/app");
  await page.route(/\/app\/reports/, async (route) => {
    await new Promise((r) => setTimeout(r, 4000));
    await route.continue();
  });
  await page.getByRole("complementary", { name: "Application" }).getByRole("link", { name: "Reports" }).click();
  await page.waitForTimeout(700);
  await page.screenshot({ path: "artifacts/ui/desktop/loading-state.jpg", type: "jpeg", quality: 70 });
});
