import { expect, test } from "@playwright/test";
import { gotoReady } from "./helpers";

test("home renders the headline, all seven states and no fabricated social proof", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/VERIDOCS/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Credentials with proof you can check.");
  const states = page.locator("section", { has: page.getByRole("heading", { name: /green tick/ }) });
  for (const label of ["Verified", "Invalid", "Unknown issuer", "Expired", "Revoked", "Untrusted issuer", "Indeterminate"]) {
    await expect(states.getByText(label, { exact: true })).toBeVisible();
  }
  const text = (await page.locator("body").innerText()).toLowerCase();
  for (const banned of ["testimonial", "trusted by", "our customers", "used by", "soc 2", "iso 27001 certified"]) {
    expect(text, `landing must not contain "${banned}"`).not.toContain(banned);
  }
  expect(text).toContain("no independent security certification");
});

test("theme selector switches light/dark/system and persists without flash", async ({ page }) => {
  await gotoReady(page, "/");
  const html = page.locator("html");
  await page.getByRole("button", { name: /^Theme:/ }).click();
  await page.getByRole("menuitemradio", { name: "Dark" }).click();
  await expect(html).toHaveClass(/dark/);
  await page.reload();
  // Applied by the inline bootstrap before hydration.
  expect(await html.evaluate((el) => el.classList.contains("dark"))).toBe(true);
  await page.waitForSelector("html[data-hydrated]", { state: "attached" });
  await page.getByRole("button", { name: /^Theme:/ }).click();
  await page.getByRole("menuitemradio", { name: "Light" }).click();
  await expect(html).not.toHaveClass(/dark/);
});

test("baseline security headers are present", async ({ request }) => {
  const res = await request.get("/");
  expect(res.headers()["x-content-type-options"]).toBe("nosniff");
  expect(res.headers()["referrer-policy"]).toBe("no-referrer");
  expect(res.headers()["x-powered-by"]).toBeUndefined();
  const csp = res.headers()["content-security-policy"] ?? "";
  for (const d of ["default-src 'self'", "object-src 'none'", "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'", "connect-src 'self'"]) expect(csp, d).toContain(d);
  expect(csp).not.toContain("*");
  expect(csp).not.toContain("unsafe-eval"); // production build
  expect(res.headers()["x-frame-options"]).toBe("DENY");
  expect(res.headers()["permissions-policy"]).toContain("camera=(self)");
});

test("unknown pages, docs and policy templates return a real 404", async ({ request }) => {
  for (const p of ["/no-such-page", "/docs/no-such-article", "/app/policies/no-such-template", "/app/no-such-screen"]) {
    expect((await request.get(p)).status(), p).toBe(404);
  }
  for (const p of ["/docs/holder-binding", "/app/policies/academic-qualification", "/app/policies/editor", "/app/policies/demo"]) {
    expect((await request.get(p)).status(), p).toBe(200);
  }
});

test("brand assets, favicon and social image are served", async ({ request }) => {
  for (const p of ["/icon.svg", "/brand/veridocs-mark.svg", "/brand/veridocs-logo.svg", "/brand/veridocs-logo-dark.svg", "/brand/veridocs-symbol-mono.svg", "/brand/veridocs-wordmark.svg"]) {
    const res = await request.get(p);
    expect(res.status(), p).toBe(200);
  }
  const html = await (await request.get("/")).text();
  const og = html.match(/property="og:image" content="([^"]+)"/)?.[1];
  expect(og, "og:image meta").toBeTruthy();
  const img = await request.get(new URL(og!).pathname + new URL(og!).search);
  expect(img.status()).toBe(200);
  expect(img.headers()["content-type"]).toContain("image/png");
});
