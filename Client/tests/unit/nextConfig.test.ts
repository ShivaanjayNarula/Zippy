import { afterEach, describe, expect, it } from "vitest";

const load = (value: string) => {
  process.env.NEXT_PUBLIC_SOCKET_SERVER_URL = value;
  return import(/* @vite-ignore */ `../../next.config.mjs?v=${encodeURIComponent(value)}`);
};

describe("next.config socket URL", () => {
  const saved = process.env.NEXT_PUBLIC_SOCKET_SERVER_URL;
  afterEach(() => {
    if (saved === undefined) delete process.env.NEXT_PUBLIC_SOCKET_SERVER_URL;
    else process.env.NEXT_PUBLIC_SOCKET_SERVER_URL = saved;
  });

  it("rejects a value without a scheme", async () => {
    await expect(load("localhost:8000")).rejects.toThrow(/must be an http: or https: URL/);
  });

  it("accepts an http URL", async () => {
    await expect(load("http://localhost:8000")).resolves.toBeDefined();
  });
});
