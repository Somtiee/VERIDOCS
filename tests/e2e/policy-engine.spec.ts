import { readFileSync, writeFileSync } from "node:fs";
import { type Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { gotoReady, seedDemo } from "./helpers";

/** Picks a what-if value and confirms the radio took it (guards against a click landing during a layout shift). */
async function triValue(page: Page, variable: string, value: "True" | "False" | "Unknown") {
  const group = page.getByTestId("policy-simulation").getByRole("group", { name: `Value of ${variable}` });
  await expect(async () => {
    await group.getByText(value, { exact: true }).click();
    // Each pick re-runs the simulation; in Playwright's Windows WebKit build that takes seconds.
    await expect(group.getByRole("radio", { name: value })).toBeChecked({ timeout: 5_000 });
  }).toPass({ timeout: 45_000 });
}

test("educational demo: issue → verify → policy satisfied → revoke → policy not satisfied", async ({ page }) => {
  test.setTimeout(120_000);
  await gotoReady(page, "/app/policies/demo");
  for (let n = 1; n <= 6; n++) {
    await page.getByTestId(`demo-step-${n}`).click();
    await expect(page.getByTestId(`demo-step-${n}`)).toBeHidden({ timeout: 20_000 });
  }
  await expect(page.getByTestId("demo-v1")).toHaveAttribute("data-state", "VERIFIED");
  await expect(page.getByTestId("demo-p1")).toHaveAttribute("data-outcome", "SATISFIED");
  await expect(page.getByTestId("demo-v2")).toHaveAttribute("data-state", "REVOKED");
  await expect(page.getByTestId("demo-p2")).toHaveAttribute("data-outcome", "NOT_SATISFIED");
});

test("policy editor: live Kleene simulation keeps UNKNOWN unresolved, never a pass", async ({ page }) => {
  await gotoReady(page, "/app/policies/academic-qualification");
  const sim = page.getByTestId("policy-simulation");
  await expect(sim.locator('[data-outcome="SATISFIED"]')).toBeVisible();
  await triValue(page, "c1", "Unknown");
  await expect(sim.locator('[data-outcome="UNRESOLVED"]')).toBeVisible();
  await triValue(page, "c1", "False");
  await expect(sim.locator('[data-outcome="NOT_SATISFIED"]')).toBeVisible();
  await expect(sim).toContainText("reference evaluator agrees");
  await page.getByRole("tab", { name: "Truth table" }).click();
  const table = page.getByRole("region", { name: "Truth table rows" });
  await expect(table).toBeVisible();
  await expect(table.getByRole("table")).toContainText("Matches reference");
});

test("policy editor: canvas loads lazily; structured editor refuses circular connections", async ({ page }) => {
  await gotoReady(page, "/app/policies/editor?new=1");
  await page.getByRole("tab", { name: "Visual canvas" }).click();
  await expect(page.locator(".react-flow")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("toolbar", { name: "Add conditions and gates" }).getByRole("button", { name: "NOT gate" }).click();
  await page.getByRole("tab", { name: "Structured editor" }).click();
  const editor = page.getByTestId("structured-editor");

  // The new NOT gate is selected, so its editor is open: it takes and1 as its input …
  await editor.getByLabel("Connect an input to not1").selectOption("and1");
  await expect(editor.getByRole("button", { name: "AND gate (and1)", exact: true })).toBeVisible();

  // … so and1 must not be offered not1 (that would be a cycle).
  await editor.locator("summary").filter({ hasText: "AND gate (and1)" }).click();
  const add = editor.getByLabel("Connect an input to and1");
  await expect(add).toBeVisible();
  await expect(add.locator("option")).not.toHaveCount(0);
  await expect(add.locator('option[value="not1"]')).toHaveCount(0);
});

test("policy import/export round-trips and malformed files are rejected", async ({ page }, info) => {
  await gotoReady(page, "/app/policies/document-integrity");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export JSON" }).click()]);
  const text = readFileSync((await dl.path())!, "utf8");
  const json = JSON.parse(text) as { format: string; id: string };
  expect(json.format).toBe("veridocs-policy/1");

  const bad = info.outputPath("bad-policy.json");
  writeFileSync(bad, JSON.stringify({ ...json, format: "veridocs-policy/99" }));
  await page.locator('input[type="file"]').setInputFiles(bad);
  await expect(page.getByText("That file is not a valid veridocs-policy/1 document.")).toBeVisible();

  const good = info.outputPath("good-policy.json");
  writeFileSync(good, text);
  await page.locator('input[type="file"]').setInputFiles(good);
  await expect(page.getByText(/^Imported “/)).toBeVisible();
  await expect(page.getByText("Not saved yet")).toBeVisible();
});

test("circuit explorer: steps through the NAND netlist and downloads the TAP-02 circuit", async ({ page }) => {
  await gotoReady(page, "/app/circuits");
  const result = page.getByTestId("explorer-result");
  await expect(result).toHaveAttribute("data-outcome", "SATISFIED");
  await expect(result).toContainText("What-if inputs: not a verification result");
  await page.getByRole("button", { name: "Reset" }).click();
  await page.getByRole("button", { name: "Step", exact: true }).click();
  await page.getByRole("button", { name: "Run all" }).click();
  await expect(page.getByRole("button", { name: "Run all" })).toBeDisabled();
  await page.getByRole("tab", { name: "Gate list" }).click();
  await expect(page.getByTestId("gate-list")).toBeVisible();
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Download circuit/ }).click()]);
  const doc = JSON.parse(readFileSync((await dl.path())!, "utf8")) as { format: string; nState: number; netlistHex: string; encoding: { compatibility: string } };
  expect(doc.format).toBe("veridocs-circuit/1");
  expect(doc.nState).toBe(0);
  expect(doc.netlistHex).toMatch(/^0x[0-9a-f]+$/);
  expect(doc.encoding.compatibility).toContain("Not a claim of full TAP-02 conformance");
});

test("verifier integration: a policy outcome is reported without changing the verification state", async ({ page }) => {
  test.setTimeout(120_000);
  await seedDemo(page);
  await gotoReady(page, "/app/verify");
  await page
    .getByRole("region", { name: "Synthetic PDFs in this browser" })
    .getByRole("button", { name: /Applied Cryptography Workshop/ })
    .click();
  const report = page.getByTestId("verification-report");
  await expect(report.locator('[data-state="VERIFIED"]').first()).toBeVisible({ timeout: 10_000 });

  const panel = page.getByTestId("policy-check");
  await panel.getByRole("button", { name: "Evaluate policy" }).click();
  // A course certificate does not meet the academic-qualification policy …
  await expect(panel.getByTestId("policy-check-result")).toHaveAttribute("data-outcome", "NOT_SATISFIED");
  await expect(panel).toContainText("verification state unchanged (VERIFIED)");
  // … and the verification result itself is still VERIFIED.
  await expect(report.locator('[data-state="VERIFIED"]').first()).toBeVisible();

  await panel.getByRole("button", { name: "Open in circuit explorer" }).click();
  await expect(page).toHaveURL(/\/app\/circuits$/);
  await expect(page.getByTestId("explorer-result")).toHaveAttribute("data-outcome", "NOT_SATISFIED");
  await expect(page.getByTestId("explorer-result")).toContainText("unchanged by the policy");
});
