import { describe, expect, it } from "vitest";
import { truncateString } from "@/app/truncate";

describe("truncateString", () => {
  it("returns an empty string unchanged", () => {
    expect(truncateString("")).toBe("");
  });

  it("returns input shorter than 30 characters unchanged", () => {
    expect(truncateString("photo.png")).toBe("photo.png");
  });

  it("returns input of exactly 30 characters unchanged", () => {
    const input = "a".repeat(30);
    expect(truncateString(input)).toBe(input);
  });

  it("truncates 31 characters to first 27 + '...' + last 3 (33 characters)", () => {
    const input = "a".repeat(27) + "bcde";
    const out = truncateString(input);
    expect(out).toBe("a".repeat(27) + "..." + "cde");
    expect(out).toHaveLength(33);
  });

  it("truncates long input keeping the start and the extension tail", () => {
    const input = "very-long-file-name-for-a-holiday-video-2024.mp4";
    const out = truncateString(input);
    expect(out).toBe(input.slice(0, 27) + "..." + "mp4");
    expect(out).toHaveLength(33);
  });
});
