# Roadmap Revision Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One docs PR that makes `docs/*.md` and `CLAUDE.md` agree with the code at `6b0c4d9` and with each other, adopts a revised order, and adds new items. After that, GitHub issues and the tracker (#34) are brought in line.

**Architecture:** Docs only, no code changes. The "Findings" and "Decisions" sections below are the spec: each finding names the docs that are wrong and the correction; each decision settles a contradiction the docs leave open. Tasks apply them doc by doc and finish with a link and anchor check.

**Tech Stack:** Markdown, Mermaid, `gh` CLI, Node (one throwaway link-check script).

**Spec:** this file (Findings, Decisions, Revised order, New items), derived from reading `Client/`, `Server/`, `.github/` and `docs/` at commit `6b0c4d9`. Companion plan for the next code item: [2026-12-07-1.0-one-peer-module.md](./2026-12-07-1.0-one-peer-module.md).

## Global Constraints

- Item IDs are stable. Never renumber or rename an existing item heading: issue bodies link to its anchor (`#15-ice-servers-stun-turn-from-env-trickle-ice`). New work gets new IDs. A split item gets parts `A`/`B` inside its section, as 4.5 already does.
- Each doc keeps its split: "current (v0.1)" sections describe only what the code does at HEAD; anything planned stays in the planned sections.
- Branch `docs/roadmap-v2`, one PR, title `docs: revise roadmap, fix doc/code inconsistencies, add new items`. No code changes in this PR.
- Set "Last updated: 2026-12-07" in every doc that carries the line.
- GitHub writes (new issues, comments, tracker edit) happen only after the user approves this plan, in Task 5.

## Findings

| # | Where the docs say it | What the code (or another doc) says | Fix |
|---|---|---|---|
| F1 | API.md §1 CORS, Architecture §7 (deployment row, Configuration), ROADMAP 2.3 and 3.3, PRD R3/Q4, CLAUDE.md ("zippy-iota.vercel.app in CORS", Env line) | `Server/index.js:10-33`: Express gets `["*"]` (the localhost and zippy-iota entries are commented out); as an array entry `"*"` matches no origin, so cross-origin reads of Express routes are refused. Socket.io gets `origin: "*"`, a real wildcard: **any site can open a signaling socket**. `zippy-iota` appears only in a comment | Describe exactly that. 2.3 adds "Socket.io accepts every origin today". R3 becomes "the share-link domain (`zippy-two`) is hard-coded; the deployed domain isn't recorded anywhere" |
| F2 | ROADMAP 1.0, 1.5; ADR-009; ADR-017 Context; Architecture §7 STUN/TURN row and §9.1 table; CLAUDE.md Gotchas | The caller's `config` replaces simple-peer's default, so it has **two TURN entries (one dead) and no STUN**. The callee passes no config and gets simple-peer's default **STUN (Google, Twilio), no TURN** (`simple-peer/index.js:1038`) | Replace "no STUN / only the caller has ICE config" with that per-side description |
| F3 | Events.md §1 catalogue | Server anchors are one line late: `details` 52, `send-signal` 64, `signaling` emit 68, `accept-signal` 75, `callAccepted` emit 80, `disconnect` 86, `joinRoom` 41, `ack` 44, `message` 47, `roomMsg` 49 | Fix the anchors |
| F4 | Events.md §4 ("97–98%"), Benchmarks.md ("92–97%"), CLAUDE.md ("~95%") | `16000/16384` → computed ceiling ≈ 97.6%; the benchmark observed 92–97% | Everywhere: "stops short of 100% (≈ 97% computed; 92–97% observed in the benchmark)" |
| F5 | API.md §5 calls `SocketId`/`setSocketId` "not used by any consumer"; 5.5 says dead code is removed | Still in `SocketProvider.tsx:31,37`; `console.log(userDetails.socket)` at `ShareCard.tsx:105` | Add both to 1.0's scope (it retypes the context) |
| F6 | ROADMAP "How we work", Done row: "no new duplication or unused code (checked by CI)" | CI has no such check (4.3 "still to do") | "(checked by CI once 4.3 B lands)" |
| F7 | Technical_Decisions index: ADR-020 "**Proposed**" | Its body says "Partly accepted" | Index: "Partly accepted (4.3 part 1)" |
| F8 | PRD §7 Throughput target "≥ 5 MB/s"; PRD §8 Throughput "Unmeasured" | v0.1 baseline already does 4.9–6.7 MB/s (Benchmarks.md); §8 targets "≥ 3× baseline" | §7: "≥ 20 MB/s at 100 MB on the benchmark machine (3× v0.1)"; §8 current state: "4.9–6.7 MB/s (baseline v0.1)" |
| F9 | PRD FR-6 lists two states | Since B4: "No connection" / "Connecting to …" / "Connected to …" | Add the middle state |
| F10 | Events.md §6.4 last row (B3) | B3 shipped and is already in §5 | Delete the row |
| F11 | ROADMAP 5.6 "the 400-line card" | ~480 lines | "the ~480-line card" |
| F12 | ROADMAP order puts all dependency work at step 9 (5.4) | `npm audit --omit=dev`: client has critical/high advisories in `next@14.2.15` (and `nanoid`, `postcss`, `ws`, `socket.io-parser` transitively); the internet-facing server has high/critical in `express`, `body-parser`, `path-to-regexp`, `proxy-addr`, `engine.io`, `socket.io-parser`, `ws` | New 5.4 A (patch/minor fixes inside current majors) at the front of the order (D1, D2) |
| F13 | 1.1 acceptance needs a unit test; 2.2/2.4 acceptance need tests "in 4.1"; 1.0 says "E2E once 4.2 exists" | 4.1 and 4.2 are scheduled at step 8, after Phases 1–2 | Split 4.1/4.2; their A parts go before 1.0/1.1 (D2) |
| F14 | Order rationale: "2.1 first so server changes are written once, in TS" | 1.5 (step 5) rewrites server signaling (`signal` event, TURN credentials) in JS first | 1.5 moves after 2.1 (D1) |
| F15 | ADR-017 "`GET /ice-servers` or a socket event"; API §7.1 and Events §6.1 commit to `GET /ice-servers` | Express CORS refuses every cross-origin read today (F1), so the client couldn't read that endpoint until 2.3 | Use a socket event (D3) |
| F16 | ROADMAP 1.1 sends "file offer, end-of-file" as control messages and doesn't mention `hello`; API §7.3 assigns `file-offer`/`file-end` to 1.3/1.4 and `hello` to 1.1 | Contradiction in which item introduces which message | Mapping in D4, applied identically to ROADMAP, API §7.3, Events §6.2 |
| F17 | ADR-013 "frames ≤ 16 KiB, header included"; the chunk-size fix is scheduled in 1.3 | A 16 KiB chunk + 1-byte header is 16 KiB + 1; 1.1 creates the codec that needs the constant | D5 |
| F18 | Throttled progress is owned by 5.6 (step 9) and 3.5; CLAUDE.md requires it already | After 1.1 removes JSON, per-chunk `setState` jumps from ~400/s to > 1 000/s; the gain would turn into render jank | D6: the throttled store is built in 1.1 |
| F19 | ROADMAP 2.1 allows "duplicated types checked by tests" | CLAUDE.md forbids duplicated shared types; Docker builds with context `Server/` and Vercel's root is `Client/`, so a shared folder needs deploy changes nobody has planned | D7 |
| F20 | ROADMAP 3.1 acceptance "the receiver can accept all at once" | ADR-015: `showSaveFilePicker` needs a user gesture **per file** | D9 |
| F21 | ROADMAP 3.4 and PRD US-19 use `ZIP-4821` (digits) | ADR-019 rejects digits-only (10 000 codes) for Crockford base32 | Examples become `ZIP-7K4Q`; length still decided in 3.4 |
| F22 | 1.2 acceptance "2 GB", 1.3 "4 GB" | Benchmark default tops out at 1 GB; the acceptance doesn't say how it's measured | Name the command: `BENCH_SIZES=2048 npm run bench` (1.2), `BENCH_SIZES=4096` (1.3) |
| F23 | 3.2 "the two peers re-pair" | Undefined: manual or automatic | Manual: caller presses Connect, callee accepts; automatic reconnect is out of scope |
| F24 | Bugs list ends at B4 | Untracked bugs in the code: B5–B10 below | Add them |
| F25 | ROADMAP "Later": "Receiver can decline an incoming connection request" | Worse than missing: a second caller's `signaling` overwrites `signalingData` while connected (`ShareCard.tsx:90-94`); accepting it replaces `peerRef` and orphans the live peer | New 3.9, scheduled |

## Decisions

- **D1 Order.** See "Revised order" below.
- **D2 Splits.** 5.4 A (security patches inside current majors, plus `.github/dependabot.yml`) / 5.4 B (Node 24, Next 15 or 16, React 19). 2.6 A (delete the `console.log` lines that print SDP and map dumps; ~10 deleted lines in JS) / 2.6 B (pino, with 2.1). 4.1 A (Vitest in `Client/`, `npm test`, CI job) / 4.1 B (server Vitest, set up in 2.1, grown by each 2.x). 4.2 A (E2E smoke for transfer and chat, run in CI) / 4.2 B (Firefox project, StreamSaver path, with 1.3). 4.3 B: `knip`, `jscpd`, and an offline Markdown link and anchor check (`lychee --offline --include-fragments`); the bundle-size report moves to 5.6.
- **D3 ICE config over the socket.** Client → server `ice-servers` with an ack callback, sent before each `createPeer`; the ack returns `{ iceServers: RTCIceServer[], ttl: number }`. Fresh credentials per peer, no CORS, no extra cold-start request. Drop `GET /ice-servers` from API §7.1, Events §6.1, Architecture §9.1.
- **D4 Protocol introduced per item.** 1.1: envelope `{v:2,type}`, `hello {v, features}`, `chat {text}`, `file-offer {fileId,name,size,mime}`, `file-end {fileId}`. 1.3: `file-accept {fileId,offset}`, `file-reject {fileId}`, `ack {fileId,bytes}`. 1.4: `sha256` field on `file-end`, `file-verified {fileId,ok}`. 3.1: `relativePath?`, `batchId?` on `file-offer`. 3.2: `pause`/`resume`/`cancel`. 3.9 (signaling, not data channel): `decline` (below).
- **D5 Frame size.** `FRAME_SIZE = 16 * 1024` bytes including the 1-byte type; data payload `FRAME_SIZE - 1`. Constants live in `Client/lib/transfer/protocol.ts`, created by 1.1 and imported by sender, receiver and worker. In 1.1 the receiver computes progress from bytes received / `size`, which fixes the stop at ≈ 97% there rather than in 1.3.
- **D6 Progress store in 1.1.** `Client/lib/transfer/progress.ts`: a tiny external store read with `useSyncExternalStore` that notifies at most once per animation frame and at most ~10/s. A small `<TransferProgress>` component reads it. 3.5 adds speed and ETA to the same store; 5.6 keeps only lazy effects and the bundle report.
- **D7 Shared protocol types (2.1).** Repo-root `shared/protocol.ts` holds socket event names, payload types and error codes; data-channel constants stay client-only (D5). The server's Docker build context becomes the repo root (Render: Dockerfile path `Server/Dockerfile`, context `.`). The client gets `experimental.externalDir: true` plus a `@shared/*` path. 2.1's acceptance adds: "Render and Vercel both deploy from the new layout".
- **D8 1.6 gate.** After 1.2, run `BENCH_SIZES=100,1024`. If 100 MB is below 20 MB/s (3 × 6.7) and simple-peer's fixed 64 KiB in-flight cap (`MAX_BUFFERED_AMOUNT`) is the limit, do 1.6 instead of reaching into simple-peer's private `_channel` (ADR-014 option 2). Otherwise close 1.6 as "not needed", with the numbers.
- **D9 Accept-all (3.1).** Chromium: one `showDirectoryPicker()` for the batch. Other browsers: one StreamSaver download per file; the browser may ask once to allow multiple downloads. Zip streaming is out of scope.
- **D10 Decline and busy (3.9).** Client → server `decline { to, reason: "declined" | "busy" }`; server → caller `declined { from, reason }`. A callee already connected or already showing a prompt auto-declines with `busy`. The server accepts the new event alongside v0.1 events for one release.

## Revised order

Replaces the table under "Recommended order" in ROADMAP.md.

| Step | Items | Why this position |
|---|---|---|
| 1–4 | 5.1, 5.2, 5.5 · 4.3 (part 1) · 4.5 A · B1, B3, B4 | ✅ Done |
| 5 | 5.4 A, 2.6 A | The live client and server carry critical/high advisories, and the server logs SDP (IP addresses). Both are small and need no design |
| 6 | B5, B6, B7, B9 | Small user-facing bugs, one of them silent data corruption (B5). B8 and B10 sit in code that 1.0 rewrites, so 1.0 fixes them, as with B2 |
| 7 | 4.6, then 4.2 A | Accessible names give the E2E tests stable role-based selectors; the E2E smoke test (running in CI) then guards 1.0 and Phase 1 |
| 8 | 1.0 (fixes B2, B8, B10) | Every later Phase 1 change touches one place, not two |
| 9 | 4.1 A, 4.3 B | A unit-test runner before 1.1's codec test; duplication, unused-code and link guards before the big rewrites |
| 10 | 1.1 → 1.2 → 1.6 gate (D8) → 1.3 (with 4.2 B) → 1.4 | Each builds on the previous one |
| 11 | 4.5 B | "After" numbers for the README |
| 12 | 2.1 (starts 4.1 B) → 2.3 → 1.5 → 2.2 → 2.4 → 2.5 → 2.6 B → 2.7 → 2.8 | Server in TypeScript before 1.5 rewrites signaling |
| 13 | 5.4 B → 5.6 → 5.7 | Upgrade the framework, then trim the bundle |
| 14 | 3.3 → 3.5 → 3.9 → 3.7 → 3.1 → 3.2 → 3.4 → 3.8 → 3.6 | Small independent items first; 3.2 needs 3.1; PWA last because its service worker must coexist with StreamSaver's |
| 15 | 4.4 → 5.3 | The README needs the benchmark table, GIF and final setup |

(In ROADMAP.md, link each ID to its heading anchor as the current table does.)

## New items

Text to add to ROADMAP.md, each in the phase named by its ID, in the existing style (labels line, issue link, short description, **Acceptance**). The `Issue` link is filled in by Task 5.

| ID | Title · labels | Description | Acceptance |
|---|---|---|---|
| B5 | Upload while disconnected or twice · `bug` `client` | The upload button works with no peer (TypeError, spinner stuck) and while a send is running (two loops interleave; the receiver's file is corrupt) | Upload is disabled unless connected and idle; E2E: double click sends one intact file |
| B6 | Download button saves a placeholder · `bug` `client` | `setdownloadFile("sjdf")` shows the row on the first chunk; clicking download then calls `saveAs("sjdf")`, which `file-saver` treats as a URL | Download disabled until the Blob exists; placeholder removed |
| B7 | Connecting to your own token · `bug` `client` | Only length is checked; the offer comes back to the same page | Own token → error toast "That's your own token", no network call |
| B8 | Chat history carries into the next session · `bug` `client` · fixed by 1.0 | `Chat` stays mounted, so messages from a previous peer show to the next one | History cleared when the peer changes (E2E in 1.0) |
| B9 | Copy actions fail on non-secure origins · `bug` `client` | `navigator.clipboard` is undefined over `http://<LAN IP>`; ShareCard toasts "Copied" before writing | One `copyText(text, label)` helper, used by ShareCard and ShareLink: awaits `writeText`, success toast after it resolves, error toast otherwise |
| B10 | Token registration can miss an open socket · `bug` `client` · fixed by 1.0 | `details` is sent only from a `connect` listener added in an effect; if the socket connected first, the token is never registered | Register immediately when `socket.connected` |
| 1.6 | Replace simple-peer with a native peer module (gated, D8) · `perf` `client` · ADR-022 | Same `createPeer`/`PeerConnection` interface as 1.0, built on `RTCPeerConnection` with one ordered channel, `binaryType = "arraybuffer"` (no Buffer-vs-string ambiguity) and `bufferedAmountLowThreshold`. Removes `simple-peer`, `@types/simple-peer` and their Node polyfills from `/share` | E2E green; throughput ≥ 1.2's result; `/share` first-load JS smaller (numbers in PR); ADR-002 superseded |
| 2.8 | Security headers · `security` `client` | `next.config` `headers()`: CSP `frame-ancestors 'none'` (the Accept button must not be clickjackable), `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`; full `script-src` CSP in report-only first | Headers present on `/` and `/share`; `/share` can't be framed; E2E green |
| 3.7 | Keep transfers alive · `feature` `client` | Screen Wake Lock while sending or receiving; `beforeunload` confirmation while a transfer is active; both released when it ends | Android Chrome screen stays on through a 1 GB transfer; closing the tab mid-transfer asks first |
| 3.8 | Safety code · `security` `feature` `client` | Both sides show a ≥ 64-bit code (e.g. six words) from SHA-256 of the two DTLS fingerprints (`a=fingerprint` in the local and remote SDP, sorted). Matching codes prove the signaling server didn't swap the connection | Codes match on both sides; a test that alters one fingerprint changes the code |
| 3.9 | Decline and busy · `feature` `client` `server` | D10. Moves "Receiver can decline" out of Later and fixes F25 | Caller sees "<id> declined" or "<id> is busy" within 1 s; a live connection is never replaced by an incoming request |
| 4.6 | Accessible names and stable selectors · `tooling` `client` | `aria-label` on every icon-only button (copy token, share, copy link, upload, download, send, terminate); unique `id`/`htmlFor` pairs (three labels share `htmlFor="name"` today); connection status in a `role="status"` live region. `SharePage` switches to `getByRole` | No icon-only button without a name; Lighthouse accessibility ≥ 95 on `/share`; bench still runs |
| 5.7 | Wake the server early · `perf` `client` | The landing page sends one `fetch(SERVER_URL, { mode: "no-cors" })` on mount to start a Render cold start. `/share` shows "Waking up the server…" only if the socket hasn't connected after 2 s, replacing the 8 s notice on every page load | Coming from `/`, the token appears sooner on a cold server (measured); no notice when the server is warm |

ADR-022 (Proposed, 1.6): "Native RTCPeerConnection instead of simple-peer". Context: simple-peer has had no release since 2022; a fixed 64 KiB in-flight cap; Buffer polyfills; private `_channel` needed for ADR-014 option 2. Decision: gated by D8. Consequences: ➕ smaller bundle, direct flow control, no Buffer gotcha; ➖ we own ICE/negotiation glue (~100 lines).

## Review Focus

1. **Renamed headings break issue links.** Issue bodies #1–#33 link heading anchors. Expect no existing item heading to change; checked by the anchor script (Task 4).
2. **Order, release plan and tracker disagree.** ROADMAP order, PRD §11 and the #34 body must list the same items in the same order. Checked by the cross-check step in Task 4.
3. **Planned behaviour leaking into "current" sections.** API §1–6, Events §1–5, Architecture §1–8 and Database §1–4 must describe HEAD only. New items and decisions go to the planned sections. Checked by a grep for new IDs inside current sections (Task 4).
4. **Protocol mapping drift.** ROADMAP 1.1/1.3/1.4/3.1/3.2, API §7.3 and Events §6.2 must use D4 identically. Checked by a grep for each message name (Task 4).
5. **Line anchors pointing at the wrong code.** Every `file#Lnn` link must point within the file's length (stale-but-in-range anchors are checked by eye for the ones this PR touches). Checked by the anchor script.

---

### Task 1: Fix factual errors (F1–F11)

**Files:** `docs/API.md`, `docs/Architecture.md`, `docs/Events.md`, `docs/Benchmarks.md`, `docs/Technical_Decisions.md`, `docs/PRD.md`, `docs/ROADMAP.md`, `CLAUDE.md`

- [ ] **Step 1:** `git checkout -b docs/roadmap-v2`
- [ ] **Step 2:** Apply F1–F11 exactly as the Findings table says. In CLAUDE.md also: "Issues #1–#33 map to roadmap items" → "Issues #1–#33 and #40+ map to roadmap items"; Gotchas: per-side ICE (F2) and progress wording (F4).
- [ ] **Step 3: Verify**

Run: `grep -rn "zippy-iota.vercel.app\` in CORS\|does nothing\|no STUN\|only the caller\|97–98%\|~95%\|400-line" docs CLAUDE.md`
Expected: no output.

- [ ] **Step 4: Commit** `git commit -am "docs: correct CORS, ICE, anchors and stale facts against the code"`

### Task 2: Apply decisions to the planned sections (F15–F21, D3–D10)

**Files:** `docs/API.md` §7, `docs/Events.md` §6, `docs/Architecture.md` §9, `docs/Technical_Decisions.md` (ADR-013, 014, 015, 017, 018, 019), `docs/Database.md` §5

- [ ] **Step 1:** API §7.1: delete the `/ice-servers` row. §7.2: add `ice-servers` (ack `{iceServers, ttl}`) and `decline`/`declined` (D10). No new error code: "busy" travels as `declined.reason`. §7.3: an "Item" column matching D4.
- [ ] **Step 2:** Events §6.1: replace both `GET /ice-servers` arrows with `emit ice-servers (ack)` before `new Peer`, and add the decline branch. §6.2: label which messages arrive in 1.1/1.3/1.4.
- [ ] **Step 3:** ADR-013: frame constants per D5. ADR-014: name `MAX_BUFFERED_AMOUNT = 64 KiB` and link the D8 gate. ADR-017: socket event per D3. ADR-018: shared-types layout per D7. ADR-019: example `ZIP-7K4Q`. ADR-015: accept-all per D9.
- [ ] **Step 4:** Architecture §9.1: the diagram and table no longer mention `/ice-servers`. §9.3: add `shared/protocol.ts` and `Client/lib/transfer/{peer,protocol,progress}.ts`.
- [ ] **Step 5: Verify**

Run: `grep -rn "GET /ice-servers" docs` then `grep -rn "file-offer\|file-end\|file-accept\|hello\|file-verified" docs/ROADMAP.md docs/API.md docs/Events.md`
Expected: first command prints nothing; in the second, each message is tied to the same item as in D4 in all three files.

- [ ] **Step 6: Commit** `git commit -am "docs: settle ICE delivery, frame size, protocol mapping and shared types"`

### Task 3: Revised order, splits and new items (F12–F14, F20–F25, D1, D2, D8, new items)

**Files:** `docs/ROADMAP.md`, `docs/PRD.md`, `docs/Technical_Decisions.md`, `docs/Benchmarks.md`, `CLAUDE.md`

- [ ] **Step 1: ROADMAP.** Replace the order table with "Revised order". Add A/B parts to 2.6, 4.1, 4.2, 4.3, 5.4 (D2) inside their existing sections. Add B5–B10 to the bugs table and 1.6, 2.8, 3.7, 3.8, 3.9, 4.6, 5.7 as sections in their phases. Edit item text for: 1.0 (scope + F5, fixes B2/B8/B10, per-side ICE note), 1.1 (D4, D5, D6), 1.2 (F22 command, D8), 1.3 (D4, F22 command, 4.2 B), 1.4 (D4), 1.5 (after 2.1, D3), 2.1 (D7, starts 4.1 B; remove "or duplicated types checked by tests"), 2.3 (F1), 3.1 (D9), 3.2 (F23), 3.3 (F1 wording, add `navigator.share` on mobile), 3.4 (F21), 3.5 (builds on D6), 5.6 (bundle report moved here; F11). Remove "Receiver can decline" from Later. "Last updated: 2026-12-07".
- [ ] **Step 2: PRD.** §5: US-22 "see a safety code that matches my peer's" (3.8), US-23 "keep the phone awake and be warned before closing during a transfer" (3.7), US-24 "decline a request, and have callers told I'm busy" (3.9). §6.5: FR-32 (3.7), FR-33 (3.8), FR-34 (3.9), FR-35 headers (2.8). §7/§8 per F8; §8 new row "Dependencies: no known critical/high advisories in production deps · ❌ (F12) · ✅ 5.4 A + Dependabot". §10: R3 per F1; new R8 "The safety code (3.8) only protects users who compare it". §11 release plan:

| Release | Contents |
|---|---|
| v0.1.x | 5.4 A, 2.6 A, B5–B10, 4.6, 4.2 A, 1.0, 4.1 A, 4.3 B |
| v0.2 | 1.1–1.4 (1.6 if the gate says so), 4.2 B, 4.5 B |
| v0.3 | 2.1, 1.5, 2.2–2.8, 4.1 B, 5.4 B, 5.6, 5.7 |
| v0.4 | Phase 3 (3.1–3.9) |
| v1.0 | 4.4, 5.3 |

- [ ] **Step 3: ADRs.** Add ADR-022 (text under "New items") to the index and body. ADR-021: note 5.4 A precedes the major upgrade.
- [ ] **Step 4: Benchmarks.md.** "What the baseline shows": the progress bullet points to 1.1 (D5), not 1.3; the pairing bullet points to 1.5 "(after 2.1)".
- [ ] **Step 5: CLAUDE.md.** Working agreement's order sentence: "renames, hygiene and dead-code removal (done), CI skeleton (done), baseline benchmarks (done), bug fixes B1/B3/B4 (done); next: security patches (5.4 A, 2.6 A), bugs B5–B9, accessible names (4.6), E2E smoke (4.2 A), then 1.0". Gotchas: add "Known bugs" pointer to B5–B10.
- [ ] **Step 6: Commit** `git commit -am "docs: revised order, split items and new roadmap items"`

### Task 4: Consistency checks

**Files:** none committed (script lives in the scratchpad)

- [ ] **Step 1: Anchor and line-link check.** Write a Node script (in the session scratchpad, not the repo) that, for every `](path#frag)` and `](#frag)` link in `docs/*.md` and `CLAUDE.md`, checks: the file exists; for `.md` targets the fragment equals a heading slug (GitHub rule below, with `-1`, `-2` suffixes for duplicates); for code targets `#Ln` or `#Ln-Lm` is within the file's line count.

```js
const slug = (h) => h.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-");
```

Run: `node <scratchpad>/check-links.mjs`
Expected: `0 broken links`. Also run it against `main` first to confirm none of the existing item anchors that issues link to disappeared (compare the two heading lists: only additions).

- [ ] **Step 2: Order cross-check.** Extract the item IDs in order from the ROADMAP order table and from PRD §11.
Expected: same set; every ID has a heading in ROADMAP (`grep -n "^### <id> \|^| <id> |"`).

- [ ] **Step 3: Current-section check.**
Run: `grep -n "B5\|B6\|B7\|B9\|1\.6\|2\.8\|3\.[789]\|4\.6\|5\.7\|ice-servers\|decline" docs/API.md docs/Events.md docs/Architecture.md docs/Database.md`
Expected: hits only in API §7, Events §6, Architecture §9, Database §5 (check line numbers against the section starts).

- [ ] **Step 4: Push and open the PR**

PR body: what changed (Findings F1–F25 summary table, Decisions D1–D10, new items), "how it was tested" (Task 4 output), "docs updated" (all). No `Closes`.

### Task 5: GitHub issues and tracker (after the user approves)

- [ ] **Step 1: Confirm with the user** that issues may be created and the tracker rewritten (public, outward-facing).
- [ ] **Step 2: Create issues** for B5, B6, B7, B8, B9, B10, 1.6, 2.8, 3.7, 3.8, 3.9, 4.6, 5.7: title `[<id>] <title>`, body in the format of #1 (description, Acceptance, Source link to the ROADMAP anchor, Branch, Definition of done), labels from the New items table plus the phase label (`phase-1`…`phase-5`; bugs `bug` only).
- [ ] **Step 3: Backfill links.** Put each new issue number into its ROADMAP item and bugs-table row; commit `docs: link new roadmap issues` on the same PR branch.
- [ ] **Step 4: Comment on changed issues** (#1, #2, #3, #4, #5, #6, #7, #9, #12, #14, #15, #16, #17, #18, #20, #21, #22, #28, #30): one comment each, "Scope updated in docs/ROADMAP.md by PR #<n>: <one line from Task 3 Step 1>".
- [ ] **Step 5: Rewrite #34's body** to the revised order (same checkbox style; done items stay ticked; A/B parts listed separately).

Run: `gh issue view 34 --json body -q .body | grep -c "\- \[ \]"`
Expected: one unchecked box per open item or part in the revised order.
