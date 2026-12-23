/** Multiple files: queue, drag and drop, one-click batch accept (ROADMAP 3.1 part A). */
import { createHash } from "node:crypto";
import { expect, test, type Browser, type Download } from "@playwright/test";
import { nestedFolder, randomFile, sha256OfStream, smallFiles } from "../tests/support/files";
import { pair, SharePage } from "../tests/support/sharePage";
import {
  clearSavedFiles,
  dirFiles,
  directoryPickCount,
  dirTree,
  sha256OfSavedFile,
  stubDirectoryPicker,
  stubSavePicker,
  type DirPickerMode,
} from "../tests/support/savePicker";

async function peer(browser: Browser, baseURL: string, dir: DirPickerMode | "none" = "save") {
  const context = await browser.newContext({ baseURL, acceptDownloads: true });
  await stubSavePicker(context, "none");
  const api = dir === "none" ? undefined : await stubDirectoryPicker(context, dir);
  if (dir === "none") await context.addInitScript(() => Object.defineProperty(window, "showDirectoryPicker", { value: undefined, configurable: true }));
  const share = new SharePage(await context.newPage());
  await share.open();
  return { share, api, close: () => context.close() };
}

async function pairedPeers(browser: Browser, baseURL: string, dir: DirPickerMode | "none" = "save") {
  const [a, b] = await Promise.all([peer(browser, baseURL, "save"), peer(browser, baseURL, dir)]);
  await pair(a.share, b.share);
  return { a, b };
}

/** Sender picks the files and starts; the receiver sees the batch card. */
async function offerBatch(a: SharePage, b: SharePage, files: { path: string }[]) {
  await a.chooseFiles(files.map((f) => f.path));
  await a.startBatchUpload();
  await b.waitForBatchOffer(files.length);
}

/** Paired peers, a 100 MB + 2 small batch accepted and the first file still arriving. */
async function midBatch(browser: Browser, baseURL: string) {
  const { a, b } = await pairedPeers(browser, baseURL);
  await offerBatch(a.share, b.share, [await randomFile(100), ...(await smallFiles(2))]);
  await b.share.acceptAllFiles();
  await b.share.waitForBatchReceiving();
  return { a, b };
}

/** Sender picks the folder; the receiver accepts the batch once and waits for the verified summary. */
async function sendFolder(a: SharePage, b: SharePage, folder: { path: string; files: unknown[] }) {
  await a.chooseFolder(folder.path);
  await a.startBatchUpload();
  await b.waitForBatchOffer(folder.files.length);
  await b.acceptAllFiles();
  await b.waitForBatchSummary(`${folder.files.length} received, verified ✓`);
}

/** One Accept all; the sender's toast lasts about 2 s, so it is watched while the batch arrives. */
async function acceptAllAndExpectSent(a: SharePage, b: SharePage, count: number) {
  await Promise.all([
    a.expectToast(`Sent ${count} files successfully`, 120_000), // what waitForBatchSummary allows
    b.acceptAllFiles().then(() => b.waitForBatchSummary(`${count} received, verified ✓`)),
  ]);
}

/** Every status on the sender is verified; then clear the receiver's saved files and close both. */
async function finishSavedBatch(a: Awaited<ReturnType<typeof peer>>, b: Awaited<ReturnType<typeof peer>>) {
  expect(new Set(await a.share.batchStatuses())).toEqual(new Set(["sent · verified ✓"]));
  await clearSavedFiles(b.share.page);
  await Promise.all([a.close(), b.close()]);
}

/** One service-worker download per file, each with the right bytes. */
async function expectDownloads(downloads: Download[], files: { name: string; sha256: string }[]) {
  for (const f of files) {
    const d = downloads.find((x) => x.suggestedFilename() === f.name);
    expect(d, f.name).toBeDefined();
    expect(await sha256OfStream(await d!.createReadStream())).toBe(f.sha256);
  }
}

/** Closes the page with beforeunload handlers running; resolves to the dialog type, or null if none appeared. */
async function closeAndWatch(share: SharePage): Promise<string | null> {
  let type: string | null = null;
  share.page.once("dialog", (d) => {
    type = d.type();
    void d.accept();
  });
  const closed = share.page.waitForEvent("close", { timeout: 10_000 });
  await share.page.close({ runBeforeUnload: true });
  await closed;
  return type;
}

test("50 small files and one 20 MB file: one Accept all, every file verified on disk", async ({ browser, baseURL }) => {
  test.setTimeout(180_000);
  const { a, b } = await pairedPeers(browser, baseURL!);
  const files = [...(await smallFiles(50)), await randomFile(20)];
  await offerBatch(a.share, b.share, files);
  await acceptAllAndExpectSent(a.share, b.share, 51);
  expect(await directoryPickCount(b.share.page)).toBe(1);
  await expect(b.share.page.getByRole("button", { name: "Accept file" })).toHaveCount(0);
  expect((await dirFiles(b.share.page)).sort()).toEqual(files.map((f) => f.name).sort());
  for (const f of files) expect(await sha256OfSavedFile(b.share.page, f.name, "batch-0")).toEqual({ sha256: f.sha256, bytes: f.bytes });
  await finishSavedBatch(a, b);
});

test("cancelling the folder picker declines the batch: sender sees declined, nothing hangs", async ({ browser, baseURL }) => {
  const { a, b } = await pairedPeers(browser, baseURL!, "cancel");
  const files = await smallFiles(3);
  await offerBatch(a.share, b.share, files);
  await b.share.acceptAllFiles();
  await a.share.expectToast(`${await b.share.token()} declined the file`);
  await expect(b.share.page.getByRole("button", { name: "Accept all files" })).toHaveCount(0);
  await expect(a.share.page.getByRole("button", { name: "Send files" })).toBeEnabled();
  expect(await dirFiles(b.share.page)).toEqual([]);
  await Promise.all([a.close(), b.close()]);
});

test("Decline on the batch card declines it; a new single file still works afterwards", async ({ browser, baseURL }) => {
  const { a, b } = await pairedPeers(browser, baseURL!);
  const files = await smallFiles(3);
  await offerBatch(a.share, b.share, files);
  await b.share.declineAllFiles();
  await a.share.expectToast(`${await b.share.token()} declined the file`);
  await expect(b.share.page.getByRole("button", { name: "Accept all files" })).toHaveCount(0);
  expect(await directoryPickCount(b.share.page)).toBe(0);
  const one = await randomFile(1);
  await a.share.chooseFile(one.path);
  await a.share.startUpload();
  await b.share.waitForOffer(one.name);
  await expect(b.share.page.getByRole("button", { name: "Accept all files" })).toHaveCount(0);
  await Promise.all([a.close(), b.close()]);
});

test("receiver leaves mid-batch: sender is not stuck and keep-alive is released", async ({ browser, baseURL }) => {
  test.setTimeout(240_000);
  const { a, b } = await midBatch(browser, baseURL!);
  const bToken = await b.share.token();
  await b.close();
  await a.share.expectToast(`${bToken} disconnected`);
  await expect(a.share.page.getByRole("button", { name: "Send files" })).toHaveCount(0);
  expect(await closeAndWatch(a.share)).toBeNull();
  await a.close().catch(() => undefined);
});

test("sender leaves mid-batch: receiver card resets and keep-alive is released", async ({ browser, baseURL }) => {
  test.setTimeout(240_000);
  const { a, b } = await midBatch(browser, baseURL!);
  const aToken = await a.share.token();
  await closeAndWatch(a.share); // as a user would: a bare context close can drop the goodbye message
  await a.close();
  await b.share.expectToast(`${aToken} disconnected`);
  await expect(b.share.page.getByText(/^Receiving \d+ of \d+:/)).toHaveCount(0);
  expect(await closeAndWatch(b.share)).toBeNull();
  await b.close().catch(() => undefined);
});

test("dropping 2 files on the card sends them as a batch", async ({ browser, baseURL }) => {
  const { a, b } = await pairedPeers(browser, baseURL!);
  const dropped = [
    { name: "dropped-1.txt", content: "first dropped file" },
    { name: "dropped-2.txt", content: "second dropped file, a bit longer" },
  ];
  await a.share.dropFiles(dropped);
  await expect(a.share.page.getByRole("list", { name: "Files to send" }).getByRole("listitem")).toHaveCount(2);
  await a.share.startBatchUpload();
  await b.share.waitForBatchOffer(2);
  await b.share.acceptAllFiles();
  await b.share.waitForBatchSummary("2 received, verified ✓");
  for (const f of dropped) {
    expect(await sha256OfSavedFile(b.share.page, f.name, "batch-0")).toEqual({
      sha256: createHash("sha256").update(f.content).digest("hex"),
      bytes: Buffer.byteLength(f.content),
    });
  }
  await clearSavedFiles(b.share.page);
  await Promise.all([a.close(), b.close()]);
});

test("a drop before connecting is ignored", async ({ browser, baseURL }) => {
  const a = await peer(browser, baseURL!);
  await a.share.dropFiles([{ name: "early.txt", content: "x" }]);
  await expect(a.share.page.getByRole("list", { name: "Files to send" })).toHaveCount(0);
  await a.close();
});

test("a 3-file batch through the service-worker downloads arrives intact", { tag: "@firefox" }, async ({ browser, baseURL }) => {
  test.setTimeout(180_000);
  const { a, b } = await pairedPeers(browser, baseURL!, "none");
  const files = [await randomFile(1), await randomFile(2), (await smallFiles(1))[0]];
  const downloads: Download[] = [];
  b.share.page.on("download", (d) => downloads.push(d));
  await offerBatch(a.share, b.share, files);
  await acceptAllAndExpectSent(a.share, b.share, 3);
  await expect.poll(() => downloads.length).toBe(3);
  await expectDownloads(downloads, files);
  await Promise.all([a.close(), b.close()]);
});

test("a nested folder arrives with the same tree in the picked folder, one Accept click", async ({ browser, baseURL }) => {
  const { a, b } = await pairedPeers(browser, baseURL!);
  const folder = await nestedFolder();
  await sendFolder(a.share, b.share, folder);
  expect(await directoryPickCount(b.share.page)).toBe(1);
  expect(await dirTree(b.share.page)).toEqual(folder.files.map((f) => `zippy-folder/${f.rel}`).sort());
  for (const f of folder.files) {
    expect(await sha256OfSavedFile(b.share.page, f.name, `batch-0/zippy-folder/${f.rel.split("/").slice(0, -1).join("/")}`.replace(/\/$/, ""))).toEqual({ sha256: f.sha256, bytes: f.bytes });
  }
  await finishSavedBatch(a, b);
});

test("a nested folder arrives flat through the service-worker downloads", { tag: "@firefox" }, async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const { a, b } = await pairedPeers(browser, baseURL!, "none");
  const folder = await nestedFolder();
  const downloads: Download[] = [];
  b.share.page.on("download", (d) => downloads.push(d));
  await sendFolder(a.share, b.share, folder);
  await expect.poll(() => downloads.length).toBe(folder.files.length);
  await expectDownloads(downloads, folder.files);
  await Promise.all([a.close(), b.close()]);
});
