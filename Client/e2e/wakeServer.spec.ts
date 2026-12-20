/** 5.7: the landing page wakes the server once; /share shows "Waking up the server…" only when the connection is slow. */
import { expect, test, type Page } from "@playwright/test";
import { SharePage } from "../tests/support/sharePage";

const serverOrigin = `http://localhost:${process.env.PW_SERVER_PORT ?? 8000}`;
const waking = (page: Page) => page.getByText("Waking up the server…");
const oldNotice = (page: Page) => page.getByText(/hosted on Render's free plan/);

/** Delays every polling request to the server while `hold.ms` is above 0. */
async function slowServer(page: Page) {
  const hold = { ms: 0 };
  await page.route(/socket\.io/, async (route) => {
    if (hold.ms) await new Promise((r) => setTimeout(r, hold.ms));
    await route.continue().catch(() => {});
  });
  return hold;
}

test("a warm server shows no notice on / or /share", async ({ page }) => {
  await page.goto("/");
  await page.waitForTimeout(3000);
  await expect(waking(page)).toHaveCount(0);
  await expect(oldNotice(page)).toHaveCount(0);
  const share = new SharePage(page);
  await share.open();
  await share.token();
  await page.waitForTimeout(3000);
  await expect(waking(page)).toHaveCount(0);
  await expect(oldNotice(page)).toHaveCount(0);
});

test("the landing page sends exactly one request to the server", async ({ page }) => {
  const seen: string[] = [];
  page.on("request", (r) => r.url().startsWith(serverOrigin) && seen.push(r.url()));
  await page.goto("/");
  await page.waitForTimeout(3000);
  expect(seen).toHaveLength(1);
});

test("a slow first connection shows the notice, which goes once connected", async ({ page }) => {
  const hold = await slowServer(page);
  hold.ms = 5000;
  const share = new SharePage(page);
  await share.open();
  await expect(waking(page)).toBeVisible({ timeout: 4000 });
  await share.token();
  await expect(waking(page)).toHaveCount(0);
});

test("after a disconnect lasting over 2 s the notice returns and clears on reconnect", async ({ page }) => {
  const sockets: { close: () => void }[] = [];
  await page.routeWebSocket(/socket\.io/, (ws) => {
    ws.connectToServer();
    sockets.push(ws);
  });
  const hold = await slowServer(page);
  const share = new SharePage(page);
  await share.open();
  await share.token();
  await expect(waking(page)).toHaveCount(0);
  hold.ms = 3000;
  sockets.forEach((ws) => ws.close());
  await expect(waking(page)).toBeVisible({ timeout: 5000 });
  await expect(waking(page)).toHaveCount(0, { timeout: 30_000 });
});

test("a server-forced disconnect shows no notice", async ({ page }) => {
  const sockets: { send: (m: string) => void }[] = [];
  let closed = false;
  await page.routeWebSocket(/socket\.io/, (ws) => {
    ws.connectToServer();
    ws.onClose(() => (closed = true));
    sockets.push(ws);
  });
  const share = new SharePage(page);
  await share.open();
  await share.token();
  sockets.forEach((ws) => ws.send("41"));
  await expect.poll(() => closed).toBe(true);
  await page.waitForTimeout(3000);
  await expect(waking(page)).toHaveCount(0);
});

test("leaving /share removes the notice", async ({ page }) => {
  const hold = await slowServer(page);
  hold.ms = 6000;
  const share = new SharePage(page);
  await share.open();
  await expect(waking(page)).toBeVisible({ timeout: 4000 });
  await share.goHome();
  await expect(waking(page)).toHaveCount(0);
});
