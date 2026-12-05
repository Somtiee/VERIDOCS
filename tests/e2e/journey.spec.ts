import { readFileSync } from "node:fs";
import { type Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { gotoReady } from "./helpers";

/**
 * Prompt 06B PART 13 — the full browser journey in one fresh context:
 * create org → issue → QR → verify → disclosure → holder-bound verify →
 * reject replay → policy circuit → export evidence → revoke → verify revoked →
 * switch org → export backup → wipe → restore.
 */

async function newOrg(page: Page, name: string, domain: string) {
  await page.getByRole("button", { name: "New organisation" }).click();
  const dlg = page.getByRole("dialog", { name: "New fictional organisation" });
  await dlg.getByLabel("Name").fill(name);
  await dlg.getByLabel("Domain").fill(domain);
  await dlg.getByRole("button", { name: "Create" }).click();
  await expect(dlg).toBeHidden();
}

const card = (page: Page, name: string) => page.getByRole("listitem").filter({ hasText: name });

test("full journey: org → issue → QR → holder-bound disclosure → replay rejected → policy → revoke → org switch → backup/restore", async ({ page, context }) => {
  test.setTimeout(300_000);

  // 1. Organisations.
  await gotoReady(page, "/app/organizations");
  await expect(page.getByRole("heading", { name: "No organisations yet" })).toBeVisible();
  await newOrg(page, "Riverside College", "riverside-college.example");
  await newOrg(page, "Harbour Academy", "harbour-academy.example");
  await card(page, "Riverside College").getByRole("button", { name: "Generate key" }).click();
  await expect(card(page, "Riverside College")).toContainText("1 key");

  await gotoReady(page, "/app/issuers");
  await expect(page.locator("[data-trust]").first()).toHaveAttribute("data-trust", "untrusted");
  await page.getByRole("button", { name: "Trust", exact: true }).click();
  await expect(page.locator("[data-trust]").first()).toHaveAttribute("data-trust", "trusted");

  // 2. Issue.
  await gotoReady(page, "/app/issue");
  await page.getByLabel(/^Holder name/).fill("Morgan Reyes");
  await page.getByLabel(/^Award title/).fill("Bachelor of Science in Marine Biology");
  await page.getByLabel(/^Level/).fill("Bachelor");
  await page.getByLabel(/^Awarded on/).fill("2026-06-30");
  await page.getByRole("button", { name: "Sign & issue" }).click();
  await expect(page.getByRole("heading", { name: "Credential issued and signed" })).toBeVisible({ timeout: 20_000 });
  const ref = (await page.locator("figcaption .digest").first().innerText()).replace(/^ref\s+/, "").trim();
  expect(ref).toMatch(/^[A-Za-z0-9_-]{22}$/);

  // 3. QR reference → verify.
  await gotoReady(page, `/verify#ref=${ref}`);
  await expect(page.getByTestId("verification-report").locator('[data-state="VERIFIED"]')).toBeVisible({ timeout: 20_000 });

  // 4. Selective disclosure with holder binding.
  await gotoReady(page, "/app/privacy-pass");
  await page.getByRole("radio", { name: /Bachelor of Science in Marine Biology/ }).check();
  await page.getByRole("button", { name: "Sign commitment with the issuer key" }).click();
  await page.getByRole("button", { name: "Institution + qualification only" }).click();
  await expect(page.getByText(/^2 of \d+ selected$/)).toBeVisible();
  const binding = page.getByTestId("holder-binding");
  await binding.getByRole("button", { name: "Create a holder key and ask the issuer to bind it" }).click();
  await expect(binding).toContainText("Bound to holder key", { timeout: 20_000 });

  // 5. Verifier issues a one-time challenge (second tab, same browser = same local verifier).
  const verifier = await context.newPage();
  await gotoReady(verifier, "/app/privacy-pass/verify");
  const panel = verifier.getByTestId("challenge-panel");
  await panel.getByRole("button", { name: "Create a one-time challenge" }).click();
  const challenge = await verifier.getByTestId("challenge-json").innerText();
  expect(JSON.parse(challenge).format).toBe("veridocs-challenge/1");
  await panel.getByLabel(/Require a holder-bound presentation/).check();

  // Holder answers the challenge.
  await binding.getByLabel(/Verifier challenge/).fill(challenge);
  await binding.getByRole("button", { name: "Create holder-bound presentation" }).click();
  await expect(page.getByTestId("pp-made")).toBeVisible({ timeout: 20_000 });
  const [presDl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download presentation" }).click()]);
  const presText = readFileSync((await presDl.path())!, "utf8");
  const pres = JSON.parse(presText) as { disclosures: { name: string }[] };
  expect(pres.disclosures.map((d) => d.name)).toEqual(["institution", "qualification"]);
  expect(presText).not.toContain("Morgan Reyes");
  expect(presText).not.toMatch(/"d"\s*:/);

  // 6. Holder-bound verification.
  await verifier.getByLabel("Presentation JSON").fill(presText);
  const go = verifier.getByRole("button", { name: "Verify presentation" });
  await go.click();
  const rep = verifier.getByTestId("pp-report");
  await expect(rep).toHaveAttribute("data-state", "VERIFIED", { timeout: 20_000 });
  await expect(verifier.getByTestId("binding-summary")).toHaveAttribute("data-binding", "holder-bound");
  await expect(verifier.getByTestId("binding-summary")).toContainText("does not prove the presenter");

  // 7. Policy evaluation and evidence export (from the first, accepted verification).
  const policy = verifier.getByTestId("policy-check");
  await policy.getByRole("button", { name: "Evaluate policy" }).click();
  const outcome = verifier.getByTestId("policy-check-result");
  await expect(outcome).toHaveAttribute("data-outcome", /^(SATISFIED|NOT_SATISFIED|UNRESOLVED)$/);
  await expect(outcome).toContainText("verification state unchanged (VERIFIED)");
  const [polDl] = await Promise.all([verifier.waitForEvent("download"), outcome.getByRole("button", { name: "Policy report JSON" }).click()]);
  const polJson = JSON.parse(readFileSync((await polDl.path())!, "utf8"));
  expect(JSON.stringify(polJson)).toContain("urn:uuid:");
  await verifier.getByRole("tab", { name: "Evidence checks" }).click();
  const [evDl] = await Promise.all([verifier.waitForEvent("download"), verifier.getByRole("button", { name: "Download JSON evidence" }).click()]);
  const ev = JSON.parse(readFileSync((await evDl.path())!, "utf8"));
  expect(ev["@type"]).toBe("veridocs-disclosure-report/1");
  expect(ev.state).toBe("VERIFIED");

  // 8. Replay: the same presentation (same challenge) is rejected in this browser.
  await go.click();
  await expect(verifier.getByTestId("binding-summary")).toContainText("Replay detected", { timeout: 20_000 });
  await expect(verifier.getByTestId("binding-summary")).not.toHaveAttribute("data-binding", "holder-bound");
  await verifier.close();

  // 9. Revoke, then verify revoked through the QR reference.
  await gotoReady(page, "/app/credentials");
  await page.getByRole("button", { name: /Actions for Bachelor of Science in Marine Biology/ }).click();
  await page.getByRole("menuitem", { name: "Revoke" }).click();
  const dlg = page.getByRole("dialog", { name: "Revoke this credential?" });
  await dlg.getByLabel("Reason").fill("Issued in error (journey test)");
  await dlg.getByRole("button", { name: "Sign revocation" }).click();
  await expect(page.locator('[data-credential-id] [data-state="REVOKED"]')).toBeVisible();
  await gotoReady(page, `/verify#ref=${ref}`);
  await expect(page.getByTestId("verification-report").locator('[data-state="REVOKED"]')).toBeVisible({ timeout: 20_000 });

  // 10. Switch organisation: Harbour Academy has no credentials, so the list is filtered.
  await gotoReady(page, "/app/organizations");
  await card(page, "Harbour Academy").getByRole("button", { name: "Switch to" }).click();
  await expect(card(page, "Harbour Academy")).toContainText("Active");
  await gotoReady(page, "/app/credentials");
  await expect(page.locator("[data-credential-id]")).toHaveCount(0);
  await gotoReady(page, "/app/organizations");
  await card(page, "Harbour Academy").getByRole("button", { name: "Show all organisations" }).click();
  await gotoReady(page, "/app/credentials");
  await expect(page.locator("[data-credential-id]")).toHaveCount(1);

  // 11. Backup → wipe → restore.
  await gotoReady(page, "/app/settings");
  const [bkDl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export backup" }).click()]);
  const bkPath = (await bkDl.path())!;
  const bk = readFileSync(bkPath, "utf8");
  expect(JSON.parse(bk).format).toBe("veridocs-backup/1");
  expect(bk).not.toMatch(/"d"\s*:\s*"/); // no private JWK members
  await page.getByRole("button", { name: "Delete all local data" }).click();
  const del = page.getByRole("dialog", { name: "Delete all local VERIDOCS data?" });
  await del.getByRole("button", { name: "Delete everything" }).click();
  await expect(del, "deleting the database must finish (not stay blocked by an open connection)").toBeHidden({ timeout: 30_000 });
  const inv = page.getByTestId("data-inventory");
  await expect(inv.getByText("Issued credentials").locator("..")).toHaveText(/Issued credentials\s*0$/);

  await page.getByLabel("Backup file (.json)").setInputFiles(bkPath);
  const restore = page.getByRole("dialog", { name: "Restore this backup?" });
  await expect(restore).toBeVisible();
  // Our own backup: explicitly restore the "trusted" decision (default would restore it as untrusted).
  await restore.getByRole("checkbox", { name: /Also restore 1 .trusted. decision/ }).check();
  await restore.getByRole("button", { name: "Merge into local data" }).click();
  await expect(restore).toBeHidden();
  await gotoReady(page, "/app/credentials");
  await expect(page.locator('[data-credential-id] [data-state="REVOKED"]')).toHaveCount(1, { timeout: 20_000 });

  // A tampered backup is rejected and nothing changes.
  await gotoReady(page, "/app/settings");
  await page.getByLabel("Backup file (.json)").setInputFiles({ name: "tampered.json", mimeType: "application/json", buffer: Buffer.from(bk.replace("Morgan Reyes", "Morgan Rayes")) });
  await expect(page.getByText("Backup rejected — nothing was changed")).toBeVisible();
});
