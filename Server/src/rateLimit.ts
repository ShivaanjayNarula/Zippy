export function createTokenBucket(capacity: number, refillPerSecond: number, now: () => number = Date.now) {
  let tokens = capacity;
  let last = now();
  return () => {
    const t = now();
    tokens = Math.min(capacity, tokens + ((t - last) / 1000) * refillPerSecond);
    last = t;
    if (tokens < 1) return false;
    tokens -= 1;
    return true;
  };
}

// Fixed-window failure counter per key: blocked() once `limit` failures happened in the window.
export function createFailureLimit(limit: number, windowMs: number, now: () => number = Date.now) {
  const windows = new Map<string, { start: number; count: number }>();
  const current = (key: string) => {
    const w = windows.get(key);
    if (w && now() - w.start < windowMs) return w;
    windows.delete(key);
    return undefined;
  };
  return {
    blocked: (key: string) => (current(key)?.count ?? 0) >= limit,
    fail(key: string) {
      const w = current(key);
      if (w) {
        w.count++;
        return;
      }
      if (windows.size >= 1000) for (const k of windows.keys()) current(k);
      windows.set(key, { start: now(), count: 1 });
    },
  };
}
