import { spawn, type ChildProcess } from "node:child_process";
import { createHmac } from "node:crypto";
import type { AddressInfo } from "node:net";
import { pino } from "pino";
import { io as connect, type Socket } from "socket.io-client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { IceServersResponse } from "../../shared/protocol.js";
import { parseIceServers, parseTurnSecret, STUN_SERVERS, turnServer } from "../src/config.js";
import { createServer } from "../src/server.js";

const ORIGIN = "http://localhost:3000";
const SECRET = "test-secret-44";
const URLS = ["turn:127.0.0.1:3478?transport=udp", "turn:127.0.0.1:3478?transport=tcp"];
const ENV = { TURN_URLS: URLS.join(","), TURN_SECRET: SECRET };
const NOW_MS = 1_700_000_000_000;
// printf %s 1700086400:zippy | openssl dgst -sha1 -hmac test-secret-44 -binary | base64
const EXPECTED = { urls: URLS, username: "1700086400:zippy", credential: "w2Blv8puEdS1t6pfhvlPWqOyFmE=" };

let app: ReturnType<typeof createServer> | undefined;
const sockets: Socket[] = [];
const children: ChildProcess[] = [];

async function start(opts: Partial<Parameters<typeof createServer>[0]>) {
  app = createServer({ corsOrigins: [ORIGIN], ...opts });
  await new Promise<void>((r) => app!.httpServer.listen(0, r));
  return (app.httpServer.address() as AddressInfo).port;
}

async function open(port: number) {
  const c = connect(`http://localhost:${port}`, { forceNew: true, transports: ["websocket"], extraHeaders: { Origin: ORIGIN } });
  sockets.push(c);
  await new Promise<void>((r) => c.on("connect", r));
  return c;
}

const ask = (c: Socket) => new Promise<IceServersResponse>((r) => c.emit("ice-servers", r));

afterEach(async () => {
  vi.restoreAllMocks();
  sockets.splice(0).forEach((c) => c.close());
  children.splice(0).forEach((p) => p.kill("SIGKILL"));
  await app?.io.close();
  app = undefined;
});

describe("short-lived TURN credentials (4.4)", () => {
  it("matches coturn's REST formula for a fixed secret and time, expiry = now + TTL", () => {
    expect(turnServer(parseTurnSecret(ENV)!, NOW_MS)).toEqual(EXPECTED);
    expect(turnServer(parseTurnSecret({ ...ENV, TURN_CREDENTIAL_TTL_S: "60" })!, NOW_MS + 999).username).toBe("1700000060:zippy");
  });

  it.each([undefined, "", "abc", "0", "-5", "1.5", "1e300", "Infinity"])("TTL %s falls back to 86400", (ttl) => {
    expect(parseTurnSecret({ ...ENV, TURN_CREDENTIAL_TTL_S: ttl })?.ttl).toBe(86_400);
  });

  it("needs both a secret and URLs", () => {
    expect(parseTurnSecret({})).toBeUndefined();
    expect(parseTurnSecret({ TURN_URLS: ENV.TURN_URLS, TURN_SECRET: "" })).toBeUndefined();
    expect(parseTurnSecret({ TURN_URLS: " , ", TURN_SECRET: SECRET })).toBeUndefined();
  });

  it("a secret replaces the static entry; without one the static path is unchanged", () => {
    const fixed = { TURN_URLS: ENV.TURN_URLS, TURN_USERNAME: "u", TURN_CREDENTIAL: "p" };
    expect(parseIceServers({ ...fixed, TURN_SECRET: SECRET })).toEqual(STUN_SERVERS);
    expect(parseIceServers({ ...fixed, TURN_SECRET: "" })).toEqual([...STUN_SERVERS, { urls: URLS, username: "u", credential: "p" }]);
  });

  it("each ice-servers reply has a fresh credential and the matching ttl; over the limit STUN only", async () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(NOW_MS);
    const c = await open(await start({ turn: parseTurnSecret(ENV) }));
    expect(await ask(c)).toEqual({ iceServers: [...STUN_SERVERS, EXPECTED], ttl: 86_400 });

    clock.mockReturnValue(NOW_MS + 5_000);
    const later = (await ask(c)).iceServers.at(-1)!;
    expect(later.username).toBe("1700086405:zippy");
    expect(later.credential).toBe(createHmac("sha1", SECRET).update(later.username!).digest("base64"));

    for (let i = 0; i < 8; i++) expect((await ask(c)).iceServers).toHaveLength(STUN_SERVERS.length + 1);
    expect(await ask(c)).toEqual({ iceServers: STUN_SERVERS, ttl: 3600 });
  });

  it("a custom TTL is the ttl in the reply", async () => {
    const c = await open(await start({ turn: parseTurnSecret({ ...ENV, TURN_CREDENTIAL_TTL_S: "600" }) }));
    expect((await ask(c)).ttl).toBe(600);
  });

  it("logs neither the secret nor a credential at trace", async () => {
    const raw: string[] = [];
    const logger = pino({ level: "trace" }, { write: (line: string) => void raw.push(line) });
    const c = await open(await start({ turn: parseTurnSecret(ENV), logger }));
    const replies: IceServersResponse[] = [];
    for (let i = 0; i < 11; i++) replies.push(await ask(c));
    const text = raw.join("");
    expect(raw.length).toBeGreaterThan(0);
    for (const { username, credential } of replies.flatMap((r) => r.iceServers).filter((s) => s.credential)) {
      expect(text).not.toContain(username);
      expect(text).not.toContain(credential);
    }
    expect(text).not.toContain(SECRET);
  });

  it("the built server serves credentials from env and reports TURN configured without printing them", async () => {
    const free = createServer({ corsOrigins: [ORIGIN] });
    await new Promise<void>((r) => free.httpServer.listen(0, r));
    const port = (free.httpServer.address() as AddressInfo).port;
    await free.io.close();

    let out = "";
    const child = spawn("node", ["dist/Server/src/index.js"], { env: { ...process.env, ...ENV, PORT: String(port), CORS_ORIGINS: ORIGIN, LOG_LEVEL: "trace" } });
    children.push(child);
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    await vi.waitFor(() => expect(out).toContain('"turnConfigured":true'), { timeout: 10_000 });
    const entry = (await ask(await open(port))).iceServers.at(-1)!;
    expect(entry.urls).toEqual(URLS);
    expect(entry.credential).toBe(createHmac("sha1", SECRET).update(entry.username!).digest("base64"));
    await vi.waitFor(() => expect(out).toContain("connection"));
    for (const s of [SECRET, entry.username!, entry.credential!]) expect(out).not.toContain(s);
  });
});
