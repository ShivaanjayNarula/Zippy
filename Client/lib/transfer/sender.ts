import { nanoid } from "nanoid";
import type { SendOutcome } from "./batch";
import { createHasher, type Hasher } from "./hasher";
import type { PeerConnection } from "./peer";
import { uploadProgress } from "./progress";
import { MAX_DATA_BYTES, MAX_UNACKED_BYTES } from "./protocol";

const REHASH_BYTES = 1024 * 1024;

export type Outgoing = {
  fileId: string;
  state: "offered" | "sending" | "rejected";
  acked: number;
  offset: number;
  resumable: boolean;
  paused: boolean;
  cancelled: boolean;
  verified?: boolean;
  wake?: () => void;
};

type SendNotice = "sent" | "declined" | "stopped" | "damaged" | "no-resume" | "unreadable";

// What the sender needs from the screen. `open` is the connection that is open now, for a resume.
export type SenderScreen = {
  open(): PeerConnection | undefined;
  started(outgoing: Outgoing): void;
  finished(outgoing: Outgoing): void;
  awaiting(on: boolean): void;
  resuming(on: boolean): void;
  answered(): void;
  report(notice: SendNotice): void;
};

type BatchOffer = { batchId: string; batchCount: number; batchBytes: number };

export const sendFile = async (
  first: PeerConnection,
  file: File,
  relativePath: string,
  later: boolean,
  batch: BatchOffer | undefined,
  screen: SenderScreen,
): Promise<SendOutcome> => {
  let connection = first;
  const fileId = nanoid();

  const outgoing: Outgoing = { fileId, state: "offered", acked: 0, offset: 0, resumable: later, paused: false, cancelled: false };
  screen.started(outgoing);

  const waitFor = (ready: () => boolean) =>
    new Promise<void>((resolve) => {
      const check = () => {
        if (ready() || connection.peer.destroyed) {
          outgoing.wake = undefined;
          resolve();
        } else {
          outgoing.wake = check;
        }
      };
      check();
    });

  // Dropped connection: wait for a new open one (the user reconnects to the same partner) or a cancel.
  const awaitReconnect = async () => {
    await new Promise<void>((resolve) => {
      const check = () => {
        const open = screen.open();
        if (outgoing.cancelled || (open && open !== connection && !open.peer.destroyed)) {
          outgoing.wake = undefined;
          resolve();
        } else {
          outgoing.wake = check;
        }
      };
      check();
    });
    if (outgoing.cancelled) return false;
    connection = screen.open()!;
    return true;
  };

  const isRejected = () => outgoing.state === "rejected";

  const attempt = async (): Promise<SendOutcome | "suspended"> => {
    const { peer } = connection;
    if (peer.destroyed) return "suspended";
    outgoing.state = "offered";
    connection.send({
      type: "file-offer",
      fileId,
      name: file.name,
      size: file.size,
      mime: file.type,
      ...(batch && relativePath ? { relativePath } : {}),
      ...batch,
    });

    const conclude = (): SendOutcome => {
      if (isRejected()) {
        screen.report("stopped");
      } else if (outgoing.verified) {
        uploadProgress.set(file.size, file.size);
        if (!batch) {
          screen.report("sent");
        }
        return "verified";
      } else {
        screen.report("damaged");
      }
      return "failed";
    };

    let hasher: Hasher | undefined;
    try {
      hasher = createHasher();
      await waitFor(() => outgoing.state !== "offered" || outgoing.verified !== undefined || outgoing.cancelled);
      if (outgoing.cancelled) return "aborted";
      if (peer.destroyed) return "suspended";
      screen.awaiting(false);
      if (outgoing.verified !== undefined) {
        screen.answered();
        return conclude();
      }
      if (isRejected()) {
        screen.answered();
        screen.report("declined");
        return "declined";
      }
      outgoing.resumable = true;
      let offset = outgoing.offset;
      if (offset > file.size) {
        screen.report("no-resume");
        return "failed";
      }
      if (offset > 0) {
        outgoing.acked = offset;
        screen.resuming(true);
        try {
          for (let at = 0; at < offset && !outgoing.cancelled && !peer.destroyed; at += REHASH_BYTES) {
            hasher.update(new Uint8Array(await file.slice(at, Math.min(at + REHASH_BYTES, offset)).arrayBuffer()));
            await hasher.ready();
          }
        } finally {
          screen.resuming(false);
        }
        if (outgoing.cancelled) return "aborted";
        if (peer.destroyed) return "suspended";
        uploadProgress.set(offset, file.size);
      }
      while (offset < file.size) {
        await waitFor(() => (!outgoing.paused && offset - outgoing.acked <= MAX_UNACKED_BYTES) || isRejected() || outgoing.cancelled);
        if (outgoing.cancelled) return "aborted";
        if (peer.destroyed) return "suspended";
        if (isRejected()) break;
        const bytes = new Uint8Array(await file.slice(offset, offset + MAX_DATA_BYTES).arrayBuffer());
        if (outgoing.cancelled) return "aborted";
        if (peer.destroyed) return "suspended";
        hasher.update(bytes);
        // A cancel must not wait for a full queue to drain.
        await Promise.race([
          connection.sendData(bytes),
          new Promise<void>((resolve) => (outgoing.wake = () => outgoing.cancelled && resolve())),
        ]);
        if (outgoing.cancelled) return "aborted";
        if (peer.destroyed) return "suspended";
        offset += bytes.length;
        uploadProgress.set(offset, file.size);
      }
      if (!isRejected()) {
        connection.send({ type: "file-end", fileId, sha256: await hasher.digest() });
        await waitFor(() => outgoing.verified !== undefined || isRejected() || outgoing.cancelled);
        if (outgoing.cancelled) return "aborted";
        if (peer.destroyed) return "suspended";
      }
      return conclude();
    } catch (err) {
      console.log(err);
      screen.report("unreadable");
      return "failed";
    } finally {
      hasher?.terminate();
    }
  };

  screen.awaiting(true);
  uploadProgress.reset();
  try {
    for (;;) {
      const result = await attempt();
      if (result !== "suspended") return result;
      if (!outgoing.resumable || !(await awaitReconnect())) return "aborted";
    }
  } finally {
    screen.finished(outgoing);
  }
};
