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
      { type: "file-end", fileId: "a" },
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
});
