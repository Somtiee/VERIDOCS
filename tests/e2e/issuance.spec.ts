import { readFileSync } from "node:fs";
import { type Page } from "@playwright/test";
import { expect, installWalletMock, test } from "./fixtures";
import { gotoReady, seedDemo } from "./helpers";

/** Each test gets a fresh browser context, i.e. an empty IndexedDB. */

async function createTrustedIssuer(page: Page) {
  await gotoReady(page, "/app/issuers");
  await page.getByRole("button", { name: "New organisation" }).click();
  const dlg = page.getByRole("dialog", { name: "New fictional organisation" });
  await dlg.getByLabel("Name").fill("Riverside College");
  await dlg.getByLabel("Domain").fill("riverside-college.example");
  await dlg.getByRole("button", { name: "Create" }).click();
  await expect(dlg).toBeHidden();
  await page.getByRole("button", { name: "Generate key" }).click();
  // Self-generated keys start NOT trusted.
  await expect(page.locator("[data-trust]").first()).toHaveAttribute("data-trust", "untrusted");
  await page.getByRole("button", { name: "Trust", exact: true }).click();
  await expect(page.locator("[data-trust]").first()).toHaveAttribute("data-trust", "trusted");
}

async function issueDegree(page: Page) {
  await gotoReady(page, "/app/issue");
  await page.getByLabel(/^Holder name/).fill("Morgan Reyes");
  await page.getByLabel(/^Award title/).fill("Bachelor of Science in Marine Biology");
  await page.getByLabel(/^Level/).fill("Bachelor");
  await page.getByLabel(/^Awarded on/).fill("2026-06-30");
  await page.getByRole("button", { name: "Sign & issue" }).click();
  await expect(page.getByRole("heading", { name: "Credential issued and signed" })).toBeVisible({ timeout: 20_000 });
  const ref = (await page.locator("figcaption .digest").first().innerText()).replace(/^ref\s+/, "").trim();
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download signed package" }).click()]);
  const text = readFileSync((await dl.path())!, "utf8");
  return { ref, text, pkg: JSON.parse(text) };
}

async function verifyUpload(page: Page, pkgText: string, pdf?: Buffer) {
  await gotoReady(page, "/app/verify");
  await page.locator('input[type="file"][accept=".json,application/json"]').setInputFiles({ name: "credential.veridocs.json", mimeType: "application/json", buffer: Buffer.from(pkgText) });
  if (pdf) await page.locator('input[type="file"][accept="application/pdf,.pdf"]').setInputFiles({ name: "certificate.pdf", mimeType: "application/pdf", buffer: pdf });
  await page.getByRole("button", { name: "Verify package" }).click();
  return page.getByTestId("verification-report");
}

test("issue → download package → verify VERIFIED; tampered claims and PDF are INVALID", async ({ page }) => {
  test.setTimeout(120_000);
  await createTrustedIssuer(page);
  const { text, pkg } = await issueDegree(page);
  expect(pkg.format).toBe("veridocs-package/1");
  expect(text).not.toMatch(/"d"\s*:/); // no private key material in the package
  expect(pkg.credential.proof.proofValue).toMatch(/^[A-Za-z0-9_-]{86}$/);

  let report = await verifyUpload(page, text);
  await expect(report.locator('[data-state="VERIFIED"]')).toBeVisible();

  const tampered = structuredClone(pkg);
  tampered.credential.credentialSubject.achievement.title = "Doctor of Philosophy in Marine Biology";
  report = await verifyUpload(page, JSON.stringify(tampered));
  await expect(report.locator('[data-state="INVALID"]')).toBeVisible();
  await expect(report.getByText("SIGNATURE_MISMATCH")).toBeVisible();

  const pdf = Buffer.from(pkg.document.base64, "base64url");
  pdf[pdf.length - 30] ^= 0x01;
  report = await verifyUpload(page, text, pdf);
  await expect(report.locator('[data-state="INVALID"]')).toBeVisible();
  await expect(report.getByText("DOCUMENT_MISMATCH")).toBeVisible();
});

test("revocation is signed and visible through the opaque QR reference", async ({ page }) => {
  test.setTimeout(120_000);
  await createTrustedIssuer(page);
  const { ref } = await issueDegree(page);
  expect(ref).toMatch(/^[A-Za-z0-9_-]{22}$/);

  await gotoReady(page, `/verify#ref=${ref}`);
  await expect(page.getByTestId("verification-report").locator('[data-state="VERIFIED"]')).toBeVisible();

  await gotoReady(page, "/app/credentials");
  await page.getByRole("button", { name: /Actions for Bachelor of Science in Marine Biology/ }).click();
  await page.getByRole("menuitem", { name: "Revoke" }).click();
  const dlg = page.getByRole("dialog", { name: "Revoke this credential?" });
  await dlg.getByLabel("Reason").fill("Issued in error (test)");
  await dlg.getByRole("button", { name: "Sign revocation" }).click();
  await expect(page.locator('[data-credential-id] [data-state="REVOKED"]')).toBeVisible();

  await gotoReady(page, `/verify#ref=${ref}`);
  await expect(page.getByTestId("verification-report").locator('[data-state="REVOKED"]')).toBeVisible();
});

test("a fresh browser sees UNKNOWN for a valid package, and cannot resolve its QR reference", async ({ page, browser }) => {
  test.setTimeout(120_000);
  await createTrustedIssuer(page);
  const { text, ref } = await issueDegree(page);
  const other = await browser.newContext();
  await installWalletMock(other); // a fresh browser with a wallet, but none of the first browser's data
  const p2 = await other.newPage();
  const report = await verifyUpload(p2, text);
  await expect(report.locator('[data-state="UNKNOWN"]')).toBeVisible();
  await expect(report.getByText("Supplied by the package (not trusted by itself)")).toBeVisible();
  await gotoReady(p2, `/verify#ref=${ref}`);
  await expect(p2.getByText("Reference not found in this browser")).toBeVisible();
  await other.close();
});

test("malformed packages are rejected with a clear error", async ({ page }) => {
  await gotoReady(page, "/app/verify");
  await page.locator('input[type="file"][accept=".json,application/json"]').setInputFiles({ name: "bad.json", mimeType: "application/json", buffer: Buffer.from('{"format":"veridocs-package/1","credential":{}}') });
  await page.getByRole("button", { name: "Verify package" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Malformed package" })).toBeVisible();
});

test("seed demo data, inspect it, then delete everything explicitly", async ({ page }) => {
  test.setTimeout(120_000);
  await seedDemo(page);
  const inv = page.getByTestId("data-inventory");
  await expect(inv.getByText("Private signing keys (non-extractable)").locator("..")).toContainText("4");

  await gotoReady(page, "/app/credentials");
  await expect(page.locator('[data-credential-id] [data-state="REVOKED"]')).toHaveCount(1);
  await expect(page.locator('[data-credential-id] [data-state="EXPIRED"]')).toHaveCount(1);
  await expect(page.locator('[data-credential-id] [data-state="UNTRUSTED_ISSUER"]')).toHaveCount(1);

  await gotoReady(page, "/app/settings");
  await page.getByRole("button", { name: "Delete all local data" }).click();
  await page.getByRole("dialog", { name: "Delete all local VERIDOCS data?" }).getByRole("button", { name: "Delete everything" }).click();
  await expect(inv.getByText("Issued credentials").locator("..")).toHaveText(/Issued credentials\s*0$/);
  await gotoReady(page, "/app/credentials");
  await expect(page.getByRole("heading", { name: "No credentials issued in this browser" })).toBeVisible();
});

test("wallet: add an issued credential, verify it, remove it with confirmation", async ({ page }) => {
  test.setTimeout(120_000);
  await createTrustedIssuer(page);
  await issueDegree(page);
  await page.getByRole("button", { name: "Add to wallet" }).click();
  await expect(page.getByText("Added to the local wallet")).toBeVisible();
  await gotoReady(page, "/app/wallet");
  const card = page.getByRole("list", { name: "Wallet credentials" }).getByRole("listitem");
  await expect(card).toHaveCount(1);
  await expect(card.locator('[data-state="VERIFIED"]')).toBeVisible();
  await card.getByRole("button", { name: "Remove" }).click();
  await page.getByRole("dialog", { name: "Remove from wallet?" }).getByRole("button", { name: "Remove" }).click();
  await expect(page.getByRole("heading", { name: "Your wallet is empty" })).toBeVisible();
});
