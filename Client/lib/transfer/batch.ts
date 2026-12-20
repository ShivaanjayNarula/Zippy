import type { DirectoryHandle } from "./sink";

export type FileStatus = "queued" | "sending" | "verified" | "failed";
export type SendOutcome = "verified" | "failed" | "declined" | "aborted";

export type IncomingBatch = {
  batchId: string;
  count: number;
  bytes: number;
  accepted: boolean;
  dir: DirectoryHandle | null;
  done: number;
  failed: number;
};

// Only an accepted batch auto-accepts, and only offers that carry its own id.
export function isAcceptedBatchOffer(batch: IncomingBatch | null, batchId: string | undefined): boolean {
  return !!batch && batch.accepted && batchId !== undefined && batch.batchId === batchId;
}

// One file in flight at a time. A declined first file ends the batch (the receiver said no);
// a lost connection ends it too. Any other failure only marks that file.
export async function runQueue(
  count: number,
  send: (index: number) => Promise<SendOutcome>,
  onStatus: (index: number, status: FileStatus) => void,
): Promise<FileStatus[]> {
  const statuses: FileStatus[] = Array(count).fill("queued");
  const set = (i: number, status: FileStatus) => {
    statuses[i] = status;
    onStatus(i, status);
  };
  for (let i = 0; i < count; i++) {
    set(i, "sending");
    const outcome = await send(i);
    set(i, outcome === "verified" ? "verified" : "failed");
    if (outcome === "aborted" || (outcome === "declined" && i === 0)) {
      for (let j = i + 1; j < count; j++) set(j, "failed");
      break;
    }
  }
  return statuses;
}
