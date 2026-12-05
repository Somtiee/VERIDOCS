import { readFileSync } from "node:fs";
import { type BrowserContextOptions, type Page } from "@playwright/test";
import { expect, installWalletMock, test } from "./fixtures";
import { gotoReady, seedDemo } from "./helpers";

/** Holder flow on /app/privacy-pass: degree → sign commitment → institution + qualification → create. */
async function createTwoAttributePresentation(page: Page) {
  await gotoReady(page, "/app/privacy-pass");
  await page.getByRole("radio", { name: /Bachelor of Science in Applied Computing/ }).check();
  await page.getByRole("button", { name: "Sign commitment with the issuer key" }).click();
  await page.getByRole("button", { name: "Institution + qualification only" }).click();
  await expect(page.getByText(/^2 of \d+ selected$/)).toBeVisible();
  const preview = page.getByTestId("pp-preview-disclosed");
  await expect(preview).toContainText("Institution");
  await expect(preview).toContainText("Qualification");
  await expect(preview).not.toContainText("Avery Quill");
  await page.getByRole("button", { name: /Create presentation \(2 attributes\)/ }).click();
  await expect(page.getByTestId("pp-made")).toBeVisible({ timeout: 20_000 });
}

async function fillRobust(page: Page, label: string, value: string) {
  const box = page.getByLabel(label);
  await expect(async () => {
    await box.fill("");
    await box.fill(value);
    expect(await box.inputValue()).toBe(value);
  }).toPass({ timeout: 10_000 });
}

test("PrivacyPass end-to-end: two attributes disclosed, verified independently in a fresh browser", async ({ page, browser }) => {
  test.setTimeout(180_000);
  await seedDemo(page);

  // Issuer's public key file (what an independent verifier would obtain out of band).
  await gotoReady(page, "/app/issuers");
  await page.getByRole("button", { name: /More actions for Northbridge Institute of Technology/ }).click();
  // The menu focuses its first item on the next frame (which may scroll); click only once it has settled.
  await expect(page.getByRole("menuitem").first()).toBeFocused();
  const [keyDl] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: /Export public key/ }).click()]);
  const keyText = readFileSync((await keyDl.path())!, "utf8");
  const keyFile = JSON.parse(keyText) as { issuerId: string; name: string };

  // Holder creates and downloads the presentation.
  await createTwoAttributePresentation(page);
  const [presDl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download presentation" }).click()]);
  const presPath = (await presDl.path())!;
  const presText = readFileSync(presPath, "utf8");
  const pres = JSON.parse(presText) as { disclosures: { name: string; value: string }[] };
  expect(pres.disclosures.map((d) => d.name)).toEqual(["institution", "qualification"]);
  for (const hidden of ["Avery Quill", "First Class"]) expect(presText).not.toContain(hidden);

  // Independent verifier: a brand-new browser context with empty storage.
  const use = test.info().project.use;
  const opts: BrowserContextOptions = { baseURL: use.baseURL, viewport: use.viewport, userAgent: use.userAgent, deviceScaleFactor: use.deviceScaleFactor, hasTouch: use.hasTouch, ...(use.isMobile ? { isMobile: true } : {}) };
  const ctx = await browser.newContext(opts);
  await installWalletMock(ctx);
  const v = await ctx.newPage();
  try {
    await gotoReady(v, "/app/issuers");
    await v.getByRole("button", { name: "Import public key" }).click();
    const dlg = v.getByRole("dialog", { name: "Import an issuer public key" });
    await dlg.getByLabel("Display name").fill(keyFile.name);
    await dlg.getByLabel("Issuer URL").fill(keyFile.issuerId);
    await dlg.getByLabel(/Public key/).fill(keyText);
    await dlg.getByRole("button", { name: "Import as not trusted" }).click();
    await v.getByRole("button", { name: "Trust", exact: true }).click();
    await expect(v.locator('[data-trust="trusted"]')).toBeVisible();

    await gotoReady(v, "/app/privacy-pass/verify");
    await v.locator('input[type="file"]').setInputFiles(presPath);
    const go = v.getByRole("button", { name: "Verify presentation" });
    await expect(go).toBeEnabled();
    await go.click();
    const rep = v.getByTestId("pp-report");
    await expect(rep).toHaveAttribute("data-state", "VERIFIED", { timeout: 20_000 });
    const items = v.getByRole("list", { name: "Disclosed attributes" }).getByRole("listitem");
    await expect(items).toHaveCount(2);
    await expect(items.nth(0)).toContainText("Northbridge Institute of Technology (fictional)");
    await expect(items.nth(1)).toContainText("Bachelor of Science in Applied Computing");
    await expect(v.getByRole("list", { name: "Presentation evidence" }).getByRole("listitem")).toHaveCount(6);
    await expect(rep).toContainText("Issuer-signed status attestation");

    // Proof inspection.
    await v.getByRole("tab", { name: "Proof inspection" }).click();
    await expect(v.getByRole("article", { name: /Inclusion proof for Institution/ })).toContainText("Proof valid");
    await expect(v.getByRole("article", { name: /Inclusion proof for Qualification/ })).toContainText("Proof valid");

    // Evidence reports.
    await v.getByRole("tab", { name: "Evidence checks" }).click();
    const [jsonDl] = await Promise.all([v.waitForEvent("download"), v.getByRole("button", { name: "Download JSON evidence" }).click()]);
    const json = JSON.parse(readFileSync((await jsonDl.path())!, "utf8"));
    expect(json["@type"]).toBe("veridocs-disclosure-report/1");
    expect(json.state).toBe("VERIFIED");
    expect(json.disclosed).toHaveLength(2);
    expect(json.limitations.join(" ")).toMatch(/not zero-knowledge/);
    const [pdfDl] = await Promise.all([v.waitForEvent("download"), v.getByRole("button", { name: "Download PDF report" }).click()]);
    expect(readFileSync((await pdfDl.path())!).subarray(0, 4).toString()).toBe("%PDF");

    // A modified disclosed value no longer matches the signed root.
    await fillRobust(v, "Presentation JSON", presText.replace("Bachelor of Science in Applied Computing", "Master of Science in Applied Computing"));
    await go.click();
    await expect(rep).toHaveAttribute("data-state", "INVALID", { timeout: 20_000 });
    await expect(rep).toContainText("Not in signed root");
  } finally {
    await ctx.close();
  }
});

test("PrivacyPass handoff to the verifier; missing required attributes are reported separately", async ({ page }) => {
  test.setTimeout(150_000);
  await seedDemo(page);
  await createTwoAttributePresentation(page);
  await page.getByRole("button", { name: "Open in verifier" }).click();
  await page.waitForURL("**/app/privacy-pass/verify");
  await expect(page.getByLabel("Presentation JSON")).not.toHaveValue("", { timeout: 15_000 });
  await page.getByRole("checkbox", { name: "Require Graduation year" }).check();
  await page.getByRole("button", { name: "Verify presentation" }).click();
  const rep = page.getByTestId("pp-report");
  await expect(rep).toHaveAttribute("data-state", "VERIFIED", { timeout: 20_000 });
  await expect(rep).toContainText("required attributes missing");
  await expect(rep).toContainText("the verification state above is unchanged");

  await gotoReady(page, "/app/privacy-pass");
  const stats = page.getByTestId("pp-stats");
  await expect(stats.getByRole("listitem").nth(2)).toContainText("1");
  await expect(stats.getByRole("listitem").nth(3)).toContainText("1 verified");
});

test("PrivacyPass shows an empty state before any credential exists", async ({ page }) => {
  await gotoReady(page, "/app/privacy-pass");
  await expect(page.getByRole("heading", { name: "No credentials in this browser yet" })).toBeVisible();
  await gotoReady(page, "/app/privacy-pass/verify");
  await expect(page.getByRole("button", { name: "Verify presentation" })).toBeDisabled();
  await expect(page.getByText("No presentation checked yet")).toBeVisible();
});
