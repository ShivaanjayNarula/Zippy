# Roadmap

The improvement plan for Zippy, in five phases. **Each numbered item is one GitHub issue and one pull request.** Item IDs (`1.1`, `2.4`, `B2` …) are stable: use them in issue titles, branch names and PR descriptions so the docs, issues and PRs stay linked.

Last updated: 2026-12-05. Progress is tracked in [issue #34](https://github.com/ShivaanjayNarula/Zippy/issues/34), in the recommended order.

- Current behaviour (v0.1) is described in [Architecture.md](./Architecture.md), [API.md](./API.md) and [Events.md](./Events.md).
- The design choices behind this plan are recorded as proposed ADRs in [Technical_Decisions.md](./Technical_Decisions.md#proposed-decisions-improvement-plan).
- Product requirements and targets are in [PRD.md](./PRD.md).

---

## How we work

| Rule | Detail |
|---|---|
| One item → one issue → one PR | Don't bundle items. Small, reviewable PRs |
| Branch name | `<type>/<id>-<slug>`, e.g. `perf/1.1-binary-chunks`, `chore/5.1-repo-hygiene` |
| Issue title | `[<id>] <title>`, e.g. `[1.2] Add backpressure to the sender` |
| PR description | Links the issue (`Closes #<n>`), says what changed, how it was tested, and which docs were updated |
| Docs | A PR that changes behaviour, protocol, events or config updates the matching doc in `docs/` **in the same PR** |
| No duplication | Reuse before you write: search for an existing helper, component, type or constant first. Shared values (chunk size, frame types, ICE config, event names, error codes) live in one module. No `_v2` copies of components. Delete dead code instead of keeping it |
| Optimised | No file bytes through JSON, no whole files in memory, bounded buffers. Per-chunk work stays out of React state (progress throttled to ≤ ~10 updates/s). Heavy effects load lazily. Transfer-engine PRs include before/after numbers from [4.5](#45-benchmarks) |
| Done | Acceptance criteria below are met, CI is green, no new duplication or unused code (checked by CI once [4.3](#43-github-actions-ci) B lands; by review until then), docs updated |

### Labels

| Label | Meaning |
|---|---|
| `phase-1` … `phase-5` | Which phase the item belongs to |
| `bug`, `perf`, `security`, `feature`, `tooling`, `docs` | Kind of change |
| `client`, `server`, `infra` | Area touched |

---

## Recommended order

The phases are grouped by theme, not by the order they should be done in. Some items should go first because later work depends on them:

| Step | Items | Why this position |
|---|---|---|
| 1 | [5.1](#51-repo-hygiene), [5.2](#52-rename-files), [5.5](#55-remove-dead-and-duplicate-code) | ✅ Done. Phase 1 rewrites `ShareCard.tsx`, `receiveWorker.ts` and friends. Renaming and deleting dead code first avoids conflicts between open PRs and means later PRs never touch code that's about to be deleted |
| 2 | [4.3](#43-github-actions-ci) (lint + type-check + build only) | Every later PR gets checked automatically. Test jobs are added when [4.1](#41-unit-and-integration-tests-vitest)/[4.2](#42-end-to-end-tests-playwright) land |
| 3 | [4.5](#45-benchmarks) part A: benchmark harness + **baseline numbers on today's code** | The "before" numbers must be measured before Phase 1 changes the transfer engine. Afterwards they can't be recovered |
| 4 | [B1, B3, B4](#bugs-found-in-code-review) (B2 is fixed by 1.0) | ✅ Done. Small fixes to real bugs; makes Phase 1 testing less noisy |
| 5 | [1.0](#10-one-peer-module-shared-by-caller-and-callee) first, then [1.5](#15-ice-servers-stun-turn-from-env-trickle-ice), then [1.1](#11-send-raw-bytes-not-json) → [1.2](#12-backpressure) → [1.3](#13-stream-received-files-to-disk) → [1.4](#14-sha-256-integrity-check) | 1.0 removes the duplicated caller/callee code so every later item changes one place, not two. 1.1–1.4 build on each other; 1.5 is independent |
| 6 | [4.5](#45-benchmarks) part B: "after" numbers | Produces the README table |
| 7 | [2.1](#21-migrate-the-server-to-typescript) first, then [2.2](#22-fix-the-userroommap-leak)–[2.7](#27-health-check-graceful-shutdown-production-start) | Converting to TypeScript first means the other server changes are written once, in TS |
| 8 | [4.1](#41-unit-and-integration-tests-vitest), [4.2](#42-end-to-end-tests-playwright) | Unit tests can also be written alongside Phases 1–2 |
| 9 | [5.4](#54-upgrade-dependencies), [5.6](#56-bundle-and-render-performance) | Upgrade the framework, then trim the bundle, before building new UI on it |
| 10 | Phase 3 ([3.1](#31-multiple-files-and-folders-with-a-queue)–[3.6](#36-pwa-optional)) | Features build on the new framed protocol from Phase 1 |
| 11 | [4.4](#44-docker-compose), then [5.3](#53-rewrite-the-readme) last | The README needs the benchmark table, demo GIF and final setup steps |

---

## ✅ Shipped (v0.1)

- Token-based pairing with explicit accept
- Share link **and QR code** (`/share?code=`). The QR code already exists in [ShareLink.tsx](../Client/app/ShareLink.tsx); item [3.3](#33-qr-code-and-share-link-fixes) only fixes its URL and makes it easier to scan
- Single-file transfer over the WebRTC data channel, with progress bars
- Chunk reassembly in a Web Worker; download via `file-saver`
- In-session text chat
- Light/dark theme and animated landing page
- Dockerised signaling server; client on Vercel

---

## Bugs found in code review

These are not in the original plan but are real defects in today's code. They are small; do them as one or two PRs before Phase 1 (step 4 above).

| ID | Bug | Where | Fix | Issue |
|---|---|---|---|---|
| B1 | `const [setname] = useState()` takes the state **value** (undefined), so `setname(data.fileName)` throws a `TypeError` whenever a file-info message arrives. The benchmark shows it on every transfer; the transfer still completes | `ShareCard.tsx` | ✅ Fixed: unused state and call removed | [#31](https://github.com/ShivaanjayNarula/Zippy/issues/31) |
| B2 | Duplicate listeners: `callAccepted` is added on every Connect click; `Chat` adds a `data` listener on every `peerState` change and never removes it | [ShareCard.tsx:169](../Client/app/ShareCard.tsx#L169), [Chat.tsx:31-42](../Client/app/Chat.tsx#L31-L42) | Done as part of [1.0](#10-one-peer-module-shared-by-caller-and-callee), not separately: one dispatcher, listeners removed in effect cleanup | fixed by [#1](https://github.com/ShivaanjayNarula/Zippy/issues/1) |
| B3 | Pressing Enter anywhere clicks Send, including in the token input. Throws if the chat isn't mounted (`btnRef.current` is null) | `Chat.tsx`, `ShareCard.tsx` | ✅ Fixed: Enter sends only from the chat input; Enter in the token field connects (it used to submit the form and reload the page); ⌘K is null-safe | [#32](https://github.com/ShivaanjayNarula/Zippy/issues/32) |
| B4 | Callee toasts "Successful connection" when it *sends* its answer, before the channel is open | `ShareCard.tsx` | ✅ Fixed: one `onPeerConnected` handler on `peer.on("connect")` for both sides; status shows "Connecting to …" until then | [#33](https://github.com/ShivaanjayNarula/Zippy/issues/33) |

Other defects from the earlier review are fixed as part of a phase item: worker chunk-size mismatch and counters (1.3), lost MIME type (1.3), callee without ICE config (1.5), client-trusted `socketId` (2.4), endless spinner on unknown token (2.4), SDP in logs (2.6), `nodemon` in production (2.7), wrong share-link domain (3.3), `nanoid` not declared (5.4).

---

## 🔴 Phase 1: Fix the transfer engine

Biggest gains. Changes the data channel protocol, so [API.md §3](./API.md#3-webrtc-data-channel-protocol) and [Events.md §3](./Events.md#3-data-channel-messages) must be updated with it. Target protocol: [API.md §7](./API.md#7-planned-protocol-v2).

### 1.0 One peer module, shared by caller and callee
`tooling` `perf` `client` · Issue [#1](https://github.com/ShivaanjayNarula/Zippy/issues/1)

`callUser` and `acceptUser` in `ShareCard.tsx` each build a `Peer` and repeat the same `data`, `close` and `error` handlers; the caller passes its own ICE config (TURN only) while the callee gets simple-peer's default (STUN only); `Chat` adds a second `data` listener of its own. Every Phase 1 change would otherwise have to be made twice.

- Move peer and transfer logic out of the 480-line component into a module (e.g. `lib/transfer/`): one `createPeer({ initiator })`, one shared ICE config, one message dispatcher that routes to file and chat handlers.
- `ShareCard` and `Chat` subscribe to the dispatcher instead of adding raw `peer.on("data")` listeners.
- The `callAccepted` socket listener is registered once per peer and removed when it closes.
- Pure refactor: no protocol or UI change. Fixes B2 (duplicate listeners).

**Acceptance:** exactly one `new Peer(` and one `on("data"` in the client; transfer and chat behave as before (manual test, then E2E once 4.2 exists).

### 1.1 Send raw bytes, not JSON
`perf` `client` · ADR: [ADR-013](./Technical_Decisions.md#adr-013-binary-frames-with-a-typed-control-envelope) · Issue [#2](https://github.com/ShivaanjayNarula/Zippy/issues/2)

Today each 16 KiB chunk goes through `Array.from(uint8ArrayChunk)` and `JSON.stringify`, so every byte becomes text like `"123,"`: about 3–4× more data on the wire, and CPU spent encoding and decoding on both sides.

- Send file bytes as binary frames; keep JSON only for small control messages (file offer, end-of-file, chat).
- Every frame starts with a 1-byte type tag (`0x01` control JSON, `0x02` file data). `simple-peer` can deliver strings to `data` as a `Buffer`, so `typeof` cannot tell control messages from file bytes.
- Control messages use a typed envelope `{ v: 2, type: "...", ... }` instead of dispatch by "which key is truthy".
- Chat moves onto the same framing.

**Acceptance:** bytes on the wire ≈ file size (+ < 1% framing); no `JSON.stringify` of file bytes anywhere; chat still works; a unit test round-trips encode → decode for both frame types.

### 1.2 Backpressure
`perf` `client` · Depends on 1.1 · ADR: [ADR-014](./Technical_Decisions.md#adr-014-sender-backpressure) · Issue [#3](https://github.com/ShivaanjayNarula/Zippy/issues/3)

The send loop writes chunks as fast as the file can be read. On large files the buffer fills up and the transfer stalls or the tab runs out of memory.

- Pause reading when the buffer is full; resume when it drains. First approach: honour `peer.write()` returning `false` and wait for `drain` (simple-peer already holds writes while `channel.bufferedAmount` is high).
- If benchmarks show that caps LAN throughput, switch to the channel's `bufferedAmountLowThreshold` / `bufferedamountlow` with a larger high-water mark (see ADR-014).
- Read the file with `Blob.slice().arrayBuffer()` (or `file.stream()`) instead of a new `FileReader` per chunk.

**Acceptance:** sending a 2 GB file keeps the sender tab's memory roughly flat; no stalls; throughput is not lower than after 1.1 alone.

### 1.3 Stream received files to disk
`perf` `client` · Depends on 1.1, 1.2 · ADR: [ADR-015](./Technical_Decisions.md#adr-015-stream-received-files-to-disk) · Issue [#4](https://github.com/ShivaanjayNarula/Zippy/issues/4)

`receiveWorker.ts` keeps every chunk in an array and builds one Blob at the end, so a 4 GB file needs about 4 GB of RAM.

- Write chunks to disk as they arrive: File System Access API (`showSaveFilePicker`) where supported, **StreamSaver.js** as the fallback, an in-memory Blob only as a last resort (and only for files under a size cap).
- `showSaveFilePicker` needs a user click, so the receiver must **accept the incoming file** before the sender starts. This adds a `file-offer` → `file-accept` step to the protocol, which Phase 3 (queue, pause/resume) also needs.
- Self-host StreamSaver's `mitm.html` / service worker instead of using the default third-party page.
- Fixes along the way: one shared chunk-size constant (worker used 16 000 vs 16 384); reset all counters between files; keep the sender's MIME type.

**Acceptance:** a 4 GB file is received with the receiver tab's memory roughly flat in Chrome (FSA path) and in Firefox (StreamSaver path); progress reaches exactly 100%; the saved file has the right name.

### 1.4 SHA-256 integrity check
`feature` `client` · Depends on 1.1, 1.3 · ADR: [ADR-016](./Technical_Decisions.md#adr-016-incremental-sha-256-integrity-check) · Issue [#5](https://github.com/ShivaanjayNarula/Zippy/issues/5)

The sender computes a SHA-256 of the file and the receiver checks it at the end, showing **"verified ✓"** or an error.

- `crypto.subtle.digest` can't hash incrementally, so use an incremental hasher (e.g. `hash-wasm`) in a worker on both sides.
- **Change from the original plan:** send the hash in the end-of-file message, not in the up-front metadata. Hashing before sending means reading the whole file twice and delaying the start of large transfers; hashing while sending costs nothing extra.

**Acceptance:** an untouched transfer shows "verified ✓"; a test that corrupts one byte shows a clear error; hashing doesn't lower throughput by more than ~10%.

### 1.5 ICE servers: STUN, TURN from env, trickle ICE
`perf` `client` `server` · ADR: [ADR-017](./Technical_Decisions.md#adr-017-ice-configuration-from-the-server-and-trickle-ice) · Issue [#6](https://github.com/ShivaanjayNarula/Zippy/issues/6)

The code uses public demo TURN credentials (`openrelayproject`, and `numb.viagenie.ca`, which no longer works), and the two sides differ: the caller's config replaces simple-peer's default, so it has TURN but no STUN; the callee has simple-peer's default STUN (Google, Twilio) but no TURN.

- Add `stun:stun.l.google.com:19302`.
- Read TURN settings from environment variables. Preferred: the server hands out short-lived TURN credentials (coturn `use-auth-secret`, or Metered's credentials API) so no long-lived secret ships in the client bundle. Anything in `NEXT_PUBLIC_*` is public.
- Use the same config for caller and callee.
- Turn on `trickle: true`. Trickle sends many signal messages per side, so: relay every signal message (not just one offer and one answer); the callee must **queue** candidates that arrive before the user clicks accept; incoming candidates must not re-trigger the "incoming connection" UI.

**Acceptance:** two browsers on different networks connect through TURN in a manual test; same-network connection is faster than today (measure time from Connect to `connect`); no TURN secret in the client bundle.

---

## 🟠 Phase 2: Harden the server

### 2.1 Migrate the server to TypeScript
`tooling` `server` · ADR: [ADR-018](./Technical_Decisions.md#adr-018-server-hardening-typescript-validation-rate-limits-structured-logs) · Issue [#7](https://github.com/ShivaanjayNarula/Zippy/issues/7)

Matches the client. Do it first in Phase 2 so the remaining items are written once. Share event payload types with the client (a small `shared/` types file, or duplicated types checked by tests).

**Acceptance:** `tsc --noEmit` passes in strict mode; `npm run build` outputs JS; Docker image runs the built output.

### 2.2 Fix the `userRoomMap` leak
`bug` `server` · Issue [#8](https://github.com/ShivaanjayNarula/Zippy/issues/8)

The `disconnect` handler cleans `userIdMap` and `uniqueIdMap` but never `userRoomMap`. The room feature (`joinRoom`, `message`, `ack`, `roomMsg`) is not used by the client. **Recommended:** delete the room code entirely. If [3.4](#34-short-room-codes) ends up needing rooms, it will have its own design.

**Acceptance:** no map holds an entry for a disconnected socket (covered by a test in 4.1).

### 2.3 CORS allowlist from env
`security` `server` · Issue [#9](https://github.com/ShivaanjayNarula/Zippy/issues/9)

Today Express gets `["*"]`, which matches no origin, and **Socket.io gets `origin: "*"`, so any website can open a signaling socket**. Replace both with `CORS_ORIGINS`, a comma-separated list, used by both Express and Socket.io.

**Acceptance:** a request from an origin not in the list is refused; local dev works with `CORS_ORIGINS=http://localhost:3000`.

### 2.4 Validate inputs and report errors
`security` `bug` `server` `client` · Issue [#10](https://github.com/ShivaanjayNarula/Zippy/issues/10)

- Check that `send-signal` / `accept-signal` have a string `to` and that the target exists. If not, emit an `error` event (`{ code: "PEER_NOT_FOUND" | "INVALID_PAYLOAD" | ..., message }`) to the sender instead of failing silently.
- Register the caller with `socket.id`, not the `socketId` from the payload (today any client can redirect someone else's token). Refuse a token already owned by another live socket, but let the same page take it back after a reconnect (it proves this with a random per-page secret sent at registration).
- Client: stop the spinner and show the error; add a ~30 s timeout for a callee who never accepts.

**Acceptance:** connecting to an unknown token shows an error within a second; a forged `socketId` has no effect; tests cover each error code.

### 2.5 Rate limiting
`security` `server` · Issue [#11](https://github.com/ShivaanjayNarula/Zippy/issues/11)

Limit connections per IP and signaling events per socket (token bucket, in memory; `rate-limiter-flexible` or ~30 lines of code). Over the limit: emit `error` `{ code: "RATE_LIMITED" }`, and disconnect repeat offenders.

**Acceptance:** a script sending 1 000 `send-signal` events per second gets limited; normal use is never limited.

### 2.6 Structured logging
`security` `server` · Issue [#12](https://github.com/ShivaanjayNarula/Zippy/issues/12)

Remove the `console.log(signalData)` lines (they print SDP, which contains IP addresses) and the full map dumps. Use `pino` with levels; log event names and socket ids only, never SDP or tokens at `info`.

**Acceptance:** `grep console.log Server/` finds nothing; logs are JSON lines.

### 2.7 Health check, graceful shutdown, production start
`tooling` `server` · Issue [#13](https://github.com/ShivaanjayNarula/Zippy/issues/13)

- `GET /health` → `200 {"status":"ok","uptime":…,"connections":…}`.
- On `SIGTERM`/`SIGINT`: stop accepting, close Socket.io, exit within a timeout.
- `start` runs the built server with `node`; `nodemon` moves to a `dev` script and `devDependencies`.

**Acceptance:** `curl /health` returns 200; `docker stop` exits cleanly in under ~10 s; the image no longer contains nodemon.

---

## 🟡 Phase 3: Features

All Phase 3 items use the framed protocol from Phase 1 ([API.md §7](./API.md#7-planned-protocol-v2)).

### 3.1 Multiple files and folders, with a queue
`feature` `client` · Depends on 1.3 · Issue [#14](https://github.com/ShivaanjayNarula/Zippy/issues/14)

Select several files, a whole folder (`webkitdirectory`), or drag and drop. Transfers run one after another from a queue; each file has its own `fileId`, offer/accept, progress and hash. Folder transfers keep relative paths (written into a picked directory with `showDirectoryPicker` where supported).

**Acceptance:** sending 50 files and one 1 GB file in one batch works; the receiver can accept all at once.

### 3.2 Pause, resume, cancel, and resume after a dropped connection
`feature` `client` · Depends on 1.3, 3.1 · Issue [#15](https://github.com/ShivaanjayNarula/Zippy/issues/15)

- `pause` / `resume` / `cancel` control messages, from either side.
- The receiver periodically confirms bytes written to disk (`ack`). After a dropped connection the two peers re-pair and the sender continues from the last confirmed offset.
- Limit: resume works while both tabs stay open (the sender's `File` and the receiver's open file handle live in page memory). Resuming after a page reload is out of scope.

**Acceptance:** pulling the network cable mid-transfer and reconnecting resumes from the last confirmed chunk, and the hash still verifies.

### 3.3 QR code and share-link fixes
`bug` `feature` `client` · Issue [#16](https://github.com/ShivaanjayNarula/Zippy/issues/16)

The QR code already exists. Remaining work: make `buildShareUrl` in `ShareLink.tsx` use `window.location.origin` instead of the hard-coded `SHARE_BASE_URL` (`zippy-two.vercel.app`; the deployed domain isn't recorded anywhere else); it is the only place the URL is built; show the QR code larger on the main card on desktop; with [3.4](#34-short-room-codes), encode the short code.

**Acceptance:** scanning the QR with a phone opens the right deployment with the code pre-filled.

### 3.4 Short room codes
`feature` `client` `server` · ADR: [ADR-019](./Technical_Decisions.md#adr-019-server-issued-short-room-codes) · Issue [#17](https://github.com/ShivaanjayNarula/Zippy/issues/17)

Codes like `ZIP-4821` instead of pasting a 10-character token. The server issues codes, guarantees they're unique among live sessions, expires them, and rate-limits lookups (short codes are easy to guess; explicit accept stays required).

**Acceptance:** two people can pair by reading a code aloud; an expired code returns a clear error.

### 3.5 Transfer speed and time remaining
`feature` `client` · Issue [#18](https://github.com/ShivaanjayNarula/Zippy/issues/18)

Show MB/s (smoothed, e.g. exponential moving average over ~2 s) and an ETA in the progress bar, on both sides.

**Acceptance:** speed and ETA update at most a few times per second and don't cause visible re-render jank.

### 3.6 PWA (optional)
`feature` `client` · Issue [#19](https://github.com/ShivaanjayNarula/Zippy/issues/19)

Web app manifest, icons, service worker, installable on phones. Later: Web Share Target so "Share → Zippy" works from the phone's share sheet. Coordinate the service worker with the StreamSaver fallback from 1.3.

**Acceptance:** Lighthouse PWA install check passes; app installs on Android Chrome and iOS Safari (Add to Home Screen).

---

## 🟢 Phase 4: Engineering quality

### 4.1 Unit and integration tests (Vitest)
`tooling` `client` `server` · Issue [#20](https://github.com/ShivaanjayNarula/Zippy/issues/20)

Vitest for: frame encode/decode, chunking, hashing helpers, speed/ETA maths, `truncate`; and the server's signaling logic using `socket.io-client` against a test server started on a random port (registration, relay, errors, rate limits, disconnect cleanup).

**Acceptance:** `npm test` passes in both packages; signaling handlers are covered.

### 4.2 End-to-end tests (Playwright)
`tooling` `client` · Issue [#21](https://github.com/ShivaanjayNarula/Zippy/issues/21)

Open two browser contexts, pair them, transfer a real file, compare SHA-256 of sent and received files. Chromium in CI; add Firefox for the StreamSaver path.

**Acceptance:** E2E passes locally and in CI against a locally started client and server.

### 4.3 GitHub Actions CI
`tooling` `infra` · Issue [#22](https://github.com/ShivaanjayNarula/Zippy/issues/22)

**Status: part 1 done** (step 2 of the recommended order). [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) runs on every PR and push to `main`: client `npm ci` → lint → type-check → build (Next build cache reused); server `npm ci` → `node --check`. Lint runs during builds again, the misspelled `no-explicit-any` rule in `.eslintrc.json` is fixed, and lint is at 0 errors. **Still to do:** test jobs (with 4.1/4.2) and the guards below. The issue stays open until they land.

Workflow on every PR: lint, type-check, unit tests, E2E.

Guards for the no-duplication and performance rules:
- `knip`: fails on unused files, exports and dependencies.
- `jscpd`: fails when copy-pasted blocks exceed a small threshold (excluding `components/ui/` vendor code at first).
- Bundle size report for `/` and `/share` from `next build` output, posted on the PR; fail if `/share` first-load JS grows by more than ~10% without a note in the PR.

**Acceptance:** a PR with a type error or failing test is marked red.

### 4.4 docker-compose
`tooling` `infra` · Issue [#23](https://github.com/ShivaanjayNarula/Zippy/issues/23)

`docker-compose.yml` that runs the client, server and a coturn server with one command. coturn needs its relay UDP port range published (Docker Desktop on macOS can't use host networking), and a shared secret matching the server's TURN settings from 1.5.

**Acceptance:** `docker compose up` gives a working local setup, including TURN relaying when direct connections are blocked.

### 4.5 Benchmarks
`tooling` `docs` · Issue [#24](https://github.com/ShivaanjayNarula/Zippy/issues/24)

**Status: part A done.** The harness is `Client/bench/` (`npm run bench`) and the baseline is in [Benchmarks.md](./Benchmarks.md). Part B (after Phase 1) is still to do, so the issue stays open.

Measure transfer speed and peak memory for 10 MB, 100 MB and 1 GB files **before** Phase 1 (part A, on today's code) and **after** (part B). Keep the harness in the repo (Playwright-driven, so it's repeatable) and put the table in the README, e.g. "4× faster, constant memory for multi-GB files".

**Acceptance:** a script reproduces the table; the README shows before/after with the machine and browser used.

---

## 🔵 Phase 5: Repo clean-up

### 5.1 Repo hygiene
`tooling` · Issue [#25](https://github.com/ShivaanjayNarula/Zippy/issues/25)

**Status: ✅ Done** (with 5.2 and 5.5 in one PR). The nested repo's 2 local commits were saved as a git bundle outside the project before removal.

- Delete the committed `DS_Store` file and the untracked `.DS_Store`.
- Add a root `.gitignore` (`.DS_Store`, `.idea/`, `.env*`, `node_modules/`).
- Remove the stale nested `Server/.git` repository (git commands run inside `Server/` currently hit that repo, not the main one).

### 5.2 Rename files
`tooling` `client` · Issue [#26](https://github.com/ShivaanjayNarula/Zippy/issues/26)

**Status: ✅ Done.** `SP` is now exported as `SocketProvider`. Moving non-route components out of `app/` is left for later.

| Now | After |
|---|---|
| `app/FD.tsx` | `app/FileDownload.tsx` |
| `app/FU.tsx` | `app/FileUpload.tsx` |
| `app/FUButton.tsx` | `app/FileUploadButton.tsx` |
| `app/SP.tsx` | `app/SocketProvider.tsx` (export `SocketProvider`) |
| `app/w.ts` | `app/receiveWorker.ts` |
| `app/f.ts` | `app/truncate.ts` |

Non-route components could also move to `components/` or `features/share/`. Update every file link in `docs/` in the same PR.

### 5.3 Rewrite the README
`docs` · Issue [#27](https://github.com/ShivaanjayNarula/Zippy/issues/27)

The root README still says "z1ppie", lists Node v14, and repeats the Client and Server READMEs. Add: live demo link (pick one canonical domain first, see [PRD R3](./PRD.md#10-risks-and-open-questions)), architecture diagram (sender → signaling server → receiver, TURN as fallback), benchmark table from 4.5, a GIF of a transfer, and setup instructions (local and docker compose). Shrink `Client/README.md` and `Server/README.md` to pointers.

### 5.4 Upgrade dependencies
`tooling` `client` `server` · Issue [#28](https://github.com/ShivaanjayNarula/Zippy/issues/28)

- **Node:** the plan says Node 20+, but Node 20 reached end-of-life in April 2026. Target **Node 22 LTS minimum, Node 24 LTS** in Docker and CI; add `engines` and `.nvmrc`.
- **Next.js:** the plan says 14 → 15. Next 16 has been out since late 2025, so decide at upgrade time whether to go straight to 16. Either way this brings React 19, which affects `@types/react`, Radix, framer-motion and `next-themes` versions. The app reads search params with the client `useSearchParams` hook, so the async request-API change mainly affects server components (little impact here).
- Declare `nanoid` explicitly (only installed transitively today).
- Review `simple-peer` (no release since 2022) after Phase 1; see [ADR-002](./Technical_Decisions.md#adr-002-simple-peer-as-the-webrtc-wrapper).

---

### 5.5 Remove dead and duplicate code
`tooling` `perf` `client` `server` · Issue [#29](https://github.com/ShivaanjayNarula/Zippy/issues/29)

**Status: ✅ Done** for the client rows below; the last three rows are done by the items named.

Found before the change:

| What | Status |
|---|---|
| `components/ui/compare.tsx`, `cover.tsx`, `indieCard.tsx`, `hover-border-gradient.tsx`, `dropdown-menu.tsx`, `dots2.tsx`, `shimmerButton2.tsx` | ✅ Deleted, together with the unused `assets/routline.png` and the 63-line commented-out config at the top of `tailwind.config.ts` |
| `Dots_v3` | ✅ One `LoadingDots` in `dots.tsx` with a `dotClassName` prop. Also dropped an unused `framer-motion` import, and fixes the `/share` loading fallback (it rendered a stray `/` and zero-size dots) |
| `@tabler/icons-react`, `@radix-ui/react-dropdown-menu` | ✅ Removed from `package.json`, with `@radix-ui/react-toast` |
| Share URL in `ShareLink.tsx` | ✅ One `buildShareUrl(code)` helper, computed once per render. Its base URL changes in 3.3 |
| Server room feature (`joinRoom`, `message`, `userRoomMap`) | Dead. Removed by 2.2 |
| `file-saver`, the receive worker's Blob assembly | Replaced by 1.3; delete in that PR |
| Two toast systems (shadcn `Toaster` + `react-hot-toast`) | ✅ `AppToaster` (in the root layout) is the only toast outlet and shows the cold-start notice; shadcn `toast.tsx`, `toaster.tsx` and `hooks/use-toast.ts` deleted |

**Acceptance:** `knip` reports no unused files or dependencies; build and manual smoke test pass. (Checked with an import scan; `knip` itself is added to CI in 4.3.)

### 5.6 Bundle and render performance
`perf` `client` · Issue [#30](https://github.com/ShivaanjayNarula/Zippy/issues/30)

- Load `tsparticles` (`SparklesCore`), `BackgroundBeams` and the star backgrounds with `next/dynamic` (`ssr: false`), and skip them under `prefers-reduced-motion` and on low-end mobile.
- `/share` doesn't import landing-page effects; keep its first-load JS minimal.
- Progress, speed and ETA live in a small component fed by a throttled store, so the ~480-line card doesn't re-render per chunk.
- Record first-load JS for `/` and `/share` before and after in the PR (the CI report from 4.3).

**Acceptance:** `/share` first-load JS is measurably smaller than before; React Profiler shows no full-card re-renders during a transfer.

## Later (not scheduled)

| Item | Notes |
|---|---|
| Horizontal scaling: Redis registry + `@socket.io/redis-adapter` | See [Database.md §4a](./Database.md#4a-presence-registry-in-redis-for-horizontal-scaling) |
| Multi-peer rooms (one sender, many receivers) | Needs a mesh or one connection per receiver |
| Receiver can decline an incoming connection request | Today the only option is to ignore it |
| Privacy-preserving metrics | See [Database.md §4b](./Database.md#4b-anonymous-transfer-metrics-postgresql) and [PRD §7](./PRD.md#7-success-metrics) |
| Move off Render's free tier, or add an uptime ping | Removes the cold-start notice |
