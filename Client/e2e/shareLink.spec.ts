/** 3.3: share link origin, QR code (card and dialog), native share sheet, ?code= prefill. */
import { expect, test, type Page } from "@playwright/test";
import { SharePage } from "../tests/support/sharePage";

const QR = { name: "QR code for your share link" };

async function open(page: Page) {
  const share = new SharePage(page);
  await share.open();
  await share.token();
  return share;
}

/** Replaces navigator.share (or removes it) before the page loads; calls land in window.__shared. */
async function stubShare(page: Page, mode: "ok" | "abort" | "fail" | "none" | "undefined") {
  await page.addInitScript((m) => {
    const w = window as unknown as { __shared: unknown[] };
    w.__shared = [];
    if (m === "none") {
      delete (Navigator.prototype as unknown as { share?: unknown }).share;
      return;
    }
    if (m === "undefined") {
      Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
      return;
    }
    Object.defineProperty(navigator, "share", {
      configurable: true,
      value: async (data: unknown) => {
        w.__shared.push(data);
        if (m === "abort") throw new DOMException("cancelled", "AbortError");
        if (m === "fail") throw new DOMException("denied", "NotAllowedError");
      },
    });
  }, mode);
}

const shared = (page: Page) => page.evaluate(() => (window as unknown as { __shared: unknown[] }).__shared);

test("desktop: the card shows the QR, with no hydration errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 800 });
  const share = await open(page);
  const token = await share.token();
  const qr = page.getByRole("img", QR);
  await expect(qr).toBeVisible();
  const box = await qr.boundingBox();
  expect(box!.width).toBeGreaterThanOrEqual(176);
  await expect(qr.locator("svg")).toBeVisible();
  const wrap = (await qr.boundingBox())!;
  const inner = (await qr.locator("svg").boundingBox())!;
  expect(Math.abs(inner.x - wrap.x - (wrap.x + wrap.width - inner.x - inner.width))).toBeLessThanOrEqual(1);
  expect(Math.abs(inner.y - wrap.y - (wrap.y + wrap.height - inner.y - inner.height))).toBeLessThanOrEqual(1);
  expect(await share.shareLink()).toBe(`${new URL(page.url()).origin}/share?code=${token}`);
  expect(errors).toEqual([]);
});

test("mobile: the card hides the QR; the dialog still shows it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  const share = await open(page);
  await expect(page.getByRole("img", QR)).toBeHidden();
  await share.shareLink();
  await expect(page.getByRole("dialog").getByRole("img", QR)).toBeVisible();
});

for (const scheme of ["dark", "light"] as const) {
  test(`dialog QR is black on white in ${scheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.addInitScript((s) => localStorage.setItem("theme", s), scheme);
    await page.setViewportSize({ width: 390, height: 800 });
    const share = await open(page);
    await expect(page.locator("html")).toHaveClass(new RegExp(scheme));
    await share.shareLink();
    const svg = page.getByRole("dialog").getByRole("img", QR).locator("svg");
    await expect(svg).toBeVisible();
    const fills = await svg.evaluate((el) => ({
      bg: el.querySelector("path")?.getAttribute("fill"),
      fg: el.querySelectorAll("path")[1]?.getAttribute("fill"),
    }));
    expect(fills).toEqual({ bg: "#ffffff", fg: "#000000" });
  });
}

test("share button calls navigator.share with the link", async ({ page }) => {
  await stubShare(page, "ok");
  const share = await open(page);
  const link = await share.shareLink();
  await page.getByRole("button", { name: "Share via…" }).click();
  await expect.poll(() => shared(page)).toEqual([{ url: link }]);
});

test("cancelling the share sheet shows no toast", async ({ page }) => {
  await stubShare(page, "abort");
  const share = await open(page);
  await share.shareLink();
  await page.getByRole("button", { name: "Share via…" }).click();
  await expect.poll(() => shared(page).then((s) => s.length)).toBe(1);
  await page.waitForTimeout(1000);
  await expect(page.getByText(/copied|Couldn't copy/)).toHaveCount(0);
});

test("another share error falls back to copying the link", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await stubShare(page, "fail");
  const share = await open(page);
  const link = await share.shareLink();
  await page.getByRole("button", { name: "Share via…" }).click();
  await share.expectToast("Link copied", 5_000);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(link);
});

for (const [mode, title] of [
  ["none", "no navigator.share"],
  ["undefined", "navigator.share present but undefined"],
] as const) {
  test(`${title}: no share button`, async ({ page }) => {
    await stubShare(page, mode);
    const share = await open(page);
    await share.shareLink();
    await expect(page.getByRole("button", { name: "Copy link" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Share via…" })).toHaveCount(0);
  });
}

test("/share?code=X pre-fills the peer token", async ({ page }) => {
  await page.goto("/share?code=abcDEF1234");
  await expect(page.getByLabel("Peer's Token")).toHaveValue("abcDEF1234");
});
