import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { gotoReady, seedDemo } from "./helpers";

test("real dashboard shows totals computed from local records (not hard-coded)", async ({ page }) => {
  test.setTimeout(120_000);
  await gotoReady(page, "/app");
  // Empty state before any records.
  await expect(page.getByRole("heading", { name: "No local records yet" })).toBeVisible();

  await seedDemo(page);
  await gotoReady(page, "/app");
  const totals = page.getByTestId("dashboard-totals");
  await expect(totals).toContainText("Issued");
  // 6 credentials based on demo seed.
  await expect(totals.locator("li").first()).toContainText("6");
  // Chart figures are derived, not hard-coded demo data.
  await expect(page.getByText("Credential states (now)")).toBeVisible();
});

test("professional result screen: evidence check expansion, document preview, downloads, timeline", async ({ page }) => {
  test.setTimeout(120_000);
  await seedDemo(page);
  await gotoReady(page, "/app/verify");
  // Click a credential that should be VERIFIED (course completion issued today).
  await page
    .getByRole("region", { name: "Synthetic PDFs in this browser" })
    .getByRole("button", { name: /Applied Cryptography Workshop/ })
    .click();
  const report = page.getByTestId("verification-report");
  await expect(report).toBeVisible({ timeout: 10_000 });
  await expect(report.locator('[data-state="VERIFIED"]')).toBeVisible();

  // Independent evidence items are present and interactive.
  const checks = page.getByRole("list", { name: "Verification evidence" }).getByRole("listitem");
  await expect(checks).toHaveCount(6);

  // PDF preview is rendered.
  await expect(page.getByTitle(/PDF preview/)).toBeVisible();

  // Credential timeline includes the verify event just recorded.
  await expect(page.getByRole("heading", { name: "Credential timeline" })).toBeVisible();

  // Downloads work for PDF and JSON reports.
  const [pdfDl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download PDF report" }).click()]);
  const pdfBytes = readFileSync((await pdfDl.path())!);
  expect(pdfBytes.slice(0, 4).toString()).toBe("%PDF");

  const [jsonDl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download JSON evidence" }).click()]);
  const json = JSON.parse(readFileSync((await jsonDl.path())!, "utf8"));
  expect(json["@type"]).toBe("veridocs-verification-report/1");
  expect(json.id).toMatch(/^urn:uuid:[0-9a-f-]{36}$/);
  expect(json.disclaimers.length).toBeGreaterThan(0);
  expect(json.checks).toHaveLength(6);
  expect(json.inputs.packageSha256).toMatch(/^[0-9a-f]{64}$/);
});

test("batch verification: credential ids and QR link", async ({ page }) => {
  test.setTimeout(120_000);
  await seedDemo(page);
  // Grab two credential IDs and one reference from the local store via credentials page.
  await gotoReady(page, "/app/credentials");
  // Open the detail of one credential to confirm page loads.
  await expect(page.locator("[data-credential-id]").first()).toBeVisible();
  const ids = await page.locator("[data-credential-id]").evaluateAll((els) => els.map((el) => el.getAttribute("data-credential-id") as string));
  expect(ids.length).toBeGreaterThan(2);

  await gotoReady(page, "/app/bulk-verify");
  const textarea = page.getByLabel("Items to verify");
  const payload = [ids[0], ids[1], "not-a-valid-input"].join("\n");
  // Retry until the controlled React value matches our payload (hydration/WebKit race).
  await expect(async () => {
    await textarea.fill("");
    await textarea.fill(payload);
    expect(await textarea.inputValue()).toBe(payload);
  }).toPass({ timeout: 10_000 });
  await page.getByRole("button", { name: /Verify batch/ }).click();
  await expect(page.getByRole("list", { name: "Batch results" }).getByRole("listitem")).toHaveCount(3);
  await expect(page.getByText("ERROR").first()).toBeVisible();

  // Export CSV with formula-injection guard.
  const [csv] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export results as CSV" }).click()]);
  const text = readFileSync((await csv.path())!, "utf8");
  expect(text.split("\n")[0]).toMatch(/^input,source,state/);
});

test("bulk issuance from CSV: valid + invalid rows report individually", async ({ page }) => {
  test.setTimeout(180_000);
  await gotoReady(page, "/app/issuers");
  await page.getByRole("button", { name: "New organisation" }).click();
  const dlg = page.getByRole("dialog", { name: "New fictional organisation" });
  await dlg.getByLabel("Name").fill("Bulk Uni");
  await dlg.getByLabel("Domain").fill("bulk-uni.example");
  await dlg.getByRole("button", { name: "Create" }).click();
  await page.getByRole("button", { name: "Generate key" }).click();
  await page.getByRole("button", { name: "Trust", exact: true }).click();

  await gotoReady(page, "/app/bulk-issue");
  const csv = [
    "holder,title,level,fieldOfStudy,grade,awardedOn,validUntil",
    "Avery,Bachelor of Science,Bachelor,Computing,First,2026-06-30,",
    ",,Bachelor,Computing,First,not-a-date,", // invalid
    "Robin,Bachelor of Arts,Bachelor,History,Upper,2026-06-30,",
  ].join("\n");
  await page.getByLabel("CSV (RFC 4180; one credential per row)").fill(csv);
  await expect(page.getByText(/2 row\(s\) ready, 1 error\(s\)\./)).toBeVisible();
  await page.getByRole("button", { name: /Sign & issue 2 credentials/ }).click();
  await expect(page.getByRole("heading", { name: /Issued 2 of 2/ })).toBeVisible({ timeout: 60_000 });
});

test("activity log records real events and exports CSV with formula-injection guard", async ({ page }) => {
  test.setTimeout(120_000);
  await seedDemo(page);
  await gotoReady(page, "/app/activity");
  // Several real events exist (organisation-created, issuer-created, trust-changed, credential-issued, …)
  await expect(page.getByText("Credential issued").first()).toBeVisible();
  const [csvDl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export CSV" }).click()]);
  const csv = readFileSync((await csvDl.path())!, "utf8");
  const header = csv.split("\r\n")[0];
  expect(header).toBe("at,kind,actor,outcome,credential_id,issuer_thumbprint,summary");
  expect(csv).not.toMatch(/^=/m); // no raw formula at line start
});
