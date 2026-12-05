import { readFileSync } from "node:fs";
import { expect, test, XLAYER_RPC } from "./fixtures";
import { gotoReady, seedDemo } from "./helpers";



const EXPECTED = [
  ["Valid", "VERIFIED"],
  ["Modified", "INVALID"],
  ["Revoked", "REVOKED"],
  ["Unknown issuer", "UNKNOWN"],
  ["Expired", "EXPIRED"],
] as const;

test("verification workspace: each synthetic package resolves to its state, with simulated layers tagged", async ({ page }) => {
  await gotoReady(page, "/app/verify");
  await page.getByRole("tab", { name: "Teaching scenarios" }).click();
  const packages = page.getByRole("radiogroup", { name: "Synthetic document package" });
  for (const [label, state] of EXPECTED) {
    await packages.getByRole("radio", { name: label, exact: true }).click();
    await expect(page.locator(`[aria-live] [data-state="${state}"]`).first()).toBeVisible();
  }
  await packages.getByRole("radio", { name: "Valid", exact: true }).click();
  await expect(page.getByTestId("sealed-digest")).toContainText(/[0-9a-f]{64}/);
  // A green state with simulated layers must say so.
  await expect(page.getByText("4 of 6 layers simulated")).toBeVisible();
});

test("modified document fails the live fingerprint check and highlights the change", async ({ page }) => {
  await gotoReady(page, "/app/verify");
  await page.getByRole("tab", { name: "Teaching scenarios" }).click();
  await page.getByRole("radio", { name: "Modified", exact: true }).click();
  const last = async (id: string) => (await page.getByTestId(id).innerText()).split(/\s+/).pop();
  // Hashing is async: poll until the presented digest has been recomputed.
  await expect.poll(async () => (await last("presented-digest")) !== (await last("sealed-digest")), { timeout: 10_000 }).toBe(true);
  expect(await last("sealed-digest")).toMatch(/^[0-9a-f]{64}$/);
  await expect(page.locator('[aria-live] [data-state="INVALID"]').first()).toBeVisible();
  await expect(page.getByText("changed").filter({ visible: true }).first()).toBeVisible();
});

test("verification report downloads and is marked as simulated", async ({ page }) => {
  await gotoReady(page, "/app/verify");
  await page.getByRole("tab", { name: "Teaching scenarios" }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Download demo report/ }).click()]);
  const path = await download.path();
  const json = JSON.parse(readFileSync(path!, "utf8"));
  expect(json.notice).toMatch(/SIMULATED DEMO/);
  expect(json.layers.find((l: { layer: string }) => l.layer === "integrity").simulated).toBe(false);
  expect(json.layers.find((l: { layer: string }) => l.layer === "authenticity").simulated).toBe(true);
});

test("landing: tampering with the presented copy turns the result Invalid; reset restores it", async ({ page }) => {
  await gotoReady(page, "/#verify-experience");
  const section = page.locator("#verify-experience");
  await section.getByRole("radio", { name: "Valid", exact: true }).click();
  await expect(section.locator('[data-state="VERIFIED"]').first()).toBeVisible();
  await section.getByLabel(/Tamper with the presented copy/).fill("Upper Second");
  await expect(section.locator('[data-state="INVALID"]').first()).toBeVisible();
  await section.getByRole("button", { name: "Reset" }).click();
  await expect(section.locator('[data-state="VERIFIED"]').first()).toBeVisible();
});

test("file fingerprint computes the FIPS 180-4 SHA-256 of 'abc' without uploading", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (r) => {
    // An upload needs a request body. GET and HEAD cannot carry one (the static
    // export's router also sends bodiless HEAD prefetches), so flag any other
    // method and any request that has a body.
    if (!["GET", "HEAD"].includes(r.method()) || r.postDataBuffer() !== null) {
      requests.push(`${r.method()} ${r.url()}`);
    }
  });
  await gotoReady(page, "/verify");
  await page.getByRole("tab", { name: "Your file" }).click();
  await page.locator('input[type="file"]').first().setInputFiles({ name: "abc.txt", mimeType: "text/plain", buffer: Buffer.from("abc") });
  await expect(page.getByTestId("file-digest").first()).toHaveText("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  await page.getByLabel(/Compare with an expected fingerprint/).first().fill("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  await expect(page.getByText(/Fingerprints match/).first()).toBeVisible();
  expect(requests, "file must not be uploaded").toEqual([]);
});


test("pasted credential JSON is never Verified on structure alone", async ({ page }) => {
  await gotoReady(page, "/app/verify");
  await page.getByRole("tab", { name: "Paste credential JSON" }).click();
  await page.getByRole("button", { name: "Load valid sample" }).click();
  await page.getByRole("button", { name: "Check credential" }).click();
  await expect(page.locator('[data-state="INDETERMINATE"]').first()).toBeVisible();
  await page.getByRole("button", { name: "Load malformed sample" }).click();
  await page.getByRole("button", { name: "Check credential" }).click();
  await expect(page.locator('[data-state="INVALID"]').first()).toBeVisible();
  await expect(page.locator('[data-state="VERIFIED"]')).toHaveCount(0);
});

test("credentials: real local records — search, state filter, empty state and detail drawer", async ({ page }) => {
  test.setTimeout(120_000);
  await seedDemo(page);
  await gotoReady(page, "/app/credentials");
  const search = page.getByRole("searchbox");
  await expect(page.getByText("Showing 6 of 6")).toBeVisible({ timeout: 20_000 });
  await expect(async () => {
    await search.fill(""); // React ignores a value it already tracked from pre-hydration typing
    await search.fill("junior data analyst");
    await expect(page.getByText("Showing 1 of 6")).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  await search.fill("no-such-credential");
  await expect(page.getByRole("heading", { name: "No credentials match" })).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByText("Showing 6 of 6")).toBeVisible();
  await page.getByLabel("State").selectOption("REVOKED");
  await expect(page.getByText("Showing 1 of 6")).toBeVisible();
  await page.getByLabel("State").selectOption("all");
  await page.getByRole("button", { name: "Bachelor of Science in Applied Computing" }).first().click();
  const drawer = page.getByRole("dialog", { name: "Bachelor of Science in Applied Computing" });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByTestId("verification-report")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
});

test("settings: theme radios and erase confirmation", async ({ page }) => {
  await gotoReady(page, "/app/settings");
  await page.getByRole("radio", { name: /Dark/ }).check();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.getByRole("radio", { name: /Light/ }).check();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await page.getByRole("button", { name: "Erase local preferences" }).click();
  const dialog = page.getByRole("dialog", { name: "Erase local preferences?" });
  await dialog.getByRole("button", { name: "Erase", exact: true }).click();
  await expect(dialog).toBeHidden();
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("veridocs-")))).toEqual([]);
});

test("no request leaves the origin while browsing, except JSON-RPC reads to the official X Layer RPC", async ({ page, baseURL }) => {
  test.setTimeout(90_000);
  const external: string[] = [];
  const rpcBodies: string[] = [];
  page.on("request", (r) => {
    const u = r.url();
    if (u.startsWith(baseURL ?? "") || u.startsWith("data:") || u.startsWith("blob:")) return;
    if (XLAYER_RPC.test(u)) rpcBodies.push(r.postData() ?? "");
    else external.push(u);
  });
  for (const p of ["/", "/app", "/app/policies/academic-qualification", "/app/circuits", "/app/verify"]) {
    await page.goto(p);
    await page.waitForLoadState("networkidle");
  }
  expect(external).toEqual([]);
  // RPC traffic (only when a processor is configured) is read-only: no transaction submission.
  for (const b of rpcBodies) expect(b).not.toMatch(/eth_sendRawTransaction|eth_sendTransaction/);
});
