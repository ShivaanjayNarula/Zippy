import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createProgressStore } from "@/lib/transfer/progress";

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("requestAnimationFrame", (cb: () => void) => setTimeout(cb, 16));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("progress store", () => {
  it("delivers exactly 100", () => {
    const store = createProgressStore();
    store.set(100, 100);
    vi.advanceTimersByTime(500);
    expect(store.getSnapshot().percent).toBe(100);
  });

  it("notifies at most 10 times a second", () => {
    const store = createProgressStore();
    const listener = vi.fn();
    store.subscribe(listener);
    for (let t = 1; t <= 1000; t++) {
      store.set(t / 10, 100);
      vi.advanceTimersByTime(1);
    }
    expect(listener.mock.calls.length).toBeGreaterThan(0);
    expect(listener.mock.calls.length).toBeLessThanOrEqual(10);
  });

  it("always delivers the final value", () => {
    const store = createProgressStore();
    store.set(37, 100);
    store.set(100, 100);
    vi.advanceTimersByTime(1000);
    expect(store.getSnapshot().percent).toBe(100);
  });

  it("resets to 0, notifies, and stops notifying after unsubscribe", () => {
    const store = createProgressStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    store.set(50, 100);
    vi.advanceTimersByTime(500);
    listener.mockClear();
    store.reset();
    expect(store.getSnapshot().percent).toBe(0);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    store.set(60, 100);
    vi.advanceTimersByTime(500);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  // Feeds `rate` bytes/s for `ms` in 100 ms steps.
  const feed = (store: ReturnType<typeof createProgressStore>, rate: number, ms: number, total: number, from = 0) => {
    let done = from;
    for (let t = 0; t < ms; t += 100) {
      done += rate / 10;
      store.set(done, total);
      vi.advanceTimersByTime(100);
    }
    return done;
  };

  it("has null speed and ETA during the first second", () => {
    const store = createProgressStore();
    feed(store, 1e6, 800, 1e9);
    expect(store.getSnapshot().percent).toBeGreaterThan(0);
    expect(store.getSnapshot().bytesPerSec).toBeNull();
    expect(store.getSnapshot().etaSec).toBeNull();
  });

  it("converges to a steady rate and ETA = remaining / speed", () => {
    const store = createProgressStore();
    const done = feed(store, 1e6, 10_000, 1e9);
    const snap = store.getSnapshot();
    expect(snap.bytesPerSec).toBeGreaterThan(0.95e6);
    expect(snap.bytesPerSec).toBeLessThan(1.05e6);
    expect(snap.etaSec).toBeCloseTo((1e9 - done) / snap.bytesPerSec!, 3);
  });

  it("smooths a rate change with tau of about 2 s", () => {
    const store = createProgressStore();
    const done = feed(store, 1e6, 5000, 1e10);
    feed(store, 3e6, 2000, 1e10, done);
    const mid = store.getSnapshot().bytesPerSec!;
    expect(mid).toBeGreaterThan(1.5e6);
    expect(mid).toBeLessThan(2.9e6);
  });

  it("keeps the snapshot object stable between publishes", () => {
    const store = createProgressStore();
    feed(store, 1e6, 1500, 1e9);
    const a = store.getSnapshot();
    expect(store.getSnapshot()).toBe(a);
    store.set(5, 1e9);
    expect(store.getSnapshot()).toBe(a);
  });

  it("reset publishes zero at once and a stale pending flush cannot resurrect old values", () => {
    const store = createProgressStore();
    const listener = vi.fn();
    store.subscribe(listener);
    store.set(50, 100);
    store.reset();
    expect(store.getSnapshot()).toEqual({ percent: 0, bytesPerSec: null, etaSec: null, paused: false });
    listener.mockClear();
    vi.advanceTimersByTime(1000);
    expect(store.getSnapshot().percent).toBe(0);
    expect(listener).not.toHaveBeenCalled();
  });

  it("a 0-byte file reports 100 percent without NaN", () => {
    const store = createProgressStore();
    store.set(0, 0);
    vi.advanceTimersByTime(500);
    const snap = store.getSnapshot();
    expect(snap.percent).toBe(100);
    expect(Number.isNaN(snap.bytesPerSec ?? 0)).toBe(false);
    expect(Number.isNaN(snap.etaSec ?? 0)).toBe(false);
  });

  it("delivers the final value with ETA 0 at the end", () => {
    const store = createProgressStore();
    const done = feed(store, 1e6, 3000, 4e6);
    store.set(4e6, 4e6);
    vi.advanceTimersByTime(500);
    expect(done).toBeLessThanOrEqual(4e6);
    expect(store.getSnapshot().percent).toBe(100);
    expect(store.getSnapshot().etaSec).toBe(0);
  });

  it.each([0.3e6, 10e6])("first speed after a 16 KB first chunk is within 20%% of %d B/s", (rate) => {
    const store = createProgressStore();
    store.set(16384, 1e9);
    let done = 16384;
    let first: number | null = null;
    for (let t = 0; t < 4000 && first === null; t += 100) {
      done += rate / 10;
      store.set(done, 1e9);
      vi.advanceTimersByTime(100);
      first = store.getSnapshot().bytesPerSec;
    }
    expect(first).not.toBeNull();
    expect(Math.abs(first! - rate) / rate).toBeLessThan(0.2);
  });
  it("paused shows no speed or ETA, resume brings them back, reset clears paused", () => {
    const store = createProgressStore();
    const done = feed(store, 1e6, 5000, 1e9);
    expect(store.getSnapshot().bytesPerSec).not.toBeNull();
    store.setPaused(true);
    expect(store.getSnapshot()).toMatchObject({ paused: true, bytesPerSec: null, etaSec: null });
    vi.advanceTimersByTime(3000);
    store.set(done, 1e9);
    vi.advanceTimersByTime(500);
    expect(store.getSnapshot()).toMatchObject({ paused: true, bytesPerSec: null, etaSec: null });
    store.setPaused(false);
    feed(store, 1e6, 3000, 1e9, done);
    expect(store.getSnapshot()).toMatchObject({ paused: false });
    expect(store.getSnapshot().bytesPerSec).not.toBeNull();
    store.setPaused(true);
    store.reset();
    expect(store.getSnapshot().paused).toBe(false);
  });
});
