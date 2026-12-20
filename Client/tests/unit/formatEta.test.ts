import { describe, expect, it } from "vitest";
import { formatEta } from "@/app/TransferProgress";

describe("formatEta", () => {
  it.each([
    [0, "0:00"],
    [59, "0:59"],
    [61, "1:01"],
    [3599, "59:59"],
    [3600, "1:00:00"],
    [4000, "1:06:40"],
  ])("%s s -> %s", (sec, out) => {
    expect(formatEta(sec)).toBe(out);
  });

  it("rounds fractional seconds up", () => {
    expect(formatEta(0.2)).toBe("0:01");
    expect(formatEta(59.5)).toBe("1:00");
    expect(formatEta(3599.1)).toBe("1:00:00");
  });
});
