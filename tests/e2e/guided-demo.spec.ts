import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { gotoReady } from "./helpers";

/** The 11-step guided demo runs the real engines end to end (Prompt 06B PART 05). */
test("guided demo: all 11 steps run on the real engines", async ({ page }) => {
  test.setTimeout(180_000);
  await gotoReady(page, "/demo");
  await page.getByRole("button", { name: /Start the guided demo/ }).click();

  const expectState: Record<number, string> = { 4: "VERIFIED", 5: "INVALID", 10: "REVOKED" };
  for (let n = 1; n <= 11; n++) {
    const step = page.getByTestId(`guided-step-${n}`);
    await expect(step).toBeVisible();
    await expect(step.getByRole("heading", { level: 2 })).toBeFocused();
    if (n === 11) {
      const [dl] = await Promise.all([page.waitForEvent("download"), step.getByTestId("guided-run").click()]);
      expect(readFileSync((await dl.path())!).subarray(0, 4).toString()).toBe("%PDF");
      await expect(step).toContainText("downloaded as PDF");
      break;
    }
    await step.getByTestId("guided-run").click();
    await expect(page.getByTestId("guided-next")).toBeEnabled({ timeout: 30_000 });
    if (expectState[n]) await expect(step.getByTestId("guided-state").first()).toHaveAttribute("data-state", expectState[n]);
    if (n === 7) await expect(step).toContainText(/replay/i);
    if (n === 9) await expect(step.getByTestId("guided-policy-outcome")).toHaveText(/^(SATISFIED|NOT_SATISFIED|UNRESOLVED)$/);
    // Completed-step labels must never widen the page (regression: absolute sr-only text escaped the step strip).
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `overflow after step ${n}`).toBeLessThanOrEqual(0);
    const size = page.viewportSize();
    if (size && size.width > 320) {
      await page.setViewportSize({ width: 320, height: size.height });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `overflow at 320px after step ${n}`).toBeLessThanOrEqual(0);
      await page.setViewportSize(size);
    }
    await page.getByTestId("guided-next").click();
  }
  await expect(page.getByRole("progressbar", { name: "Demo progress" })).toHaveAttribute("aria-valuenow", "11");
});
