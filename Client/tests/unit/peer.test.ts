import { EventEmitter } from "node:events";
import { beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({ writeResult: true, destroyed: false, written: [] as unknown[], options: undefined as unknown }));

vi.mock("simple-peer", async () => {
  const { EventEmitter } = await import("node:events");
  class FakePeer extends EventEmitter {
    destroyed = fake.destroyed;
    constructor(options?: unknown) {
      super();
      fake.options = options;
    }
    write(chunk: unknown) {
      fake.written.push(chunk);
      if (this.destroyed) this.emit("error", new Error("write after end"));
      return fake.writeResult;
    }
  }
  return { default: FakePeer };
});

import { createPeer } from "@/lib/transfer/peer";

const bytes = new Uint8Array([1, 2, 3]);
const events = ["drain", "close", "error"] as const;

function setup() {
  const connection = createPeer({ initiator: true });
  const peer = connection.peer as unknown as EventEmitter;
  return { connection, peer };
}

async function settled(promise: Promise<void>) {
  let done = false;
  void promise.then(() => (done = true));
  await Promise.resolve();
  await Promise.resolve();
  return done;
}

beforeEach(() => {
  fake.writeResult = true;
  fake.destroyed = false;
  fake.written = [];
});

describe("sendData drain wait", () => {
  it("resolves at once when write returns true, without adding listeners", async () => {
    const { connection, peer } = setup();
    await connection.sendData(bytes);
    expect(fake.written).toHaveLength(1);
    for (const e of events) expect(peer.listenerCount(e)).toBe(0);
  });

  it("stays pending while write returned false", async () => {
    fake.writeResult = false;
    const { connection } = setup();
    expect(await settled(connection.sendData(bytes))).toBe(false);
  });

  it.each(events)("resolves on %s and removes all its listeners", async (event) => {
    fake.writeResult = false;
    const { connection, peer } = setup();
    const promise = connection.sendData(bytes);
    for (const e of events) expect(peer.listenerCount(e)).toBe(1);
    peer.emit(event, event === "error" ? new Error("x") : undefined);
    await promise;
    for (const e of events) expect(peer.listenerCount(e)).toBe(0);
  });

  it("resolves at once on an already destroyed peer whose write errors synchronously", async () => {
    fake.writeResult = false;
    fake.destroyed = true;
    const { connection, peer } = setup();
    peer.on("error", () => {});
    await connection.sendData(bytes);
    for (const e of ["drain", "close"] as const) expect(peer.listenerCount(e)).toBe(0);
    expect(peer.listenerCount("error")).toBe(1);
  });

  it("does not leak listeners over many waits", async () => {
    fake.writeResult = false;
    const { connection, peer } = setup();
    for (let i = 0; i < 20; i++) {
      const p = connection.sendData(bytes);
      peer.emit("drain");
      await p;
    }
    for (const e of events) expect(peer.listenerCount(e)).toBe(0);
  });
});

describe("createPeer options", () => {
  it("passes no config without iceServers and always enables trickle", () => {
    createPeer({ initiator: false });
    expect(fake.options).toEqual({ initiator: false, trickle: true });
  });

  it("passes the given iceServers as config on either side", () => {
    const iceServers = [{ urls: "stun:s.test" }, { urls: ["turn:t.test"], username: "u", credential: "c" }];
    for (const initiator of [true, false]) {
      createPeer({ initiator, iceServers });
      expect(fake.options).toEqual({ initiator, trickle: true, config: { iceServers } });
    }
  });
});
