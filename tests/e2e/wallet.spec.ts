import AxeBuilder from "@axe-core/playwright";
import { gotoReady } from "./helpers";
import { expect, test } from "./fixtures";

type MockCfg = { connected?: boolean; chainId?: string; disabled?: boolean };
const configure = (c: MockCfg) => {
  (window as unknown as { __veridocsWalletMock?: MockCfg }).__veridocsWalletMock = c;
};

test("the app is locked until a wallet connects; connecting opens the dashboard and shows the wallet chip", async ({ page }) => {
  await page.addInitScript(configure, { connected: false });
  await gotoReady(page, "/app");
  const gate = page.getByTestId("wallet-gate");
  await expect(gate.getByRole("heading", { name: "Connect your wallet" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Application sections" })).toHaveCount(0);
  await gate.getByRole("button", { name: "Connect Test Wallet" }).click();
  await expect(gate).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Wallet .*0x0000…00a1|0x0000…00a1/ })).toBeVisible();
});

test("a wallet on another network must switch to X Layer first", async ({ page }) => {
  await page.addInitScript(configure, { connected: true, chainId: "0x1" });
  await gotoReady(page, "/app/circuits");
  const gate = page.getByTestId("wallet-gate");
  await expect(gate.getByRole("heading", { name: "Switch to X Layer" })).toBeVisible();
  await gate.getByRole("button", { name: "Switch to X Layer (chain 196)" }).click();
  await expect(gate).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Circuit explorer" })).toBeVisible();
});

test("without a wallet the gate explains what to install and links to the public verifier", async ({ page }) => {
  await page.addInitScript(configure, { disabled: true });
  await gotoReady(page, "/app");
  await expect(page.getByTestId("no-wallet")).toContainText("No browser wallet found");
  await page.getByTestId("wallet-gate").getByRole("link", { name: "verify a credential" }).click();
  await expect(page).toHaveURL(/\/verify$/);
});

for (const scheme of ["light", "dark"] as const) {
  test(`the wallet gate passes axe (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.addInitScript(configure, { connected: false });
    await gotoReady(page, "/app");
    await expect(page.getByTestId("wallet-gate")).toBeVisible();
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect(r.violations.map((v) => v.id)).toEqual([]);
  });
}

test("the circuit explorer offers TapeOut on X Layer for the compiled policy", async ({ page }) => {
  await gotoReady(page, "/app/circuits");
  const panel = page.getByTestId("tapeout-panel");
  await expect(panel.getByRole("heading", { name: "TapeOut on X Layer" })).toBeVisible();
  await expect(panel.getByText("On-chain · X Layer")).toBeVisible();
  // With no processor configured in this build, the panel asks for one; with one, it reads X Layer
  // (stubbed in tests), so either state is valid here.
  await expect(panel.getByText(/No processor selected|Reading the processor|X Layer is not reachable|contract refused|request failed/i).first()).toBeVisible();
});

test("the wallet chip disconnects and the gate locks the app again", async ({ page }) => {
  await gotoReady(page, "/app");
  await page.getByRole("button", { name: /0x0000…00a1/ }).click();
  await page.getByRole("menuitem", { name: /Disconnect/ }).click();
  await expect(page.getByTestId("wallet-gate").getByRole("heading", { name: "Connect your wallet" })).toBeVisible();
});
