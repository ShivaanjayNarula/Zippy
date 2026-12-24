/** Resume after a dropped connection (ROADMAP 3.2 part B). */
import { expect, test, type Browser } from "@playwright/test";
import { randomFile, sha256OfStream, smallFiles, type TestFile } from "../tests/support/files";
import { cutIce } from "../tests/support/deadIce";
import { dropConnection, installConnectionDrop, lateCandidate, sentControl } from "../tests/support/dropConnection";
import { holdSendQueue, installSlowChannel } from "../tests/support/slowChannel";
import { pair, SharePage } from "../tests/support/sharePage";
import { clearSavedFiles, dirFiles, filesOnDisk, savedFiles, sha256OfSavedFile, stubDirectoryPicker, stubSavePicker, type PickerMode } from "../tests/support/savePicker";

async function page(browser: Browser, baseURL: string, picker: PickerMode, dir = false) {
  const context = await browser.newContext({ baseURL, acceptDownloads: true });
  await stubSavePicker(context, picker);
  if (dir) await stubDirectoryPicker(context);
  await installConnectionDrop(context);
  await installSlowChannel(context);
  const share = new SharePage(await context.newPage());
  await share.open();
  return { share, close: () => context.close() };
}

/** a calls b (so a is the caller and gets the Reconnect button); b receives with `picker`. */
async function peers(browser: Browser, baseURL: string, picker: PickerMode = "save", dir = false) {
  const [a, b] = await Promise.all([page(browser, baseURL, "save"), page(browser, baseURL, picker, dir)]);
  await pair(a.share, b.share);
  return { a: a.share, b: b.share, close: () => Promise.all([a.close(), b.close()]) };
}

const percent = async (p: SharePage["page"]) => Number((await p.getByRole("progressbar", { name: "Download progress" }).last().getAttribute("aria-valuenow")) ?? 0);

async function acceptedAndMidFile(a: SharePage, b: SharePage, file: TestFile) {
  await a.chooseFile(file.path);
  await a.startUpload();
  await b.waitForOffer(file.name);
  await b.acceptFile();
  await expect.poll(() => percent(b.page), { timeout: 20_000, intervals: [50] }).toBeGreaterThanOrEqual(3);
  expect(await percent(b.page)).toBeLessThan(95);
}

/** a sends a 30 MB file and two small ones as a batch; returns once b is part-way into the first. */
async function batchMidFile(a: SharePage, b: SharePage) {
  const big = await randomFile(30);
  const small = await smallFiles(2);
  await a.chooseFiles([big.path, ...small.map((f) => f.path)]);
  await a.startBatchUpload();
  await b.waitForBatchOffer(3);
  await b.acceptAllFiles();
  await b.waitForBatchReceiving();
  await expect.poll(() => percent(b.page), { timeout: 20_000, intervals: [50] }).toBeGreaterThanOrEqual(3);
  expect(await percent(b.page)).toBeLessThan(95);
  return { big, small };
}

/** The receiver cuts the connection; both sides must show the lost state with the partner kept. */
async function dropAndExpectLost(a: SharePage, b: SharePage) {
  const [aToken, bToken] = await Promise.all([a.token(), b.token()]);
  await dropConnection(b.page);
  await expect(a.page.getByText(`Connection lost. Reconnect to ${bToken} to resume.`)).toBeVisible({ timeout: 30_000 });
  await expect(b.page.getByText(`Connection lost. Waiting for ${aToken} to reconnect.`)).toBeVisible({ timeout: 30_000 });
  return { aToken, bToken };
}

async function reconnect(a: SharePage, b: SharePage, aToken: string, bToken: string) {
  await a.page.getByRole("button", { name: "Reconnect" }).click();
  await b.acceptIncoming();
  await Promise.all([a.waitUntilConnected(bToken), b.waitUntilConnected(aToken)]);
}

/** Paired peers, one 30 MB file sent and cut mid-way by the receiver. */
async function droppedMidFile(browser: Browser, baseURL: string, picker: PickerMode = "save") {
  const peer = await peers(browser, baseURL, picker);
  const file = await randomFile(30);
  const download = picker === "none" ? peer.b.page.waitForEvent("download") : null;
  await acceptedAndMidFile(peer.a, peer.b, file);
  return { ...peer, file, download, ...(await dropAndExpectLost(peer.a, peer.b)) };
}

async function expectResumedOffset(b: SharePage) {
  await expect.poll(async () => (await sentControl(b.page, "file-accept")).length, { timeout: 30_000 }).toBe(2);
  const accepts = await sentControl(b.page, "file-accept");
  expect(accepts[0].offset).toBe(0);
  expect(accepts[1].offset).toBeGreaterThan(0);
}

/** A message sent after connecting arrives after any file offer, so no offer by then means none was made. */
async function expectConnectedWithoutOffer(sender: SharePage, receiver: SharePage, senderToken: string, receiverToken: string) {
  await Promise.all([sender.waitUntilConnected(receiverToken), receiver.waitUntilConnected(senderToken)]);
  await sender.sendMessage("still-here");
  await receiver.waitForMessage("still-here");
  await expect(receiver.page.getByRole("button", { name: "Accept file" })).toHaveCount(0);
  await expect(sender.page.getByRole("button", { name: "Cancel transfer" })).toHaveCount(0);
}

test("drop mid-file, Reconnect and Accept: resumes from a non-zero offset and the file verifies (save picker)", async ({ browser, baseURL }) => {
  const { a, b, file, aToken, bToken, close } = await droppedMidFile(browser, baseURL!);
  await reconnect(a, b, aToken, bToken);
  await b.waitUntilReceived(file.name);
  await expectResumedOffset(b);
  expect(await sha256OfSavedFile(b.page, file.name)).toEqual({ sha256: file.sha256, bytes: file.bytes });
  await clearSavedFiles(b.page);
  await close();
});

test("drop mid-file on the service-worker path: the same download resumes and verifies", { tag: ["@firefox"] }, async ({ browser, baseURL }) => {
  const { a, b, file, download, aToken, bToken, close } = await droppedMidFile(browser, baseURL!, "none");
  await reconnect(a, b, aToken, bToken);
  await b.waitUntilReceived(file.name);
  await expectResumedOffset(b);
  expect(await sha256OfStream(await (await download!).createReadStream())).toBe(file.sha256);
  await close();
});

test("drop mid-file in a batch to a folder: resumes, the rest of the batch continues, all verified", async ({ browser, baseURL }) => {
  const { a, b, close } = await peers(browser, baseURL!, "save", true);
  const { big, small } = await batchMidFile(a, b);
  const { aToken, bToken } = await dropAndExpectLost(a, b);
  await reconnect(a, b, aToken, bToken);
  await b.waitForBatchSummary("3 received, verified ✓");
  expect((await dirFiles(b.page)).sort()).toEqual([big.name, ...small.map((f) => f.name)].sort());
  expect(await sha256OfSavedFile(b.page, big.name, "batch-0")).toEqual({ sha256: big.sha256, bytes: big.bytes });
  expect(new Set(await a.batchStatuses())).toEqual(new Set(["sent · verified ✓"]));
  const accepts = await sentControl(b.page, "file-accept");
  expect(accepts.some((m) => (m.offset ?? 0) > 0)).toBe(true);
  await clearSavedFiles(b.page);
  await close();
});

test("the receiver types another code, then accepts the Reconnect: the file resumes (B23)", async ({ browser, baseURL }) => {
  const { a, b, file, aToken, bToken, close } = await droppedMidFile(browser, baseURL!);
  await a.page.getByRole("button", { name: "Reconnect" }).click();
  await expect(b.page.getByRole("button", { name: /Click here to connect to/ })).toBeVisible({ timeout: 30_000 });
  await b.page.getByLabel("Peer's code").fill("ZIP-0000");
  await b.acceptIncoming();
  await Promise.all([a.waitUntilConnected(bToken), b.waitUntilConnected(aToken)]);
  await b.waitUntilReceived(file.name);
  expect(await sha256OfSavedFile(b.page, file.name)).toEqual({ sha256: file.sha256, bytes: file.bytes });
  await expectResumedOffset(b);
  await close();
});

test("the sender accepts someone else while reconnecting: the suspended file is not offered to them (B23)", async ({ browser, baseURL }) => {
  const [{ a, b, aToken, close }, c] = await Promise.all([droppedMidFile(browser, baseURL!), page(browser, baseURL!, "save")]);
  const cToken = await c.share.token();
  await c.share.connectTo(aToken);
  await expect(a.page.getByRole("button", { name: /Click here to connect to/ })).toBeVisible({ timeout: 30_000 });
  // The request filled the box with C's code, so the first click only puts the lost partner back.
  const reconnectButton = a.page.getByRole("button", { name: "Reconnect" });
  await reconnectButton.click();
  await reconnectButton.click();
  await expect(b.page.getByRole("button", { name: /Click here to connect to/ })).toBeVisible({ timeout: 30_000 });
  await a.acceptIncoming();
  await expectConnectedWithoutOffer(a, c.share, aToken, cToken);
  await Promise.all([close(), c.close()]);
});

test("a declined Reconnect, then a call to someone else: the suspended file is not offered to them (B23)", async ({ browser, baseURL }) => {
  const [{ a, b, close }, c] = await Promise.all([droppedMidFile(browser, baseURL!), page(browser, baseURL!, "save")]);
  const [aToken, cToken] = await Promise.all([a.token(), c.share.token()]);
  await a.page.getByRole("button", { name: "Reconnect" }).click();
  await b.page.getByRole("button", { name: "Decline connection" }).click();
  await a.expectToast(/ declined$/);
  await a.connectTo(cToken);
  await c.share.acceptIncoming();
  await expectConnectedWithoutOffer(a, c.share, aToken, cToken);
  await Promise.all([close(), c.close()]);
});

test("the sender cancels while disconnected with another code typed: the receiver still drops the file (B23)", async ({ browser, baseURL }) => {
  const { a, b, aToken, bToken, close } = await droppedMidFile(browser, baseURL!);
  await a.page.getByLabel("Peer's code").fill("ZIP-0000");
  await a.page.getByRole("button", { name: "Cancel transfer" }).click();
  await a.connectTo(bToken);
  await b.acceptIncoming();
  await Promise.all([a.waitUntilConnected(bToken), b.waitUntilConnected(aToken)]);
  await expect.poll(() => savedFiles(b.page)).toEqual([expect.objectContaining({ aborted: true, removed: true, closed: false })]);
  await close();
});

test("paused, dropped, another code typed: 'Paused by' still names the partner (B23)", async ({ browser, baseURL }) => {
  const { a, b, close } = await peers(browser, baseURL!);
  await acceptedAndMidFile(a, b, await randomFile(30));
  await b.page.getByRole("button", { name: "Pause transfer" }).click();
  await expect(a.page.getByText(`Paused by ${await b.token()}`)).toBeVisible();
  const { bToken } = await dropAndExpectLost(a, b);
  await a.page.getByLabel("Peer's code").fill("ZIP-0000");
  await expect(a.page.getByText(`Paused by ${bToken}`)).toBeVisible();
  await close();
});

test("an old request declined while disconnected puts the partner back, and the resumed controls name them (B23)", async ({ browser, baseURL }) => {
  const [{ a, b, close }, c] = await Promise.all([peers(browser, baseURL!), page(browser, baseURL!, "save")]);
  const file = await randomFile(30);
  await acceptedAndMidFile(a, b, file);
  await b.page.getByRole("button", { name: "Pause transfer" }).click();
  const { aToken, bToken } = await dropAndExpectLost(a, b);
  await c.share.connectTo(aToken);
  await expect(a.page.getByRole("button", { name: /Click here to connect to/ })).toBeVisible({ timeout: 30_000 });
  await a.page.getByRole("button", { name: "Decline connection" }).click();
  await expect(a.page.getByLabel("Peer's code")).toHaveValue(bToken);
  await reconnect(a, b, aToken, bToken);
  await expect(a.page.getByText(`Paused by ${bToken}`)).toBeVisible();
  await Promise.all([close(), c.close()]);
});

// When Cancel is clicked: with no call in progress, or around a call back to the partner (B24).
const cancelMoments = [
  { when: "while disconnected" },
  { when: "after a declined call back", callBack: "declined first" },
  { when: "while a call back rings, then declined", callBack: "declined after" },
  { when: "while a call back rings, then accepted", callBack: "accepted" },
];

for (const side of ["sender", "receiver"] as const) {
  for (const { when, callBack } of cancelMoments) {
    test(`${side} cancels ${when}: the other side drops the file after the next connect`, async ({ browser, baseURL }) => {
      const { a, b, aToken, bToken, close } = await droppedMidFile(browser, baseURL!);
      const [canceller, other] = side === "sender" ? [a, b] : [b, a];
      const decline = async () => {
        await other.page.getByRole("button", { name: "Decline connection" }).click();
        await canceller.expectToast(/ declined$/);
      };
      if (callBack) {
        await canceller.connectTo(side === "sender" ? bToken : aToken);
        await expect(other.page.getByRole("button", { name: "Decline connection" })).toBeVisible({ timeout: 30_000 });
      }
      if (callBack === "declined first") await decline();
      await canceller.page.getByRole("button", { name: "Cancel transfer" }).click();
      await canceller.expectToast("You cancelled the transfer");
      await expect(canceller.page.getByText(/Connection lost/)).toHaveCount(0);
      await expect(canceller.page.getByRole("button", { name: "Cancel transfer" })).toHaveCount(0);
      if (callBack === "declined after") await decline();
      if (callBack === "accepted") {
        await other.acceptIncoming();
      } else {
        if (side === "sender") await a.connectTo(bToken);
        else await a.page.getByRole("button", { name: "Reconnect" }).click();
        await b.acceptIncoming();
      }
      await expectConnectedWithoutOffer(a, b, aToken, bToken);
      await expect.poll(() => savedFiles(b.page)).toEqual([expect.objectContaining({ aborted: true, removed: true, closed: false })]);
      expect(await filesOnDisk(b.page)).toEqual([]);
      await expect(other.page.getByRole("button", { name: "Cancel transfer" })).toHaveCount(0);
      await expect(a.page.getByRole("button", { name: "Send file" })).toBeEnabled();
      await a.terminate();
      await Promise.all([a.waitUntilDisconnected(), b.waitUntilDisconnected()]);
      for (const side of [a, b]) {
        await expect(side.page.getByText(/Connection lost/)).toHaveCount(0);
        await expect(side.page.getByRole("button", { name: "Reconnect" })).toHaveCount(0);
      }
      await close();
    });
  }
}

test("the receiver cancels a batch while disconnected: it is not offered again, and a new file still arrives (B24)", async ({ browser, baseURL }) => {
  const { a, b, close } = await peers(browser, baseURL!, "save", true);
  await batchMidFile(a, b);
  const { aToken, bToken } = await dropAndExpectLost(a, b);
  await b.page.getByRole("button", { name: "Cancel transfer" }).click();
  await reconnect(a, b, aToken, bToken);
  await expectConnectedWithoutOffer(a, b, aToken, bToken);
  await expect(b.page.getByRole("button", { name: "Accept all files" })).toHaveCount(0);
  const next = await randomFile(1);
  await a.chooseFile(next.path);
  await a.startUpload();
  await b.waitForOffer(next.name);
  await b.acceptFile();
  await b.waitUntilReceived(next.name);
  expect(await sha256OfSavedFile(b.page, next.name)).toEqual({ sha256: next.sha256, bytes: next.bytes });
  await clearSavedFiles(b.page);
  await close();
});

test("the re-offer beats the receiver's connect after it cancelled a batch: the sender's queue still stops (B24)", async ({ browser, baseURL }) => {
  const { a, b, close } = await peers(browser, baseURL!, "save", true);
  const [first, last] = await smallFiles(2);
  await a.chooseFiles([first.path, (await randomFile(30)).path, last.path]);
  await a.startBatchUpload();
  await b.waitForBatchOffer(3);
  await b.acceptAllFiles();
  await expect(b.page.getByText(/^Receiving 2 of 3:/)).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => percent(b.page), { timeout: 20_000, intervals: [50] }).toBeGreaterThanOrEqual(3);
  const { aToken, bToken } = await dropAndExpectLost(a, b);
  await b.page.getByRole("button", { name: "Cancel transfer" }).click();
  // simple-peer emits "connect" only after getStats answers, so this lets the sender's offer arrive first.
  await b.page.evaluate(() => {
    const getStats = RTCPeerConnection.prototype.getStats;
    RTCPeerConnection.prototype.getStats = async function (this: RTCPeerConnection, ...args) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      return getStats.apply(this, args);
    } as typeof getStats;
  });
  await reconnect(a, b, aToken, bToken);
  await a.expectToast(`${bToken} cancelled the transfer`);
  await expect(a.page.getByText(/declined the file/)).toHaveCount(0);
  await expectConnectedWithoutOffer(a, b, aToken, bToken);
  await expect(b.page.getByRole("button", { name: "Accept all files" })).toHaveCount(0);
  expect(await a.batchStatuses()).toEqual(["sent · verified ✓", "failed", "failed"]);
  // An offer after our "connect" gets a second `cancel`, so a single one shows the offer really came first.
  expect(await sentControl(a.page, "file-offer")).toHaveLength(3);
  expect(await sentControl(b.page, "cancel")).toHaveLength(1);
  expect(await sentControl(b.page, "file-reject")).toHaveLength(0);
  await clearSavedFiles(b.page);
  await close();
});

test("the canceller suspends a transfer with someone else before the reconnect: the sender still hears of the cancel (B24)", async ({ browser, baseURL }) => {
  const [{ a, b, aToken, bToken, close }, c] = await Promise.all([droppedMidFile(browser, baseURL!), page(browser, baseURL!, "save")]);
  const cToken = await c.share.token();
  await b.page.getByRole("button", { name: "Cancel transfer" }).click();
  await b.connectTo(cToken);
  await c.share.acceptIncoming();
  await Promise.all([b.waitUntilConnected(cToken), c.share.waitUntilConnected(bToken)]);
  await acceptedAndMidFile(c.share, b, await randomFile(30));
  await dropConnection(b.page);
  await expect(b.page.getByText(`Connection lost. Reconnect to ${cToken} to resume.`)).toBeVisible({ timeout: 30_000 });
  // Answering A drops the transfer with C; the cancel owed to A must survive that.
  await reconnect(a, b, aToken, bToken);
  await expectConnectedWithoutOffer(a, b, aToken, bToken);
  await expect(a.page.getByRole("button", { name: "Send file" })).toBeEnabled();
  await Promise.all([close(), c.close()]);
});

test("the caller connects to someone else: the suspended transfer is dropped", async ({ browser, baseURL }) => {
  const { a, close } = await droppedMidFile(browser, baseURL!);
  const c = await page(browser, baseURL!, "save");
  const cToken = await c.share.token();
  await a.connectTo(cToken);
  await c.share.acceptIncoming();
  await a.waitUntilConnected(cToken);
  await expect(a.page.getByRole("button", { name: "Reconnect" })).toHaveCount(0);
  await expect(a.page.getByRole("list", { name: "Files to send" })).toHaveCount(0);
  await expect(a.page.getByText(/Connection lost/)).toHaveCount(0);
  await Promise.all([close(), c.close()]);
});

test("the receiver is called by someone else: its partial file is removed", async ({ browser, baseURL }) => {
  const { b, bToken, close } = await droppedMidFile(browser, baseURL!);
  const c = await page(browser, baseURL!, "save");
  await c.share.connectTo(bToken);
  await b.acceptIncoming();
  await b.waitUntilConnected(await c.share.token());
  await expect.poll(() => savedFiles(b.page)).toEqual([expect.objectContaining({ aborted: true, removed: true })]);
  expect(await filesOnDisk(b.page)).toEqual([]);
  await expect(b.page.getByText(/Connection lost/)).toHaveCount(0);
  await Promise.all([close(), c.close()]);
});

test("the sender leaves by in-app navigation mid-transfer: the partner is told, not left suspended", async ({ browser, baseURL }) => {
  const { a, b, close } = await peers(browser, baseURL!);
  const aToken = await a.token();
  await acceptedAndMidFile(a, b, await randomFile(30));
  await a.goHome();
  await b.expectToast(`${aToken} disconnected`);
  await b.waitUntilDisconnected();
  await expect(b.page.getByText(/Connection lost/)).toHaveCount(0);
  await expect(b.page.getByRole("button", { name: "Reconnect" })).toHaveCount(0);
  await close();
});

test("the drop hits right after the receiver verified a file, before the sender saw it: the batch completes, each file once", async ({ browser, baseURL }) => {
  const { a, b, close } = await peers(browser, baseURL!, "save", true);
  await b.page.evaluate(() => {
    const send = RTCDataChannel.prototype.send;
    let swallowed = false;
    RTCDataChannel.prototype.send = function (this: RTCDataChannel, data: string | Blob | ArrayBuffer | ArrayBufferView) {
      const view = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : null;
      if (!swallowed && view?.[0] === 0x01 && new TextDecoder().decode(view.subarray(1)).includes('"file-verified"')) {
        swallowed = true;
        const w = window as unknown as { __zippyPcs: RTCPeerConnection[] };
        setTimeout(() => w.__zippyPcs.forEach((pc) => pc.close()), 0);
        return;
      }
      return send.call(this, data as never);
    };
  });
  const files = await smallFiles(3);
  await a.chooseFiles(files.map((f) => f.path));
  await a.startBatchUpload();
  await b.waitForBatchOffer(3);
  await b.acceptAllFiles();
  const [aToken, bToken] = await Promise.all([a.token(), b.token()]);
  await expect(a.page.getByText(`Connection lost. Reconnect to ${bToken} to resume.`)).toBeVisible({ timeout: 30_000 });
  await reconnect(a, b, aToken, bToken);
  await b.waitForBatchSummary("3 received, verified ✓");
  expect((await dirFiles(b.page)).sort()).toEqual(files.map((f) => f.name).sort());
  expect(new Set(await a.batchStatuses())).toEqual(new Set(["sent · verified ✓"]));
  await clearSavedFiles(b.page);
  await close();
});

async function expectNotSuspended(partner: SharePage, leaverToken: string) {
  await partner.expectToast(`${leaverToken} disconnected`);
  await partner.waitUntilDisconnected();
  await expect(partner.page.getByText(/Connection lost|Reconnect/)).toHaveCount(0);
}

/** B20: the goodbye has to leave a slow connection before it closes. */
for (const [how, leave] of [
  ["Terminate", (s: SharePage) => s.terminate()],
  ["in-app navigation", (s: SharePage) => s.goHome()],
] as const) {
  test(`slow connection, the sender leaves by ${how}: the partner sees a disconnect, not a lost connection`, async ({ browser, baseURL }) => {
    const { a, b, close } = await peers(browser, baseURL!);
    const aToken = await a.token();
    await acceptedAndMidFile(a, b, await randomFile(30));
    await holdSendQueue(a.page);
    await leave(a);
    await expectNotSuspended(b, aToken);
    await close();
  });
}

test("slow connection, Terminate: the leaver resets at once and can call the same partner while the old peer drains", async ({ browser, baseURL }) => {
  const { a, b, close } = await peers(browser, baseURL!);
  const [aToken, bToken] = await Promise.all([a.token(), b.token()]);
  await holdSendQueue(a.page);
  await a.terminate();
  await expect(a.page.getByRole("status", { name: "Connection Status" })).toHaveText("No connection", { timeout: 1000 });
  await a.connectTo(bToken);
  await b.expectToast(`${aToken} disconnected`);
  await b.acceptIncoming();
  await Promise.all([a.waitUntilConnected(bToken), b.waitUntilConnected(aToken)]);
  await expect(b.page.getByText(/Connection lost|is busy/)).toHaveCount(0);
  await close();
});

test("slow connection, Terminate then call someone else: the old peer's late close leaves the new connection alone", async ({ browser, baseURL }) => {
  const { a, b, close } = await peers(browser, baseURL!);
  const c = await page(browser, baseURL!, "save");
  const [aToken, bToken, cToken] = await Promise.all([a.token(), b.token(), c.share.token()]);
  await holdSendQueue(a.page);
  await a.terminate();
  await a.expectToast(`${bToken} disconnected`);
  await a.connectTo(cToken);
  await c.share.acceptIncoming();
  await a.waitUntilConnected(cToken);
  await b.expectToast(`${aToken} disconnected`);
  await a.waitUntilConnected(cToken);
  await expect(a.page.getByText(`${cToken} disconnected`)).toHaveCount(0);
  await expect(a.page.getByRole("button", { name: "Terminate" })).toBeVisible();
  await Promise.all([close(), c.close()]);
});

test("a Reconnect that fails to connect leaves Reconnect usable", async ({ browser, baseURL }) => {
  const { a, b, bToken, close } = await droppedMidFile(browser, baseURL!);
  await Promise.all([a.page.evaluate(cutIce), b.page.evaluate(cutIce)]);
  const retry = a.page.getByRole("button", { name: "Reconnect" });
  await retry.click();
  await b.acceptIncoming();
  const terminate = a.page.getByRole("button", { name: "Terminate" });
  await expect(terminate).toBeVisible({ timeout: 30_000 });
  await expect(terminate).toHaveCount(0, { timeout: 40_000 });
  await expect(a.page.getByText(`Connection lost. Reconnect to ${bToken} to resume.`)).toBeVisible();
  await expect(retry).toBeEnabled();
  await expect(a.page.getByRole("button", { name: "Connect", exact: true })).toHaveText("Connect");
  await retry.click();
  await expect(b.page.getByRole("button", { name: /Click here to connect to/ })).toBeVisible({ timeout: 30_000 });
  await close();
});

test("slow connection, the receiver cancels: the sender's transfer controls clear at once", async ({ browser, baseURL }) => {
  const { a, b, close } = await peers(browser, baseURL!);
  await acceptedAndMidFile(a, b, await randomFile(30));
  await holdSendQueue(a.page, 15_000);
  await a.page.waitForTimeout(500); // let the send loop run into the full queue
  await b.page.getByRole("button", { name: "Cancel transfer" }).click();
  await a.expectToast(`${await b.token()} cancelled the transfer`);
  await expect(a.page.getByRole("button", { name: "Cancel transfer" })).toHaveCount(0);
  await expect(a.page.getByRole("button", { name: "Send file" })).toBeEnabled();
  await close();
});

test("slow connection, Terminate mid-batch: the partner sees a disconnect and its partial file is removed", async ({ browser, baseURL }) => {
  const { a, b, close } = await peers(browser, baseURL!, "save", true);
  const aToken = await a.token();
  await batchMidFile(a, b);
  await holdSendQueue(a.page);
  await a.terminate();
  await expectNotSuspended(b, aToken);
  await expect.poll(() => dirFiles(b.page)).toEqual([]);
  await expect(a.page.getByRole("list", { name: "Files to send" })).toHaveCount(0);
  await close();
});

test("slow connection, the receiver leaves mid-file by Terminate: the sender sees a disconnect", async ({ browser, baseURL }) => {
  const { a, b, close } = await peers(browser, baseURL!);
  const bToken = await b.token();
  await acceptedAndMidFile(a, b, await randomFile(30));
  await holdSendQueue(b.page);
  await b.terminate();
  await expectNotSuspended(a, bToken);
  await expect(a.page.getByRole("button", { name: "Cancel transfer" })).toHaveCount(0);
  await close();
});

test("slow connection, a late ICE candidate on the peer being left does not lock the card", async ({ browser, baseURL }) => {
  const { a, b, close } = await peers(browser, baseURL!);
  await acceptedAndMidFile(a, b, await randomFile(30));
  await holdSendQueue(b.page);
  await b.terminate();
  await b.waitUntilDisconnected();
  await lateCandidate(b.page);
  await b.page.waitForTimeout(500); // toBeEnabled would pass before the card re-renders
  await expect(b.page.getByRole("button", { name: "Connect", exact: true })).toBeEnabled({ timeout: 2000 });
  await close();
});

test("Terminate mid-file: the leaver's data channel has closed before its connection does", { tag: ["@firefox"] }, async ({ browser, baseURL }) => {
  const { a, b, close } = await peers(browser, baseURL!);
  await acceptedAndMidFile(a, b, await randomFile(30));
  await a.page.evaluate(() => {
    const w = window as unknown as { __stateAtClose?: string };
    const used: RTCDataChannel[] = [];
    const send = RTCDataChannel.prototype.send;
    RTCDataChannel.prototype.send = function (this: RTCDataChannel, data: string | Blob | ArrayBuffer | ArrayBufferView) {
      used.push(this);
      return send.call(this, data as never);
    };
    const closePc = RTCPeerConnection.prototype.close;
    RTCPeerConnection.prototype.close = function (this: RTCPeerConnection) {
      w.__stateAtClose ??= used.at(-1)?.readyState;
      closePc.call(this);
    };
  });
  await a.terminate();
  // Closing the connection first would cut off whatever the channel still has to deliver (B20).
  await expect.poll(() => a.page.evaluate(() => (window as unknown as { __stateAtClose?: string }).__stateAtClose)).toBe("closed");
  await close();
});

test("slow connection, the receiver cancels and the sender sends again at once: the file verifies", async ({ browser, baseURL }) => {
  const { a, b, close } = await peers(browser, baseURL!);
  const file = await randomFile(30);
  await acceptedAndMidFile(a, b, file);
  await holdSendQueue(a.page);
  await a.page.waitForTimeout(500); // let the send loop run into the full queue
  await b.page.getByRole("button", { name: "Cancel transfer" }).click();
  await a.startUpload();
  await b.waitForOffer(file.name);
  await b.acceptFile();
  await b.waitUntilReceived(file.name);
  await a.expectToast("File sent");
  expect(await sha256OfSavedFile(b.page, file.name)).toEqual({ sha256: file.sha256, bytes: file.bytes });
  await clearSavedFiles(b.page);
  await close();
});
