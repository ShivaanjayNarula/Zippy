import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PeerConnection } from "@/lib/transfer/peer";
import { uploadProgress } from "@/lib/transfer/progress";
import { MAX_DATA_BYTES, MAX_UNACKED_BYTES, type ControlInput } from "@/lib/transfer/protocol";
import { sendFile, type Outgoing, type SenderScreen } from "@/lib/transfer/sender";

// Hashes for real, so a digest proves which bytes reached the hasher.
class FakeWorker {
  static terminated = 0;
  static silent = false;
  hash = createHash("sha256");
  onmessage: ((event: { data: unknown }) => void) | null = null;
  postMessage(request: { type: string; bytes?: Uint8Array }) {
    if (request.type === "update") this.hash.update(request.bytes!);
    const reply = request.type === "update" ? { type: "updated" } : { type: "digest", hex: this.hash.digest("hex") };
    if (!FakeWorker.silent) queueMicrotask(() => this.onmessage?.({ data: reply }));
  }
  terminate() {
    FakeWorker.terminated++;
  }
}

const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

// Reads resolve in microtasks, so one macrotask later the sender is finished or waiting.
const settle = () => new Promise((resolve) => setImmediate(resolve));

const content = (size: number) => Uint8Array.from({ length: size }, (_, i) => i % 251);
const fakeFile = (bytes: Uint8Array, read = async (part: Uint8Array) => part.slice().buffer) =>
  ({
    name: "a.bin",
    size: bytes.length,
    type: "application/octet-stream",
    slice: (from: number, to: number) => ({ arrayBuffer: () => read(bytes.subarray(from, to)) }),
  }) as unknown as File;

function fakeConnection() {
  const messages: ControlInput[] = [];
  const chunks: Uint8Array[] = [];
  const peer = { destroyed: false };
  const link = { blocked: false };
  let drain = () => {};
  const connection = {
    peer,
    send: (message: ControlInput) => void messages.push(message),
    sendData: (bytes: Uint8Array) => {
      chunks.push(bytes);
      return link.blocked ? new Promise<void>((resolve) => (drain = resolve)) : Promise.resolve();
    },
  } as unknown as PeerConnection;
  // As a real channel: closing destroys the peer and settles a blocked send.
  const close = () => {
    peer.destroyed = true;
    drain();
  };
  return { connection, link, close, messages, chunks, sent: () => Buffer.concat(chunks) };
}

type Options = { later?: boolean; first?: ReturnType<typeof fakeConnection>; relativePath?: string; batch?: Parameters<typeof sendFile>[4] };

function start(file: File, { later = false, first = fakeConnection(), relativePath = "", batch }: Options = {}) {
  const events: string[] = [];
  const state: { open?: PeerConnection; outgoing?: Outgoing } = { open: first.connection };
  const screen: SenderScreen = {
    open: () => state.open,
    started: (outgoing) => void (state.outgoing = outgoing),
    finished: () => void events.push("finished"),
    awaiting: (on) => void events.push(`awaiting ${on}`),
    resuming: (on) => void events.push(`resuming ${on}`),
    answered: () => void events.push("answered"),
    report: (notice) => void events.push(notice),
  };
  const result = sendFile(first.connection, file, relativePath, later, batch, screen);
  // What ShareCard does when a frame or a button changes the record.
  const change = async (patch: Partial<Outgoing>) => {
    Object.assign(state.outgoing!, patch);
    state.outgoing!.wake?.();
    await settle();
  };
  const accept = (offset = 0) => change({ state: "sending", offset });
  // A drop, then the user connecting to the partner again.
  const reconnect = async () => {
    first.close();
    await change({});
    const second = fakeConnection();
    state.open = second.connection;
    await change({});
    return second;
  };
  return { ...first, events, state, result, change, accept, reconnect };
}

beforeEach(() => {
  FakeWorker.terminated = 0;
  FakeWorker.silent = false;
  vi.stubGlobal("Worker", FakeWorker);
  vi.spyOn(uploadProgress, "set").mockImplementation(() => {});
  vi.spyOn(uploadProgress, "reset").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const SIZE = 3 * MAX_DATA_BYTES + 5;
const BATCH = { batchId: "b1", batchCount: 2, batchBytes: 2 * SIZE };

describe("sendFile", () => {
  it("offers, sends every byte with its hash and reports a verified file", async () => {
    const bytes = content(SIZE);
    const t = start(fakeFile(bytes));
    await settle();
    expect(t.messages).toEqual([expect.objectContaining({ type: "file-offer", size: SIZE })]);
    expect(t.chunks).toHaveLength(0);
    await t.accept();
    expect(t.sent().equals(bytes)).toBe(true);
    expect(t.messages[1]).toMatchObject({ type: "file-end", sha256: sha(bytes) });
    await t.change({ verified: true });
    await expect(t.result).resolves.toBe("verified");
    expect(t.events).toEqual(["awaiting true", "awaiting false", "sent", "finished"]);
    expect(uploadProgress.reset).toHaveBeenCalledOnce();
    const done = vi.mocked(uploadProgress.set).mock.calls.map(([bytesDone]) => bytesDone);
    expect(done).toEqual([MAX_DATA_BYTES, 2 * MAX_DATA_BYTES, 3 * MAX_DATA_BYTES, SIZE, SIZE]);
    expect(FakeWorker.terminated).toBe(1);
  });

  it("sends nothing when declined", async () => {
    const t = start(fakeFile(content(SIZE)));
    await t.change({ state: "rejected" });
    await expect(t.result).resolves.toBe("declined");
    expect(t.chunks).toHaveLength(0);
    expect(t.events).toEqual(["awaiting true", "awaiting false", "answered", "declined", "finished"]);
  });

  it("reports a damaged file", async () => {
    const t = start(fakeFile(content(SIZE)));
    await t.accept();
    await t.change({ verified: false });
    await expect(t.result).resolves.toBe("failed");
    expect(t.events).toContain("damaged");
  });

  it("stops without file-end when rejected midway", async () => {
    const t = start(fakeFile(content(SIZE)));
    await t.change({ state: "sending", paused: true });
    await t.change({ state: "rejected" });
    await expect(t.result).resolves.toBe("failed");
    expect(t.events).toContain("stopped");
    expect(t.messages).toHaveLength(1);
  });

  it("aborts on cancel while waiting for the answer", async () => {
    const t = start(fakeFile(content(SIZE)));
    await settle();
    await t.change({ cancelled: true });
    await expect(t.result).resolves.toBe("aborted");
    expect(t.events).toEqual(["awaiting true", "finished"]);
  });

  it("aborts on cancel while a send is blocked", async () => {
    const first = fakeConnection();
    first.link.blocked = true;
    const t = start(fakeFile(content(SIZE)), { first });
    await t.accept();
    expect(t.chunks).toHaveLength(1);
    // An ack wakes the sender too, but only a cancel may skip the full queue.
    await t.change({ acked: 1 });
    expect(t.chunks).toHaveLength(1);
    await t.change({ cancelled: true });
    await expect(t.result).resolves.toBe("aborted");
    expect(FakeWorker.terminated).toBe(1);
    expect(uploadProgress.set).not.toHaveBeenCalled();
  });

  it("holds while paused and goes on after", async () => {
    const bytes = content(SIZE);
    const t = start(fakeFile(bytes));
    await t.change({ state: "sending", paused: true });
    expect(t.chunks).toHaveLength(0);
    await t.change({ paused: false });
    expect(t.sent().equals(bytes)).toBe(true);
    await t.change({ verified: true });
    await expect(t.result).resolves.toBe("verified");
  });

  it("stops at the ack window until acks arrive", async () => {
    const t = start(fakeFile(content(MAX_UNACKED_BYTES + 4 * MAX_DATA_BYTES)));
    await t.accept();
    const inWindow = Math.floor(MAX_UNACKED_BYTES / MAX_DATA_BYTES) + 1;
    expect(t.chunks).toHaveLength(inWindow);
    await t.change({ acked: MAX_DATA_BYTES });
    expect(t.chunks).toHaveLength(inWindow + 1);
    // Exactly a full window unacked still sends.
    await t.change({ acked: (inWindow + 1) * MAX_DATA_BYTES - MAX_UNACKED_BYTES });
    expect(t.chunks).toHaveLength(inWindow + 2);
    await t.change({ cancelled: true });
    await expect(t.result).resolves.toBe("aborted");
  });

  it("resumes a dropped send at the offset, hashing the whole file", async () => {
    const bytes = content(3 * 1024 * 1024);
    const offset = 2 * 1024 * 1024 + 100;
    const first = fakeConnection();
    first.link.blocked = true;
    const t = start(fakeFile(bytes), { first });
    await t.accept();
    const second = await t.reconnect();
    expect(second.messages).toEqual([t.messages[0]]);
    await t.accept(offset);
    expect(second.sent().equals(bytes.subarray(offset))).toBe(true);
    expect(second.messages[1]).toMatchObject({ type: "file-end", sha256: sha(bytes) });
    await t.change({ verified: true });
    await expect(t.result).resolves.toBe("verified");
    expect(t.events).toEqual(expect.arrayContaining(["resuming true", "resuming false"]));
    expect(uploadProgress.set).toHaveBeenNthCalledWith(1, offset, bytes.length);
  });

  it("counts the bytes before a resume offset as acked", async () => {
    const bytes = content(MAX_UNACKED_BYTES + 3 * MAX_DATA_BYTES);
    const t = start(fakeFile(bytes));
    await t.accept(MAX_UNACKED_BYTES + MAX_DATA_BYTES);
    expect(t.messages[1]).toMatchObject({ type: "file-end", sha256: sha(bytes) });
  });

  it("holds the re-hash while the hasher is behind", async () => {
    FakeWorker.silent = true;
    let reads = 0;
    const bytes = content(8 * 1024 * 1024);
    const t = start(fakeFile(bytes, async (part) => (reads++, part.slice().buffer)));
    await t.accept(bytes.length);
    expect(reads).toBe(5);
    await t.change({ cancelled: true });
  });

  it("puts the batch fields and folder path in the offer", async () => {
    const t = start(fakeFile(content(SIZE)), { relativePath: "dir", batch: BATCH });
    expect(t.messages[0]).toMatchObject({ type: "file-offer", relativePath: "dir", ...BATCH });
    await t.change({ cancelled: true });
  });

  it("leaves the folder path out without a batch", async () => {
    const t = start(fakeFile(content(SIZE)), { relativePath: "dir" });
    expect(t.messages[0]).not.toHaveProperty("relativePath");
    expect(t.messages[0]).not.toHaveProperty("batchId");
    await t.change({ cancelled: true });
  });

  it("gives no sent notice for a verified file inside a batch", async () => {
    const t = start(fakeFile(content(SIZE)), { batch: BATCH });
    await t.accept();
    await t.change({ verified: true });
    await expect(t.result).resolves.toBe("verified");
    expect(t.events).not.toContain("sent");
  });

  it("ends without more bytes when the re-offer is answered with verified", async () => {
    const first = fakeConnection();
    first.link.blocked = true;
    const t = start(fakeFile(content(SIZE)), { first });
    await t.accept();
    const second = await t.reconnect();
    // The record still says "sending"; the re-offer must reset it and wait.
    expect(second.chunks).toHaveLength(0);
    await t.change({ verified: true });
    await expect(t.result).resolves.toBe("verified");
    expect(second.chunks).toHaveLength(0);
    expect(second.messages).toHaveLength(1);
    expect(t.events).toEqual(["awaiting true", "awaiting false", "awaiting false", "answered", "sent", "finished"]);
  });

  it("offers again after a drop before accept when the file may resume", async () => {
    const t = start(fakeFile(content(SIZE)), { later: true });
    await settle();
    const second = await t.reconnect();
    expect(second.messages).toEqual([t.messages[0]]);
    // Still waiting for the answer after the drop.
    expect(t.events).toEqual(["awaiting true"]);
    await t.change({ state: "rejected" });
    await expect(t.result).resolves.toBe("declined");
  });

  it("gives up on a drop before accept when the file may not resume", async () => {
    const t = start(fakeFile(content(SIZE)));
    await settle();
    t.close();
    await t.change({});
    await expect(t.result).resolves.toBe("aborted");
  });

  it("fails on an offset past the end", async () => {
    const t = start(fakeFile(content(SIZE)));
    await t.accept(SIZE + 1);
    await expect(t.result).resolves.toBe("failed");
    expect(t.events).toContain("no-resume");
  });

  it("fails on an unreadable file", async () => {
    const t = start(fakeFile(content(SIZE), () => Promise.reject(new Error("gone"))));
    await t.accept();
    await expect(t.result).resolves.toBe("failed");
    expect(t.events).toContain("unreadable");
  });
});
