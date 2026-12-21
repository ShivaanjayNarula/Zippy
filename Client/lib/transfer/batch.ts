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
  lastOffer?: { fileId: string; size: number };
};

export type ResumableFile = { fileId: string; name: string; size: number };

// A re-offer after a dropped connection resumes the held file only for the same partner and the same file.
export function isResumeOffer(held: ResumableFile | null, heldPartner: string | undefined, partner: string, offer: ResumableFile): boolean {
  return !!held && heldPartner === partner && held.fileId === offer.fileId && held.name === offer.name && held.size === offer.size;
}

export const isBatchOpen = (batch: IncomingBatch | null): boolean => !!batch && batch.accepted && batch.done + batch.failed < batch.count;

// An accepted batch auto-accepts only offers with its own id that stay inside what the user agreed to
// (file count and total bytes) and only until it is finished; any other offer with its id is refused.
export function batchOfferAction(
  batch: IncomingBatch | null,
  batchId: string | undefined,
  size: number,
  fileId?: string,
): "new" | "accept" | "reject" {
  if (!batch || !batch.accepted || batchId === undefined || batch.batchId !== batchId) return "new";
  const finished = batch.done + batch.failed >= batch.count;
  // A re-offer of the last counted file (after a drop) is not counted twice.
  const again = fileId !== undefined && batch.lastOffer?.fileId === fileId;
  const offers = batch.offers - (again ? 1 : 0);
  const offered = batch.offered - (again ? batch.lastOffer!.size : 0);
  return !finished && offers < batch.count && offered + size <= batch.bytes ? "accept" : "reject";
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
