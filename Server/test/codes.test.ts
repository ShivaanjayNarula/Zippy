import type { AddressInfo } from "node:net";
import { pino } from "pino";
import { io as connect, type Socket } from "socket.io-client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createCodes, isCode } from "../src/codes.js";
import { CODE_EXPIRY_MS } from "../src/config.js";
import { createServer } from "../src/server.js";

const ORIGIN = "http://localhost:3000";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const CODE = /^ZIP-[0-9A-HJKMNP-TV-Z]{4}$/;

type Err = { code: string; message: string; event: string };
type Sig = { from: string; data: unknown };

let app: ReturnType<typeof createServer> | undefined;
let url = "";
let sockets: Socket[] = [];
let raw: string[] = [];

async function setup(opts: { trustProxy?: boolean } = {}) {
  raw = [];
  const logger = pino({ level: "debug" }, { write: (l: string) => void raw.push(l) });
  app = createServer({ corsOrigins: [ORIGIN], logger, ...opts });
  await new Promise<void>((r) => app!.httpServer.listen(0, r));
  url = `http://localhost:${(app.httpServer.address() as AddressInfo).port}`;
}

/** Connects, registers with `details` and resolves with the socket and the issued code (undefined if none arrives). */
async function user(token: string, secret?: string, headers: Record<string, string> = {}) {
  const c = connect(url, { forceNew: true, reconnection: false, transports: ["websocket"], extraHeaders: { Origin: ORIGIN, ...headers } });
  sockets.push(c);
  const errors: Err[] = [];
  const signals: Sig[] = [];
  c.on("error", (e: Err) => errors.push(e));
  c.on("signal", (s: Sig) => signals.push(s));
  await new Promise<void>((r) => c.on("connect", r));
  const registered = new Promise<string | undefined>((r) => {
    c.once("registered", (d: { code: string }) => r(d.code));
    setTimeout(() => r(undefined), 300);
  });
  c.emit("details", { uniqueId: token, ...(secret === undefined ? {} : { secret }) });
  return { c, errors, signals, code: await registered };
}

afterEach(async () => {
  vi.useRealTimers();
  sockets.forEach((c) => c.close());
  sockets = [];
  await app?.io.close();
  app = undefined;
});

describe("codes module", () => {
  it("isCode accepts only ZIP- plus 4 Crockford characters", () => {
    expect(isCode("ZIP-7K4Q")).toBe(true);
    for (const bad of ["zip-7k4q", "ZIP-7K4", "ZIP-7K4QQ", "ZIP-7K4I", "ZIP-7K4O", "ZIP-7K4L", "ZIP-7K4U", "7K4Q", "abcDEF1234"]) expect(isCode(bad)).toBe(false);
  });

  it("issues unique codes, and reuses an expired code only after 10 minutes", () => {
    vi.useFakeTimers();
    const codes = createCodes(CODE_EXPIRY_MS);
    const seen = new Set<string>();
    for (let i = 0; i < 500; i++) seen.add(codes.issue(`t${i}`, undefined)!);
    expect(seen.size).toBe(500);
    const code = codes.codeOf("t0")!;
    codes.release("t0");
    vi.advanceTimersByTime(CODE_EXPIRY_MS - 1);
    expect(codes.lookup(code)).toEqual({ token: "t0", expired: true });
    vi.advanceTimersByTime(1);
    expect(codes.lookup(code)).toBeUndefined();
    expect(codes.codeOf("t0")).toBeUndefined();
  });

  it("a code is issued again after the same token and secret return in time", () => {
    vi.useFakeTimers();
    const codes = createCodes(CODE_EXPIRY_MS);
    const code = codes.issue("t", "s")!;
    codes.release("t");
    vi.advanceTimersByTime(CODE_EXPIRY_MS / 2);
    expect(codes.issue("t", "s")).toBe(code);
    expect(codes.lookup(code)?.expired).toBe(false);
    vi.advanceTimersByTime(CODE_EXPIRY_MS * 2);
    expect(codes.lookup(code)?.expired).toBe(false);
  });
});

describe("expired-code cap", () => {
  it("at the cap a released code is dropped at once, and the count recovers after expiry and reclaim", () => {
    vi.useFakeTimers();
    const cap = 3;
    const codes = createCodes(CODE_EXPIRY_MS, cap);
    const issued = Array.from({ length: 6 }, (_, i) => codes.issue(`t${i}`, `s${i}`)!);
    for (let i = 0; i < 6; i++) codes.release(`t${i}`);
    for (let i = 0; i < cap; i++) expect(codes.lookup(issued[i])).toEqual({ token: `t${i}`, expired: true });
    for (let i = cap; i < 6; i++) expect(codes.lookup(issued[i])).toBeUndefined();
    const stored = () => issued.filter((c) => codes.lookup(c)).length;
    expect(stored()).toBe(cap);
    vi.advanceTimersByTime(CODE_EXPIRY_MS);
    expect(stored()).toBe(0);
    const again = Array.from({ length: 5 }, (_, i) => codes.issue(`u${i}`, `s${i}`)!);
    again.forEach((_, i) => codes.release(`u${i}`));
    expect(again.filter((c) => codes.lookup(c)).length).toBe(cap);
    expect(codes.issue("u0", "s0")).toBe(again[0]); // reclaim frees a slot
    codes.release("u0");
    expect(codes.lookup(again[0])).toEqual({ token: "u0", expired: true });
    expect(again.filter((c) => codes.lookup(c)).length).toBe(cap);
  });
});

describe("room codes over the socket", () => {
  it("details is answered with registered {code} in ZIP-XXXX form, unique per live page", async () => {
    await setup();
    const users = await Promise.all(["tok-aaaaaa1", "tok-aaaaaa2", "tok-aaaaaa3"].map((t) => user(t, `sec-${t}`)));
    const codes = users.map((u) => u.code);
    codes.forEach((c) => expect(c).toMatch(CODE));
    expect(new Set(codes).size).toBe(3);
  });

  it("the same token and secret reconnecting keeps the code", async () => {
    await setup();
    const a1 = await user("tok-keep-0001", "secret-1");
    a1.c.close();
    await wait(100);
    const a2 = await user("tok-keep-0001", "secret-1");
    expect(a2.code).toBe(a1.code);
  });

  it("signal to a code routes, and from is the sender's code (code to code)", async () => {
    await setup();
    const a = await user("tok-aaaaaa-01", "sa");
    const b = await user("tok-bbbbbb-02", "sb");
    a.c.emit("signal", { to: b.code, data: { type: "offer" } });
    await wait(100);
    expect(b.signals).toEqual([{ from: a.code, data: { type: "offer" } }]);
    b.c.emit("signal", { to: a.code, data: { type: "answer" } });
    await wait(100);
    expect(a.signals).toEqual([{ from: b.code, data: { type: "answer" } }]);
  });

  it("an old client pairing by tokens still works: from is the token", async () => {
    await setup();
    const a = await user("tok-oldaaa-01");
    const b = await user("tok-oldbbb-02");
    a.c.emit("signal", { to: "tok-oldbbb-02", data: { n: 1 } });
    await wait(100);
    expect(b.signals).toEqual([{ from: "tok-oldaaa-01", data: { n: 1 } }]);
    b.c.emit("signal", { to: "tok-oldaaa-01", data: { n: 2 } });
    await wait(100);
    expect(a.signals).toEqual([{ from: "tok-oldbbb-02", data: { n: 2 } }]);
  });

  it("a code dialled by a client works for a mix: dialling a token, from stays a token", async () => {
    await setup();
    const a = await user("tok-mixaaa-01", "sa");
    const b = await user("tok-mixbbb-02", "sb");
    a.c.emit("signal", { to: "tok-mixbbb-02", data: {} });
    await wait(100);
    expect(b.signals[0].from).toBe("tok-mixaaa-01");
  });

  it("an unknown code gets PEER_NOT_FOUND", async () => {
    await setup();
    const a = await user("tok-unknown-01", "sa");
    a.c.emit("signal", { to: "ZIP-0000", data: {} });
    await wait(100);
    expect(a.errors.map((e) => e.code)).toEqual(["PEER_NOT_FOUND"]);
  });

  it("a code whose page closed gets CODE_EXPIRED", async () => {
    await setup();
    const a = await user("tok-expire-a01", "sa");
    const b = await user("tok-expire-b02", "sb");
    b.c.close();
    await wait(150);
    a.c.emit("signal", { to: b.code, data: {} });
    await wait(100);
    expect(a.errors).toEqual([{ code: "CODE_EXPIRED", message: expect.any(String), event: "signal" }]);
  });

  it("20 failed code lookups per IP per minute, then RATE_LIMITED", async () => {
    await setup();
    const a = await user("tok-limit-a001", "sa");
    for (let i = 0; i < 21; i++) {
      a.c.emit("signal", { to: "ZIP-0000", data: {} });
      if (i % 5 === 4) await wait(300); // stay inside the per-socket bucket
    }
    await wait(300);
    const codes = a.errors.map((e) => e.code);
    expect(codes.filter((c) => c === "PEER_NOT_FOUND")).toHaveLength(20);
    expect(codes.filter((c) => c === "RATE_LIMITED")).toHaveLength(1);
    const b = await user("tok-limit-b002", "sb");
    a.c.emit("signal", { to: b.code, data: {} });
    await wait(100);
    expect(b.signals).toEqual([]);
    expect(a.errors.at(-1)?.code).toBe("RATE_LIMITED");
  });

  // One new connection per guess, so each can carry its own headers.
  const guess = async (i: number, headers: Record<string, string>) => {
    const u = await user(`tok-guess-${i}`, `sec-${i}`, headers);
    const error = new Promise<Err>((r) => u.c.once("error", r));
    u.c.emit("signal", { to: "ZIP-0000", data: {} });
    return (await error).code;
  };
  const twentyOne = async (headers: (i: number) => Record<string, string>) => {
    const got: string[] = [];
    for (let i = 0; i < 21; i++) got.push(await guess(i, headers(i)));
    return got;
  };
  const limitedAfter20 = [...Array<string>(20).fill("PEER_NOT_FOUND"), "RATE_LIMITED"];

  it("with trustProxy, a new fake X-Forwarded-For each time does not get past the lookup limit on CF-Connecting-IP", async () => {
    await setup({ trustProxy: true });
    expect(await twentyOne((i) => ({ "CF-Connecting-IP": "203.0.113.5", "X-Forwarded-For": `10.0.0.${i}` }))).toEqual(limitedAfter20);
    expect(raw.join("")).not.toContain("203.0.113.5");
  });

  it("with trustProxy different CF-Connecting-IP values with the same X-Forwarded-For do not share the lookup limit", async () => {
    await setup({ trustProxy: true });
    const xff = { "X-Forwarded-For": "1.1.1.1" };
    await twentyOne(() => ({ "CF-Connecting-IP": "203.0.113.5", ...xff }));
    expect(await guess(21, { "CF-Connecting-IP": "203.0.113.6", ...xff })).toBe("PEER_NOT_FOUND");
  });

  it("with trustProxy and no CF-Connecting-IP the lookup limit keys on the first X-Forwarded-For entry", async () => {
    await setup({ trustProxy: true });
    expect(await twentyOne((i) => ({ "X-Forwarded-For": `1.1.1.1, 10.0.0.${i}` }))).toEqual(limitedAfter20);
    expect(await guess(21, { "X-Forwarded-For": "2.2.2.2" })).toBe("PEER_NOT_FOUND");
  });

  it("with trustProxy and neither header the lookup limit keys on the socket address", async () => {
    await setup({ trustProxy: true });
    expect(await twentyOne(() => ({}))).toEqual(limitedAfter20);
    expect(await guess(21, { "CF-Connecting-IP": "203.0.113.5" })).toBe("PEER_NOT_FOUND");
  });

  it("without trustProxy CF-Connecting-IP is ignored by the lookup limit", async () => {
    await setup();
    expect(await twentyOne((i) => ({ "CF-Connecting-IP": `10.0.1.${i}` }))).toEqual(limitedAfter20);
  });

  it("nothing logs codes, tokens or secrets", async () => {
    await setup();
    const a = await user("tok-logaaa-private", "sec-private-AAA");
    const b = await user("tok-logbbb-private", "sec-private-BBB");
    a.c.emit("signal", { to: b.code, data: {} });
    a.c.emit("signal", { to: "ZIP-0000", data: {} });
    b.c.close();
    await wait(150);
    a.c.emit("decline", { to: b.code, reason: "declined" });
    await wait(150);
    const text = raw.join("");
    expect(raw.length).toBeGreaterThan(0);
    for (const s of [a.code!, b.code!, "ZIP-0000", "tok-logaaa-private", "tok-logbbb-private", "sec-private-AAA", "sec-private-BBB"]) expect(text).not.toContain(s);
  });
});
