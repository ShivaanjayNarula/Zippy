/**
 * Transfer benchmark (ROADMAP 4.5). Run with `npm run bench`; see docs/Benchmarks.md.
 *
 * Each run launches two fresh headless Chromium instances (sender and receiver),
 * pairs them through the real signaling server, sends a random file, accepts it on the
 * receiver, waits until the receiver has saved the whole file, and compares SHA-256.
 * The receiver's save dialog is replaced by a stub that hashes the bytes in Node
 * (tests/support/savePicker.ts), so any size works and the receiver streams the file
 * out as it does in Chrome.
 *
 * Browser: see tests/support/browser.ts (installed Chrome by default).
 *
 * Env: BENCH_SIZES (MB, default "10,100,1024"), BENCH_RUNS (default 3; files of
 * 1 GB or more run once), BENCH_LABEL (output file name, default "local"),
 * BENCH_STALL_SECONDS (no progress for this long = stalled, default 60),
 * BENCH_SAVE_MODE ("hash" default: the stub hashes bytes in Node and stores nothing; "save": the
 * receiver writes to OPFS as in 1.3, so the run measures real disk writes. The saved file is hashed
 * from OPFS and deleted after each run; OPFS quota is about 1 GB in a test profile, so keep sizes small),
 * BENCH_RUN_TIMEOUT_SECONDS (whole-run limit, default 1800; a run that exceeds it is closed and
 * marked "timeout" instead of hanging).
 */
import { chromium, test, type Browser, type BrowserServer, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { randomFile, type TestFile } from "../tests/support/files";
import { webrtcLaunchOptions } from "../tests/support/browser";
import { clearSavedFiles, sha256OfSavedFile, stubSavePicker } from "../tests/support/savePicker";
import { pair, SharePage } from "../tests/support/sharePage";
import { PeakMemory } from "./processMemory";

const SIZES_MB = (process.env.BENCH_SIZES ?? "10,100,1024").split(",").map(Number);
const RUNS = Number(process.env.BENCH_RUNS ?? 3);
const LABEL = process.env.BENCH_LABEL ?? "local";
const STALL_MS = Number(process.env.BENCH_STALL_SECONDS ?? 60) * 1000;
const SAVE_MODE = process.env.BENCH_SAVE_MODE === "save" ? "save" : "hash";
const RUN_TIMEOUT_MS = Number(process.env.BENCH_RUN_TIMEOUT_SECONDS ?? 1800) * 1000;
const POLL_MS = 100;

type Status = "ok" | "hash-mismatch" | "stalled" | "timeout" | "crashed" | "error";
type RunResult = {
  sizeMB: number;
  run: number;
  status: Status;
  connectSeconds?: number;
  seconds?: number;
  mbPerSecond?: number;
  senderGrowthMiB: number;
  receiverGrowthMiB: number;
  lastProgress: number | null;
  pageErrors: string[];
  detail?: string;
};

type Side = { server: BrowserServer; browser: Browser; page: Page; memory: PeakMemory; picker: Awaited<ReturnType<typeof stubSavePicker>> };

async function openSide(baseURL: string, role: string, errors: string[], crashed: () => void): Promise<Side> {
  const server = await chromium.launchServer(webrtcLaunchOptions);
  const browser = await chromium.connect(server.wsEndpoint());
  const context = await browser.newContext({ baseURL, acceptDownloads: true });
  const picker = await stubSavePicker(context, SAVE_MODE);
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(`${role}: ${e.message}`));
  page.on("crash", crashed);
  return { server, browser, page, memory: new PeakMemory(server.process().pid!), picker };
}

async function runOnce(file: TestFile, sizeMB: number, run: number, baseURL: string): Promise<RunResult> {
  const pageErrors: string[] = [];
  let crashed = false;
  const onCrash = () => (crashed = true);
  const sender = await openSide(baseURL, "sender", pageErrors, onCrash);
  const receiver = await openSide(baseURL, "receiver", pageErrors, onCrash);
  const result: RunResult = { sizeMB, run, status: "error", senderGrowthMiB: 0, receiverGrowthMiB: 0, lastProgress: null, pageErrors };
  let timedOut = false;
  const closeSides = () => Promise.all([sender, receiver].map((side) => side.server.close().catch(() => {})));
  const timer = setTimeout(() => {
    timedOut = true;
    void closeSides();
  }, RUN_TIMEOUT_MS);

  try {
    const senderPage = new SharePage(sender.page);
    const receiverPage = new SharePage(receiver.page);
    await Promise.all([senderPage.open(), receiverPage.open()]);
    const connectStart = performance.now();
    await pair(senderPage, receiverPage);
    result.connectSeconds = Number(((performance.now() - connectStart) / 1000).toFixed(2));
    await senderPage.chooseFile(file.path);
    await Promise.all([sender.memory.start(), receiver.memory.start()]);

    const start = performance.now();
    await senderPage.startUpload();
    await receiverPage.waitForOffer(file.name);
    await receiverPage.acceptFile();

    let lastChange = performance.now();
    for (;;) {
      if (crashed) {
        result.status = "crashed";
        return result;
      }
      if (await receiverPage.isReceived(file.name)) break;
      const progress = await receiverPage.receiveProgress();
      if (progress !== result.lastProgress) {
        result.lastProgress = progress;
        lastChange = performance.now();
      } else if (performance.now() - lastChange > STALL_MS) {
        result.status = "stalled";
        return result;
      }
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }

    const seconds = (performance.now() - start) / 1000;
    result.seconds = Number(seconds.toFixed(2));
    result.mbPerSecond = Number((sizeMB / seconds).toFixed(2));

    const saved = SAVE_MODE === "save" ? await sha256OfSavedFile(receiver.page, file.name) : receiver.picker.hashed(file.name);
    result.status = saved.sha256 === file.sha256 && saved.bytes === file.bytes ? "ok" : "hash-mismatch";
    return result;
  } catch (error) {
    result.status = timedOut ? "timeout" : crashed ? "crashed" : "error";
    result.detail = String(error).split("\n")[0];
    return result;
  } finally {
    sender.memory.stop();
    receiver.memory.stop();
    result.senderGrowthMiB = sender.memory.growthMiB;
    result.receiverGrowthMiB = receiver.memory.growthMiB;
    clearTimeout(timer);
    if (SAVE_MODE === "save" && !timedOut) await clearSavedFiles(receiver.page).catch(() => {});
    await closeSides();
  }
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : undefined;
};

function markdownTable(results: RunResult[]) {
  const rows = SIZES_MB.map((sizeMB) => {
    const runs = results.filter((r) => r.sizeMB === sizeMB);
    const ok = runs.filter((r) => r.status === "ok");
    const seconds = median(ok.map((r) => r.seconds!));
    const statuses = Array.from(new Set(runs.filter((r) => r.status !== "ok").map((r) => r.status)));
    const size = sizeMB >= 1024 ? `${sizeMB / 1024} GB` : `${sizeMB} MB`;
    const connect = median(runs.flatMap((r) => (r.connectSeconds === undefined ? [] : [r.connectSeconds])));
    return [
      size,
      `${ok.length}/${runs.length}`,
      connect?.toFixed(2) ?? "—",
      seconds?.toFixed(1) ?? "—",
      seconds ? (sizeMB / seconds).toFixed(1) : "—",
      String(Math.max(...runs.map((r) => r.senderGrowthMiB))),
      String(Math.max(...runs.map((r) => r.receiverGrowthMiB))),
      statuses.join(", ") || "",
    ];
  });
  const header = ["File", "Completed", "Connect (s, median)", "Time (s, median)", "MB/s", "Sender peak +MiB", "Receiver peak +MiB", "Failures"];
  return [header, header.map(() => "---"), ...rows].map((r) => `| ${r.join(" | ")} |`).join("\n");
}

test("transfer benchmark", async ({ baseURL }, testInfo) => {
  test.setTimeout(0); // Runs end on completion or on the stall detector, not on a test timeout.
  const results: RunResult[] = [];

  for (const sizeMB of SIZES_MB) {
    const file = await randomFile(sizeMB);
    const runs = sizeMB >= 1024 ? 1 : RUNS;
    for (let run = 1; run <= runs; run++) {
      const result = await runOnce(file, sizeMB, run, baseURL!);
      console.log(JSON.stringify(result));
      results.push(result);
    }
  }

  const probe = await chromium.launch(webrtcLaunchOptions);
  const environment = {
    date: new Date().toISOString(),
    label: LABEL,
    commit: execFileSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim(),
    os: `${os.type()} ${os.release()} (${os.arch()})`,
    cpu: os.cpus()[0]?.model,
    memoryGiB: Math.round(os.totalmem() / 1024 ** 3),
    node: process.version,
    browser: `${webrtcLaunchOptions.channel} ${probe.version()}`,
  };
  await probe.close();

  const table = markdownTable(results);
  const dir = join(__dirname, "results");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${LABEL}.json`), JSON.stringify({ environment, results }, null, 2) + "\n");
  writeFileSync(join(dir, `${LABEL}.md`), `${table}\n`);
  await testInfo.attach("results", { body: table, contentType: "text/markdown" });
  console.log(`\n${table}\n`);
});
