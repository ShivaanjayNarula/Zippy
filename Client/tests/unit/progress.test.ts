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
    store.set(100);
    vi.advanceTimersByTime(500);
    expect(store.getSnapshot()).toBe(100);
  });

  it("notifies at most 10 times a second", () => {
    const store = createProgressStore();
    const listener = vi.fn();
    store.subscribe(listener);
    for (let t = 1; t <= 1000; t++) {
      store.set(t / 10);
      vi.advanceTimersByTime(1);
    }
    expect(listener.mock.calls.length).toBeGreaterThan(0);
    expect(listener.mock.calls.length).toBeLessThanOrEqual(10);
  });

  it("always delivers the final value", () => {
    const store = createProgressStore();
    store.set(37);
    store.set(100);
    vi.advanceTimersByTime(1000);
    expect(store.getSnapshot()).toBe(100);
  });

  it("resets to 0, notifies, and stops notifying after unsubscribe", () => {
    const store = createProgressStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    store.set(50);
    vi.advanceTimersByTime(500);
    listener.mockClear();
    store.reset();
    expect(store.getSnapshot()).toBe(0);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    store.set(60);
    vi.advanceTimersByTime(500);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
