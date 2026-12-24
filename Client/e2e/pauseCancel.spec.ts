/** Pause, resume and cancel on a live connection (ROADMAP 3.2 part A). */
import { expect, test, type Browser } from "@playwright/test";
import { randomFile, sha256OfStream, smallFiles, type TestFile } from "../tests/support/files";
import { pair, SharePage } from "../tests/support/sharePage";
import { clearSavedFiles, dirFiles, filesOnDisk, savedFiles, sha256OfSavedFile, stubDirectoryPicker, stubSavePicker, type PickerMode } from "../tests/support/savePicker";

async function peers(browser: Browser, baseURL: string, picker: PickerMode, dir = false, stallFile?: string) {
  const contexts = await Promise.all(
    (["save", picker] as const).map(async (mode, i) => {
      const context = await browser.newContext({ baseURL, acceptDownloads: true });
      await stubSavePicker(context, mode);
      if (dir && i === 1) await stubDirectoryPicker(context);
      if (stallFile && i === 1) {
        // Holds the receiver's sink open for `stallFile` (window.__release() lets it go), so a cancel lands while the offer is being accepted.
        await context.addInitScript((name) => {
          const w = window as unknown as Record<string, unknown>;
          let release!: () => void;
          const gate = new Promise<void>((r) => (release = r));
          w.__release = release;
          const pick = w.showDirectoryPicker as (o: unknown) => Promise<FileSystemDirectoryHandle>;
          w.showDirectoryPicker = async (o: unknown) => {
            const dirHandle = await pick(o);
            const get = dirHandle.getFileHandle.bind(dirHandle);
            dirHandle.getFileHandle = async (n: string, opts?: FileSystemGetFileOptions) => {
              if (n === name && opts?.create) {
                w.__stalled = true;
                await gate;
              }
              return get(n, opts);
            };
            return dirHandle;
          };
        }, stallFile);
      }
      return context;
    }),
  );
  const [a, b] = await Promise.all(contexts.map(async (c) => new SharePage(await c.newPage())));
  await Promise.all([a.open(), b.open()]);
  await pair(a, b);
  return { a, b, close: () => Promise.all(contexts.map((c) => c.close())) };
}

const percentOf = async (page: SharePage["page"], name: "Upload progress" | "Download progress") =>
  Number((await page.getByRole("progressbar", { name }).last().getAttribute("aria-valuenow")) ?? 0);

/** Sender offers one file, receiver accepts; resolves once the receiver is past `atLeast` percent and still receiving. */
async function startMidTransfer(a: SharePage, b: SharePage, file: TestFile, atLeast = 3) {
  await a.chooseFile(file.path);
  await a.startUpload();
  await b.waitForOffer(file.name);
  await b.acceptFile();
  await expect.poll(() => percentOf(b.page, "Download progress"), { timeout: 20_000, intervals: [50] }).toBeGreaterThanOrEqual(atLeast);
  expect(await percentOf(b.page, "Download progress")).toBeLessThan(95);
}

/** A quiet receiver may only be slow, so first wait until all that was sent has landed (download % equals upload %, twice in a row); then both stay put. */
async function expectFrozen(a: SharePage, b: SharePage) {
  const read = () => Promise.all([percentOf(a.page, "Upload progress"), percentOf(b.page, "Download progress")]);
  let previous = -1;
  await expect
    .poll(
      async () => {
        const [sent, received] = await read();
        const landed = sent === received && received === previous;
        previous = sent === received ? received : -1;
        return landed;
      },
      { timeout: 30_000, intervals: [500], message: "after the pause, the sender stops and the receiver catches up with it" },
    )
    .toBe(true);
  await b.page.waitForTimeout(1000);
  expect(await read()).toEqual([previous, previous]);
  return previous;
}

const pauseRole = (s: SharePage) => s.page.getByRole("button", { name: "Pause transfer" });
const resumeRole = (s: SharePage) => s.page.getByRole("button", { name: "Resume transfer" });
const cancelRole = (s: SharePage) => s.page.getByRole("button", { name: "Cancel transfer" });

// Sender case resumes from the receiver (the other side can resume); the receiver cases resume from the pauser.
for (const [side, mode, tag] of [["sender", "save", []], ["receiver", "save", []], ["receiver", "none", ["@firefox"]]] as const) {
  test(`${side} pauses and resumes (${mode}): bytes stop, then the file completes verified`, { tag: [...tag] }, async ({ browser, baseURL }) => {
    const { a, b, close } = await peers(browser, baseURL!, mode);
    const file = await randomFile(30);
    const [pauser, other] = side === "sender" ? [a, b] : [b, a];
    const download = mode === "none" ? b.page.waitForEvent("download") : null;
    await startMidTransfer(a, b, file);
    await pauseRole(pauser).click();
    await expect(pauser.page.getByText("Paused by you")).toBeVisible();
    await expect(pauser.page.getByRole("status").filter({ hasText: "Paused by you" })).toBeVisible();
    await expect(other.page.getByText(`Paused by ${await pauser.token()}`)).toBeVisible();
    await expect(resumeRole(other)).toBeVisible();
    const frozen = await expectFrozen(a, b);
    expect(frozen).toBeLessThan(100);
    await (side === "sender" ? resumeRole(other) : resumeRole(pauser)).click();
    await expect(pauseRole(other)).toBeVisible();
    if (download) {
      const d = await download;
      expect(await sha256OfStream(await d.createReadStream())).toBe(file.sha256);
      await b.waitUntilReceived(file.name);
    } else {
      await b.waitUntilReceived(file.name);
      expect(await sha256OfSavedFile(b.page, file.name)).toEqual({ sha256: file.sha256, bytes: file.bytes });
      await clearSavedFiles(b.page);
    }
    await close();
  });
}

for (const side of ["sender", "receiver"] as const) {
  test(`${side} cancels: toasts, partial file removed, both can send again`, async ({ browser, baseURL }) => {
    test.setTimeout(60_000);
    const { a, b, close } = await peers(browser, baseURL!, "save");
    const file = await randomFile(30);
    const [canceller, other] = side === "sender" ? [a, b] : [b, a];
    await startMidTransfer(a, b, file);
    await cancelRole(canceller).click();
    await canceller.expectToast("You cancelled the transfer");
    await other.expectToast(`${await canceller.token()} cancelled the transfer`);
    await expect(cancelRole(a)).toHaveCount(0);
    await expect(cancelRole(b)).toHaveCount(0);
    await expect.poll(() => savedFiles(b.page)).toEqual([expect.objectContaining({ aborted: true, removed: true, closed: false })]);
    expect(await filesOnDisk(b.page)).toEqual([]);
    await expect(b.page.getByText(/Received · verified/)).toHaveCount(0);
    await expect(a.page.getByRole("button", { name: "Send file" })).toBeEnabled();
    const small = (await smallFiles(1))[0];
    await a.chooseFile(small.path);
    await a.startUpload();
    await b.waitForOffer(small.name);
    await close();
  });
}

test("cancel on the service-worker path keeps no download", { tag: ["@firefox"] }, async ({ browser, baseURL }) => {
  test.setTimeout(60_000);
  const { a, b, close } = await peers(browser, baseURL!, "none");
  await startMidTransfer(a, b, await randomFile(30));
  await cancelRole(b).click();
  await a.expectToast(`${await b.token()} cancelled the transfer`);
  await expect(b.page.getByText(/Received · verified/)).toHaveCount(0);
  await expect(cancelRole(a)).toHaveCount(0);
  await close();
});

test("cancel mid-batch stops the rest and offers nothing more", async ({ browser, baseURL }) => {
  test.setTimeout(60_000);
  const { a, b, close } = await peers(browser, baseURL!, "save", true);
  const files = [await randomFile(30), ...(await smallFiles(2))];
  await a.chooseFiles(files.map((f) => f.path));
  await a.startBatchUpload();
  await b.waitForBatchOffer(3);
  await b.acceptAllFiles();
  await b.waitForBatchReceiving();
  await expect.poll(() => percentOf(b.page, "Download progress"), { timeout: 20_000, intervals: [50] }).toBeGreaterThanOrEqual(3);
  await cancelRole(a).click();
  await b.expectToast(`${await a.token()} cancelled the transfer`);
  await expect(b.page.getByRole("button", { name: "Accept all files" })).toHaveCount(0);
  await expect(b.page.getByText(/^Receiving \d+ of \d+:/)).toHaveCount(0);
  await expect(a.page.getByRole("button", { name: "Send files" })).toBeEnabled();
  expect(new Set(await a.batchStatuses())).toEqual(new Set(["failed"]));
  await close();
});

test("receiver cancels between batch files: sender does not hang, no decline toast, no partial file", async ({ browser, baseURL }) => {
  test.setTimeout(60_000);
  const files = await smallFiles(2);
  const { a, b, close } = await peers(browser, baseURL!, "save", true, files[1].name);
  await a.chooseFiles(files.map((f) => f.path));
  await a.startBatchUpload();
  await b.waitForBatchOffer(2);
  await b.acceptAllFiles();
  await b.page.waitForFunction(() => (window as unknown as { __stalled?: boolean }).__stalled === true);
  await cancelRole(b).click();
  await a.expectToast(`${await b.token()} cancelled the transfer`);
  await b.page.evaluate(() => (window as unknown as { __release: () => void }).__release());
  await expect(a.page.getByRole("button", { name: "Send files" })).toBeEnabled();
  await expect(a.page.getByText(/Waiting for .* to accept/)).toHaveCount(0);
  await expect(a.page.getByText(/declined the file/)).toHaveCount(0);
  await expect(b.page.getByRole("button", { name: "Cancel transfer" })).toHaveCount(0);
  await expect.poll(() => dirFiles(b.page)).toEqual([files[0].name]);
  await close();
});

test("terminate right after a batch file: partner sees a disconnect, not a lost connection", async ({ browser, baseURL }) => {
  test.setTimeout(60_000);
  const files = await smallFiles(3);
  const { a, b, close } = await peers(browser, baseURL!, "save", true);
  await a.chooseFiles(files.map((f) => f.path));
  await a.startBatchUpload();
  await b.waitForBatchOffer(3);
  await b.acceptAllFiles();
  await expect.poll(async () => (await a.batchStatuses())[0], { intervals: [10] }).toMatch(/sent/);
  await a.terminate();
  await b.expectToast(`${await a.token()} disconnected`);
  await b.waitUntilDisconnected();
  await expect(b.page.getByText(/Connection lost/)).toHaveCount(0);
  await expect(b.page.getByRole("button", { name: "Cancel transfer" })).toHaveCount(0);
  await close();
});
