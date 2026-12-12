import { createHash } from "node:crypto";
import type { BrowserContext, Page } from "@playwright/test";

/**
 * Stand-in for Chrome's native save dialog, which tests can't click.
 * Replaces `showSaveFilePicker` with a handle on a file in the browser's private
 * file system (OPFS) and records what the app did with it. Install it with
 * `stubSavePicker(context)` before the page loads.
 *
 * - "save" (default): resolves with an OPFS file handle.
 * - "cancel": rejects with AbortError, like a user closing the dialog.
 * - "none": removes `showSaveFilePicker`, so the app falls back to its service-worker download.
 * - "fail": like "save", but a write rejects once FAIL_AFTER_BYTES have been written (a full disk).
 * - "slowClose": like "save", but close() takes SLOW_CLOSE_MS (the file is complete but not yet saved).
 * - "hash": like "save", but the bytes go to Node and are hashed there, never stored. For multi-GB
 *   benchmarks: a test profile's OPFS quota (about 1 GB) is too small. Read the result with `hashed()`.
 */
export type PickerMode = "save" | "cancel" | "none" | "hash" | "fail" | "slowClose";

export type SavedFile = { name: string; closed: boolean; aborted: boolean; removed: boolean };

const READ_CHUNK = 8 * 1024 * 1024;
const FAIL_AFTER_BYTES = 256 * 1024;
const SLOW_CLOSE_MS = 3000;

export type HashedFile = { sha256: string; bytes: number };

export async function stubSavePicker(context: BrowserContext, mode: PickerMode = "save") {
  const hashes = new Map<string, ReturnType<typeof createHash>>();
  const sizes = new Map<string, number>();
  if (mode === "hash") {
    await context.exposeFunction("__zippyHashWrite", (name: string, data: Uint8Array) => {
      const hash = hashes.get(name) ?? createHash("sha256");
      hashes.set(name, hash);
      hash.update(data);
      sizes.set(name, (sizes.get(name) ?? 0) + data.length);
    });
  }
  await context.addInitScript(({ initial, failAfter, slowCloseMs }) => {
    const w = window as unknown as Record<string, unknown>;
    w.__zippyPickerMode = initial;
    const saves: unknown[] = [];
    w.__zippySaves = saves;
    if (initial === "none") {
      delete w.showSaveFilePicker;
      Object.defineProperty(window, "showSaveFilePicker", { value: undefined, configurable: true });
      return;
    }
    w.showSaveFilePicker = async (options?: { suggestedName?: string }) => {
      if (w.__zippyPickerMode === "cancel") throw new DOMException("The user aborted a request.", "AbortError");
      const name = options?.suggestedName ?? "file";
      if (initial === "hash") {
        const record = { name, storedAs: name, closed: false, aborted: false, removed: false };
        saves.push(record);
        const hashWrite = w.__zippyHashWrite as (name: string, data: Uint8Array) => Promise<void>;
        return {
          async createWritable() {
            return {
              write: (data: Uint8Array) => hashWrite(name, data),
              async close() {
                record.closed = true;
              },
              async abort() {
                record.aborted = true;
              },
            };
          },
          async remove() {
            record.removed = true;
          },
        };
      }
      const root = await navigator.storage.getDirectory();
      const storedAs = `${saves.length}-${name}`;
      const handle = await root.getFileHandle(storedAs, { create: true });
      const record = { name, storedAs, closed: false, aborted: false, removed: false };
      saves.push(record);
      return {
        async createWritable() {
          const writable = await handle.createWritable();
          let written = 0;
          return {
            async write(data: Uint8Array) {
              if (initial === "fail" && written >= failAfter) throw new DOMException("No space left on device.", "QuotaExceededError");
              written += data.length;
              await writable.write(data as unknown as FileSystemWriteChunkType);
            },
            async close() {
              if (initial === "slowClose") await new Promise((r) => setTimeout(r, slowCloseMs));
              await writable.close();
              record.closed = true;
            },
            async abort() {
              record.aborted = true;
              await writable.abort();
            },
          };
        },
        async remove() {
          record.removed = true;
          await (handle as unknown as { remove(): Promise<void> }).remove();
        },
      };
    };
  }, { initial: mode, failAfter: FAIL_AFTER_BYTES, slowCloseMs: SLOW_CLOSE_MS });
  return {
    /** Result for a file saved in "hash" mode (an empty file has no writes, so it hashes to the empty digest). */
    hashed(name: string): HashedFile {
      return { sha256: (hashes.get(name) ?? createHash("sha256")).digest("hex"), bytes: sizes.get(name) ?? 0 };
    },
  };
}

export async function setPickerMode(page: Page, mode: "save" | "cancel") {
  await page.evaluate((m) => ((window as unknown as Record<string, unknown>).__zippyPickerMode = m), mode);
}

export async function savedFiles(page: Page): Promise<SavedFile[]> {
  return page.evaluate(() => (window as unknown as { __zippySaves: SavedFile[] }).__zippySaves.map((s) => ({ ...s })));
}

/** Names of the files still in the browser's private file system (an aborted save must leave none). */
export async function filesOnDisk(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const names: string[] = [];
    for await (const key of (root as unknown as { keys(): AsyncIterable<string> }).keys()) names.push(key);
    return names;
  });
}

/** Streams the saved file out of OPFS in chunks (never whole) and hashes it in Node. */
export async function sha256OfSavedFile(page: Page, name: string): Promise<{ sha256: string; bytes: number }> {
  const hash = createHash("sha256");
  let bytes = 0;
  for (let offset = 0; ; offset += READ_CHUNK) {
    const chunk = await page.evaluate(
      async ({ name, offset, length }) => {
        const root = await navigator.storage.getDirectory();
        let target = "";
        for await (const key of (root as unknown as { keys(): AsyncIterable<string> }).keys()) {
          if (key.endsWith(`-${name}`)) target = key;
        }
        const file = await (await root.getFileHandle(target)).getFile();
        const buffer = new Uint8Array(await file.slice(offset, offset + length).arrayBuffer());
        let binary = "";
        for (let i = 0; i < buffer.length; i += 0x8000) binary += String.fromCharCode(...buffer.subarray(i, i + 0x8000));
        return { base64: btoa(binary), size: file.size };
      },
      { name, offset, length: READ_CHUNK },
    );
    const part = Buffer.from(chunk.base64, "base64");
    if (part.length === 0) break;
    hash.update(part);
    bytes += part.length;
    if (offset + READ_CHUNK >= chunk.size) break;
  }
  return { sha256: hash.digest("hex"), bytes };
}

/** Deletes everything the stub saved, so repeated runs don't fill the disk. */
export async function clearSavedFiles(page: Page) {
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    for (const name of await (async () => {
      const names: string[] = [];
      for await (const key of (root as unknown as { keys(): AsyncIterable<string> }).keys()) names.push(key);
      return names;
    })()) {
      await root.removeEntry(name).catch(() => undefined);
    }
  });
}
