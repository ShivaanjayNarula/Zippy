# Benchmarks

How fast Zippy moves a file between two browsers, and how much memory that takes. These numbers back the performance work in [ROADMAP Phase 1](./ROADMAP.md#-phase-1-fix-the-transfer-engine) and the README table in [5.3](./ROADMAP.md#53-rewrite-the-readme).

| Results | Code | Status |
|---|---|---|
| [Baseline v0.1](#baseline-v01) | `main` at `51562fa`, before any transfer-engine change | ✅ Recorded 2026-12-05 |
| [After 1.1](#after-11) | Binary frames and throttled progress (`ddfce43`) | ✅ Recorded 2026-12-10 |
| [After 1.2](#after-12) | Sender backpressure and `slice().arrayBuffer()` reads (`7d79a6a`, `2970853`); 1.6 gate | ✅ Recorded 2026-12-11 |
| [After 1.3](#after-13) | Receiver streams to disk: accept step, save sinks, `ack` and the sender's ack window (`e225b3c` with the 1.3 changes in the working tree) | ✅ Recorded 2026-12-12 |
| [After 1.4](#after-14) | SHA-256 check on both sides: hash worker, `file-end` digest, `file-verified` (protocol v4; base `338eaba`) | ✅ Recorded 2026-12-15 |
| After Phase 1 | After [1.3–1.4](./ROADMAP.md#-phase-1-fix-the-transfer-engine) | ⏳ [ROADMAP 4.5](./ROADMAP.md#45-benchmarks) part B |

---

## What is measured

For each file size, every run uses two **fresh** headless Chrome instances (a sender and a receiver). They pair through the real signaling server, exactly as two users would.

| Metric | Definition |
|---|---|
| **Time** | From clicking upload on the sender, after the receiver accepts, until the receiver has saved the whole file (the sink is closed). Before 1.3 this was when the worker's Blob was ready |
| **MB/s** | File size ÷ time. "MB" here is MiB (1 MB = 1 048 576 bytes) |
| **Sender / receiver peak +MiB** | Peak resident memory (RSS) of that browser's whole process tree during the transfer, minus its idle RSS just before the transfer. Sampled every 250 ms with `ps` |
| **Completed** | The saved file's SHA-256 equals the original's. From 1.3 the bench saves through a stub that hashes the bytes in Node (hash mode, see [After 1.3](#after-13)). A run is marked *stalled* if receive progress doesn't change for 60 s, *crashed* if a page crashes, or *timeout* if it runs past `BENCH_RUN_TIMEOUT_SECONDS` |

Time and MB/s are medians across runs; memory is the worst run. Files are random bytes, so nothing compresses.

## How to run

```bash
cd Server && npm ci          # once: the benchmark starts the real server
cd ../Client && npm ci
npm run bench                # 10 MB ×3, 100 MB ×3, 1 GB ×1 — about 8 minutes on an M2
```

- Needs **Google Chrome** installed (see Troubleshooting). Ports **3000** and **8000** must be free, or set `PW_CLIENT_PORT` / `PW_SERVER_PORT` (table below). Stop `npm run dev`, because Playwright would reuse a running dev server and the numbers would be meaningless.
- Playwright builds and starts a **production** client (`next build && next start`) and the server (`node index.js`), from [playwright.config.ts](../Client/playwright.config.ts).
- Results go to `Client/bench/results/<label>.json` (every run, plus environment) and `<label>.md` (the table).

| Env var | Default | Meaning |
|---|---|---|
| `BENCH_LABEL` | `local` | Output file name. `local.*` is git-ignored; use a real label (e.g. `after-phase-1`) for results you commit |
| `BENCH_SIZES` | `10,100,1024` | File sizes in MB |
| `BENCH_RUNS` | `3` | Runs per size; sizes ≥ 1 GB run once |
| `BENCH_STALL_SECONDS` | `60` | No progress for this long counts as stalled |
| `BENCH_SAVE_MODE` | `hash` | `hash`: the save stub hashes the bytes in Node and stores nothing ([After 1.3](#after-13)). `save`: the receiver writes to OPFS, so the run measures real disk writes; the saved file is hashed from OPFS and deleted after each run. The OPFS quota in a test profile is about 1 GB, so keep sizes small |
| `BENCH_RUN_TIMEOUT_SECONDS` | `1800` | Whole-run limit. A run that exceeds it is closed and marked `timeout` instead of hanging |
| `PW_CHANNEL` | `chrome` | Browser channel, e.g. `chromium` for Playwright's bundled build |
| `PW_CLIENT_PORT` | `3000` | Port for the production client (bench and `npm run e2e`) |
| `PW_SERVER_PORT` | `8000` | Port for the signaling server (bench and `npm run e2e`) |

Code: [bench/transfer.bench.ts](../Client/bench/transfer.bench.ts), with helpers in [tests/support/](../Client/tests/support/) that the E2E smoke tests ([4.2](./ROADMAP.md#42-end-to-end-tests-playwright)) reuse.

To compare fairly, run before and after **on the same machine**, on power, with other heavy apps closed.

## Troubleshooting

**Every run is `stalled` and the page logs `Error: Connection failed`.** ICE couldn't connect the two local browsers. Two causes were found while building this harness:

1. **macOS firewall.** It can be set to "Block incoming connections" for Playwright's bundled `chrome-headless-shell` (check with `/usr/libexec/ApplicationFirewall/socketfilterfw --listapps`). Incoming UDP is then dropped, and WebRTC between two local browsers fails. Loopback isn't affected, but Chrome doesn't use loopback for WebRTC. That's why the default channel is the installed Google Chrome, which is normally allowed.
2. **mDNS host candidates.** Chrome hides local IPs behind random `*.local` names, which two separate browsers here can't resolve. The harness turns this off with `--disable-features=WebRtcHideLocalIpsWithMdns` ([tests/support/browser.ts](../Client/tests/support/browser.ts)).

Neither affects real users on a LAN; both are test-environment settings.

---

## Baseline v0.1

Today's transfer engine: JSON-encoded chunks, no backpressure, the whole file kept in receiver memory ([Architecture §6](./Architecture.md#6-file-transfer-pipeline)).

| File | Completed | Time (s, median) | MB/s | Sender peak +MiB | Receiver peak +MiB |
|---|---|---|---|---|---|
| 10 MB | 3/3 | 1.6 | 6.1 | 77 | 181 |
| 100 MB | 3/3 | 15.0 | 6.7 | 75 | 343 |
| 1 GB | 1/1 | 208.3 | 4.9 | 205 | 1 379 |

Environment: Apple M2, 8 GB RAM, macOS (Darwin 24.6.0), Node 24.5.0, Chrome 158.0.8127.108 (headless), both browsers on the same machine. Raw data: [bench/results/baseline-v0.1.json](../Client/bench/results/baseline-v0.1.json).

### What the baseline shows

- **Throughput is about 5–7 MB/s, even between two browsers on the same machine**, so the network isn't the limit. The JSON encoding is: 3–4× more bytes on the wire, plus `Array.from` + `stringify` on the sender and `parse` on the receiver for every 16 KiB chunk. → [1.1](./ROADMAP.md#11-send-raw-bytes-not-json)
- **Receiver memory grows with the file:** about +1.35 GiB for a 1 GiB file, because every chunk is kept and then copied into one Blob. On a phone, or for larger files, this is where tabs crash. → [1.3](./ROADMAP.md#13-stream-received-files-to-disk)
- **Throughput drops for large files** (6.7 → 4.9 MB/s from 100 MB to 1 GB), consistent with growing memory pressure on the receiver.
- **Sender memory stays moderate here** (+205 MiB at 1 GB), most likely because the sender is CPU-bound on encoding and can't outrun the channel. Once [1.1](./ROADMAP.md#11-send-raw-bytes-not-json) removes the encoding, the sender will be much faster than the channel, and with no backpressure its queue (and memory) would grow. So [1.2](./ROADMAP.md#12-backpressure) must land right after 1.1.
- **Every run logged `TypeError: … is not a function` on the receiver.** That's bug B1 ([#31](https://github.com/ShivaanjayNarula/Zippy/issues/31)), fixed after this baseline. The transfer still completes.
- **The receiver's progress bar stops at 92–97%** (≈ 97% computed), never 100%. That's the worker's 16 000 vs 16 384 chunk-size mismatch, fixed in [1.1](./ROADMAP.md#11-send-raw-bytes-not-json), which counts bytes against one shared frame-size constant.
- **Pairing takes ~5 s before the transfer can start**: the caller waits for ICE gathering, with dead TURN servers and no STUN on the caller's side, because of `trickle: false`. Not part of the timed window, but users feel it. → [1.5](./ROADMAP.md#15-ice-servers-stun-turn-from-env-trickle-ice) (after the server moves to TypeScript in 2.1)

---

## After 1.1

Binary frames with a 1-byte type, typed JSON control messages, byte-counted receive progress and the throttled progress store ([ROADMAP 1.1](./ROADMAP.md#11-send-raw-bytes-not-json), [ADR-013](./Technical_Decisions.md#adr-013-binary-frames-with-a-typed-control-envelope)). Backpressure and the in-memory receive path are unchanged (1.2, 1.3).

| File | Completed | Time (s, median) | MB/s | Sender peak +MiB | Receiver peak +MiB | Failures |
|---|---|---|---|---|---|---|
| 10 MB | 3/3 | 0.6 | 16.1 | 81 | 107 | none |
| 100 MB | 3/3 | 5.7 | 17.5 | 127 | 248 | none |
| 1 GB | 1/1 | 55.6 | 18.4 | 212 | 2 378 | none |

Environment: same machine and browser as the baseline (Apple M2, 8 GB RAM, macOS Darwin 24.6.0, Node 24.5.0, Chrome 158.0.8127.108 headless, both browsers on one machine). Measured on `b41d9af` with the 1.1 changes in the working tree; the 1.1 commit is `ddfce43`. Raw data: [bench/results/after-1.1.json](../Client/bench/results/after-1.1.json).

Compared with the baseline, throughput is 2.6× faster at 10 MB and 100 MB and 3.8× at 1 GB.

### What the after-1.1 numbers show

- **Throughput is 2.6–3.8× the baseline.** Encoding was the bottleneck; without it the transfer runs at 16–18 MB/s.
- **Receiver memory still grows with the file**, and more than in the baseline at 1 GB (2 378 vs 1 379 MiB). Data arrives faster, and every chunk is still kept until the Blob is built. → [1.3](./ROADMAP.md#13-stream-received-files-to-disk)
- **The sender has no backpressure.** Its memory stayed near the baseline here (+212 MiB at 1 GB), but the queued writes are unbounded in principle. → [1.2](./ROADMAP.md#12-backpressure)
- **Progress reaches 100%.** The 1 GB run ends at 100%. The 10 MB and 100 MB samples are taken before the final update.
- **No hash mismatches** in these runs. B12 was not reproduced; it is checked again in [1.4](./ROADMAP.md#14-sha-256-integrity-check), which adds the check.

## After 1.2

Sender backpressure: when `write()` returns `false` the sender waits for `drain` (or `close`/`error`), and each chunk is read with `file.slice().arrayBuffer()` ([ROADMAP 1.2](./ROADMAP.md#12-backpressure), [ADR-014](./Technical_Decisions.md#adr-014-sender-backpressure)). Protocol unchanged. The receiver is unchanged and still holds the whole file (1.3).

| File | Completed | Time (s, median) | MB/s | Sender peak +MiB (1.1 → 1.2) | Receiver peak +MiB (1.1 → 1.2) | Failures |
|---|---|---|---|---|---|---|
| 100 MB | 3/3 | 5.0 (5.7) | 20.0 (17.5) | 127 → 47 | 248 → 334 | none |
| 1 GB | 1/1 | 50.9 (55.6) | 20.1 (18.4) | 212 → 62 | 2 378 → 2 507 | none |

Environment: same as after 1.1 (Apple M2, 8 GB RAM, macOS Darwin 24.6.0, Node 24.5.0, Chrome 158.0.8127.108 headless, both browsers on one machine). Command: `BENCH_SIZES=100,1024 BENCH_LABEL=after-1.2 npm run bench`. Raw data: [bench/results/after-1.2.json](../Client/bench/results/after-1.2.json), table in [after-1.2.md](../Client/bench/results/after-1.2.md).

### What the after-1.2 numbers show

- **Sender memory no longer grows with the file.** Sender peak at 1 GB is 62 MiB (212 before), and 47 MiB at 100 MB (127 before). The 100 MB and 1 GB peaks are close, which is what the acceptance asks for.
- **Throughput is not lower.** 20.0 and 20.1 MB/s, up from 17.5 and 18.4.
- **No stalls, page errors or hash mismatches** in these runs.
- **Receiver memory** is unchanged in design (whole file in the worker until [1.3](./ROADMAP.md#13-stream-received-files-to-disk)). The small rise in these runs is run-to-run noise on the same code path.

### 1.6 gate: is the 64 KiB cap the bottleneck?

[ROADMAP 1.6](./ROADMAP.md#16-replace-simple-peer-with-a-native-peer-module) runs only if simple-peer's 64 KiB `MAX_BUFFERED_AMOUNT` caps throughput. To test it, the cap was raised to 1 MiB in `node_modules/simple-peer` for three 100 MB runs, then restored (not committed).

| Cap | 100 MB MB/s (3 runs) | Median | Sender peak +MiB |
|---|---|---|---|
| 64 KiB (after 1.2) | 20.6, 20.0, 19.6 | 20.0 | 47 |
| 1 MiB (experiment) | 18.7, 19.7, 19.7 | 19.7 | 58 |

A bigger cap gives no gain, so the cap is not the bottleneck and 100 MB already runs at about 20 MB/s. **Result: 1.6 is not needed.** Simple-peer stays, and [issue #47](https://github.com/ShivaanjayNarula/Zippy/issues/47) is closed by the 1.2 PR.

## After 1.3

Receiver streams each file to disk as it arrives: the accept step, save sinks (File System Access picker, then the own download service worker, then an in-memory Blob up to 500 MB), `ack` every 1 MiB written, and the sender pauses while more than 8 MiB is unacknowledged ([ROADMAP 1.3](./ROADMAP.md#13-stream-received-files-to-disk), [ADR-015](./Technical_Decisions.md#adr-015-stream-received-files-to-disk)). Protocol version 3.

**Hash mode, not comparable with earlier throughput.** The save picker is replaced by a stub that hashes the bytes in Node and stores nothing (`tests/support/savePicker.ts`, mode `hash`). Test profiles have about 1 GB of storage, so the stub is what lets 1 GB and 4 GB runs finish. Throughput here (about 10 MB/s) is not comparable with after-1.2 (about 20 MB/s). Compare the memory columns only.

Environment: Apple M2, 8 GB RAM, macOS Darwin 24.6.0, Node 24.5.0, Chrome 158.0.8127.108 headless, both browsers on one machine. Measured on base `e225b3c` with the 1.3 changes in the working tree, before the architect fix round (ack after close, service-worker scope). Commands: `BENCH_SIZES=100,1024 BENCH_LABEL=after-1.3-small npm run bench` and `BENCH_SIZES=4096 BENCH_LABEL=after-1.3 npm run bench`. Raw data: [after-1.3-small.json](../Client/bench/results/after-1.3-small.json), [after-1.3.json](../Client/bench/results/after-1.3.json).

| File | Completed | Time (s, median) | MB/s (hash mode) | Sender peak +MiB | Receiver peak +MiB | Receiver peak, after 1.2 (real download) |
|---|---|---|---|---|---|---|
| 100 MB | 3/3 | 10.1 | 9.9 | 25 | 24 | 334 |
| 1 GB | 1/1 | 98.8 | 10.4 | 47 | 85 | 2 507 |
| 4 GB | 1/1 | 394.7 | 10.4 | 113 | 144 | not measured |

Every run's SHA-256 matched the sent file, and each saved file had the sent size.

### Firefox (4 GB, Playwright Firefox 159)

Chrome sends, Firefox receives through the service-worker path (Firefox has no save picker). The 4 GB file completed in 355 s at 11.5 MB/s with a matching SHA-256. An earlier run stalled at about 0.7 GB; the fix round added a keepalive and a 60 s stall timeout, and the run then completed.

Firefox's process-tree memory rose by +1 069 MiB at the peak (a 256 MB run: +524 MiB; 1 GB: +540 MiB). The growth is a plateau that does not scale with file size, but it is not flat. Controls in the same Playwright Firefox, with no app code involved: a plain HTTP 1 GB download +890 MiB, and the app with the bytes discarded (no download) +215 MiB. Most of the Firefox growth is therefore Playwright's download capture, not the app. This is not a real-Firefox measurement; the real-Firefox run is in the section below.

### Real Firefox receiver (2 GB, 4.2 B)

Run by hand, not by the bench harness: a real Firefox receives a 2 GB file from a Chrome sender, both on localhost. Chrome ran with `--disable-features=WebRtcHideLocalIpsWithMdns` (the [B14](./ROADMAP.md#bugs-found-in-code-review) workaround). The transfer took about 3 min (~12 MB/s) and the saved file's size matches the original. Firefox's memory was not measured. The transfer ran longer than 30 s, so the keepalive held in real Firefox. The E2E Firefox transfers finish in under 30 s and do not exercise the keepalive, so this run is the check for it.

### What the after-1.3 numbers show

- **Receiver memory is bounded, not flat, in Chrome.** +24, +85 and +144 MiB for 100 MB, 1 GB and 4 GB, against +2 507 MiB at 1 GB after 1.2. The app keeps no file data: only the unacknowledged window (at most 8 MiB) is in flight. The rest of the growth at 4 GB was not isolated.
- **Sender memory is unchanged by the receiver change** (113 MiB at 4 GB, from 1.2).
- **Hashes match** in every run.
- **Not checked:** the service-worker path in Safari and Chromium mobile.

---

## After 1.4

Both sides hash the file as it passes ([ROADMAP 1.4](./ROADMAP.md#14-sha-256-integrity-check), [ADR-016](./Technical_Decisions.md#adr-016-incremental-sha-256-integrity-check)). The sender hashes each chunk before it is sent. The receiver hashes each chunk as it arrives and compares its digest with the `sha256` in `file-end` after the last write. Protocol version 4. The hash runs in a Web Worker (`hash-wasm`, SHA-256), fed in batches of 1 MiB.

Environment: the same machine and Chrome as [After 1.3](#after-13). "Before" is `338eaba`, the commit before 1.4, run with the same bench harness in a worktree (removed after the runs). Commands: hash mode `BENCH_SIZES=100,1024 BENCH_LABEL=after-1.4 npm run bench`; save mode `BENCH_SAVE_MODE=save BENCH_SIZES=100 BENCH_RUNS=3 BENCH_LABEL=after-1.4-save100 npm run bench` and `BENCH_SAVE_MODE=save BENCH_SIZES=500 BENCH_RUNS=1 BENCH_LABEL=after-1.4-save500 npm run bench`. The 10-run comparison at 100 MB ran before and after interleaved, not through the bench command. Raw data: [after-1.4.json](../Client/bench/results/after-1.4.json), [after-1.4-save100-q8.json](../Client/bench/results/after-1.4-save100-q8.json), [after-1.4-save500.json](../Client/bench/results/after-1.4-save500.json).

**Hash mode** (not comparable with the save mode numbers below). "After 1.3" in brackets.

| File | Completed | Time (s, median) | MB/s | Sender peak +MiB | Receiver peak +MiB |
|---|---|---|---|---|---|
| 100 MB | 3/3 | 10.2 | 9.8 (9.9) | 67 (25) | 39 (24) |
| 1 GB | 1/1 | 100.8 | 10.2 (10.4) | 98 (47) | 111 (85) |

**Save mode** (OPFS, the receiver writes to disk):

| Test | Before (`338eaba`) MB/s | After (1.4) MB/s | Change | Peak +MiB sender / receiver |
|---|---|---|---|---|
| 100 MB, 10 runs per side, interleaved (all 20 completed, hashes matched) | median 14.7 (range 12.1–18.8) | median 18.2 (range 11.7–18.5) | +24% | 37 / 112 → 59 / 155 (medians) |
| 100 MB, two batches of 3 runs per side (6 runs) | median 20.8 | median 18.3 | −12% | not pooled |
| 500 MB, 1 run | 22.2 | 21.8 | −2% | 97 / 373 → 130 / 373 |

### What the after-1.4 numbers show

- **Throughput:** hash mode −1% at 100 MB and −2% at 1 GB; save mode −2% at 500 MB. Within the 10% target.
- **100 MB in save mode is noisy.** The two batches gave −12% and the interleaved comparison +24%. Single runs ranged from 11.7 to 18.8 MB/s on both sides, and the first run of a batch was often slow on either side. The spread is wider than the difference, so the result is no measurable loss, not a gain. The 10-run interleaved comparison is the one used for the decision.
- **Memory:** hashing adds about 40 MiB at the sender and 15–26 MiB at the receiver in hash mode (the worker, the WASM module and the 1 MiB batches). At 500 MB in save mode the receiver peak stayed at 373 MiB.
- **Hashes match** in every run. No stalls, timeouts or page errors.
- **Not measured:** throughput with a real Firefox receiver. The E2E tests cover the Firefox check path for correctness, not speed.
