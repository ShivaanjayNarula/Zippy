import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startKeepAlive } from "@/lib/useKeepAlive";

type Handler = (e?: unknown) => void;

function fakeTarget() {
  const map = new Map<string, Set<Handler>>();
  return {
    addEventListener: (t: string, h: Handler) => void (map.get(t) ?? map.set(t, new Set()).get(t)!).add(h),
    removeEventListener: (t: string, h: Handler) => void map.get(t)?.delete(h),
    emit: (t: string, e?: unknown) => map.get(t)?.forEach((h) => h(e)),
    count: (t: string) => map.get(t)?.size ?? 0,
  };
}

function fakeSentinel() {
  const target = fakeTarget();
  return { ...target, release: vi.fn(() => Promise.resolve()) };
}

const KEYS = ["navigator", "document", "window"] as const;
const saved = new Map<string, PropertyDescriptor | undefined>();
const flush = () => new Promise((r) => setTimeout(r, 0));

let doc: ReturnType<typeof fakeTarget> & { visibilityState: string };
let win: ReturnType<typeof fakeTarget>;

function setGlobal(key: string, value: unknown) {
  Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
}

beforeEach(() => {
  for (const k of KEYS) saved.set(k, Object.getOwnPropertyDescriptor(globalThis, k));
  doc = { ...fakeTarget(), visibilityState: "visible" };
  win = fakeTarget();
  setGlobal("document", doc);
  setGlobal("window", win);
});

afterEach(() => {
  for (const k of KEYS) {
    const d = saved.get(k);
    if (d) Object.defineProperty(globalThis, k, d);
    else delete (globalThis as Record<string, unknown>)[k];
  }
});

function withWakeLock(request: () => Promise<unknown>) {
  setGlobal("navigator", { wakeLock: { request: vi.fn(request) } });
  return (globalThis.navigator as unknown as { wakeLock: { request: ReturnType<typeof vi.fn> } }).wakeLock.request;
}

describe("startKeepAlive", () => {
  it("requests a screen wake lock on start", async () => {
    const request = withWakeLock(() => Promise.resolve(fakeSentinel()));
    const stop = startKeepAlive();
    await flush();
    expect(request).toHaveBeenCalledWith("screen");
    stop();
  });

  it("re-requests on visible after the browser drops the lock, not while hidden", async () => {
    const sentinels: ReturnType<typeof fakeSentinel>[] = [];
    const request = withWakeLock(() => {
      const s = fakeSentinel();
      sentinels.push(s);
      return Promise.resolve(s);
    });
    const stop = startKeepAlive();
    await flush();
    expect(request).toHaveBeenCalledTimes(1);

    sentinels[0].emit("release");
    doc.visibilityState = "hidden";
    doc.emit("visibilitychange");
    await flush();
    expect(request).toHaveBeenCalledTimes(1);

    doc.visibilityState = "visible";
    doc.emit("visibilitychange");
    await flush();
    expect(request).toHaveBeenCalledTimes(2);
    stop();
  });

  it("does not request again while a lock is still held", async () => {
    const request = withWakeLock(() => Promise.resolve(fakeSentinel()));
    const stop = startKeepAlive();
    await flush();
    doc.emit("visibilitychange");
    await flush();
    expect(request).toHaveBeenCalledTimes(1);
    stop();
  });

  it("is a no-op without navigator.wakeLock but still guards unload", () => {
    setGlobal("navigator", {});
    const stop = startKeepAlive();
    expect(win.count("beforeunload")).toBe(1);
    stop();
    expect(win.count("beforeunload")).toBe(0);
  });

  it("ignores a rejected request", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    withWakeLock(() => Promise.reject(new Error("NotAllowedError")));
    const stop = startKeepAlive();
    await flush();
    await flush();
    process.off("unhandledRejection", unhandled);
    expect(unhandled).not.toHaveBeenCalled();
    stop();
  });

  it("beforeunload calls preventDefault and sets returnValue", () => {
    setGlobal("navigator", {});
    const stop = startKeepAlive();
    const e = { preventDefault: vi.fn(), returnValue: "x" };
    win.emit("beforeunload", e);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(e.returnValue).toBe("");
    stop();
  });

  it("cleanup removes both listeners and releases the held sentinel", async () => {
    const s = fakeSentinel();
    withWakeLock(() => Promise.resolve(s));
    const stop = startKeepAlive();
    await flush();
    expect(doc.count("visibilitychange")).toBe(1);
    expect(win.count("beforeunload")).toBe(1);
    stop();
    expect(doc.count("visibilitychange")).toBe(0);
    expect(win.count("beforeunload")).toBe(0);
    expect(s.release).toHaveBeenCalledTimes(1);
  });

  it("releases at once a lock that resolves after cleanup", async () => {
    const s = fakeSentinel();
    let resolve!: (v: unknown) => void;
    withWakeLock(() => new Promise((r) => (resolve = r)));
    const stop = startKeepAlive();
    stop();
    resolve(s);
    await flush();
    expect(s.release).toHaveBeenCalledTimes(1);
  });

  it("visible while the first request is pending starts no second request; cleanup releases the late lock", async () => {
    const s = fakeSentinel();
    let resolve!: (v: unknown) => void;
    const request = withWakeLock(() => new Promise((r) => (resolve = r)));
    const stop = startKeepAlive();
    doc.emit("visibilitychange");
    expect(request).toHaveBeenCalledTimes(1);
    stop();
    resolve(s);
    await flush();
    expect(s.release).toHaveBeenCalledTimes(1);
  });
});
