import type { AddressInfo } from "node:net";
import { io as connect, type Socket } from "socket.io-client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ClientToServerEvents, IceServersResponse, ServerToClientEvents } from "../../shared/protocol.js";
import { parseCorsOrigins, parseIceServers, STUN_SERVERS } from "../src/config.js";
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
  const sizes = () => [app.registry.userIdMap.size, app.registry.uniqueIdMap.size];

  it("disconnect empties both maps for one token", async () => {
    const a = await client("A");
    expect(sizes()).toEqual([1, 1]);
    a.close();
    await wait(150);
    expect(sizes()).toEqual([0, 0]);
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
    expect(sizes()).toEqual([0, 0]);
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
    expect(sizes()).toEqual([0, 0]);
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
