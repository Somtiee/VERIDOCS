import { expect, test } from "@playwright/test";
import { gotoReady } from "./helpers";

/** Chromium-only (desktop-chromium project): fake camera device, auto-granted permission. */
test.use({ permissions: ["camera"], launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] } });

test("the camera stream starts in the dialog and every track stops when it closes", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __tracks: MediaStreamTrack[] };
    w.__tracks = [];
    const orig = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => {
      const s = await orig(c);
      w.__tracks.push(...s.getTracks());
      return s;
    };
  });
  await gotoReady(page, "/verify");
  await page.getByRole("button", { name: "Scan with camera" }).click();
  const dlg = page.getByRole("dialog", { name: "Scan a credential QR code" });
  await expect(dlg).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __tracks: MediaStreamTrack[] }).__tracks.filter((t) => t.readyState === "live").length), { timeout: 15_000 }).toBeGreaterThan(0);
  await page.keyboard.press("Escape");
  await expect(dlg).toBeHidden();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __tracks: MediaStreamTrack[] }).__tracks.every((t) => t.readyState === "ended"))).toBe(true);
});
