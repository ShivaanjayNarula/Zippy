import { describe, expect, it } from "vitest";
import { isCode, normalizeCode } from "@/lib/shareCode";

describe("normalizeCode", () => {
  it.each([
    ["ZIP-7K4Q", "ZIP-7K4Q"],
    ["zip-7k4q", "ZIP-7K4Q"],
    ["7k4q", "ZIP-7K4Q"],
    ["zip7k4q", "ZIP-7K4Q"],
    ["  7K 4Q ", "ZIP-7K4Q"],
    ["ZIP - 7K-4Q", "ZIP-7K4Q"],
    ["zIp-7k4q", "ZIP-7K4Q"],
    ["ZIP-OOIL", "ZIP-0011"],
    ["oil1", "ZIP-0111"],
  ])("%j -> %s", (input, out) => expect(normalizeCode(input)).toBe(out));

  it.each(["abcDEF1234", "zzzzzzzzzz", "", "7K4", "7K4QQ", "ZIP-7K4U", "tok_-12345", "A-B_C-D_E-"])("leaves %j untouched", (input) => expect(normalizeCode(input)).toBe(input));

  it("does not turn a 10-character token that contains zip into a code", () => {
    expect(normalizeCode("zip7k4q123")).toBe("zip7k4q123");
  });
});

describe("isCode", () => {
  it("accepts only normalised codes", () => {
    expect(isCode("ZIP-7K4Q")).toBe(true);
    for (const v of ["zip-7k4q", "7K4Q", "ZIP-7K4I", "ZIP-7K4", "abcDEF1234"]) expect(isCode(v)).toBe(false);
  });
});
