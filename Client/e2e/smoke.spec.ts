/**
 * End-to-end smoke tests (ROADMAP 4.2 A). Run with `npm run e2e`.
 * Each test pairs two real browser contexts through the real signaling server.
 */
import { expect, test as base, type Browser } from "@playwright/test";
import { randomFile, sha256OfStream, type TestFile } from "../tests/support/files";
import { pair, SharePage } from "../tests/support/sharePage";
import { corruptNextDataFrame, installFrameCorruptor } from "../tests/support/corruptFrame";
import { cspViolation, installCspGuard } from "../tests/support/csp";
import { clearSavedFiles, filesOnDisk, savedFiles, setPickerMode, sha256OfSavedFile, stubSavePicker, type PickerMode } from "../tests/support/savePicker";

// Anchored: a plain string would match any text containing it, in any case.
const SENT_TOAST = /^File sent$/;

// B is the receiver in every test. A's picker is never used.
type Peers = { a: SharePage; b: SharePage; pageErrors: string[] };

async function openPeers(
  browser: Browser,
  baseURL: string,
  provide: (peers: Peers) => Promise<void>,
  paired: boolean,
  receiverPicker: PickerMode = "save",
  corruptReceiver = false,
) {
  const pageErrors: string[] = [];
  const contexts = await Promise.all([
    newPeer(browser, baseURL, "A", pageErrors, "save"),
    newPeer(browser, baseURL, "B", pageErrors, receiverPicker, corruptReceiver),
  ]);
  const [a, b] = contexts.map((c) => c.share);
  await Promise.all([a.open(), b.open()]);
  if (paired) await pair(a, b);
  await provide({ a, b, pageErrors });
  if (receiverPicker === "save" || receiverPicker === "fail" || receiverPicker === "slowClose") await clearSavedFiles(b.page).catch(() => undefined);
  await Promise.all(contexts.map((c) => c.close()));
  expect(pageErrors).toEqual([]);
}

const test = base.extend<{ peers: Peers; unpairedPeers: Peers; swPeers: Peers; failPeers: Peers; slowClosePeers: Peers; corruptPeers: Peers; corruptSwPeers: Peers }>({
  peers: ({ browser, baseURL }, provide) => openPeers(browser, baseURL!, provide, true),
  unpairedPeers: ({ browser, baseURL }, provide) => openPeers(browser, baseURL!, provide, false),
  // Receiver without showSaveFilePicker: the app saves through its service worker (a browser download).
  swPeers: ({ browser, baseURL }, provide) => openPeers(browser, baseURL!, provide, true, "none"),
  failPeers: ({ browser, baseURL }, provide) => openPeers(browser, baseURL!, provide, true, "fail"),
  slowClosePeers: ({ browser, baseURL }, provide) => openPeers(browser, baseURL!, provide, true, "slowClose"),
  corruptPeers: ({ browser, baseURL }, provide) => openPeers(browser, baseURL!, provide, true, "save", true),
  corruptSwPeers: ({ browser, baseURL }, provide) => openPeers(browser, baseURL!, provide, true, "none", true),
});

async function newPeer(browser: Browser, baseURL: string, role: string, pageErrors: string[], picker: PickerMode, corrupt = false) {
  const context = await browser.newContext({ baseURL, acceptDownloads: true });
  await stubSavePicker(context, picker);
  await installCspGuard(context);
  if (corrupt) await installFrameCorruptor(context);
  const page = await context.newPage();
  page.on("pageerror", (e) => pageErrors.push(`${role}: ${e.message}`));
  page.on("console", (m) => cspViolation(m.text()) && pageErrors.push(`${role}: ${m.text()}`));
  return { share: new SharePage(page), close: () => context.close() };
}

type Toast = [SharePage, string | RegExp];

/** Watches for the toasts while `step` ends the transfer: a success toast lasts about 2 s, so looking afterwards can miss it. */
async function withToasts(toasts: Toast[], step: () => Promise<void>) {
  // 60 s: what waitUntilReceived allows the transfer.
  await Promise.all([...toasts.map(([share, text]) => share.expectToast(text, 60_000)), step()]);
}

/** Receiver accepts and the file saved through the (stubbed) picker matches. */
async function expectSavedMatches(receiver: SharePage, file: TestFile, ...toasts: Toast[]) {
  await receiver.waitForOffer(file.name);
  await withToasts(toasts, async () => {
    await receiver.acceptFile();
    await receiver.waitUntilReceived(file.name);
    const saved = await sha256OfSavedFile(receiver.page, file.name);
    expect(saved).toEqual({ sha256: file.sha256, bytes: file.bytes });
    await expect.poll(() => receiver.receiveProgress()).toBe(100); // progress updates are throttled
  });
}

async function sendAndExpectSaved(sender: SharePage, receiver: SharePage, file: TestFile, ...toasts: Toast[]) {
  await sender.chooseFile(file.path);
  await sender.startUpload();
  await expectSavedMatches(receiver, file, ...toasts);
}

test("/share and the landing page describe the app (B18)", async ({ page }) => {
  await page.goto("/share");
  await expect(page.getByText("Send files straight to another browser.")).toBeVisible();
  await page.goto("/");
  await expect(page.getByText("Peer-to-peer file sharing, straight from browser to browser.")).toBeVisible();
});

test("sends a 1 MB file intact", async ({ peers: { a, b } }) => {
  await sendAndExpectSaved(a, b, await randomFile(1), [a, SENT_TOAST], [b, "File received successfully"]);
  const [save] = await savedFiles(b.page);
  expect(save).toMatchObject({ name: "zippy-1MB.bin", closed: true, aborted: false, removed: false });
});

test("sender shows an error, not a hang, when the hash worker fails to load", async ({ peers: { a, b } }) => {
  await a.page.route("**/_next/static/chunks/**", (route) => route.abort());
  const file = await randomFile(1);
  await a.chooseFile(file.path);
  await a.startUpload();
  await b.waitForOffer(file.name);
  await b.acceptFile();
  await a.expectToast("Could not read the file");
});

async function sendAndExpectDownloaded(sender: SharePage, receiver: SharePage, file: TestFile) {
  await sender.chooseFile(file.path);
  await sender.startUpload();
  await receiver.waitForOffer(file.name);
  await withToasts([[sender, SENT_TOAST]], async () => {
    const [download] = await Promise.all([receiver.page.waitForEvent("download"), receiver.acceptFile()]);
    expect(download.suggestedFilename()).toBe(file.name);
    expect(await sha256OfStream(await download.createReadStream())).toBe(file.sha256);
    await receiver.waitUntilReceived(file.name);
    await expect.poll(() => receiver.receiveProgress()).toBe(100); // progress updates are throttled
  });
}

test("sends a 1 MB file intact through the service-worker download", { tag: "@firefox" }, async ({ swPeers: { a, b } }) => {
  await sendAndExpectDownloaded(a, b, await randomFile(1));
});

test("sends a 10 MB file intact through the service-worker download", { tag: "@firefox" }, async ({ swPeers: { a, b } }) => {
  await sendAndExpectDownloaded(a, b, await randomFile(10));
});

async function offerAndAccept(sender: SharePage, receiver: SharePage, file: TestFile) {
  await sender.chooseFile(file.path);
  await sender.startUpload();
  await receiver.waitForOffer(file.name);
  await receiver.acceptFile();
}

test("service-worker download registers its worker under /zippy-download/ only", { tag: "@firefox" }, async ({ swPeers: { a, b } }) => {
  await sendAndExpectDownloaded(a, b, await randomFile(1));
  const scopes = await b.page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).map((r) => new URL(r.scope).pathname));
  expect(scopes).toEqual(["/zippy-download/"]);
});

test("receiver write failure tells both sides and removes the file", async ({ failPeers: { a, b } }) => {
  const file = await randomFile(3); // the sink writes in 1 MiB batches: the second one fails
  await offerAndAccept(a, b, file);
  await b.expectToast("Could not save the file");
  await a.expectToast(`${await b.token()} stopped the transfer`);
  await expect(a.page.getByText("File sent")).toHaveCount(0);
  await expect.poll(() => savedFiles(b.page)).toEqual([expect.objectContaining({ aborted: true, removed: true, closed: false })]);
  expect(await filesOnDisk(b.page)).toEqual([]);
});

test("sender reports success only after the receiver has saved the file (F1)", async ({ slowClosePeers: { a, b } }) => {
  const file = await randomFile(1);
  await a.chooseFile(file.path);
  await a.startUpload();
  await b.waitForOffer(file.name);
  await withToasts([[a, SENT_TOAST]], async () => {
    await b.acceptFile();
    await expect.poll(() => b.receiveProgress()).toBe(100);
    expect(await b.isReceived(file.name)).toBe(false);
    await expect(a.page.getByText("File sent")).toHaveCount(0);
    await b.waitUntilReceived(file.name);
  });
});

async function startReceivingBig(sender: SharePage, receiver: SharePage) {
  const big = await randomFile(100);
  await sender.chooseFile(big.path);
  await sender.startUpload();
  await receiver.waitForOffer(big.name);
  await receiver.acceptFile();
  await receiver.expectReceiving();
  return big;
}

async function terminateMidReceive(a: SharePage, b: SharePage) {
  const big = await startReceivingBig(a, b);
  await a.terminate();
  await Promise.all([a.waitUntilDisconnected(), b.waitUntilDisconnected()]);
  await expect(b.page.getByText("Receiving...")).toHaveCount(0);
  expect(await b.receiveProgress()).toBeNull();
  return big;
}

test("sends an empty file intact", async ({ peers: { a, b } }) => {
  await sendAndExpectSaved(a, b, await randomFile(0), [a, SENT_TOAST]);
});

test("sender waits until the receiver accepts", async ({ peers: { a, b } }) => {
  const file = await randomFile(1);
  await a.chooseFile(file.path);
  await a.startUpload();
  await a.expectWaitingForAccept(await b.token());
  await b.waitForOffer(file.name);
  expect(await savedFiles(b.page)).toEqual([]);
  expect(await b.receiveProgress()).toBeNull();
  await expectSavedMatches(b, file);
  await expect(a.page.getByText(/Waiting for .* to accept/)).toHaveCount(0);
});

test("declining a file tells the sender and keeps nothing", async ({ peers: { a, b } }) => {
  const file = await randomFile(1);
  await a.chooseFile(file.path);
  await a.startUpload();
  await b.waitForOffer(file.name);
  await b.declineFile();
  await a.expectToast(`${await b.token()} declined the file`);
  await expect(b.page.getByRole("button", { name: "Accept file" })).toHaveCount(0);
  expect(await savedFiles(b.page)).toEqual([]);
  expect(await filesOnDisk(b.page)).toEqual([]);
  await expect(a.page.getByRole("button", { name: "Send file" })).toBeEnabled();
  await sendAndExpectSaved(a, b, file);
});

test("cancelling the save dialog declines the file", async ({ peers: { a, b } }) => {
  const file = await randomFile(1);
  await setPickerMode(b.page, "cancel");
  await a.chooseFile(file.path);
  await a.startUpload();
  await b.waitForOffer(file.name);
  await b.acceptFile();
  await a.expectToast(`${await b.token()} declined the file`);
  await expect(b.page.getByRole("button", { name: "Accept file" })).toHaveCount(0);
  expect(await savedFiles(b.page)).toEqual([]);
  await setPickerMode(b.page, "save");
  await sendAndExpectSaved(a, b, file);
});

test("chat works both ways", { tag: "@firefox" }, async ({ peers: { a, b } }) => {
  await a.sendMessage("hello from A");
  await b.waitForMessage("hello from A");
  await b.sendMessage("hello from B");
  await a.waitForMessage("hello from B");
});

test("chat works during a transfer", async ({ peers: { a, b } }) => {
  const file = await randomFile(10);
  await a.chooseFile(file.path);
  await a.startUpload();
  await b.waitForOffer(file.name);
  await b.acceptFile();
  await b.expectReceiving();
  await a.sendMessage("A during transfer");
  await b.sendMessage("B during transfer");
  await b.waitForMessage("A during transfer");
  await a.waitForMessage("B during transfer");
  await b.waitUntilReceived(file.name);
  expect(await sha256OfSavedFile(b.page, file.name)).toEqual({ sha256: file.sha256, bytes: file.bytes });
});

test("double click on Upload sends one intact file (B5)", async ({ peers: { a, b } }) => {
  const file = await randomFile(1);
  await a.chooseFile(file.path);
  await a.startUpload({ clickCount: 2 });
  await expectSavedMatches(b, file);
  expect(await savedFiles(b.page)).toHaveLength(1);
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

test("accept clicked twice still pairs and a file transfers (1.5)", async ({ unpairedPeers: { a, b } }) => {
  const [aToken, bToken] = await Promise.all([a.token(), b.token()]);
  await a.connectTo(bToken);
  await b.acceptIncomingTwice();
  await Promise.all([a.waitUntilConnected(bToken), b.waitUntilConnected(aToken)]);
  await sendAndExpectSaved(a, b, await randomFile(1));
});

test("after terminate, pairing with another peer works (1.5)", async ({ browser, baseURL, peers: { a, b } }) => {
  const pageErrors: string[] = [];
  const c = await newPeer(browser, baseURL!, "C", pageErrors, "save");
  try {
    await c.share.open();
    await a.terminate();
    await Promise.all([a.waitUntilDisconnected(), b.waitUntilDisconnected()]);
    await pair(a, c.share);
    await a.sendMessage("to C");
    await c.share.waitForMessage("to C");
    await b.page.waitForTimeout(1000); // stale signals for B would surface here
    await expect(b.page.getByText("Connected to")).toHaveCount(0);
    expect(pageErrors).toEqual([]);
  } finally {
    await c.close();
  }
});

test("trickle ICE: one incoming prompt, and a late Accept still connects (1.5)", async ({ unpairedPeers: { a, b } }) => {
  const [aToken, bToken] = await Promise.all([a.token(), b.token()]);
  await a.connectTo(bToken);
  const prompt = b.page.getByRole("button", { name: /Click here to connect to/ });
  await expect(prompt).toHaveCount(1);
  await b.page.waitForTimeout(3000); // caller candidates arrive while the prompt is still open
  await expect(prompt).toHaveCount(1);
  await b.acceptIncoming();
  await Promise.all([a.waitUntilConnected(bToken), b.waitUntilConnected(aToken)]);
  await a.sendMessage("late accept");
  await b.waitForMessage("late accept");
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
  const big = await terminateMidReceive(a, b);
  await expect.poll(() => savedFiles(b.page)).toEqual([expect.objectContaining({ name: big.name, closed: false, aborted: true, removed: true })]);
  expect(await filesOnDisk(b.page)).toEqual([]);
  await pair(a, b);
  await sendAndExpectSaved(a, b, await randomFile(1));
});

test("terminate while the sender is mid-send stops it, next transfer works (1.2)", async ({ peers: { a, b } }) => {
  await startReceivingBig(a, b);
  await b.terminate();
  await Promise.all([a.waitUntilDisconnected(), b.waitUntilDisconnected()]);
  await expect(a.page.getByText("File sent")).toHaveCount(0);
  await expect(a.page.getByText("Could not read the file")).toHaveCount(0);
  await pair(a, b);
  await sendAndExpectSaved(a, b, await randomFile(1));
});

test("terminate mid-receive through the service-worker download clears the receive state, next transfer works", { tag: "@firefox" }, async ({ swPeers: { a, b } }) => {
  await terminateMidReceive(a, b);
  await pair(a, b);
  await sendAndExpectDownloaded(a, b, await randomFile(1));
});

test("leaving the page disconnects the peer", async ({ peers: { a, b } }) => {
  await a.goHome();
  await b.waitUntilDisconnected();
});

test("leaving /share closes the socket and coming back registers a fresh, reachable token", async ({ unpairedPeers: { a, b } }) => {
  await a.goHome();
  const socketOpened = a.page.waitForEvent("websocket", (ws) => ws.url().includes("socket.io"));
  await a.startSharing();
  const ws = await socketOpened;
  const first = await a.token();
  await a.goHome();
  await expect.poll(() => ws.isClosed()).toBe(true);
  await a.startSharing();
  const second = await a.token();
  expect(second).not.toBe(first);
  await pair(b, a);
  await sendAndExpectSaved(a, b, await randomFile(1));
});

async function expectVerifiedBothSides(a: SharePage, b: SharePage) {
  await expect(a.page.getByText("Sent · verified ✓")).toBeVisible();
  await expect(b.page.getByText("Received · verified ✓")).toBeVisible();
}

test("an untouched transfer shows verified on both sides", async ({ peers: { a, b } }) => {
  await sendAndExpectSaved(a, b, await randomFile(1));
  await expectVerifiedBothSides(a, b);
});

test("an untouched service-worker download shows verified on both sides", { tag: "@firefox" }, async ({ swPeers: { a, b } }) => {
  await sendAndExpectDownloaded(a, b, await randomFile(1));
  await expectVerifiedBothSides(a, b);
});

test("an empty file is verified", async ({ peers: { a, b } }) => {
  await sendAndExpectSaved(a, b, await randomFile(0));
  await expectVerifiedBothSides(a, b);
});

/** Flips one byte in transit; both sides report damage and no side shows success or "verified". */
async function sendCorruptedAndExpectDamage(a: SharePage, b: SharePage, file: TestFile) {
  await corruptNextDataFrame(b.page);
  await offerAndAccept(a, b, file);
  await b.expectToast("The file arrived damaged and was deleted");
  await a.expectToast(`${await b.token()} received a damaged file`);
  await expect(a.page.getByText("File sent")).toHaveCount(0);
  await expect(b.page.getByText("File received successfully")).toHaveCount(0);
  await expect(a.page.getByText(/verified ✓/)).toHaveCount(0);
  await expect(b.page.getByText(/verified ✓/)).toHaveCount(0);
}

test("one corrupted byte is caught, nothing is kept, next transfer works", async ({ corruptPeers: { a, b } }) => {
  const file = await randomFile(1);
  await sendCorruptedAndExpectDamage(a, b, file);
  await expect.poll(() => savedFiles(b.page)).toEqual([expect.objectContaining({ aborted: true, removed: true, closed: false })]);
  expect(await filesOnDisk(b.page)).toEqual([]);
  await expect(a.page.getByRole("button", { name: "Send file" })).toBeEnabled();
  await sendAndExpectSaved(a, b, file, [a, SENT_TOAST]);
});

test("one corrupted byte is caught on the service-worker path", { tag: "@firefox" }, async ({ corruptSwPeers: { a, b } }) => {
  await sendCorruptedAndExpectDamage(a, b, await randomFile(1));
});

test("share dialog link points at the page origin with the token", async ({ unpairedPeers: { a } }) => {
  const token = await a.token();
  expect(await a.shareLink()).toBe(`${new URL(a.page.url()).origin}/share?code=${token}`);
});

test("connecting to an unknown code shows one error within 1 s and stops the spinner (2.4, 3.4)", async ({ unpairedPeers: { a } }) => {
  await a.token();
  await a.connectTo("ZIP-ZZZZ");
  await a.expectToast("No one is using this code", 1_000);
  await expect(a.page.getByRole("button", { name: "Connect", exact: true })).toHaveText("Connect", { timeout: 1_000 });
  expect(await a.page.getByText("No one is using this code").count()).toBe(1);
});

test("a callee who never accepts times out after 30 s (2.4)", async ({ unpairedPeers: { a, b } }) => {
  const [, bToken] = await Promise.all([a.token(), b.token()]);
  await a.page.clock.install();
  await a.connectTo(bToken);
  await expect(a.page.getByRole("button", { name: "Connect", exact: true })).not.toHaveText("Connect");
  await a.page.clock.fastForward(20_000);
  expect(await a.page.getByText(`${bToken} didn't answer`).count()).toBe(0);
  await a.page.clock.fastForward(15_000);
  await a.expectToast(`${bToken} didn't answer`, 5_000);
  await expect(a.page.getByRole("button", { name: "Connect", exact: true })).toHaveText("Connect");
});

test("each server error code shows one toast, even when repeated (2.4)", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  const toPage: { send: (m: string) => void }[] = [];
  await page.routeWebSocket(/socket\.io/, (ws) => {
    ws.connectToServer();
    toPage.push(ws);
  });
  const share = new SharePage(page);
  await share.open();
  await share.token();
  await expect.poll(() => toPage.length, { timeout: 15_000 }).toBeGreaterThan(0);
  const texts = {
    INVALID_PAYLOAD: "Something went wrong. Please try again.",
    TOKEN_TAKEN: "This token is in use in another tab. Reload the page.",
    PEER_NOT_FOUND: "No one is using this code",
  };
  for (const [code, text] of Object.entries(texts)) {
    for (let i = 0; i < 3; i++) toPage[0].send(`42["error",{"code":"${code}","message":"m","event":"details"}]`);
    await share.expectToast(text, 5_000);
    expect(await page.getByText(text).count()).toBe(1);
  }
  await context.close();
});
