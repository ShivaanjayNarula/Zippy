import { describe, expect, it } from "vitest";
import { safetyCode } from "@/lib/safetyCode";
import { WORDS } from "@/lib/wordlist";

const fp = (hex: string) => `v=0\r\na=fingerprint:sha-256 ${hex}\r\na=setup:actpass\r\n`;
const A = fp("AA:BB:CC");
const B = fp("11:22:33");

describe("safetyCode", () => {
  it("is the same whichever side is local", async () => {
    expect(await safetyCode(A, B)).toBe(await safetyCode(B, A));
  });

  it("changes when one fingerprint changes", async () => {
    expect(await safetyCode(A, B)).not.toBe(await safetyCode(A, fp("11:22:34")));
  });

  it("is six words from the list", async () => {
    const words = (await safetyCode(A, B))!.split(" ");
    expect(words).toHaveLength(6);
    for (const w of words) expect(WORDS).toContain(w);
  });

  it("uses a 2048-word list of unique words, abandon first, zoo last, 66 bits >= 64", () => {
    expect(WORDS).toHaveLength(2048);
    expect(new Set(WORDS).size).toBe(2048);
    expect(WORDS[0]).toBe("abandon");
    expect(WORDS[2047]).toBe("zoo");
    expect(6 * Math.log2(WORDS.length)).toBeGreaterThanOrEqual(64);
  });

  it("handles several fingerprint lines and mixed case", async () => {
    const multi = `v=0\r\na=fingerprint:sha-256 AA:BB:CC\r\na=fingerprint:sha-384 DD:EE\r\n`;
    const lower = `v=0\r\nA=Fingerprint:SHA-256 aa:bb:cc\r\na=fingerprint:sha-384 dd:ee\r\n`;
    expect(await safetyCode(multi, B)).toBe(await safetyCode(lower, B));
    expect(await safetyCode(multi, B)).not.toBe(await safetyCode(A, B));
  });

  it("returns null without a fingerprint", async () => {
    expect(await safetyCode("v=0\r\n", "")).toBeNull();
  });
});
