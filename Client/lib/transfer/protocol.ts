export const FRAME_SIZE = 16 * 1024;
export const MAX_DATA_BYTES = FRAME_SIZE - 1;
export const PROTOCOL_VERSION = 6;
export const ACK_BYTES = 1024 * 1024;
export const MAX_UNACKED_BYTES = 8 * 1024 * 1024;

const SHA256_HEX = /^[0-9a-f]{64}$/;
const FRAME_CONTROL = 0x01;
const FRAME_DATA = 0x02;

type ControlMessage =
  | { v: number; type: "hello"; features: string[] }
  | { v: number; type: "chat"; text: string }
  | {
      v: number;
      type: "file-offer";
      fileId: string;
      name: string;
      size: number;
      mime: string;
      relativePath?: string;
      batchId?: string;
      batchCount?: number;
      batchBytes?: number;
    }
  | { v: number; type: "file-accept"; fileId: string; offset: number }
  | { v: number; type: "file-reject"; fileId: string }
  | { v: number; type: "file-end"; fileId: string; sha256: string }
  | { v: number; type: "file-verified"; fileId: string; ok: boolean }
  | { v: number; type: "ack"; fileId: string; bytes: number }
  | { v: number; type: "pause" | "resume" | "cancel"; fileId: string };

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

function isByteCount(value: unknown): boolean {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

// Batch fields come together or not at all.
function hasValidBatch(m: Record<string, unknown>): boolean {
  if (m.batchId === undefined && m.batchCount === undefined && m.batchBytes === undefined) return true;
  return (
    typeof m.batchId === "string" &&
    m.batchId.length > 0 &&
    isByteCount(m.batchCount) &&
    (m.batchCount as number) >= 1 &&
    isByteCount(m.batchBytes)
  );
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
        m.size >= 0 &&
        (m.relativePath === undefined || typeof m.relativePath === "string") &&
        hasValidBatch(m)
      );
    case "file-accept":
      return typeof m.fileId === "string" && isByteCount(m.offset);
    case "ack":
      return typeof m.fileId === "string" && isByteCount(m.bytes);
    case "file-end":
      return typeof m.fileId === "string" && typeof m.sha256 === "string" && SHA256_HEX.test(m.sha256);
    case "file-verified":
      return typeof m.fileId === "string" && typeof m.ok === "boolean";
    case "file-reject":
    case "pause":
    case "resume":
    case "cancel":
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
