/**
 * End-to-end smoke tests (ROADMAP 4.2 A). Run with `npm run e2e`.
 * Each test pairs two real browser contexts through the real signaling server.
 */
import { expect, test as base, type Browser } from "@playwright/test";
import { randomFile, sha256OfStream, type TestFile } from "../tests/support/files";
import { pair, SharePage } from "../tests/support/sharePage";

type Peers = { a: SharePage; b: SharePage; pageErrors: string[] };

const test = base.extend<{ peers: Peers }>({
  peers: async ({ browser, baseURL }, provide) => {
    const pageErrors: string[] = [];
    const contexts = await Promise.all([newPeer(browser, baseURL!, "A", pageErrors), newPeer(browser, baseURL!, "B", pageErrors)]);
    const [a, b] = contexts.map((c) => c.share);
    await Promise.all([a.open(), b.open()]);
    await pair(a, b);
    await provide({ a, b, pageErrors });
    expect(pageErrors).toEqual([]);
    await Promise.all(contexts.map((c) => c.close()));
  },
});

async function newPeer(browser: Browser, baseURL: string, role: string, pageErrors: string[]) {
  const context = await browser.newContext({ baseURL, acceptDownloads: true });
  const page = await context.newPage();
  page.on("pageerror", (e) => pageErrors.push(`${role}: ${e.message}`));
  return { share: new SharePage(page), close: () => context.close() };
}

async function expectDownloadMatches(receiver: SharePage, file: TestFile) {
  await receiver.waitUntilReceived(file.name);
  const download = await receiver.download();
  expect(await sha256OfStream(await download.createReadStream())).toBe(file.sha256);
}

test("sends a 1 MB file intact", async ({ peers: { a, b } }) => {
  const file = await randomFile(1);
  await a.chooseFile(file.path);
  await a.startUpload();
  await expectDownloadMatches(b, file);
});

test("chat works both ways", async ({ peers: { a, b } }) => {
  await a.sendMessage("hello from A");
  await b.waitForMessage("hello from A");
  await b.sendMessage("hello from B");
  await a.waitForMessage("hello from B");
});

test("chat works during a transfer", async ({ peers: { a, b } }) => {
  const file = await randomFile(10);
  await a.chooseFile(file.path);
  await a.startUpload();
  await a.sendMessage("A during transfer");
  await b.sendMessage("B during transfer");
  await b.waitForMessage("A during transfer");
  await a.waitForMessage("B during transfer");
  await expectDownloadMatches(b, file);
});

test("double click on Upload sends one intact file (B5)", async ({ peers: { a, b } }) => {
  const file = await randomFile(1);
  await a.chooseFile(file.path);
  await a.startUpload({ clickCount: 2 });
  await expectDownloadMatches(b, file);
  await expect(b.page.getByRole("button", { name: "Download file" })).toHaveCount(1);
});
