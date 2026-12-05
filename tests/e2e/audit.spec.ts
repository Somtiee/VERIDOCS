import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { gotoReady, seedDemo } from "./helpers";

/** Regression tests for defects found in the pre-release audit (docs/AUDIT_REPORT.md). */

test("AUD-01 dashboard 'Recent credentials' links open the credential (no 404)", async ({ page }) => {
  await seedDemo(page);
  await gotoReady(page, "/app");
  const recent = page.getByRole("region", { name: "Recent credentials" }).or(page.locator("section[aria-labelledby='recent-title']"));
  const first = recent.getByRole("link").filter({ hasNot: page.getByText("All credentials") }).nth(1);
  const title = (await first.locator("span.block").first().innerText()).trim();
  await first.click();
  await expect(page).toHaveURL(/\/app\/credentials$/);
  const dlg = page.getByRole("dialog", { name: title });
  await expect(dlg).toBeVisible();
  await expect(dlg.locator("[data-state]").first()).toBeVisible();
});

test("AUD-02 an oversized package is refused before it is read", async ({ page }) => {
  await gotoReady(page, "/verify");
  await page.getByLabel(/Choose a signed package/).setInputFiles({ name: "huge.veridocs.json", mimeType: "application/json", buffer: Buffer.alloc(16 * 1024 * 1024, 0x20) });
  await expect(page.getByText("File not read")).toBeVisible();
  await expect(page.getByText(/the limit for this file is 15 MB\. Nothing was read\./)).toBeVisible();
  await expect(page.getByRole("button", { name: "Verify package" })).toBeDisabled();
});

test("AUD-03 restoring a backup does not restore 'trusted' unless the user explicitly chooses to", async ({ page }) => {
  await seedDemo(page);
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export backup" }).click()]);
  const path = (await dl.path())!;
  expect(JSON.parse(readFileSync(path, "utf8")).format).toBe("veridocs-backup/1");
  await page.getByRole("button", { name: "Delete all local data" }).click();
  const del = page.getByRole("dialog", { name: "Delete all local VERIDOCS data?" });
  await del.getByRole("button", { name: "Delete everything" }).click();
  await expect(del).toBeHidden();

  await page.getByLabel("Backup file (.json)").setInputFiles(path);
  const restore = page.getByRole("dialog", { name: "Restore this backup?" });
  const tick = restore.getByRole("checkbox", { name: /Also restore 3 .trusted. decision/ });
  await expect(tick).not.toBeChecked();
  await restore.getByRole("button", { name: "Merge into local data" }).click();
  await expect(restore).toBeHidden();

  await gotoReady(page, "/app/issuers");
  await expect(page.locator('[data-trust="trusted"]')).toHaveCount(0);
  await expect(page.getByText(/Restored from a backup: confirm trust again/).first()).toBeVisible();
});
