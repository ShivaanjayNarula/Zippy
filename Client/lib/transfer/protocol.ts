export const FRAME_SIZE = 16 * 1024;
export const MAX_DATA_BYTES = FRAME_SIZE - 1;
export const PROTOCOL_VERSION = 2;

const FRAME_CONTROL = 0x01;
const FRAME_DATA = 0x02;

type ControlMessage =
  | { v: number; type: "hello"; features: string[] }
  | { v: number; type: "chat"; text: string }
  | { v: number; type: "file-offer"; fileId: string; name: string; size: number; mime: string }
  | { v: number; type: "file-end"; fileId: string };

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

export type ControlInput = DistributiveOmit<ControlMessage, "v">;

export type Frame =
  | { kind: "control"; message: ControlMessage }
  | { kind: "data"; bytes: Uint8Array };

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function withType(type: number, payload: Uint8Array): Uint8Array {
  const frame = new Uint8Array(payload.length + 1);
  frame[0] = type;
  frame.set(payload, 1);
  return frame;
}

export function encodeControl(message: ControlInput): Uint8Array {
  return withType(
    FRAME_CONTROL,
    textEncoder.encode(JSON.stringify({ ...message, v: PROTOCOL_VERSION })),
  );
}

export function encodeData(bytes: Uint8Array): Uint8Array {
  return withType(FRAME_DATA, bytes);
}

function isControlMessage(value: unknown): value is ControlMessage {
  if (typeof value !== "object" || value === null) return false;
  const m = value as Record<string, unknown>;
  if (typeof m.v !== "number") return false;
  switch (m.type) {
    case "hello":
      return Array.isArray(m.features) && m.features.every((f) => typeof f === "string");
    case "chat":
      return typeof m.text === "string";
    case "file-offer":
      return (
        typeof m.fileId === "string" &&
        typeof m.name === "string" &&
        typeof m.mime === "string" &&
        typeof m.size === "number" &&
        Number.isSafeInteger(m.size) &&
        m.size >= 0
      );
    case "file-end":
      return typeof m.fileId === "string";
    default:
      return false;
  }
}

// Peer input is untrusted: anything unrecognised returns null instead of throwing.
export function decodeFrame(raw: Uint8Array): Frame | null {
  if (raw.length === 0) return null;
  if (raw[0] === FRAME_DATA) {
    return { kind: "data", bytes: new Uint8Array(raw.subarray(1)) };
  }
  if (raw[0] === FRAME_CONTROL) {
    try {
      const message: unknown = JSON.parse(textDecoder.decode(raw.subarray(1)));
      return isControlMessage(message) ? { kind: "control", message } : null;
    } catch {
      return null;
    }
  }
  return null;
}
