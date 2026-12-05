import { expect, test } from "@playwright/test";
import qrcode from "qrcode-generator";
import { gotoReady } from "./helpers";

/** A real QR image (GIF) generated in the test, uploaded through “Scan an image”. */
function qrGif(text: string): Buffer {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const url = qr.createDataURL(8, 16);
  return Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
}

test("QR image upload: a reference is decoded and looked up; nothing is navigated", async ({ page }) => {
  await gotoReady(page, "/verify");
  const ref = "AbCdEfGhIjKlMnOpQrStUv";
  await page.getByLabel("Scan an image").setInputFiles({ name: "qr.gif", mimeType: "image/gif", buffer: qrGif(ref) });
  await expect(page.getByText("Reference not found in this browser")).toBeVisible({ timeout: 20_000 });
  expect(new URL(page.url()).pathname).toBe("/verify");
});

test("QR image upload: a foreign link is shown as inert text and never opened", async ({ page }) => {
  await gotoReady(page, "/verify");
  const requests: string[] = [];
  page.on("request", (r) => requests.push(r.url()));
  await page.getByLabel("Scan an image").setInputFiles({ name: "qr.gif", mimeType: "image/gif", buffer: qrGif("https://phish.example/login?next=verify") });
  await expect(page.getByText("This QR code points somewhere else")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel("Decoded content (not opened)")).toHaveText("https://phish.example/login?next=verify");
  expect(new URL(page.url()).host).toBe(new URL(test.info().project.use.baseURL ?? page.url()).host);
  expect(requests.some((u) => u.includes("phish.example"))).toBe(false);
});

test("QR image upload: an image without a code reports that clearly", async ({ page }) => {
  await gotoReady(page, "/verify");
  // 1×1 transparent GIF.
  const blank = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");
  await page.getByLabel("Scan an image").setInputFiles({ name: "blank.gif", mimeType: "image/gif", buffer: blank });
  await expect(page.getByText("No QR code found in that image")).toBeVisible({ timeout: 20_000 });
});
