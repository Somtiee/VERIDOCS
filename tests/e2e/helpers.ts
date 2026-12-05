import { expect, type Page, test } from "@playwright/test";

/** Navigate and wait until React has hydrated (see src/components/hydration-marker.tsx). */
export async function gotoReady(page: Page, url: string) {
  await page.goto(url);
  await page.waitForSelector("html[data-hydrated]", { state: "attached", timeout: 30_000 });
}

/**
 * Seeds the synthetic demo data from the Data Center and waits for the real
 * inventory to show all 6 credentials.
 *
 * Budget: seeding is ~1–3 s in Chromium but 45–65 s in Playwright's Windows
 * WebKit build, where each IndexedDB write transaction costs ~85 ms and each
 * ECDSA verify ~87 ms (measured 2026-12-04; Chromium: < 1 ms and < 1 ms). The
 * wait is therefore generous and extends the calling test's timeout by the
 * same amount. The assertion itself (exactly 6 credentials) is unchanged.
 */
export const SEED_BUDGET_MS = 150_000;

export async function seedDemo(page: Page) {
  test.info().setTimeout(test.info().timeout + SEED_BUDGET_MS);
  await gotoReady(page, "/app/settings");
  await page.getByRole("button", { name: "Seed synthetic demo data" }).click();
  await expect(page.getByTestId("data-inventory").getByText("Issued credentials").locator("..")).toHaveText(/Issued credentials\s*6$/, { timeout: SEED_BUDGET_MS });
}
