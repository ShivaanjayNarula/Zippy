/** Decline and busy (ROADMAP 3.9). */
import { expect, test, type Browser } from "@playwright/test";
import { randomFile } from "../tests/support/files";
import { pair, SharePage } from "../tests/support/sharePage";
import { sha256OfSavedFile, stubSavePicker } from "../tests/support/savePicker";

async function peer(browser: Browser, baseURL: string) {
  const context = await browser.newContext({ baseURL, acceptDownloads: true });
  await stubSavePicker(context, "save");
  const share = new SharePage(await context.newPage());
  await share.open();
  return { share, token: await share.token(), close: () => context.close() };
}

const declineConnection = (s: SharePage) => s.page.getByRole("button", { name: "Decline connection" });
const prompt = (s: SharePage) => s.page.getByRole("button", { name: /Click here to connect to/ });

test("callee declines: caller sees 'declined' within 1 s and the prompt is gone", async ({ browser, baseURL }) => {
  const [a, b] = await Promise.all([peer(browser, baseURL!), peer(browser, baseURL!)]);
  await a.share.connectTo(b.token);
  await declineConnection(b.share).click({ timeout: 30_000 });
  await a.share.expectToast(`${b.token} declined`, 1000);
  await expect(prompt(b.share)).toHaveCount(0);
  await expect(declineConnection(b.share)).toHaveCount(0);
  await Promise.all([a.close(), b.close()]);
});

test("connected callee answers a third caller 'busy'; A-B stay connected", async ({ browser, baseURL }) => {
  const [a, b, c] = await Promise.all([peer(browser, baseURL!), peer(browser, baseURL!), peer(browser, baseURL!)]);
  await pair(a.share, b.share);
  await c.share.connectTo(b.token);
  await c.share.expectToast(`${b.token} is busy`, 1000);
  await expect(prompt(b.share)).toHaveCount(0);
  await a.share.sendMessage("still-here");
  await b.share.waitForMessage("still-here");
  const file = await randomFile(1);
  await a.share.chooseFile(file.path);
  await a.share.startUpload();
  await b.share.waitForOffer(file.name);
  await b.share.acceptFile();
  await b.share.waitUntilReceived(file.name);
  expect(await sha256OfSavedFile(b.share.page, file.name)).toEqual({ sha256: file.sha256, bytes: file.bytes });
  await Promise.all([a.close(), b.close(), c.close()]);
});

test("prompting callee answers a second caller 'busy'; the first prompt still connects", async ({ browser, baseURL }) => {
  const [a, b, c] = await Promise.all([peer(browser, baseURL!), peer(browser, baseURL!), peer(browser, baseURL!)]);
  await a.share.connectTo(b.token);
  await expect(prompt(b.share)).toContainText(a.token, { timeout: 30_000 });
  await c.share.connectTo(b.token);
  await c.share.expectToast(`${b.token} is busy`, 1000);
  await expect(prompt(b.share)).toContainText(a.token);
  await b.share.acceptIncoming();
  await Promise.all([a.share.waitUntilConnected(b.token), b.share.waitUntilConnected(a.token)]);
  await Promise.all([a.close(), b.close(), c.close()]);
});

test("after the partner leaves, a new call to the survivor is not busy", async ({ browser, baseURL }) => {
  const [a, b, c] = await Promise.all([peer(browser, baseURL!), peer(browser, baseURL!), peer(browser, baseURL!)]);
  await pair(a.share, b.share);
  await a.close();
  await b.share.waitUntilDisconnected();
  await c.share.connectTo(b.token);
  await expect(prompt(b.share)).toContainText(c.token, { timeout: 30_000 });
  await expect(c.share.page.getByText(`${b.token} is busy`)).toHaveCount(0);
  await Promise.all([b.close(), c.close()]);
});

test("stale prompt (caller gone > 30 s) is replaced by a new caller, not answered busy", async ({ browser, baseURL }) => {
  const [a, b, c] = await Promise.all([peer(browser, baseURL!), peer(browser, baseURL!), peer(browser, baseURL!)]);
  await a.share.connectTo(b.token);
  await expect(prompt(b.share)).toContainText(a.token, { timeout: 30_000 });
  await a.close();
  await b.share.page.waitForTimeout(31_000);
  await c.share.connectTo(b.token);
  await expect(prompt(b.share)).toContainText(c.token, { timeout: 30_000 });
  await expect(c.share.page.getByText(`${b.token} is busy`)).toHaveCount(0);
  await b.share.acceptIncoming();
  await Promise.all([c.share.waitUntilConnected(b.token), b.share.waitUntilConnected(c.token)]);
  await Promise.all([b.close(), c.close()]);
});

test("after Decline the token box is empty and Decline is centred under connect", async ({ browser, baseURL }) => {
  const [a, b] = await Promise.all([peer(browser, baseURL!), peer(browser, baseURL!)]);
  await a.share.connectTo(b.token);
  await expect(prompt(b.share)).toBeVisible({ timeout: 30_000 });
  const [p, d] = await Promise.all([prompt(b.share).boundingBox(), declineConnection(b.share).boundingBox()]);
  expect(Math.abs(p!.x + p!.width / 2 - (d!.x + d!.width / 2))).toBeLessThanOrEqual(2);
  await declineConnection(b.share).click();
  await expect(b.share.page.getByLabel("Peer's Token")).toHaveValue("");
  await Promise.all([a.close(), b.close()]);
});
