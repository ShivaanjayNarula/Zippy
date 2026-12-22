/** PWA install support (ROADMAP 3.6): manifest, icons, Apple tag, and Chrome's own installability check. */
import { expect, test } from "@playwright/test";
import { cspViolation } from "../tests/support/csp";

const PNG_SIGNATURE = "89504e470d0a1a0a";

async function pngSize(request: import("@playwright/test").APIRequestContext, url: string) {
  const response = await request.get(url);
  expect(response.status(), url).toBe(200);
  expect(response.headers()["content-type"], url).toContain("image/png");
  const body = await response.body();
  expect(body.subarray(0, 8).toString("hex"), url).toBe(PNG_SIGNATURE);
  return `${body.readUInt32BE(16)}x${body.readUInt32BE(20)}`; // IHDR width, height
}

test("manifest has the install fields and every icon is a PNG of the stated size", async ({ request }) => {
  const response = await request.get("/manifest.webmanifest");
  expect(response.status()).toBe(200);
  const manifest = await response.json();
  expect(manifest.name).toBeTruthy();
  expect(manifest.short_name).toBeTruthy();
  expect(manifest.start_url).toBe("/share");
  expect(manifest.display).toBe("standalone");
  expect(manifest.theme_color).toBeTruthy();
  expect(manifest.background_color).toBeTruthy();

  const icons: { src: string; sizes: string; purpose?: string }[] = manifest.icons;
  expect(icons.map((i) => i.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
  expect(icons.some((i) => i.purpose === "maskable")).toBe(true);
  for (const icon of icons) expect(await pngSize(request, icon.src), icon.src).toBe(icon.sizes);
});

test("/share links the manifest and a 180px Apple touch icon, with no CSP violation", async ({ page, request }) => {
  const violations: string[] = [];
  page.on("console", (m) => cspViolation(m.text()) && violations.push(m.text()));
  page.on("pageerror", (e) => violations.push(e.message));
  await page.goto("/share");

  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", /manifest\.webmanifest/);
  await expect(page.locator('meta[name="apple-mobile-web-app-status-bar-style"]')).toHaveAttribute("content", "black");
  const apple = page.locator('link[rel="apple-touch-icon"]');
  await expect(apple).toHaveCount(1);
  expect(await pngSize(request, (await apple.getAttribute("href"))!)).toBe("180x180");
  expect(await pngSize(request, "/apple-icon.png")).toBe("180x180");
  expect(violations).toEqual([]);
});

test("Chrome reports no installability errors", async ({ page }) => {
  await page.goto("/share");
  await expect(page.locator('link[rel="manifest"]')).toHaveCount(1);
  const cdp = await page.context().newCDPSession(page);
  // Playwright contexts are incognito, so Chrome always adds "in-incognito"; every other error is a real defect.
  await expect
    .poll(async () =>
      (await cdp.send("Page.getInstallabilityErrors")).installabilityErrors.filter((e) => e.errorId !== "in-incognito"),
    )
    .toEqual([]);
});
