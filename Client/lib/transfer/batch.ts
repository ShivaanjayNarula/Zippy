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
  offers: number;
  offered: number;
};

// An accepted batch auto-accepts only offers with its own id that stay inside what the user agreed to
// (file count and total bytes) and only until it is finished; any other offer with its id is refused.
export function batchOfferAction(
  batch: IncomingBatch | null,
  batchId: string | undefined,
  size: number,
): "new" | "accept" | "reject" {
  if (!batch || !batch.accepted || batchId === undefined || batch.batchId !== batchId) return "new";
  const finished = batch.done + batch.failed >= batch.count;
  return !finished && batch.offers < batch.count && batch.offered + size <= batch.bytes ? "accept" : "reject";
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
