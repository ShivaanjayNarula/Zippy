import { describe, expect, it } from "vitest";
import { batchOfferAction, runQueue, type FileStatus, type IncomingBatch, type SendOutcome } from "@/lib/transfer/batch";

const batch = (over: Partial<IncomingBatch> = {}): IncomingBatch => ({
  batchId: "b1",
  count: 3,
  bytes: 30,
  accepted: true,
  dir: null,
  done: 0,
  failed: 0,
  offers: 1,
  offered: 10,
  ...over,
});

describe("batchOfferAction", () => {
  it("accepts only for an accepted batch and its own id; anything else is new", () => {
    expect(batchOfferAction(batch(), "b1", 10)).toBe("accept");
    expect(batchOfferAction(batch(), "b2", 10)).toBe("new");
    expect(batchOfferAction(batch(), undefined, 10)).toBe("new");
    expect(batchOfferAction(batch({ accepted: false }), "b1", 10)).toBe("new");
    expect(batchOfferAction(null, "b1", 10)).toBe("new");
  });

  it("rejects more files than the announced count", () => {
    expect(batchOfferAction(batch({ offers: 3, offered: 20 }), "b1", 1)).toBe("reject");
  });

  it("rejects more bytes than the announced total", () => {
    expect(batchOfferAction(batch({ offers: 2, offered: 20 }), "b1", 11)).toBe("reject");
    expect(batchOfferAction(batch({ offers: 2, offered: 20 }), "b1", 10)).toBe("accept");
  });

  it("rejects after the batch is done", () => {
    expect(batchOfferAction(batch({ done: 2, failed: 1, offers: 2, offered: 5 }), "b1", 1)).toBe("reject");
  });

  it("treats another batchId as a new offer even when the batch is full", () => {
    expect(batchOfferAction(batch({ done: 3, offers: 3, offered: 30 }), "b2", 1)).toBe("new");
  });
});

describe("runQueue", () => {
  function run(outcomes: SendOutcome[]) {
    const sent: number[] = [];
    const events: [number, FileStatus][] = [];
    const result = runQueue(
      outcomes.length,
      async (i) => {
        sent.push(i);
        return outcomes[i];
      },
      (i, s) => events.push([i, s]),
    );
    return { result, sent, events };
  }

  it("sends in order, one at a time, and marks each verified", async () => {
    const { result, sent, events } = run(["verified", "verified", "verified"]);
    expect(await result).toEqual(["verified", "verified", "verified"]);
    expect(sent).toEqual([0, 1, 2]);
    expect(events).toEqual([[0, "sending"], [0, "verified"], [1, "sending"], [1, "verified"], [2, "sending"], [2, "verified"]]);
  });

  it("never starts the next file before the previous one resolves", async () => {
    let inFlight = 0;
    let max = 0;
    await runQueue(
      4,
      async () => {
        max = Math.max(max, ++inFlight);
        await new Promise((r) => setTimeout(r, 1));
        inFlight--;
        return "verified";
      },
      () => {},
    );
    expect(max).toBe(1);
  });

  it("a declined first file ends the batch; the rest are failed and never sent", async () => {
    const { result, sent } = run(["declined", "verified", "verified"]);
    expect(await result).toEqual(["failed", "failed", "failed"]);
    expect(sent).toEqual([0]);
  });

  it("a decline after the first file only fails that file", async () => {
    const { result, sent } = run(["verified", "declined", "verified"]);
    expect(await result).toEqual(["verified", "failed", "verified"]);
    expect(sent).toEqual([0, 1, 2]);
  });

  it("a lost connection ends the batch at any position", async () => {
    const { result, sent } = run(["verified", "aborted", "verified", "verified"]);
    expect(await result).toEqual(["verified", "failed", "failed", "failed"]);
    expect(sent).toEqual([0, 1]);
  });

  it("a cancel (aborted) on the first file stops the whole batch", async () => {
    const { result, sent } = run(["aborted", "verified", "verified"]);
    expect(await result).toEqual(["failed", "failed", "failed"]);
    expect(sent).toEqual([0]);
  });

  it("other failures continue with the next file", async () => {
    const { result, sent } = run(["failed", "verified", "failed"]);
    expect(await result).toEqual(["failed", "verified", "failed"]);
    expect(sent).toEqual([0, 1, 2]);
  });

  it("reports queued files as failed when the batch ends early", async () => {
    const { result, events } = run(["aborted", "verified"]);
    await result;
    const final = new Map<number, FileStatus>();
    for (const [i, s] of events) final.set(i, s);
    expect(final.get(1)).toBe("failed");
  });
});
