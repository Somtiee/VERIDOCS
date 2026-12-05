import { expect, test } from "@playwright/test";
import { gotoReady } from "./helpers";

const visible = { visible: true } as const;

test.describe("marketing navigation", () => {
  test("desktop nav, Solutions dropdown (keyboard) and links", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 860 });
    await gotoReady(page, "/");
    const nav = page.getByRole("navigation", { name: "Main" });
    // Retry: slower engines under parallel load can receive the click before hydration settles.
    await expect(async () => {
      await nav.getByRole("link", { name: "How it works" }).click();
      await expect(page).toHaveURL("/how-it-works", { timeout: 3000 });
    }).toPass({ timeout: 20_000 });
    await expect(nav.getByRole("link", { name: "How it works" })).toHaveAttribute("aria-current", "page");

    const solutions = nav.getByRole("button", { name: "Solutions" });
    await solutions.focus();
    await page.keyboard.press("ArrowDown");
    const menu = page.getByRole("menu", { name: "Solutions" });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole("menuitem").first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(solutions).toBeFocused();
    await expect(async () => {
      if (!(await menu.isVisible())) await solutions.click();
      await menu.getByRole("menuitem", { name: /Employers/ }).click({ timeout: 3000 });
      await expect(page).toHaveURL("/for-employers", { timeout: 3000 });
    }).toPass({ timeout: 20_000 });
  });

  test("mobile menu drawer opens as a modal, navigates and closes", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await gotoReady(page, "/");
    await page.getByRole("button", { name: "Open menu" }).click();
    const drawer = page.getByRole("dialog", { name: "Menu" });
    await expect(drawer).toBeVisible();
    expect(await drawer.evaluate((d) => d.matches(":modal"))).toBe(true);
    await drawer.getByRole("navigation", { name: "Mobile" }).getByRole("link", { name: "Pricing" }).click();
    await expect(page).toHaveURL("/pricing");
    await expect(drawer).toBeHidden();
  });

  test("footer links resolve", async ({ page }) => {
    await gotoReady(page, "/");
    const hrefs = await page.locator("footer a").evaluateAll((as) => as.map((a) => a.getAttribute("href")!));
    for (const href of new Set(hrefs)) {
      const res = await page.request.get(href.split("#")[0] || "/");
      expect(res.status(), href).toBe(200);
    }
  });
});

test.describe("app shell", () => {
  test("desktop sidebar collapses, persists and keeps accessible names", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoReady(page, "/app");
    const sidebar = page.getByRole("complementary", { name: "Application" });
    await expect(sidebar).toHaveAttribute("data-collapsed", "false");
    await page.getByRole("button", { name: "Collapse sidebar" }).click();
    await expect(sidebar).toHaveAttribute("data-collapsed", "true");
    await expect(sidebar.getByRole("link", { name: "Credentials" })).toBeVisible();
    await page.reload();
    await expect(sidebar).toHaveAttribute("data-collapsed", "true");
    await page.getByRole("button", { name: "Expand sidebar" }).click();
    await expect(sidebar).toHaveAttribute("data-collapsed", "false");
  });

  test("breadcrumbs reflect the route and link back", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoReady(page, "/app/policies/academic-qualification");
    const crumbs = page.getByRole("navigation", { name: "Breadcrumb" });
    await expect(crumbs.locator("[aria-current=page]")).toHaveText("Academic qualification verification");
    await crumbs.getByRole("link", { name: "Policies" }).click();
    await expect(page).toHaveURL("/app/policies");
  });

  test("mobile bottom navigation and More sheet", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoReady(page, "/app");
    const bar = page.getByRole("navigation", { name: "Primary" });
    await expect(bar).toBeVisible();
    await expect(bar.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
    await bar.getByRole("link", { name: "Verify" }).click();
    await expect(page).toHaveURL("/app/verify");
    await bar.getByRole("button", { name: "More" }).click();
    const sheet = page.getByRole("dialog", { name: "More" });
    await expect(sheet).toBeVisible();
    expect(await sheet.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await bar.getByRole("button", { name: "More" }).click();
    await sheet.getByRole("link", { name: "Policies" }).click();
    await expect(page).toHaveURL("/app/policies");
    await expect(sheet).toBeHidden();
    // The bar must not cover the last content on the page.
    const covered = await page.evaluate(() => {
      const nav = document.querySelector('nav[aria-label="Primary"]')!.getBoundingClientRect();
      window.scrollTo(0, document.body.scrollHeight);
      const main = document.getElementById("main")!;
      const last = main.lastElementChild!.getBoundingClientRect();
      return last.bottom > nav.top + 1 && last.bottom <= window.innerHeight;
    });
    expect(covered).toBe(false);
  });

  test("command palette opens with Ctrl+K, filters, and navigates by keyboard", async ({ page }, testInfo) => {
    test.skip(!!testInfo.project.use.isMobile, "hardware-keyboard shortcut; touch devices use the Search button (covered below)");
    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoReady(page, "/app");
    const dialog = page.getByRole("dialog", { name: "Search and commands" });
    // The shell is a streamed boundary that can hydrate just after the root marker; retry until its listener is attached.
    await expect(async () => {
      await page.locator("body").press("Control+k");
      await expect(dialog).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 15_000 });
    const input = dialog.getByRole("combobox");
    await expect(input).toBeFocused();
    await input.fill("academic qualification");
    await expect(dialog.getByRole("option")).toHaveCount(1);
    await input.press("Enter");
    await expect(page).toHaveURL("/app/policies/academic-qualification");
    await expect(dialog).toBeHidden();
  });

  test("command palette empty state and Escape", async ({ page }) => {
    await gotoReady(page, "/app");
    await page.getByRole("button", { name: /Search/ }).filter(visible).first().click();
    const dialog = page.getByRole("dialog", { name: "Search and commands" });
    await dialog.getByRole("combobox").fill("zzzz-no-match");
    await expect(dialog.getByText("No matches")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
  });

  test("notifications panel opens as a modal dialog, shows real history, and closes with Escape", async ({ page }) => {
    await gotoReady(page, "/app");
    await page.getByRole("button", { name: /Notifications/ }).filter(visible).first().click();
    const panel = page.getByRole("dialog", { name: "Notifications" });
    await expect(panel).toBeVisible();
    expect(await panel.evaluate((d) => d.matches(":modal"))).toBe(true);
    await expect(panel.getByRole("heading", { name: "No notifications" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
  });

  test("organisation dialog is modal and closes via Cancel", async ({ page }) => {
    await gotoReady(page, "/app/issuers");
    await page.getByRole("button", { name: "New organisation" }).click();
    const dialog = page.getByRole("dialog", { name: "New fictional organisation" });
    await expect(dialog).toBeVisible();
    expect(await dialog.evaluate((d) => d.matches(":modal"))).toBe(true);
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
  });
});
