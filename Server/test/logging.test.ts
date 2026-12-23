import type { AddressInfo } from "node:net";
import { pino, type Level } from "pino";
import { io as connect, type Socket } from "socket.io-client";
import { afterEach, describe, expect, it } from "vitest";
import { logger as defaultLogger } from "../src/logger.js";
import { createServer } from "../src/server.js";

const ORIGIN = "http://localhost:3000";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const LEVELS: Record<number, string> = { 20: "debug", 30: "info", 40: "warn" };

const TOKEN_A = "tok-AAAA-private-1";
const TOKEN_B = "tok-BBBB-private-2";
const SECRET_A = "sec-AAAA-private-1";
const SECRET_OTHER = "sec-ZZZZ-private-9";
const SDP = "v=0 o=- 4611 IN IP4 10.9.8.7 a=candidate:842163049 1 udp 1677729535 198.51.100.23 54321 typ srflx";
const FORWARDED_IP = "203.0.113.77";
const CF_IP = "203.0.113.88";
const PAYLOAD_VALUE = "payload-value-never-logged";

let app: ReturnType<typeof createServer> | undefined;
let sockets: Socket[] = [];

async function setup(level: Level, opts: { trustProxy?: boolean } = {}) {
  const raw: string[] = [];
  const logger = pino({ level }, { write: (line: string) => void raw.push(line) });
  app = createServer({ corsOrigins: [ORIGIN], logger, ...opts });
  await new Promise<void>((r) => app!.httpServer.listen(0, r));
  const url = `http://localhost:${(app.httpServer.address() as AddressInfo).port}`;
  const open = async (headers: Record<string, string> = {}) => {
    const c = connect(url, { forceNew: true, reconnection: false, transports: ["websocket"], extraHeaders: { Origin: ORIGIN, ...headers } });
    sockets.push(c);
    await new Promise<void>((r) => c.on("connect", r));
    return c;
  };
  const parsed = () => raw.map((l) => JSON.parse(l) as { level: number; msg: string; code?: string; event?: string; reason?: string });
  return { raw, open, parsed, text: () => raw.join("") };
}

function noPrivateData(text: string) {
  for (const s of [TOKEN_A, TOKEN_B, SECRET_A, SECRET_OTHER, SDP, "candidate", "srflx", "198.51.100.23", "10.9.8.7", FORWARDED_IP, CF_IP, PAYLOAD_VALUE, "127.0.0.1", "::1"]) {
    expect(text).not.toContain(s);
  }
}

afterEach(async () => {
  sockets.forEach((c) => c.close());
  sockets = [];
  await app?.io.close();
  app = undefined;
});

describe("structured logging (2.6 B)", () => {
  it("a full pairing with old and new names logs only JSON at info/debug, no private data", async () => {
    const { open, parsed, text } = await setup("debug", { trustProxy: true });
    const a = await open({ "X-Forwarded-For": FORWARDED_IP, "CF-Connecting-IP": CF_IP });
    const b = await open({ "X-Forwarded-For": FORWARDED_IP });
    a.emit("details", { uniqueId: TOKEN_A, secret: SECRET_A });
    b.emit("details", { uniqueId: TOKEN_B, secret: SECRET_OTHER });
    await wait(50);
    a.emit("signal", { to: TOKEN_B, data: { type: "offer", sdp: SDP } });
    for (let i = 0; i < 30; i++) a.emit("signal", { to: TOKEN_B, data: { candidate: { candidate: SDP, i } } });
    b.emit("signal", { to: TOKEN_A, data: { type: "answer", sdp: SDP } });
    a.emit("send-signal", { from: TOKEN_A, signalData: { sdp: SDP }, to: TOKEN_B });
    b.emit("accept-signal", { signalData: { sdp: SDP }, to: TOKEN_A });
    await wait(200);
    a.close();
    b.close();
    await wait(100);
    const lines = parsed();
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every((l) => l.level === 20 || l.level === 30)).toBe(true);
    expect(lines.filter((l) => l.msg === "connection")).toHaveLength(2);
    expect(lines.filter((l) => l.msg === "disconnect")).toHaveLength(2);
    expect(lines.filter((l) => l.msg === "disconnect").every((l) => typeof l.reason === "string")).toBe(true);
    const events = new Set(lines.filter((l) => l.msg === "event").map((l) => l.event));
    expect(events).toEqual(new Set(["details", "signal", "send-signal", "accept-signal"]));
    noPrivateData(text());
  });

  it("error paths log at the agreed levels and leak nothing", async () => {
    const { open, parsed, text } = await setup("debug", { trustProxy: true });
    const hdr = { "X-Forwarded-For": FORWARDED_IP, "CF-Connecting-IP": CF_IP };
    const a = await open(hdr);
    const b = await open(hdr);
    a.emit("details", { uniqueId: TOKEN_A, secret: SECRET_A });
    await wait(50);
    (a as Socket).emit("signal", { to: 5, data: { x: PAYLOAD_VALUE } });
    a.emit("signal", { to: TOKEN_B, data: { sdp: SDP } });
    b.emit("details", { uniqueId: TOKEN_A, secret: SECRET_OTHER });
    await wait(100);
    const sent = () => parsed().filter((l) => l.msg === "error sent");
    expect(sent().filter((l) => l.code === "INVALID_PAYLOAD").map((l) => l.level)).toEqual([20]);
    expect(sent().filter((l) => l.code === "PEER_NOT_FOUND").map((l) => l.level)).toEqual([20]);
    expect(sent().filter((l) => l.code === "TOKEN_TAKEN").map((l) => l.level)).toEqual([40]);

    const gone = new Promise<void>((r) => a.on("disconnect", () => r()));
    for (let i = 0; i < 300; i++) a.emit("signal", { to: TOKEN_B, data: { i, v: PAYLOAD_VALUE } });
    await gone;
    await wait(50);
    const limited = sent().filter((l) => l.code === "RATE_LIMITED");
    expect(limited.map((l) => [l.level, l.event])).toEqual([[40, "signal"]]);
    noPrivateData(text());
  });

  it("the per-IP cap logs a warn without the forwarded or Cloudflare IP", async () => {
    const { open, parsed, text } = await setup("info", { trustProxy: true });
    for (let i = 0; i < 50; i++) await open({ "X-Forwarded-For": FORWARDED_IP, "CF-Connecting-IP": CF_IP });
    const extra = connect(`http://localhost:${(app!.httpServer.address() as AddressInfo).port}`, {
      forceNew: true, reconnection: false, transports: ["websocket"], extraHeaders: { Origin: ORIGIN, "X-Forwarded-For": FORWARDED_IP, "CF-Connecting-IP": CF_IP },
    });
    sockets.push(extra);
    await new Promise<void>((r) => extra.on("disconnect", () => r()));
    const capped = parsed().filter((l) => l.code === "RATE_LIMITED");
    expect(capped.map((l) => [l.level, l.event])).toEqual([[40, "connection"]]);
    noPrivateData(text());
  });

  it("level filtering: info drops debug lines, keeps info and warn", async () => {
    const { open, parsed, text } = await setup("info");
    const a = await open();
    const b = await open();
    a.emit("details", { uniqueId: TOKEN_A, secret: SECRET_A });
    b.emit("details", { uniqueId: TOKEN_B });
    await wait(50);
    a.emit("signal", { to: 5, data: {} });
    a.emit("signal", { to: TOKEN_B, data: { sdp: SDP } });
    b.emit("details", { uniqueId: TOKEN_A, secret: SECRET_OTHER });
    await wait(100);
    const lines = parsed();
    expect(lines.some((l) => l.level === 20)).toBe(false);
    expect(lines.map((l) => LEVELS[l.level]).sort()).toContain("info");
    expect(lines.filter((l) => l.code === "TOKEN_TAKEN").map((l) => l.level)).toEqual([40]);
    expect(lines.some((l) => l.code === "INVALID_PAYLOAD" || l.code === "PEER_NOT_FOUND")).toBe(false);
    noPrivateData(text());
  });

  it("the default logger is silent under the test run", () => {
    expect(defaultLogger.level).toBe("silent");
  });
});
