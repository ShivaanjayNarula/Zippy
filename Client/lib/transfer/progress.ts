const MIN_INTERVAL_MS = 100;

export type ProgressStore = {
  subscribe(listener: () => void): () => void;
  getSnapshot(): number;
  set(percent: number): void;
  reset(): void;
};

// Percent 0-100. Listeners run at most once per animation frame and ~10 times a second;
// the latest value is always delivered.
export function createProgressStore(): ProgressStore {
  const listeners = new Set<() => void>();
  let published = 0;
  let pending = 0;
  let lastPublish = 0;
  let scheduled = false;

  const publish = () => {
    if (pending === published) return;
    published = pending;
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
    getSnapshot: () => published,
    set(percent) {
      pending = percent;
      if (scheduled) return;
      scheduled = true;
      const wait = Math.max(0, MIN_INTERVAL_MS - (Date.now() - lastPublish));
      setTimeout(() => requestAnimationFrame(flush), wait);
    },
    reset() {
      pending = 0;
      publish();
    },
  };
}

export const uploadProgress = createProgressStore();
export const downloadProgress = createProgressStore();
