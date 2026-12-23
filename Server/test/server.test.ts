import type { AddressInfo } from "node:net";
import { io as connect, type Socket } from "socket.io-client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ClientToServerEvents, IceServersResponse, ServerToClientEvents } from "../../shared/protocol.js";
import { parseCorsOrigins, parseIceServers, STUN_SERVERS } from "../src/config.js";
import { createTokenBucket } from "../src/rateLimit.js";
import { createServer } from "../src/server.js";

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;

let app: ReturnType<typeof createServer>;
let url: string;
let clients: Client[] = [];

const ORIGIN = "http://localhost:3000";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function client(uniqueId?: string): Promise<Client> {
  const c: Client = connect(url, { forceNew: true, transports: ["websocket"], extraHeaders: { Origin: ORIGIN } });
  clients.push(c);
  await new Promise<void>((r) => c.on("connect", r));
  if (uniqueId) {
    c.emit("details", { socketId: c.id!, uniqueId });
    await wait(50);
  }
  return c;
}

const once = <T>(c: Client, ev: "signaling" | "callAccepted") =>
  new Promise<T>((r) => (c as Socket).once(ev, r));

async function start(corsOrigins: string[]) {
  app = createServer({ corsOrigins });
  await new Promise<void>((r) => app.httpServer.listen(0, r));
  url = `http://localhost:${(app.httpServer.address() as AddressInfo).port}`;
}

const attempt = (transports: string[], origin?: string) =>
  new Promise<"connected" | "refused">((resolve) => {
    const c: Client = connect(url, {
      forceNew: true,
      reconnection: false,
      transports,
      extraHeaders: origin ? { Origin: origin } : {},
    });
    clients.push(c);
    c.on("connect", () => resolve("connected"));
    c.on("connect_error", () => resolve("refused"));
  });

beforeEach(() => start([ORIGIN]));

afterEach(async () => {
  clients.forEach((c) => c.close());
  clients = [];
  await app.io.close();
});

describe("signaling server", () => {
  it("GET / returns hello", async () => {
    const res = await fetch(url);
    expect(await res.text()).toBe("hello from server");
  });

  it("send-signal relays signaling to the token's socket", async () => {
    const a = await client("A");
    const b = await client("B");
    const got = once<unknown>(b, "signaling");
    a.emit("send-signal", { from: "A", signalData: { x: 1 }, to: "B" });
    expect(await got).toEqual({ from: "A", signalData: { x: 1 }, to: "B" });
  });

  it("accept-signal relays callAccepted", async () => {
    const a = await client("A");
    const b = await client("B");
    const got = once<unknown>(a, "callAccepted");
    b.emit("accept-signal", { signalData: { y: 2 }, to: "A" });
    expect(await got).toEqual({ signalData: { y: 2 }, to: "A" });
  });

  it("unknown token delivers nothing", async () => {
    const a = await client("A");
    const b = await client("B");
    let received = false;
    (b as Socket).on("signaling", () => (received = true));
    (a as Socket).on("signaling", () => (received = true));
    a.emit("send-signal", { from: "A", signalData: {}, to: "nobody" });
    await wait(150);
    expect(received).toBe(false);
  });

  it("B11: a late disconnect of the old socket keeps the reconnected token", async () => {
    const old = await client("A");
    const fresh = await client("A");
    const b = await client("B");
    old.close();
    await wait(150);
    const got = once<unknown>(fresh, "signaling");
    b.emit("send-signal", { from: "B", signalData: {}, to: "A" });
    expect(await got).toEqual({ from: "B", signalData: {}, to: "A" });
  });

  it("details with a new token re-registers the socket under it", async () => {
    const a = await client("A");
    const b = await client("B");
    a.emit("details", { socketId: a.id!, uniqueId: "A2" });
    await wait(50);
    const got = once<unknown>(a, "signaling");
    b.emit("send-signal", { from: "B", signalData: {}, to: "A2" });
    expect(await got).toEqual({ from: "B", signalData: {}, to: "A2" });
  });

  it("signaling reaches only the target socket", async () => {
    const a = await client("A");
    const b = await client("B");
    const c = await client("C");
    let leaked = false;
    (c as Socket).on("signaling", () => (leaked = true));
    (a as Socket).on("signaling", () => (leaked = true));
    const got = once<unknown>(b, "signaling");
    a.emit("send-signal", { from: "A", signalData: {}, to: "B" });
    await got;
    await wait(100);
    expect(leaked).toBe(false);
  });
});

describe("CORS allowlist", () => {
  const BAD = "http://evil.test";

  for (const transports of [["websocket"], ["polling"]]) {
    it(`listed origin connects over ${transports[0]}`, async () => {
      expect(await attempt(transports, ORIGIN)).toBe("connected");
    });

    it(`unlisted origin is refused over ${transports[0]} and never reaches connection`, async () => {
      let seen = 0;
      app.io.on("connection", () => seen++);
      expect(await attempt(transports, BAD)).toBe("refused");
      await wait(100);
      expect(seen).toBe(0);
    });

    it(`missing Origin is refused over ${transports[0]}`, async () => {
      let seen = 0;
      app.io.on("connection", () => seen++);
      expect(await attempt(transports)).toBe("refused");
      await wait(100);
      expect(seen).toBe(0);
    });
  }

  it("HTTP from an unlisted origin gets 403", async () => {
    const res = await fetch(url, { headers: { Origin: BAD } });
    expect(res.status).toBe(403);
  });

  it("HTTP without Origin gets 200", async () => {
    expect((await fetch(url)).status).toBe(200);
  });

  it("HTTP from a listed origin gets 200 and the CORS header", async () => {
    const res = await fetch(url, { headers: { Origin: ORIGIN } });
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe(ORIGIN);
  });

  it("preflight: unlisted origin gets 403 without CORS header, listed origin gets 2xx with it", async () => {
    const preflight = (origin: string) =>
      fetch(url, { method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "GET" } });
    const bad = await preflight(BAD);
    expect(bad.status).toBe(403);
    expect(bad.headers.get("access-control-allow-origin")).toBeNull();
    const ok = await preflight(ORIGIN);
    expect(ok.status).toBeGreaterThanOrEqual(200);
    expect(ok.status).toBeLessThan(300);
    expect(ok.headers.get("access-control-allow-origin")).toBe(ORIGIN);
  });
});

describe("parseCorsOrigins", () => {
  const DEFAULT = ["http://localhost:3000"];

  it("unset or empty gives the localhost default", () => {
    expect(parseCorsOrigins(undefined)).toEqual(DEFAULT);
    expect(parseCorsOrigins("")).toEqual(DEFAULT);
  });

  it("only separators and spaces gives the default", () => {
    expect(parseCorsOrigins(" , ,")).toEqual(DEFAULT);
  });

  it("trims spaces, strips trailing slashes, lowercases", () => {
    expect(parseCorsOrigins("  https://a.test  ")).toEqual(["https://a.test"]);
    expect(parseCorsOrigins("https://a.test/")).toEqual(["https://a.test"]);
    expect(parseCorsOrigins("https://a.test//")).toEqual(["https://a.test"]);
    expect(parseCorsOrigins("HTTPS://Zippy-Iota.Vercel.app")).toEqual(["https://zippy-iota.vercel.app"]);
  });

  it("keeps several entries in order and drops empty ones", () => {
    expect(parseCorsOrigins("https://A.test/, ,http://b.test:3000/ ,")).toEqual([
      "https://a.test",
      "http://b.test:3000",
    ]);
  });

  it("B16: a slash-and-capitals entry still allows the browser's Origin", async () => {
    await app.io.close();
    await start(parseCorsOrigins("https://Zippy-Iota.vercel.app/"));
    const origin = "https://zippy-iota.vercel.app";
    const result = await attempt(["websocket"], origin);
    expect(result).toBe("connected");
    expect((await fetch(url, { headers: { Origin: origin } })).status).toBe(200);
  });
});

describe("parseIceServers", () => {
  const TURN = { TURN_URLS: "turn:a.test:80, turns:a.test:443?transport=tcp ,", TURN_USERNAME: "u", TURN_CREDENTIAL: "c" };

  it("no TURN env gives STUN only", () => {
    expect(parseIceServers({})).toEqual(STUN_SERVERS);
  });

  it("all three set gives STUN plus one TURN entry with the comma list", () => {
    expect(parseIceServers(TURN)).toEqual([
      ...STUN_SERVERS,
      { urls: ["turn:a.test:80", "turns:a.test:443?transport=tcp"], username: "u", credential: "c" },
    ]);
  });

  it.each(["TURN_URLS", "TURN_USERNAME", "TURN_CREDENTIAL"])("missing or empty %s gives STUN only", (key) => {
    expect(parseIceServers({ ...TURN, [key]: undefined })).toEqual(STUN_SERVERS);
    expect(parseIceServers({ ...TURN, [key]: "" })).toEqual(STUN_SERVERS);
  });
});

describe("ice-servers", () => {
  const ask = (c: Client) => new Promise<IceServersResponse>((r) => (c as Socket).emit("ice-servers", r));

  it("acks STUN only with a ttl when no TURN is configured", async () => {
    const res = await ask(await client());
    expect(res).toEqual({ iceServers: STUN_SERVERS, ttl: 3600 });
  });

  it("acks the configured servers", async () => {
    await app.io.close();
    const configured = [...STUN_SERVERS, { urls: ["turn:a.test:80"], username: "u", credential: "c" }];
    app = createServer({ corsOrigins: [ORIGIN], iceServers: configured });
    await new Promise<void>((r) => app.httpServer.listen(0, r));
    url = `http://localhost:${(app.httpServer.address() as AddressInfo).port}`;
    expect((await ask(await client())).iceServers).toEqual(configured);
  });

  it("the 11th call within 60 s gets STUN only; another socket is not limited", async () => {
    await app.io.close();
    const configured = [...STUN_SERVERS, { urls: "turn:a.test:80", username: "u", credential: "c" }];
    app = createServer({ corsOrigins: [ORIGIN], iceServers: configured });
    await new Promise<void>((r) => app.httpServer.listen(0, r));
    url = `http://localhost:${(app.httpServer.address() as AddressInfo).port}`;
    const a = await client();
    for (let i = 0; i < 10; i++) expect((await ask(a)).iceServers).toEqual(configured);
    expect((await ask(a)).iceServers).toEqual(STUN_SERVERS);
    expect((await ask(await client())).iceServers).toEqual(configured);
  });

  it("a call without an ack function does not crash the server", async () => {
    const a = await client();
    (a as Socket).emit("ice-servers");
    expect((await ask(a)).iceServers).toEqual(STUN_SERVERS);
  });
});

describe("trickle relay", () => {
  it("relays many send-signal and accept-signal messages in order", async () => {
    const a = await client("A");
    const b = await client("B");
    const fromA: unknown[] = [];
    const fromB: unknown[] = [];
    (b as Socket).on("signaling", (d) => fromA.push(d.signalData));
    (a as Socket).on("callAccepted", (d) => fromB.push(d.signalData));
    for (let i = 0; i < 30; i++) {
      a.emit("send-signal", { from: "A", signalData: { n: i }, to: "B" });
      b.emit("accept-signal", { signalData: { n: i }, to: "A" });
    }
    await wait(300);
    const expected = Array.from({ length: 30 }, (_, n) => ({ n }));
    expect(fromA).toEqual(expected);
    expect(fromB).toEqual(expected);
  });
});

describe("registry cleanup (2.2)", () => {
  const sizes = () => [app.registry.userIdMap.size, app.registry.uniqueIdMap.size, app.registry.secretMap.size];

  it("disconnect empties both maps for one token", async () => {
    const a = await client("A");
    expect(sizes()).toEqual([1, 1, 0]);
    a.close();
    await wait(150);
    expect(sizes()).toEqual([0, 0, 0]);
  });

  it("a socket that sent details twice leaves no entry, and only its latest token routes", async () => {
    const a = await client("A");
    const b = await client("B");
    a.emit("details", { socketId: a.id!, uniqueId: "A2" });
    await wait(50);
    expect(app.registry.uniqueIdMap.has("A")).toBe(false);
    expect(app.registry.uniqueIdMap.get("A2")).toBe(a.id);

    let oldRouted = false;
    (a as Socket).on("signaling", () => (oldRouted = true));
    b.emit("send-signal", { from: "B", signalData: {}, to: "A" });
    await wait(100);
    expect(oldRouted).toBe(false);
    const got = once<unknown>(a, "signaling");
    b.emit("send-signal", { from: "B", signalData: {}, to: "A2" });
    await got;

    a.close();
    b.close();
    await wait(150);
    expect(sizes()).toEqual([0, 0, 0]);
  });

  it("B11: old socket closing after the new one registered leaves only the fresh socket, then nothing", async () => {
    const old = await client("A");
    const fresh = await client("A");
    old.close();
    await wait(150);
    expect([...app.registry.userIdMap]).toEqual([[fresh.id, "A"]]);
    expect([...app.registry.uniqueIdMap]).toEqual([["A", fresh.id]]);
    fresh.close();
    await wait(150);
    expect(sizes()).toEqual([0, 0, 0]);
  });

  it("joinRoom and message get no reply and change nothing", async () => {
    const a = await client("A");
    const events: string[] = [];
    (a as Socket).onAny((ev) => events.push(ev));
    (a as Socket).emit("joinRoom", 1);
    (a as Socket).emit("message", "hi");
    await wait(150);
    expect(events).toEqual([]);
    expect([...app.registry.userIdMap]).toEqual([[a.id, "A"]]);
    expect([...app.registry.uniqueIdMap]).toEqual([["A", a.id]]);
  });
});

describe("validation and errors (2.4)", () => {
  type Err = { code: string; message: string; event?: string };
  const errors = (c: Client) => {
    const got: Err[] = [];
    (c as Socket).on("error", (e: Err) => got.push(e));
    return got;
  };
  const withSecret = async (uniqueId: string, secret?: string) => {
    const c = await client();
    c.emit("details", { uniqueId, ...(secret === undefined ? {} : { secret }) });
    await wait(50);
    return c;
  };

  it.each([
    ["details", undefined],
    ["details", "x"],
    ["details", {}],
    ["details", { uniqueId: 5 }],
    ["details", { uniqueId: "" }],
    ["details", { uniqueId: "x".repeat(65) }],
    ["details", { uniqueId: "A", secret: 7 }],
    ["details", { uniqueId: "A", secret: "" }],
    ["signal", null],
    ["signal", { to: "B" }],
    ["signal", { to: 5, data: {} }],
    ["signal", { to: "B", data: "str" }],
    ["signal", { to: "B", data: null }],
    ["send-signal", { to: "B", signalData: [] }],
    ["send-signal", { to: "B" }],
    ["accept-signal", { to: "", signalData: {} }],
    ["accept-signal", 42],
  ])("%s with %j gets INVALID_PAYLOAD", async (event, payload) => {
    const a = await client("A");
    await client("B");
    const got = errors(a);
    (a as Socket).emit(event, payload);
    await wait(100);
    expect(got).toEqual([{ code: "INVALID_PAYLOAD", message: expect.any(String), event }]);
  });

  it("a signal from a socket that never registered gets INVALID_PAYLOAD", async () => {
    await client("B");
    const x = await client();
    const got = errors(x);
    x.emit("signal", { to: "B", data: {} });
    await wait(100);
    expect(got.map((e) => e.code)).toEqual(["INVALID_PAYLOAD"]);
  });

  it.each([
    ["signal", { to: "nobody", data: {} }],
    ["send-signal", { to: "nobody", signalData: {} }],
    ["accept-signal", { to: "nobody", signalData: {} }],
  ])("%s to an unknown token gets PEER_NOT_FOUND", async (event, payload) => {
    const a = await client("A");
    const got = errors(a);
    (a as Socket).emit(event, payload);
    await wait(100);
    expect(got).toEqual([{ code: "PEER_NOT_FOUND", message: expect.any(String), event }]);
  });

  it("a signal to a token whose socket disconnected gets PEER_NOT_FOUND", async () => {
    const a = await client("A");
    const b = await client("B");
    b.close();
    await wait(150);
    const got = errors(a);
    a.emit("signal", { to: "B", data: {} });
    await wait(100);
    expect(got.map((e) => e.code)).toEqual(["PEER_NOT_FOUND"]);
  });

  it("TOKEN_TAKEN: a different secret cannot take a live token, and the owner keeps it", async () => {
    const owner = await withSecret("A", "s1");
    const thief = await client();
    const got = errors(thief);
    thief.emit("details", { uniqueId: "A", secret: "s2" });
    await wait(100);
    expect(got.map((e) => e.code)).toEqual(["TOKEN_TAKEN"]);
    expect(app.registry.uniqueIdMap.get("A")).toBe(owner.id);
    expect(app.registry.userIdMap.has(thief.id!)).toBe(false);
  });

  it("the same secret reclaims a token held by a live older socket", async () => {
    const old = await withSecret("A", "s1");
    const fresh = await withSecret("A", "s1");
    expect(app.registry.uniqueIdMap.get("A")).toBe(fresh.id);
    const b = await client("B");
    const got = new Promise<unknown>((r) => (fresh as Socket).once("signal", r));
    b.emit("signal", { to: "A", data: { z: 1 } });
    expect(await got).toEqual({ from: "B", data: { z: 1 } });
    old.close();
    await wait(150);
    expect(app.registry.uniqueIdMap.get("A")).toBe(fresh.id);
  });

  it("secretMap: one entry while registered, none after disconnect; reclaim leaves one entry, then none", async () => {
    const sizes = () => [app.registry.userIdMap.size, app.registry.uniqueIdMap.size, app.registry.secretMap.size];
    const a = await withSecret("A", "s1");
    expect(sizes()).toEqual([1, 1, 1]);
    a.close();
    await wait(150);
    expect(sizes()).toEqual([0, 0, 0]);

    const old = await withSecret("A", "s1");
    const fresh = await withSecret("A", "s1");
    old.close();
    await wait(150);
    expect(sizes()).toEqual([1, 1, 1]);
    fresh.close();
    await wait(150);
    expect(sizes()).toEqual([0, 0, 0]);
  });

  it("a forged socketId in details has no effect", async () => {
    const victim = await client("V");
    const attacker = await client();
    attacker.emit("details", { socketId: victim.id!, uniqueId: "X" });
    await wait(50);
    expect(app.registry.uniqueIdMap.get("X")).toBe(attacker.id);
    expect(app.registry.uniqueIdMap.get("V")).toBe(victim.id);
    expect(app.registry.userIdMap.get(victim.id!)).toBe("V");
  });

  it("signal: from is the registered token, not the payload", async () => {
    const a = await client("A");
    const b = await client("B");
    const got = new Promise<unknown>((r) => (b as Socket).once("signal", r));
    (a as Socket).emit("signal", { to: "B", data: { n: 1 }, from: "FORGED" });
    expect(await got).toEqual({ from: "A", data: { n: 1 } });
  });

  it("send-signal: from is the registered token, not the payload", async () => {
    const a = await client("A");
    const b = await client("B");
    const got = once<unknown>(b, "signaling");
    (a as Socket).emit("send-signal", { from: "FORGED", signalData: { n: 1 }, to: "B" });
    expect(await got).toEqual({ from: "A", signalData: { n: 1 }, to: "B" });
  });

  it("signal relays signal to signal, and old names stay on old names", async () => {
    const a = await client("A");
    const b = await client("B");
    const seen: string[] = [];
    (b as Socket).onAny((ev) => seen.push(ev));
    const got = new Promise<unknown>((r) => (b as Socket).once("signal", r));
    a.emit("signal", { to: "B", data: { k: 1 } });
    await got;
    a.emit("send-signal", { from: "A", signalData: {}, to: "B" });
    await wait(100);
    expect(seen).toEqual(["signal", "signaling"]);
  });

  it("secrets are dropped on disconnect and re-register: a new owner with another secret is checked against it", async () => {
    const a = await withSecret("A", "s1");
    a.close();
    await wait(150);
    const c = await withSecret("A", "s2");
    const d = await client();
    const got = errors(d);
    d.emit("details", { uniqueId: "A", secret: "s1" });
    await wait(100);
    expect(got.map((e) => e.code)).toEqual(["TOKEN_TAKEN"]);
    expect(app.registry.uniqueIdMap.get("A")).toBe(c.id);
  });

  it("a no-secret details cannot take a token owned by a socket that registered with a secret", async () => {
    const owner = await withSecret("A", "s1");
    const thief = await client();
    const got = errors(thief);
    thief.emit("details", { uniqueId: "A" });
    await wait(100);
    expect(app.registry.uniqueIdMap.get("A")).toBe(owner.id);
    expect(got.map((e) => e.code)).toEqual(["TOKEN_TAKEN"]);
  });

  it("a secret-bearing details cannot take a token held by a live no-secret owner", async () => {
    const owner = await client("A");
    const thief = await client();
    const got = errors(thief);
    thief.emit("details", { uniqueId: "A", secret: "s1" });
    await wait(100);
    expect(app.registry.uniqueIdMap.get("A")).toBe(owner.id);
    expect(got.map((e) => e.code)).toEqual(["TOKEN_TAKEN"]);
  });

  it("old clients without a secret may still take a token held by another secretless socket", async () => {
    await client("A");
    const fresh = await client("A");
    expect(app.registry.uniqueIdMap.get("A")).toBe(fresh.id);
  });
});

describe("createTokenBucket", () => {
  it("allows capacity then refuses, and refills with the injected clock", () => {
    let t = 0;
    const allow = createTokenBucket(3, 2, () => t);
    expect([allow(), allow(), allow(), allow()]).toEqual([true, true, true, false]);
    t = 400;
    expect(allow()).toBe(false);
    t = 500;
    expect(allow()).toBe(true);
    expect(allow()).toBe(false);
    t = 1_000_000;
    expect([allow(), allow(), allow(), allow()]).toEqual([true, true, true, false]);
  });
});

describe("rate limiting (2.5)", () => {
  type Err = { code: string; message: string; event?: string };
  const errors = (c: Client) => {
    const got: Err[] = [];
    (c as Socket).on("error", (e: Err) => got.push(e));
    return got;
  };
  const restart = async (opts: { trustProxy?: boolean }) => {
    await app.io.close();
    app = createServer({ corsOrigins: [ORIGIN], ...opts });
    await new Promise<void>((r) => app.httpServer.listen(0, r));
    url = `http://localhost:${(app.httpServer.address() as AddressInfo).port}`;
  };
  const payload = (event: string, n: number) =>
    event === "signal" ? { to: "B", data: { n } }
    : event === "send-signal" ? { from: "A", signalData: { n }, to: "B" }
    : event === "accept-signal" ? { signalData: { n }, to: "B" }
    : { uniqueId: "A" };

  it("a burst of 1000 signal events relays about the bucket, one error, then disconnects", async () => {
    const a = await client("A");
    const b = await client("B");
    const got = errors(a);
    let relayed = 0;
    (b as Socket).on("signal", () => relayed++);
    const gone = new Promise<void>((r) => a.on("disconnect", () => r()));
    for (let i = 0; i < 1000; i++) (a as Socket).emit("signal", payload("signal", i));
    await gone;
    await wait(100);
    expect(relayed).toBeGreaterThanOrEqual(100);
    expect(relayed).toBeLessThan(120);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ code: "RATE_LIMITED", event: "signal" });
    expect(a.connected).toBe(false);
  });

  it.each(["signal", "send-signal", "accept-signal", "details"])("%s is limited with an error naming the event", async (event) => {
    const a = await client("A");
    await client("B");
    const got = errors(a);
    const gone = new Promise<void>((r) => a.on("disconnect", () => r()));
    for (let i = 0; i < 300; i++) (a as Socket).emit(event as "signal", payload(event, i) as never);
    await gone;
    expect(got.filter((e) => e.code === "RATE_LIMITED")).toEqual([{ code: "RATE_LIMITED", message: "Too many requests", event }]);
  });

  it("refill lets a socket send again; fewer than 50 drops do not disconnect", async () => {
    const a = await client("A");
    const b = await client("B");
    const got = errors(a);
    let relayed = 0;
    (b as Socket).on("signal", () => relayed++);
    for (let i = 0; i < 120; i++) (a as Socket).emit("signal", payload("signal", i));
    await wait(100);
    const first = relayed;
    expect(first).toBeGreaterThanOrEqual(100);
    expect(got).toHaveLength(1);
    await wait(600);
    for (let i = 0; i < 5; i++) (a as Socket).emit("signal", payload("signal", i));
    await wait(150);
    expect(relayed).toBe(first + 5);
    expect(a.connected).toBe(true);
  });

  it("a normal pairing (offer, 30 candidates, answer) is never limited", async () => {
    const a = await client("A");
    const b = await client("B");
    const ea = errors(a);
    const eb = errors(b);
    let atB = 0;
    let atA = 0;
    (b as Socket).on("signal", () => atB++);
    (a as Socket).on("signal", () => atA++);
    for (let i = 0; i < 32; i++) {
      (a as Socket).emit("signal", { to: "B", data: { n: i } });
      (b as Socket).emit("signal", { to: "A", data: { n: i } });
    }
    await wait(300);
    expect(atB).toBe(32);
    expect(atA).toBe(32);
    expect(ea).toEqual([]);
    expect(eb).toEqual([]);
  });

  it("ice-servers keeps its own limit and is not counted by the signaling bucket", async () => {
    const a = await client();
    const ask = () => new Promise<IceServersResponse>((r) => (a as Socket).emit("ice-servers", r));
    for (let i = 0; i < 12; i++) await ask();
    expect(a.connected).toBe(true);
  });

  describe("per-IP socket cap", () => {
    const raw = (headers: Record<string, string> = {}, transport = "websocket") => {
      const c: Client = connect(url, { forceNew: true, reconnection: false, transports: [transport], extraHeaders: { Origin: ORIGIN, ...headers } });
      clients.push(c);
      return c;
    };
    const fill = async (n: number, headers: Record<string, string> | ((i: number) => Record<string, string>) = {}, transport?: string) => {
      const cs: Client[] = [];
      for (let i = 0; i < n; i++) {
        const c = raw(typeof headers === "function" ? headers(i) : headers, transport);
        await new Promise<void>((r) => c.on("connect", r));
        cs.push(c);
      }
      return cs;
    };
    const refused = (c: Client) => {
      const got: Err[] = [];
      (c as Socket).on("error", (e: Err) => got.push(e));
      return new Promise<Err[]>((r) => c.on("disconnect", () => r(got)));
    };

    it("the 51st socket gets RATE_LIMITED connection and is disconnected; a freed slot works", async () => {
      const cs = await fill(50);
      const extra = raw();
      expect(await refused(extra)).toEqual([{ code: "RATE_LIMITED", message: "Too many connections", event: "connection" }]);
      cs[0].close();
      await wait(100);
      const again = raw();
      await new Promise<void>((r) => again.on("connect", r));
      await wait(150);
      expect(again.connected).toBe(true);
      expect(app.io.engine.clientsCount).toBeLessThanOrEqual(51);
    });

    it("after all sockets close the count restarts from zero", async () => {
      const cs = await fill(50);
      cs.forEach((c) => c.close());
      await wait(200);
      const again = await fill(50);
      await wait(100);
      expect(again.every((c) => c.connected)).toBe(true);
    });

    it("with trustProxy the first X-Forwarded-For entry is the key", async () => {
      await restart({ trustProxy: true });
      await fill(50, { "X-Forwarded-For": "1.1.1.1, 9.9.9.9" });
      const other = raw({ "X-Forwarded-For": "2.2.2.2" });
      await new Promise<void>((r) => other.on("connect", r));
      await wait(150);
      expect(other.connected).toBe(true);
      const same = raw({ "X-Forwarded-For": "1.1.1.1, 5.5.5.5" });
      expect((await refused(same))[0]?.code).toBe("RATE_LIMITED");
    });

    it.each(["websocket", "polling"])("with trustProxy, a new fake X-Forwarded-For each time does not get past the cap on CF-Connecting-IP (%s)", async (transport) => {
      await restart({ trustProxy: true });
      const headers = (i: number) => ({ "CF-Connecting-IP": "4.4.4.4", "X-Forwarded-For": `10.0.0.${i}` });
      await fill(50, headers, transport);
      expect((await refused(raw(headers(50), transport)))[0]?.code).toBe("RATE_LIMITED");
    });

    it("with trustProxy different CF-Connecting-IP values with the same X-Forwarded-For do not share the cap", async () => {
      await restart({ trustProxy: true });
      await fill(50, { "CF-Connecting-IP": "4.4.4.4", "X-Forwarded-For": "1.1.1.1" });
      const [other] = await fill(1, { "CF-Connecting-IP": "5.5.5.5", "X-Forwarded-For": "1.1.1.1" });
      await wait(150);
      expect(other.connected).toBe(true);
    });

    it("with trustProxy and neither header the socket address is the key", async () => {
      await restart({ trustProxy: true });
      await fill(50);
      expect((await refused(raw()))[0]?.code).toBe("RATE_LIMITED");
      const [other] = await fill(1, { "CF-Connecting-IP": "4.4.4.4" });
      await wait(150);
      expect(other.connected).toBe(true);
    });

    it("without trustProxy CF-Connecting-IP is ignored", async () => {
      await fill(50, (i) => ({ "CF-Connecting-IP": `10.0.1.${i}` }));
      expect((await refused(raw({ "CF-Connecting-IP": "3.3.3.3" })))[0]?.code).toBe("RATE_LIMITED");
    });

    it("without trustProxy X-Forwarded-For is ignored", async () => {
      await fill(50, { "X-Forwarded-For": "1.1.1.1" });
      const spoofed = raw({ "X-Forwarded-For": "3.3.3.3" });
      expect((await refused(spoofed))[0]?.code).toBe("RATE_LIMITED");
    });
  });
});

describe("decline (3.9)", () => {
  type Err = { code: string; event?: string };
  const collect = (c: Client, ev: string) => {
    const got: unknown[] = [];
    (c as Socket).on(ev, (e: unknown) => got.push(e));
    return got;
  };

  it.each(["declined", "busy"])("relays %s as declined {from, reason} with from = sender's token", async (reason) => {
    const a = await client("A");
    const b = await client("B");
    const got = new Promise<unknown>((r) => (a as Socket).once("declined", r));
    (b as Socket).emit("decline", { to: "A", reason });
    expect(await got).toEqual({ from: "B", reason });
  });

  it("a reason outside declined/busy is INVALID_PAYLOAD and not relayed", async () => {
    const a = await client("A");
    const b = await client("B");
    const relayed = collect(a, "declined");
    const errs = collect(b, "error");
    for (const reason of ["nope", 1, undefined, null]) (b as Socket).emit("decline", { to: "A", reason });
    await wait(150);
    expect(relayed).toEqual([]);
    expect((errs as Err[]).map((e) => [e.code, e.event])).toEqual(Array(4).fill(["INVALID_PAYLOAD", "decline"]));
  });

  it("a sender with no token yet gets INVALID_PAYLOAD", async () => {
    const a = await client("A");
    const anon = await client();
    const relayed = collect(a, "declined");
    const errs = collect(anon, "error");
    (anon as Socket).emit("decline", { to: "A", reason: "busy" });
    await wait(150);
    expect(relayed).toEqual([]);
    expect((errs as Err[])[0]).toMatchObject({ code: "INVALID_PAYLOAD", event: "decline" });
  });

  it("an offline or unknown target is dropped silently", async () => {
    const b = await client("B");
    const errs = collect(b, "error");
    (b as Socket).emit("decline", { to: "Zzzzzzzzzz", reason: "busy" });
    await wait(150);
    expect(errs).toEqual([]);
    expect(b.connected).toBe(true);
  });

  it("counts against the per-socket rate limit", async () => {
    const a = await client("A");
    const b = await client("B");
    const errs = collect(b, "error");
    const relayed = collect(a, "declined");
    const gone = new Promise<void>((r) => b.on("disconnect", () => r()));
    for (let i = 0; i < 300; i++) (b as Socket).emit("decline", { to: "A", reason: "busy" });
    await gone;
    expect((errs as Err[]).filter((e) => e.code === "RATE_LIMITED")).toMatchObject([{ event: "decline" }]);
    expect(relayed.length).toBeLessThan(120);
  });
});
