const MIN_INTERVAL_MS = 100;
const EMA_TAU_MS = 2000;
const WARMUP_MS = 1000;

type ProgressSnapshot = {
  percent: number;
  bytesPerSec: number | null;
  etaSec: number | null;
  paused: boolean;
};

export type ProgressStore = {
  subscribe(listener: () => void): () => void;
  getSnapshot(): ProgressSnapshot;
  set(doneBytes: number, totalBytes: number): void;
  setPaused(paused: boolean): void;
  reset(): void;
};

const ZERO: ProgressSnapshot = { percent: 0, bytesPerSec: null, etaSec: null, paused: false };

// Listeners run at most once per animation frame and ~10 times a second; the latest value is
// always delivered. Speed is an EMA (tau 2 s) of bytes/elapsed between publishes; speed and ETA
// stay null for the first second.
export function createProgressStore(): ProgressStore {
  const listeners = new Set<() => void>();
  let snapshot = ZERO;
  let done = 0;
  let total = 0;
  let startTime = 0;
  let lastTime = 0;
  let lastDone = 0;
  let rate: number | null = null;
  let lastPublish = 0;
  let scheduled = false;
  let paused = false;

  const publish = () => {
    if (!startTime) return;
    const now = Date.now();
    const percent = total > 0 ? (done / total) * 100 : 100;
    const dt = now - lastTime;
    if (dt > 0 && done !== lastDone && now - startTime >= WARMUP_MS) {
      const instant = ((done - lastDone) / dt) * 1000;
      rate = rate === null ? instant : rate + (1 - Math.exp(-dt / EMA_TAU_MS)) * (instant - rate);
      lastTime = now;
      lastDone = done;
    }
    const ready = !paused && rate !== null && rate > 0 && now - startTime >= WARMUP_MS;
    const bytesPerSec = ready ? rate : null;
    const etaSec = ready ? Math.max(0, total - done) / rate! : null;
    if (percent === snapshot.percent && bytesPerSec === snapshot.bytesPerSec && etaSec === snapshot.etaSec && paused === snapshot.paused) return;
    snapshot = { percent, bytesPerSec, etaSec, paused };
    listeners.forEach((listener) => listener());
  };

  const flush = () => {
    scheduled = false;
    lastPublish = Date.now();
    publish();
  };

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => snapshot,
    set(doneBytes, totalBytes) {
      if (!startTime) {
        startTime = lastTime = Date.now();
        lastDone = doneBytes;
      }
      done = doneBytes;
      total = totalBytes;
      if (scheduled) return;
      scheduled = true;
      const wait = Math.max(0, MIN_INTERVAL_MS - (Date.now() - lastPublish));
      setTimeout(() => requestAnimationFrame(flush), wait);
    },
    setPaused(value) {
      paused = value;
      lastTime = Date.now();
      lastDone = done;
      publish();
    },
    reset() {
      paused = false;
      done = total = lastDone = startTime = lastTime = 0;
      rate = null;
      if (snapshot === ZERO) return;
      snapshot = ZERO;
      listeners.forEach((listener) => listener());
    },
  };
}

export const uploadProgress = createProgressStore();
export const downloadProgress = createProgressStore();
