import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHasher } from "@/lib/transfer/hasher";

class FakeWorker {
  static last: FakeWorker;
  posted: unknown[] = [];
  terminated = false;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() {
    FakeWorker.last = this;
  }
  postMessage(request: unknown) {
    this.posted.push(request);
  }
  terminate() {
    this.terminated = true;
  }
  reply(data: unknown) {
    this.onmessage?.({ data });
  }
}

const MIB = 1024 * 1024;
const settled = async (promise: Promise<void>) => {
  let done = false;
  void promise.then(
    () => (done = true),
    () => (done = true),
  );
  await Promise.resolve();
  await Promise.resolve();
  return done;
};

beforeEach(() => {
  vi.stubGlobal("Worker", FakeWorker);
});
afterEach(() => vi.unstubAllGlobals());

describe("hasher.ready()", () => {
  it("resolves while at most 4 batches wait in the worker and holds back beyond that", async () => {
    const hasher = createHasher();
    const worker = FakeWorker.last;
    for (let i = 0; i < 4; i++) hasher.update(new Uint8Array(MIB));
    expect(worker.posted).toHaveLength(4);
    expect(await settled(hasher.ready())).toBe(true);
    hasher.update(new Uint8Array(MIB));
    const held = hasher.ready();
    expect(await settled(held)).toBe(false);
    worker.reply({ type: "updated" });
    expect(await settled(held)).toBe(true);
  });

  it("is released by terminate", async () => {
    const hasher = createHasher();
    for (let i = 0; i < 6; i++) hasher.update(new Uint8Array(MIB));
    const held = hasher.ready();
    expect(await settled(held)).toBe(false);
    hasher.terminate();
    expect(await settled(held)).toBe(true);
  });

  it("rejects waiters and later calls after a worker error", async () => {
    const hasher = createHasher();
    for (let i = 0; i < 6; i++) hasher.update(new Uint8Array(MIB));
    const held = hasher.ready();
    const caught = expect(held).rejects.toThrow("Hashing failed");
    FakeWorker.last.onerror?.();
    await caught;
    await expect(hasher.ready()).rejects.toThrow("Hashing failed");
  });
});
