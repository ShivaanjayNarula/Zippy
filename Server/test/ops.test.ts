import { spawn, type ChildProcess } from "node:child_process";
import { request } from "node:http";
import type { AddressInfo } from "node:net";
import { io as connect, type Socket } from "socket.io-client";
import { afterEach, describe, expect, it } from "vitest";
import type { ClientToServerEvents, ServerToClientEvents } from "../../shared/protocol.js";
import { createServer } from "../src/server.js";

type Client = Socket<ServerToClientEvents, ClientToServerEvents>;
const ORIGIN = "http://localhost:3000";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const get = (port: number, path: string, origin?: string) =>
  new Promise<{ status: number; body: string }>((resolve, reject) => {
    const req = request({ host: "localhost", port, path, headers: origin ? { Origin: origin } : {} }, (res) => {
      let body = "";
      res.on("data", (d) => (body += d));
      res.on("end", () => resolve({ status: res.statusCode!, body }));
    });
    req.on("error", reject);
    req.end();
  });

const clients: Client[] = [];
const children: ChildProcess[] = [];
const open = (port: number): Client => {
  const c: Client = connect(`http://localhost:${port}`, { forceNew: true, transports: ["websocket"], extraHeaders: { Origin: ORIGIN } });
  clients.push(c);
  return c;
};
const connected = (c: Client) => new Promise<void>((r) => c.once("connect", r));

afterEach(() => {
  clients.splice(0).forEach((c) => c.close());
  children.splice(0).forEach((p) => p.kill("SIGKILL"));
});

describe("GET /health", () => {
  it("returns status, integer uptime and live connection count", async () => {
    const app = createServer({ corsOrigins: [ORIGIN] });
    await new Promise<void>((r) => app.httpServer.listen(0, r));
    const port = (app.httpServer.address() as AddressInfo).port;
    try {
      const health = async (origin?: string) => {
        const res = await get(port, "/health", origin);
        return { status: res.status, json: res.status === 200 ? JSON.parse(res.body) : null };
      };
      const first = await health();
      expect(first.status).toBe(200);
      expect(first.json.status).toBe("ok");
      expect(Number.isInteger(first.json.uptime)).toBe(true);
      expect(first.json.uptime).toBeGreaterThanOrEqual(0);
      expect(first.json.connections).toBe(0);

      const a = open(port);
      const b = open(port);
      await Promise.all([connected(a), connected(b)]);
      expect((await health(ORIGIN)).json.connections).toBe(2);
      a.close();
      await wait(100);
      expect((await health()).json.connections).toBe(1);

      expect((await get(port, "/health", "http://evil.example")).status).toBe(403);
    } finally {
      clients.splice(0).forEach((c) => c.close());
      await app.io.close();
    }
  });
});

describe("graceful shutdown (built server)", () => {
  const PORT = 8150;
  const spawnServer = () => {
    const p = spawn("node", ["dist/Server/src/index.js"], {
      env: { ...process.env, PORT: String(PORT), LOG_LEVEL: "silent", CORS_ORIGINS: ORIGIN },
      stdio: "ignore",
    });
    children.push(p);
    return p;
  };
  const exited = (p: ChildProcess) => new Promise<number | null>((r) => p.once("exit", (code) => r(code)));
  const ready = async () => {
    for (let i = 0; i < 50; i++) {
      try {
        if ((await get(PORT, "/")).status === 200) return;
      } catch {
        /* not listening yet */
      }
      await wait(100);
    }
    throw new Error("server did not start");
  };

  it.each(["SIGTERM", "SIGINT"] as const)("%s exits 0 quickly; client reconnects and re-registers", async (sig) => {
    const p1 = spawnServer();
    await ready();
    const c = open(PORT);
    c.on("connect", () => c.emit("details", { uniqueId: "tok-a" }));
    await connected(c);
    await wait(100);

    const reason = new Promise<string>((r) => c.once("disconnect", r));
    const done = exited(p1);
    const t0 = Date.now();
    p1.kill(sig);
    expect(await done).toBe(0);
    expect(Date.now() - t0).toBeLessThan(5000);
    expect(["transport close", "transport error"]).toContain(await reason);

    if (sig === "SIGINT") return;
    spawnServer();
    await ready();
    await new Promise<void>((r) => c.once("connect", r));
    await wait(200);
    const other = open(PORT);
    await connected(other);
    other.emit("details", { uniqueId: "tok-b" });
    await wait(100);
    const got = new Promise<unknown>((r) => c.once("signal", r));
    other.emit("signal", { to: "tok-a", data: { x: 1 } });
    await Promise.race([got, wait(2000).then(() => Promise.reject(new Error("no signal delivered")))]);
  }, 20000);
});
