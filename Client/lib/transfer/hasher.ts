import type { HashRequest, HashResponse } from "./hashWorker";

const BATCH_BYTES = 1024 * 1024;
const MAX_IN_FLIGHT = 4;

export type Hasher = {
  update(bytes: Uint8Array): void;
  ready(): Promise<void>;
  digest(): Promise<string>;
  terminate(): void;
};

// Incremental SHA-256 in a worker. Bytes are copied into a private batch before posting,
// so callers keep ownership of the buffers they pass in.
export function createHasher(): Hasher {
  const worker = new Worker(new URL("./hashWorker.ts", import.meta.url));
  const post = (request: HashRequest, transfer: Transferable[] = []) => worker.postMessage(request, transfer);
  let batch = new Uint8Array(BATCH_BYTES);
  let used = 0;
  let failed = false;
  let inFlight = 0;
  let waiting: { resolve: () => void; reject: (error: Error) => void }[] = [];
  let pending: { resolve: (hex: string) => void; reject: (error: Error) => void } | null = null;

  const flush = () => {
    if (used === 0) return;
    const full = batch.subarray(0, used);
    inFlight++;
    post({ type: "update", bytes: full }, [full.buffer]);
    batch = new Uint8Array(BATCH_BYTES);
    used = 0;
  };

  const release = () => {
    if (inFlight > MAX_IN_FLIGHT) return;
    const queued = waiting;
    waiting = [];
    queued.forEach((w) => w.resolve());
  };

  worker.onmessage = (event: MessageEvent<HashResponse>) => {
    if (event.data.type === "updated") {
      inFlight--;
      release();
      return;
    }
    const done = pending;
    pending = null;
    if (event.data.type === "digest") done?.resolve(event.data.hex);
    else done?.reject(new Error("Hashing failed"));
  };
  worker.onerror = () => {
    failed = true;
    waiting.forEach((w) => w.reject(new Error("Hashing failed")));
    waiting = [];
    const done = pending;
    pending = null;
    done?.reject(new Error("Hashing failed"));
  };

  return {
    update(bytes) {
      let at = 0;
      while (at < bytes.length) {
        const take = Math.min(BATCH_BYTES - used, bytes.length - at);
        batch.set(bytes.subarray(at, at + take), used);
        used += take;
        at += take;
        if (used === BATCH_BYTES) flush();
      }
    },
    // Resolves while at most MAX_IN_FLIGHT batches wait in the worker, so a fast reader cannot queue a whole file.
    ready() {
      if (failed) return Promise.reject(new Error("Hashing failed"));
      if (inFlight <= MAX_IN_FLIGHT) return Promise.resolve();
      return new Promise<void>((resolve, reject) => waiting.push({ resolve, reject }));
    },
    digest() {
      flush();
      return new Promise((resolve, reject) => {
        if (failed) return reject(new Error("Hashing failed"));
        pending = { resolve, reject };
        post({ type: "digest" });
      });
    },
    terminate() {
      worker.terminate();
      inFlight = 0;
      release();
      pending?.reject(new Error("Hasher terminated"));
      pending = null;
    },
  };
}
