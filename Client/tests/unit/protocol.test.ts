import { describe, expect, it } from "vitest";
import {
  FRAME_SIZE,
  MAX_DATA_BYTES,
  PROTOCOL_VERSION,
  type ControlInput,
  decodeFrame,
  encodeControl,
  encodeData,
} from "@/lib/transfer/protocol";

describe("protocol", () => {
  it("round-trips every control message", () => {
    const messages: ControlInput[] = [
      { type: "hello", features: [] },
      { type: "chat", text: "hi" },
      { type: "file-offer", fileId: "a", name: "x.bin", size: 12, mime: "text/plain" },
      { type: "file-accept", fileId: "a", offset: 0 },
      { type: "file-reject", fileId: "a" },
      { type: "ack", fileId: "a", bytes: 1048576 },
      { type: "file-end", fileId: "a", sha256: "a".repeat(64) },
      { type: "file-verified", fileId: "a", ok: true },
    ];
    for (const message of messages) {
      expect(decodeFrame(encodeControl(message))).toEqual({
        kind: "control",
        message: { ...message, v: PROTOCOL_VERSION },
      });
    }
  });

  it("round-trips Unicode chat text", () => {
    const text = "héllo 😀 日本語";
    expect(decodeFrame(encodeControl({ type: "chat", text }))).toEqual({
      kind: "control",
      message: { v: PROTOCOL_VERSION, type: "chat", text },
    });
  });

  it("round-trips empty, small and max-size data frames", () => {
    for (const size of [0, 1, MAX_DATA_BYTES]) {
      const bytes = Uint8Array.from({ length: size }, (_, i) => i % 256);
      const frame = encodeData(bytes);
      expect(frame.length).toBe(size + 1);
      expect(frame.length).toBeLessThanOrEqual(FRAME_SIZE);
      expect(decodeFrame(frame)).toEqual({ kind: "data", bytes });
    }
  });

  it("ignores empty input, unknown frame types and unknown control types", () => {
    expect(decodeFrame(new Uint8Array(0))).toBeNull();
    expect(decodeFrame(Uint8Array.of(0x7b, 0x7d))).toBeNull();
    expect(decodeFrame(Uint8Array.of(0x03, 1, 2))).toBeNull();
    const unknown = new TextEncoder().encode(JSON.stringify({ v: 2, type: "nope" }));
    expect(decodeFrame(Uint8Array.of(0x01, ...unknown))).toBeNull();
  });

  it("ignores bad JSON without throwing", () => {
    expect(decodeFrame(Uint8Array.of(0x01, 0x7b, 0x7b))).toBeNull();
    expect(decodeFrame(Uint8Array.of(0x01, 0xff, 0xfe))).toBeNull();
  });

  it("rejects invalid file-offer fields", () => {
    const encode = (offer: object) =>
      Uint8Array.of(0x01, ...new TextEncoder().encode(JSON.stringify({ v: 2, type: "file-offer", ...offer })));
    const ok = { fileId: "a", name: "n", size: 1, mime: "" };
    expect(decodeFrame(encode(ok))).not.toBeNull();
    for (const bad of [{ size: -1 }, { size: 1.5 }, { size: "1" }, { name: 5 }, { fileId: undefined }]) {
      expect(decodeFrame(encode({ ...ok, ...bad }))).toBeNull();
    }
  });

  it("file-offer relativePath is optional and must be a string", () => {
    const encode = (offer: object) =>
      Uint8Array.of(0x01, ...new TextEncoder().encode(JSON.stringify({ v: 5, type: "file-offer", ...offer })));
    const ok = { fileId: "a", name: "n", size: 1, mime: "", batchId: "b", batchCount: 2, batchBytes: 2 };
    expect(decodeFrame(encode(ok))).not.toBeNull();
    expect(decodeFrame(encode({ ...ok, relativePath: "photos/2024" }))).not.toBeNull();
    expect(decodeFrame(encode({ ...ok, relativePath: "" }))).not.toBeNull();
    for (const relativePath of [5, null, ["a"], {}]) expect(decodeFrame(encode({ ...ok, relativePath }))).toBeNull();
  });

  it("is protocol version 6 (pause, resume, cancel)", () => {
    expect(PROTOCOL_VERSION).toBe(6);
  });

  it("file-offer batch fields come all together or not at all, with valid types", () => {
    const encode = (offer: object) =>
      Uint8Array.of(0x01, ...new TextEncoder().encode(JSON.stringify({ v: 5, type: "file-offer", ...offer })));
    const ok = { fileId: "a", name: "n", size: 1, mime: "" };
    const batch = { batchId: "b", batchCount: 3, batchBytes: 30 };
    expect(decodeFrame(encode({ ...ok, ...batch }))).not.toBeNull();
    expect(decodeFrame(encode({ ...ok, batchId: "b", batchCount: 1, batchBytes: 0 }))).not.toBeNull();
    const bad = [
      { batchId: "b" },
      { batchCount: 3 },
      { batchBytes: 30 },
      { batchId: "b", batchCount: 3 },
      { batchId: "b", batchBytes: 30 },
      { batchCount: 3, batchBytes: 30 },
      { ...batch, batchId: "" },
      { ...batch, batchId: 5 },
      { ...batch, batchCount: 0 },
      { ...batch, batchCount: 1.5 },
      { ...batch, batchCount: "3" },
      { ...batch, batchBytes: -1 },
      { ...batch, batchBytes: "30" },
      { ...batch, batchBytes: Number.MAX_SAFE_INTEGER + 1 },
    ];
    for (const b of bad) expect(decodeFrame(encode({ ...ok, ...b }))).toBeNull();
  });

  it("rejects invalid file-accept, file-reject and ack fields", () => {
    const encode = (message: object) =>
      Uint8Array.of(0x01, ...new TextEncoder().encode(JSON.stringify({ v: 4, ...message })));
    expect(decodeFrame(encode({ type: "file-accept", fileId: "a", offset: 0 }))).not.toBeNull();
    expect(decodeFrame(encode({ type: "file-reject", fileId: "a" }))).not.toBeNull();
    expect(decodeFrame(encode({ type: "ack", fileId: "a", bytes: 5 }))).not.toBeNull();
    const bad = [
      { type: "file-accept", fileId: "a" },
      { type: "file-accept", fileId: "a", offset: -1 },
      { type: "file-accept", fileId: "a", offset: 1.5 },
      { type: "file-accept", fileId: 1, offset: 0 },
      { type: "file-reject" },
      { type: "file-reject", fileId: 1 },
      { type: "ack", fileId: "a" },
      { type: "ack", fileId: "a", bytes: "5" },
      { type: "ack", fileId: "a", bytes: -1 },
      { type: "ack", fileId: "a", bytes: Number.MAX_SAFE_INTEGER + 1 },
    ];
    for (const message of bad) expect(decodeFrame(encode(message))).toBeNull();
  });

  it("adds under 1% framing overhead to a file", () => {
    const size = 5 * 1024 * 1024;
    const source = new Uint8Array(MAX_DATA_BYTES);
    let wire = 0;
    let frames = 0;
    for (let sent = 0; sent < size; sent += MAX_DATA_BYTES) {
      wire += encodeData(source.subarray(0, Math.min(MAX_DATA_BYTES, size - sent))).length;
      frames++;
    }
    expect(frames).toBe(Math.ceil(size / MAX_DATA_BYTES));
    expect(wire).toBe(size + frames);
    expect((wire - size) / size).toBeLessThan(0.01);
  });

  it("rejects invalid file-end sha256 and file-verified fields", () => {
    const encode = (message: object) =>
      Uint8Array.of(0x01, ...new TextEncoder().encode(JSON.stringify({ v: 4, ...message })));
    const good = "0123456789abcdef".repeat(4);
    expect(decodeFrame(encode({ type: "file-end", fileId: "a", sha256: good }))).not.toBeNull();
    for (const sha256 of [undefined, good.toUpperCase(), good.slice(1), good + "0", "g".repeat(64), 5]) {
      expect(decodeFrame(encode({ type: "file-end", fileId: "a", sha256 }))).toBeNull();
    }
    expect(decodeFrame(encode({ type: "file-verified", fileId: "a", ok: false }))).not.toBeNull();
    for (const ok of [undefined, "true", 1, null]) {
      expect(decodeFrame(encode({ type: "file-verified", fileId: "a", ok }))).toBeNull();
    }
    expect(decodeFrame(encode({ type: "file-verified", ok: true }))).toBeNull();
  });
  it("v6 pause, resume and cancel need a string fileId", () => {
    for (const type of ["pause", "resume", "cancel"] as const) {
      expect(decodeFrame(encodeControl({ type, fileId: "a" }))).toEqual({ kind: "control", message: expect.objectContaining({ type, fileId: "a", v: PROTOCOL_VERSION }) });
      const encode = (m: object) => new Uint8Array([0x01, ...new TextEncoder().encode(JSON.stringify({ v: PROTOCOL_VERSION, ...m }))]);
      for (const bad of [{ type }, { type, fileId: 1 }, { type, fileId: null }, { type, fileId: ["a"] }]) expect(decodeFrame(encode(bad))).toBeNull();
    }
  });
});
