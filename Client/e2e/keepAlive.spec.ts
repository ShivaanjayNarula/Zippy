/** Keep transfers alive: leave prompt only while a transfer is active (ROADMAP 3.7). */
import { expect, test, type Browser } from "@playwright/test";
import { randomFile } from "../tests/support/files";
import { pair, SharePage } from "../tests/support/sharePage";
import { stubSavePicker } from "../tests/support/savePicker";

async function peer(browser: Browser, baseURL: string) {
  const context = await browser.newContext({ baseURL, acceptDownloads: true });
  const [page] = await Promise.all([context.newPage(), stubSavePicker(context, "save")]);
  const share = new SharePage(page);
  await share.open();
  return { share, close: () => context.close() };
}

/** Two paired peers with a big file accepted and still arriving. */
async function midTransfer(browser: Browser, baseURL: string) {
  const [a, b] = await Promise.all([peer(browser, baseURL), peer(browser, baseURL)]);
  await pair(a.share, b.share);
  const file = await randomFile(BIG_MB);
  await a.share.chooseFile(file.path);
  await a.share.startUpload();
  await b.share.waitForOffer(file.name);
  await b.share.acceptFile();
  await b.share.expectReceiving();
  return { a, b };
}

const BIG_MB = 100;

/** Closes the page with beforeunload handlers running; resolves to the dialog type, or null if none appeared. */
async function closeAndWatch(share: SharePage): Promise<string | null> {
  const { page } = share;
  let type: string | null = null;
  // A listener stops Playwright auto-dismissing, so a left-pending dialog keeps the page open; accept it so the page really closes.
  page.once("dialog", (d) => {
    type = d.type();
    void d.accept();
  });
  const closed = page.waitForEvent("close", { timeout: 10_000 });
  await page.close({ runBeforeUnload: true });
  await closed;
  return type;
}

test("sender: closing mid-transfer raises beforeunload", { tag: "@firefox" }, async ({ browser, baseURL }) => {
  test.setTimeout(240_000);
  const { a, b } = await midTransfer(browser, baseURL!);

  expect(await closeAndWatch(a.share)).toBe("beforeunload");
  await Promise.all([a.close(), b.close()]);
});

test("receiver: closing after Accept mid-transfer raises beforeunload", { tag: "@firefox" }, async ({ browser, baseURL }) => {
  test.setTimeout(240_000);
  const { a, b } = await midTransfer(browser, baseURL!);

  expect(await closeAndWatch(b.share)).toBe("beforeunload");
  await Promise.all([a.close(), b.close()]);
});

test("sender: no dialog and upload enabled again after the receiver closes mid-transfer", { tag: "@firefox" }, async ({ browser, baseURL }) => {
  test.setTimeout(240_000);
  const { a, b } = await midTransfer(browser, baseURL!);

  await closeAndWatch(b.share); // as a user would: a bare context close can drop the goodbye message
  await b.close();
  await a.share.waitUntilDisconnected();
  expect(await closeAndWatch(a.share)).toBeNull();
  await a.close();
});

test("no dialog when connected but idle, nor after a transfer is done", { tag: "@firefox" }, async ({ browser, baseURL }) => {
  const [a, b, c, d] = await Promise.all([peer(browser, baseURL!), peer(browser, baseURL!), peer(browser, baseURL!), peer(browser, baseURL!)]);
  await pair(a.share, b.share);
  expect(await closeAndWatch(a.share)).toBeNull();

  await pair(c.share, d.share);
  const file = await randomFile(1);
  await c.share.chooseFile(file.path);
  await c.share.startUpload();
  await d.share.waitForOffer(file.name);
  await d.share.acceptFile();
  await d.share.waitUntilReceived(file.name);
  await expect(c.share.page.getByRole("button", { name: "Send file" })).toBeEnabled({ timeout: 30_000 });
  expect(await closeAndWatch(c.share)).toBeNull();
  expect(await closeAndWatch(d.share)).toBeNull();
  await Promise.all([a.close(), b.close(), c.close(), d.close()]);
});
