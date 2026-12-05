import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

/** Resident memory (bytes) of a process and all its descendants. macOS and Linux (`ps` reports RSS in KiB). */
export async function treeRss(rootPid: number): Promise<number> {
  const { stdout } = await run("ps", ["-A", "-o", "pid=,ppid=,rss="]);
  const children = new Map<number, number[]>();
  const rss = new Map<number, number>();
  for (const line of stdout.trim().split("\n")) {
    const [pid, ppid, kib] = line.trim().split(/\s+/).map(Number);
    rss.set(pid, kib * 1024);
    children.set(ppid, [...(children.get(ppid) ?? []), pid]);
  }
  let total = 0;
  const stack = [rootPid];
  while (stack.length) {
    const pid = stack.pop()!;
    total += rss.get(pid) ?? 0;
    stack.push(...(children.get(pid) ?? []));
  }
  return total;
}

/** Samples a process tree's RSS on an interval and keeps the peak. */
export class PeakMemory {
  private timer?: NodeJS.Timeout;
  private busy = false;
  baseline = 0;
  peak = 0;

  constructor(private readonly pid: number, private readonly intervalMs = 250) {}

  async start() {
    this.baseline = this.peak = await treeRss(this.pid);
    this.timer = setInterval(async () => {
      if (this.busy) return;
      this.busy = true;
      try {
        this.peak = Math.max(this.peak, await treeRss(this.pid));
      } catch {
        // The process may have exited (crash); the last peak stands.
      } finally {
        this.busy = false;
      }
    }, this.intervalMs);
  }

  stop() {
    clearInterval(this.timer);
  }

  /** Growth over the idle baseline taken at start(), in MiB. */
  get growthMiB() {
    return Math.round((this.peak - this.baseline) / (1024 * 1024));
  }
}
