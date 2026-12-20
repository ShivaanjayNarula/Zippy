import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const script = path.resolve(__dirname, "../../scripts/bundle-report.mjs");
const dirs: string[] = [];

/** Lays out scripts/, .next/diagnostics/ and bundle-budget.json so the script finds them relative to itself. */
function run(share: number | null, budget = { "/": 1000, "/share": 1000 }, writeStats = true) {
  const root = mkdtempSync(path.join(tmpdir(), "bundle-"));
  dirs.push(root);
  mkdirSync(path.join(root, "scripts"));
  copyFileSync(script, path.join(root, "scripts/bundle-report.mjs"));
  writeFileSync(path.join(root, "bundle-budget.json"), JSON.stringify(budget));
  if (writeStats) {
    mkdirSync(path.join(root, ".next/diagnostics"), { recursive: true });
    const stats = [{ route: "/", firstLoadUncompressedJsBytes: 900 }];
    if (share !== null) stats.push({ route: "/share", firstLoadUncompressedJsBytes: share } as never);
    writeFileSync(path.join(root, ".next/diagnostics/route-bundle-stats.json"), JSON.stringify(stats));
  }
  try {
    const out = execFileSync("node", [path.join(root, "scripts/bundle-report.mjs")], { encoding: "utf8", stdio: "pipe" });
    return { code: 0, out, err: "" };
  } catch (e) {
    const x = e as { status: number; stdout: string; stderr: string };
    return { code: x.status, out: x.stdout, err: x.stderr };
  }
}

afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

describe("bundle-report", () => {
  it("passes under budget and prints both routes", () => {
    const r = run(800);
    expect(r.code).toBe(0);
    expect(r.out).toContain("| /share |");
    expect(r.out).toContain("| / |");
  });
  it("passes at exactly +10%", () => expect(run(1100).code).toBe(0));
  it("fails when /share is more than 10% over budget", () => {
    const r = run(1101);
    expect(r.code).toBe(1);
    expect(r.err).toContain("over budget");
  });
  it("errors clearly when the budget has no /share entry", () => {
    const r = run(800, { "/": 1000 } as never);
    expect(r.code).toBe(1);
    expect(r.err).toContain("bundle-budget.json");
    expect(r.err).toContain("/share");
  });
  it("errors clearly when the stats file is missing", () => {
    const r = run(null, undefined, false);
    expect(r.code).not.toBe(0);
    expect(r.err).toContain("route-bundle-stats.json");
  });
  it("errors clearly when a route is missing from the stats", () => {
    const r = run(null);
    expect(r.code).not.toBe(0);
    expect(r.err).toContain("No stats for /share");
  });
});
