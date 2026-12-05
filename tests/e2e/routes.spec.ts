import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { ALL_ROUTES, ROUTES_REQUIRING_PREVIEW_LABEL, WIDTHS } from "./routes";

// Width sweep runs once (desktop project) with explicit viewports.
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "desktop-chromium", "width sweep runs in one project");
});

for (const route of ALL_ROUTES) {
  test(`${route} renders at every width without overflow or runtime errors`, async ({ page }) => {
    test.setTimeout(150_000); // 12 viewport loads
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });

    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      const res = await page.goto(route);
      expect(res?.status(), `${route} status`).toBe(200);
      await expect(page.locator("h1").filter({ visible: true }).first()).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${route} horizontal overflow at ${width}px`).toBeLessThanOrEqual(0);
    }
    expect(errors, `${route} runtime errors`).toEqual([]);
  });
}

for (const route of ALL_ROUTES) {
  for (const theme of ["light", "dark"] as const) {
    test(`${route} has no serious axe violations (${theme})`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.addInitScript((t) => localStorage.setItem("veridocs-theme", t), theme);
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto(route);
      await page.waitForLoadState("networkidle");
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      const serious = results.violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
      expect(serious, `${route} ${theme}`).toEqual([]);
    });
  }
}

for (const route of ROUTES_REQUIRING_PREVIEW_LABEL) {
  test(`${route} labels simulated features`, async ({ page }) => {
    await page.goto(route);
    const labels = page.locator('[data-preview-notice], [title^="Simulated"]').filter({ visible: true });
    await expect(labels.first(), `${route} must label mock features`).toBeVisible();
  });
}

test("unknown credential id renders the not-found page with noindex (soft 404 under Cache Components)", async ({ page }) => {
  // Next 16 streams the prerendered shell with 200 before notFound() runs; it adds robots noindex instead.
  // See node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/loading.md#status-codes
  await page.goto("/app/credentials/does-not-exist");
  await expect(page.getByRole("heading", { level: 1 }).filter({ visible: true })).toContainText("could not be verified");
  await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
});
