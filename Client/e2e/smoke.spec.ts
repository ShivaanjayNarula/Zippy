/**
 * End-to-end smoke tests (ROADMAP 4.2 A). Run with `npm run e2e`.
 * Each test pairs two real browser contexts through the real signaling server.
 */
import { expect, test as base, type Browser } from "@playwright/test";
import { randomFile, sha256OfStream, type TestFile } from "../tests/support/files";
import { pair, SharePage } from "../tests/support/sharePage";

type Peers = { a: SharePage; b: SharePage; pageErrors: string[] };

async function openPeers(browser: Browser, baseURL: string, provide: (peers: Peers) => Promise<void>, paired: boolean) {
  const pageErrors: string[] = [];
  const contexts = await Promise.all([newPeer(browser, baseURL, "A", pageErrors), newPeer(browser, baseURL, "B", pageErrors)]);
  const [a, b] = contexts.map((c) => c.share);
  await Promise.all([a.open(), b.open()]);
  if (paired) await pair(a, b);
  await provide({ a, b, pageErrors });
  await Promise.all(contexts.map((c) => c.close()));
  expect(pageErrors).toEqual([]);
}

const test = base.extend<{ peers: Peers; unpairedPeers: Peers }>({
  peers: ({ browser, baseURL }, provide) => openPeers(browser, baseURL!, provide, true),
  unpairedPeers: ({ browser, baseURL }, provide) => openPeers(browser, baseURL!, provide, false),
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

test("sends an empty file intact", async ({ peers: { a, b } }) => {
  const file = await randomFile(0);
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
  await b.expectReceiving();
  await b.waitForMessage("A during transfer");
  await a.waitForMessage("B during transfer");
  await expectDownloadMatches(b, file);
});

test("double click on Upload sends one intact file (B5)", async ({ peers: { a, b } }) => {
  const file = await randomFile(1);
  await a.chooseFile(file.path);
  await a.startUpload({ clickCount: 2 });
  await expectDownloadMatches(b, file);
});

test("connect clicked twice still pairs", async ({ unpairedPeers: { a, b } }) => {
  const [aToken, bToken] = await Promise.all([a.token(), b.token()]);
  await a.connectTo(bToken);
  await a.connectTo(bToken);
  await b.acceptIncoming();
  await Promise.all([a.waitUntilConnected(bToken), b.waitUntilConnected(aToken)]);
  await a.sendMessage("after double connect");
  await b.waitForMessage("after double connect");
  expect(await b.chatMessageCount("after double connect")).toBe(1);
  await expect(a.page.getByText(/disconnected/)).toHaveCount(0);
});

test("reconnect after terminate delivers chat once (B2, B8)", async ({ peers: { a, b } }) => {
  await a.sendMessage("first session");
  await b.waitForMessage("first session");
  await a.terminate();
  await Promise.all([a.waitUntilDisconnected(), b.waitUntilDisconnected()]);
  await pair(a, b);
  await a.sendMessage("second session");
  await b.waitForMessage("second session");
  expect(await b.chatMessageCount("second session")).toBe(1);
  expect(await b.chatMessageCount("first session")).toBe(0);
  expect(await a.chatMessageCount("first session")).toBe(0);
});

test("terminate mid-receive clears the receive state, next transfer works", async ({ peers: { a, b } }) => {
  const big = await randomFile(100);
  await a.chooseFile(big.path);
  await a.startUpload();
  await b.expectReceiving();
  await a.terminate();
  await Promise.all([a.waitUntilDisconnected(), b.waitUntilDisconnected()]);
  await expect(b.page.getByText("Receiving...")).toHaveCount(0);
  expect(await b.receiveProgress()).toBeNull();
  await pair(a, b);
  const small = await randomFile(1);
  await a.chooseFile(small.path);
  await a.startUpload();
  await expectDownloadMatches(b, small);
});

test("terminate while the sender is mid-send stops it, next transfer works (1.2)", async ({ peers: { a, b } }) => {
  const big = await randomFile(100);
  await a.chooseFile(big.path);
  await a.startUpload();
  await b.expectReceiving();
  await b.terminate();
  await Promise.all([a.waitUntilDisconnected(), b.waitUntilDisconnected()]);
  await expect(a.page.getByText("Sended file successfully")).toHaveCount(0);
  await expect(a.page.getByText("Could not read the file")).toHaveCount(0);
  await pair(a, b);
  const small = await randomFile(1);
  await a.chooseFile(small.path);
  await a.startUpload();
  await expectDownloadMatches(b, small);
});

test("leaving the page disconnects the peer", async ({ peers: { a, b } }) => {
  await a.goHome();
  await b.waitUntilDisconnected();
});
