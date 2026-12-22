/** 5.6: under reduced motion no decorative effects render, the page keeps its text, and the lazy QR shows. */
import { expect, test } from "@playwright/test";
import { cspViolation, installCspGuard } from "../tests/support/csp";
import { SharePage } from "../tests/support/sharePage";

test.use({ reducedMotion: "reduce" });

for (const path of ["/", "/share"]) {
  test(`${path} renders no effect canvas under reduced motion`, async ({ page, context }) => {
    const errors: string[] = [];
    await installCspGuard(context);
    page.on("console", (m) => cspViolation(m.text()) && errors.push(m.text()));
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(path);
    await expect(page.getByText("Zippy").first()).toBeVisible();
    if (path === "/") {
      await expect(page.getByText("blazingly")).toBeVisible();
      await expect(page.getByText("Peer-to-peer file sharing")).toBeVisible();
    } else {
      await expect(page.getByLabel("Your code")).toBeVisible();
    }
    await page.waitForTimeout(1500); // a lazy chunk, if wrongly loaded, would have mounted by now
    await expect(page.locator("canvas")).toHaveCount(0);
    await expect(page.locator("svg.absolute, #tsparticlesfullpage")).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test("the navbar title is static text under reduced motion", async ({ page }) => {
  await page.goto("/");
  const link = page.locator('a[href="/"]').filter({ hasText: "Zippy" }).first();
  await expect(link).toBeVisible();
  await expect(link.locator("div div")).toHaveCount(0); // LettersPullUp renders one div per letter
  await expect(page.getByRole("link", { name: "Zippy", exact: true }).first()).toBeVisible();
});

test("the share dialog shows the lazy QR code", async ({ page }) => {
  const share = new SharePage(page);
  await share.open();
  await share.shareLink();
  await expect(page.getByRole("dialog").locator("svg").first()).toBeVisible();
});
