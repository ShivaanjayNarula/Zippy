import { ACK_BYTES } from "./protocol";

const MEMORY_SINK_MAX_BYTES = 500 * 1024 * 1024;
const SW_MAX_INFLIGHT_BYTES = 4 * 1024 * 1024;
const SW_READY_TIMEOUT_MS = 5000;
const SW_STALL_TIMEOUT_MS = 60_000;
const SW_KEEPALIVE_MS = 10_000;
const SW_URL = "/zippy-download-sw.js";
const SW_DOWNLOAD_PREFIX = "/zippy-download/";
const IFRAME_LIFETIME_MS = 60_000;
const OBJECT_URL_LIFETIME_MS = 10_000;
const REMOVE_RETRY_MS = [100, 200, 300, 400];

export type SinkTarget = { name: string; size: number; mime: string; relativePath?: string };

export type Sink = {
  write(bytes: Uint8Array): Promise<void>;
  close(): Promise<void>;
  abort(): Promise<void>;
};

export class SinkError extends Error {
  constructor(readonly reason: "cancelled" | "too-large") {
    super(reason);
  }
}

type WritableFile = {
  write(data: Uint8Array): Promise<void>;
  close(): Promise<void>;
  abort(): Promise<void>;
};
type SaveHandle = { name?: string; createWritable(): Promise<WritableFile>; remove?: () => Promise<void> };
type SavePicker = (options: { suggestedName: string }) => Promise<SaveHandle>;

export type DirectoryHandle = {
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<DirectoryHandle>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<SaveHandle>;
  removeEntry(name: string): Promise<void>;
};
type DirectoryPicker = (options: { mode: "readwrite" }) => Promise<DirectoryHandle>;

// Must run inside the click handler: the picker needs transient user activation.
// Returns null when the browser has no directory picker; throws SinkError("cancelled") when dismissed.
export async function pickDirectory(): Promise<DirectoryHandle | null> {
  const picker = (window as unknown as { showDirectoryPicker?: DirectoryPicker }).showDirectoryPicker;
  if (!picker) return null;
  try {
    return await picker.call(window, { mode: "readwrite" });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw new SinkError("cancelled");
    return null;
  }
}

// "a.txt" -> "a (1).txt", "a (2).txt" ... until `exists` says the name is free.
async function uniqueName(name: string, exists: (candidate: string) => Promise<boolean>): Promise<string> {
  if (!(await exists(name))) return name;
  const dot = name.lastIndexOf(".");
  const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
  for (let n = 1; ; n++) {
    const candidate = `${stem} (${n})${ext}`;
    if (!(await exists(candidate))) return candidate;
  }
}

const MAX_PATH_DEPTH = 32;

// The sender's folder path is untrusted: split on / and \, drop "", "." and "..", cap the depth.
export function cleanPath(relativePath: string | undefined): string[] {
  return (relativePath ?? "")
    .split(/[\\/]/)
    .filter((segment) => segment !== "" && segment !== "." && segment !== "..")
    .slice(0, MAX_PATH_DEPTH);
}

async function openDirectorySink(root: DirectoryHandle, { name, relativePath }: SinkTarget): Promise<Sink> {
  let dir = root;
  for (const segment of cleanPath(relativePath)) dir = await dir.getDirectoryHandle(segment, { create: true });
  const cleaned = name.replace(/[\\/]/g, "_");
  const safe = cleaned === "" || cleaned === "." || cleaned === ".." ? "file" : cleaned;
  const free = await uniqueName(safe, (candidate) =>
    dir.getFileHandle(candidate).then(
      () => true,
      (err) => !(err instanceof DOMException && err.name === "NotFoundError"),
    ),
  );
  const handle = await dir.getFileHandle(free, { create: true });
  return sinkFromHandle(handle, free, () => dir.removeEntry(free));
}

async function openFileSystemSink({ name }: SinkTarget): Promise<Sink | null> {
  const picker = (window as unknown as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
  if (!picker) return null;
  let handle: SaveHandle;
  try {
    handle = await picker.call(window, { suggestedName: name });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw new SinkError("cancelled");
    return null;
  }
  return sinkFromHandle(handle, handle.name ?? name, () => handle.remove?.());
}

const latestSink = new Map<string, symbol>();

// Chrome can hold a file's lock for a moment after abort(). Best effort: never throws.
async function removeUnlocked(remove: () => Promise<void> | undefined, reused: () => boolean) {
  for (const delay of [...REMOVE_RETRY_MS, 0]) {
    try {
      await remove();
      return;
    } catch (err) {
      if (!delay || !(err instanceof DOMException && err.name === "NoModificationAllowedError")) return;
    }
    await new Promise((resolve) => setTimeout(resolve, delay));
    // A newer sink with this name may own the file now; retrying could delete it.
    if (reused()) return;
  }
}

async function sinkFromHandle(handle: SaveHandle, name: string, remove: () => Promise<void> | undefined): Promise<Sink> {
  const owner = Symbol();
  latestSink.set(name, owner);
  // A missing entry also counts as reused: a newer sink may have opened and finished.
  const release = () => {
    if (latestSink.get(name) === owner) latestSink.delete(name);
  };
  let discarding = false;
  const discard = () => {
    discarding = true;
    return removeUnlocked(remove, () => latestSink.get(name) !== owner).finally(release);
  };
  let writable: WritableFile;
  try {
    writable = await handle.createWritable();
  } catch (err) {
    void discard(); // not awaited: the error must reach the user at once
    throw err;
  }
  let parts: Uint8Array[] = [];
  let buffered = 0;
  const flush = async () => {
    if (buffered === 0) return;
    const merged = new Uint8Array(buffered);
    let at = 0;
    for (const part of parts) {
      merged.set(part, at);
      at += part.length;
    }
    parts = [];
    buffered = 0;
    await writable.write(merged);
  };
  return {
    async write(bytes) {
      parts.push(bytes);
      buffered += bytes.length;
      if (buffered >= ACK_BYTES) await flush();
    },
    async close() {
      await flush();
      await writable.close();
      // A failed close is followed by abort(), which needs the entry for its retries and then drops it.
      if (!discarding) release();
    },
    async abort() {
      await writable.abort().catch(() => undefined);
      await discard();
    },
  };
}

function activeWorker(registration: ServiceWorkerRegistration): Promise<ServiceWorker | null> {
  const candidate = registration.active ?? registration.waiting ?? registration.installing;
  if (!candidate) return Promise.resolve(null);
  if (candidate.state === "activated") return Promise.resolve(candidate);
  return new Promise((resolve) => {
    const timer = setTimeout(() => finish(null), SW_READY_TIMEOUT_MS);
    const finish = (result: ServiceWorker | null) => {
      clearTimeout(timer);
      candidate.removeEventListener("statechange", onChange);
      resolve(result);
    };
    const onChange = () => {
      if (candidate.state === "activated") finish(candidate);
      else if (candidate.state === "redundant") finish(null);
    };
    candidate.addEventListener("statechange", onChange);
  });
}

async function openServiceWorkerSink({ name, size, mime }: SinkTarget): Promise<Sink | null> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
  let port: MessagePort;
  let worker: ServiceWorker;
  const id = crypto.randomUUID();
  try {
    const registration = await navigator.serviceWorker.register(SW_URL, { scope: SW_DOWNLOAD_PREFIX });
    const active = await activeWorker(registration);
    if (!active) return null;
    worker = active;
    const channel = new MessageChannel();
    port = channel.port1;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ready = new Promise<boolean>((resolve) => {
      port.onmessage = (event) => resolve(event.data?.type === "ready");
      timer = setTimeout(() => resolve(false), SW_READY_TIMEOUT_MS);
    });
    worker.postMessage({ id, name, mime, size }, [channel.port2]);
    const isReady = await ready;
    clearTimeout(timer);
    if (!isReady) {
      port.close();
      return null;
    }
  } catch {
    return null;
  }

  let inflight = 0;
  let cancelled = false;
  const waiters: (() => void)[] = [];
  const wakeAll = () => waiters.splice(0).forEach((resolve) => resolve());
  const waitUntil = async (done: () => boolean) => {
    while (!done() && !cancelled) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const woken = await Promise.race([
        new Promise<boolean>((resolve) => waiters.push(() => resolve(true))),
        new Promise<boolean>((resolve) => {
          timer = setTimeout(() => resolve(false), SW_STALL_TIMEOUT_MS);
        }),
      ]);
      clearTimeout(timer);
      if (!woken) {
        stop();
        throw new Error("Download stalled");
      }
    }
    if (cancelled) throw new Error("Download cancelled");
  };
  // Firefox stops an idle service worker after ~30 s, which ends the download stream; a message restarts its timer.
  const keepAlive = setInterval(() => worker.postMessage({ type: "keepalive" }), SW_KEEPALIVE_MS);
  const stop = () => {
    clearInterval(keepAlive);
    port.postMessage({ type: "abort" });
    cancelled = true;
    wakeAll();
  };
  port.onmessage = (event) => {
    if (event.data?.type === "consumed") inflight -= event.data.bytes;
    else if (event.data?.type === "cancelled") cancelled = true;
    wakeAll();
  };

  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.src = SW_DOWNLOAD_PREFIX + id;
  document.body.appendChild(frame);

  return {
    async write(bytes) {
      await waitUntil(() => inflight <= SW_MAX_INFLIGHT_BYTES);
      inflight += bytes.length;
      port.postMessage({ type: "chunk", bytes }, [bytes.buffer]);
    },
    async close() {
      port.postMessage({ type: "close" });
      await waitUntil(() => inflight === 0);
      clearInterval(keepAlive);
      setTimeout(() => frame.remove(), IFRAME_LIFETIME_MS);
    },
    async abort() {
      stop();
      frame.remove();
    },
  };
}

function openMemorySink({ name, size, mime }: SinkTarget): Sink {
  if (size > MEMORY_SINK_MAX_BYTES) throw new SinkError("too-large");
  const parts: Uint8Array[] = [];
  return {
    async write(bytes) {
      parts.push(bytes);
    },
    async close() {
      const url = URL.createObjectURL(new Blob(parts as BlobPart[], { type: mime || "application/octet-stream" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), OBJECT_URL_LIFETIME_MS);
    },
    async abort() {
      parts.length = 0;
    },
  };
}

// Batch files can't open a save picker (no user click per file): use the one picked folder, else
// the service worker, else memory. Without `batch` the save picker comes first.
export async function openSink(target: SinkTarget, batch?: { dir: DirectoryHandle | null }): Promise<Sink> {
  if (batch) {
    return (batch.dir && (await openDirectorySink(batch.dir, target))) || (await openServiceWorkerSink(target)) || openMemorySink(target);
  }
  return (await openFileSystemSink(target)) ?? (await openServiceWorkerSink(target)) ?? openMemorySink(target);
}
