# Roadmap

The improvement plan for Zippy, in five phases. **Each numbered item is one GitHub issue and one pull request.** Item IDs (`1.1`, `2.4`, `B2` …) are stable: use them in issue titles, branch names and PR descriptions so the docs, issues and PRs stay linked.

Last updated: 2026-12-22. Progress is tracked in [issue #34](https://github.com/ShivaanjayNarula/Zippy/issues/34), in the recommended order.

- Current behaviour (v0.1) is described in [Architecture.md](./Architecture.md), [API.md](./API.md) and [Events.md](./Events.md).
- The design choices behind this plan are recorded as proposed ADRs in [Technical_Decisions.md](./Technical_Decisions.md#proposed-decisions-improvement-plan).
- Product requirements and targets are in [PRD.md](./PRD.md).

---

## How we work

| Rule | Detail |
|---|---|
| One item → one issue → one PR | Don't bundle items. Small, reviewable PRs. Exception: small B-items may share one PR (one issue each; the PR closes all of them), as B1/B3/B4 did |
| Branch name | `<type>/<id>-<slug>`, e.g. `perf/1.1-binary-chunks`, `chore/5.1-repo-hygiene` |
| Issue title | `[<id>] <title>`, e.g. `[1.2] Add backpressure to the sender` |
| PR description | Links the issue (`Closes #<n>`), says what changed, how it was tested, and which docs were updated |
| Docs | A PR that changes behaviour, protocol, events or config updates the matching doc in `docs/` **in the same PR** |
| No duplication | Reuse before you write: search for an existing helper, component, type or constant first. Shared values (chunk size, frame types, ICE config, event names, error codes) live in one module. No `_v2` copies of components. Delete dead code instead of keeping it |
| Optimised | No file bytes through JSON, no whole files in memory, bounded buffers. Per-chunk work stays out of React state (progress throttled to ≤ ~10 updates/s). Heavy effects load lazily. Transfer-engine PRs include before/after numbers from [4.5](#45-benchmarks) |
| Done | Acceptance criteria below are met, CI is green, no new duplication or unused code (checked by CI's guards job, [4.3](#43-github-actions-ci) B), docs updated |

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
| 2 | [4.3](#43-github-actions-ci) part 1 (lint + type-check + build) | ✅ Done. Every later PR gets checked automatically |
| 3 | [4.5](#45-benchmarks) part A: benchmark harness + baseline on v0.1 | ✅ Done. The "before" numbers had to be measured before Phase 1 changes the transfer engine |
| 4 | [B1, B3, B4](#bugs-found-in-code-review) | ✅ Done |
| 5 | [5.4](#54-upgrade-dependencies) A, [2.6](#26-structured-logging) A | ✅ Done. The live client and server carried critical/high advisories, and the server logged SDP, which contains IP addresses. Both were small and needed no design; Next.js advisories remain until 5.4 B |
| 6 | [5.4](#54-upgrade-dependencies) B, [B5, B6, B7, B9](#bugs-found-in-code-review) | ✅ 5.4 B and B5, B6, B7, B9 done (B5's E2E check is in 4.2 A). 5.4 B moved up: Next.js's own advisories apply to this app (App Router RSC, image optimizer). Small user-facing bugs, one of them silent data corruption (B5). B8 sits in code that 1.0 rewrites, so 1.0 fixes it, as with B2. B10 ([#46](https://github.com/ShivaanjayNarula/Zippy/issues/46)) shipped as its own PR right after 5.4 B (done): in dev the token never shows when arriving from the landing page link, and production can lose the same race |
| 7 | [4.6](#46-accessible-names-and-stable-selectors), then [4.2](#42-end-to-end-tests-playwright) A | ✅ Done. Accessible names give the E2E tests stable role-based selectors; the E2E smoke test, running in CI, then guards 1.0 and Phase 1 |
| 8 | [1.0](#10-one-peer-module-shared-by-caller-and-callee) (fixes B2, B8) | ✅ Done. Removes the duplicated caller/callee code so every later item changes one place, not two |
| 9 | [4.1](#41-unit-and-integration-tests-vitest) A, [4.3](#43-github-actions-ci) B | ✅ Done (4.1 A and 4.3 B). A unit-test runner before 1.1's codec test; duplication, unused-code and link guards before the big rewrites |
| 10 | ✅ [1.1](#11-send-raw-bytes-not-json), [1.2](#12-backpressure), [1.3](#13-stream-received-files-to-disk) and [4.2](#42-end-to-end-tests-playwright) B (Firefox E2E, [#21](https://github.com/ShivaanjayNarula/Zippy/issues/21)) and [1.4](#14-sha-256-integrity-check) (done). [1.6](#16-replace-simple-peer-with-a-native-peer-module) not needed: the 1.2 benchmark gate kept simple-peer | Each builds on the previous one. The 1.6 gate used 1.2's benchmark, and the 64 KiB cap did not limit throughput |
| 11 | ✅ [4.5](#45-benchmarks) part B: "after" numbers | ✅ Done. Produces the README table |
| 12 | [B11](#bugs-found-in-code-review) ([#72](https://github.com/ShivaanjayNarula/Zippy/issues/72)) → [B13](#bugs-found-in-code-review) ([#78](https://github.com/ShivaanjayNarula/Zippy/issues/78)) → ✅ [2.1](#21-migrate-the-server-to-typescript) (done; starts 4.1 B) → ✅ [2.3](#23-cors-allowlist-from-env) (done) → ✅ B15 → ✅ B16 → ✅ [1.5](#15-ice-servers-stun-turn-from-env-trickle-ice) (done) → ✅ [2.2](#22-fix-the-userroommap-leak) (done) → ✅ [2.4](#24-validate-inputs-and-report-errors) (done) → ✅ [2.5](#25-rate-limiting) (done) → ✅ [2.6](#26-structured-logging) B (done) → ✅ [2.7](#27-health-check-graceful-shutdown-production-start) (done) → ✅ [2.8](#28-security-headers) (done) | B11 and B13 come first: both are small and user-facing (a reconnected token stays unreachable; leaving `/share` keeps the token registered), and they ship before the server rewrite. 2.1 carries the B11 guard over to TypeScript. The server moves to TypeScript before 1.5 rewrites signaling, so that code is written once. 2.3 comes before 1.5 so the server checks origins before it hands out TURN credentials. 1.5 doesn't affect the benchmark (same machine, no TURN), so it can wait |
| 13 | ✅ [5.6](#56-bundle-and-render-performance) (done) → ✅ [5.7](#57-wake-the-server-early) (done) | Trim the bundle, then wake the server early, before building new UI on it |
| 14 | ✅ [3.3](#33-qr-code-and-share-link-fixes) (done) → ✅ [3.5](#35-transfer-speed-and-time-remaining) (done) → ✅ [3.9](#39-decline-and-busy) (done) → ✅ [3.7](#37-keep-transfers-alive) (done) → ✅ [3.1](#31-multiple-files-and-folders-with-a-queue) (done) → ✅ [3.2](#32-pause-resume-cancel-and-resume-after-a-dropped-connection) (done) → ✅ [3.4](#34-short-room-codes) (done) → ✅ [3.8](#38-safety-code) (done) → ✅ [3.6](#36-pwa-optional) (done) | Small independent items first; 3.2 needs 3.1; the PWA comes last. It ships with no service worker, so it can't clash with the download service worker from 1.3 (scope `/zippy-download/`) |
| 15 | ✅ [4.4](#44-docker-compose) (done), then ✅ [5.3](#53-rewrite-the-readme) (done, last) | The README needs the benchmark table, demo GIF and final setup steps |

Items split into parts (A/B) are one issue with one PR per part; the issue closes with the last part.

---

## ✅ Shipped (v0.1)

- Token-based pairing with explicit accept
- Share link **and QR code** (`/share?code=`). The QR code already exists in [ShareLink.tsx](../Client/app/ShareLink.tsx); item [3.3](#33-qr-code-and-share-link-fixes) (✅ done) fixed its URL and made it easier to scan
- Single-file transfer over the WebRTC data channel, with progress bars
- Chunk reassembly in a Web Worker; download via `file-saver`
- In-session text chat
- Light/dark theme and animated landing page
- Dockerised signaling server; client on Vercel

---

## Bugs found in code review

These are not in the original plan but are real defects in today's code. They are small. B1, B3 and B4 shipped as one PR; B5, B6, B7 and B9 shipped in one PR at step 6; B2 and B8 were fixed by 1.0, which rewrote the code they lived in. B10 shipped on its own (#46). B11 (server) and B13 (client) shipped as their own PRs, and B15 (client) shipped as its own PR. B16 (server, `CORS_ORIGINS` normalisation) shipped as its own PR.

| ID | Bug | Where | Fix | Issue |
|---|---|---|---|---|
| B1 | `const [setname] = useState()` takes the state **value** (undefined), so `setname(data.fileName)` throws a `TypeError` whenever a file-info message arrives. The benchmark shows it on every transfer; the transfer still completes | `ShareCard.tsx` | ✅ Fixed: unused state and call removed | [#31](https://github.com/ShivaanjayNarula/Zippy/issues/31) |
| B2 | Duplicate listeners: `callAccepted` is added on every Connect click; `Chat` adds a `data` listener on every `peerState` change and never removes it. A page whose peer closed can't call a new peer (stale `callAccepted` listener) | [ShareCard.tsx:96](../Client/app/ShareCard.tsx#L148-L202), [Chat.tsx:25-30](../Client/app/Chat.tsx#L25-L30) | ✅ Fixed by [1.0](#10-one-peer-module-shared-by-caller-and-callee): one dispatcher, listeners removed in effect cleanup | [#1](https://github.com/ShivaanjayNarula/Zippy/issues/1) |
| B3 | Pressing Enter anywhere clicks Send, including in the token input. Throws if the chat isn't mounted (`btnRef.current` is null) | `Chat.tsx`, `ShareCard.tsx` | ✅ Fixed: Enter sends only from the chat input; Enter in the token field connects (it used to submit the form and reload the page); ⌘K is null-safe | [#32](https://github.com/ShivaanjayNarula/Zippy/issues/32) |
| B4 | Callee toasts "Successful connection" when it *sends* its answer, before the channel is open | `ShareCard.tsx` | ✅ Fixed: one `onPeerConnected` handler on `peer.on("connect")` for both sides; status shows "Connecting to …" until then | [#33](https://github.com/ShivaanjayNarula/Zippy/issues/33) |
| B5 | The upload button works with no peer (TypeError, progress stuck) and while a send is already running (two send loops interleave, so the receiver's file is corrupt) | `ShareCard.tsx`, `FileUpload.tsx` | ✅ Fixed: upload enabled only when connected and idle, and a `sendingRef` guard blocks a second send. The E2E check (a double click sends one intact file) is in [4.2](#42-end-to-end-tests-playwright) A | [#41](https://github.com/ShivaanjayNarula/Zippy/issues/41) |
| B6 | `setdownloadFile("sjdf")` shows the download row on the first chunk; clicking download then calls `saveAs("sjdf")`, which `file-saver` treats as a URL | `ShareCard.tsx`, `FileDownload.tsx` | ✅ Fixed: download disabled until the Blob exists; placeholder removed; an old Blob is cleared when a new file's `info` arrives | [#42](https://github.com/ShivaanjayNarula/Zippy/issues/42) |
| B7 | Only the token's length is checked, so you can connect to your own token; the offer comes back to the same page | `ShareCard.tsx` | ✅ Fixed: own token → error toast "That's your own token", no network call | [#43](https://github.com/ShivaanjayNarula/Zippy/issues/43) |
| B8 | `Chat` stays mounted, so messages from a previous peer are shown to the next one | `Chat.tsx` | ✅ Fixed by [1.0](#10-one-peer-module-shared-by-caller-and-callee): history cleared when the peer changes | [#44](https://github.com/ShivaanjayNarula/Zippy/issues/44) |
| B9 | Copy actions fail on non-secure origins (`navigator.clipboard` is undefined over `http://<LAN IP>`), and ShareCard toasts "Copied" before writing | `ShareCard.tsx`, `ShareLink.tsx` | ✅ Fixed: one `copyText(text, label)` helper (`copyText.ts`) used by both: awaits `writeText`, success toast after it resolves, error toast otherwise | [#45](https://github.com/ShivaanjayNarula/Zippy/issues/45) |
| B10 | `details` is sent only from a `connect` listener added in an effect; if the socket connected first, the token is never registered | `ShareCard.tsx` | ✅ Fixed in its own PR: `register()` runs on every `connect` and immediately when `socket.connected`; its listener is removed by name in cleanup | [#46](https://github.com/ShivaanjayNarula/Zippy/issues/46) |
| B11 | On reconnect, the old socket's `disconnect` deletes `uniqueIdMap[token]` even when it already maps to the new socket, so the token becomes unreachable | [Server/src/server.ts](../Server/src/server.ts#L210-L214) | ✅ Fixed: the server deletes `uniqueIdMap[token]` only if it still maps to the disconnecting `socket.id`. Own server-only PR | [#72](https://github.com/ShivaanjayNarula/Zippy/issues/72) |
| B12 | Unconfirmed: one SHA-256 mismatch in a 5 MB E2E variant under heavy local load (QA, during 1.0). Not reproduced since. Not reproduced in the 1.1 runs (3 E2E rounds, the bench up to 1 GB), but there is no hash check yet to detect a mismatch | `receiveWorker.ts`, `ShareCard.tsx` | ✅ Closed, not reproduced: no mismatch in the 1.4 save and hash runs, 32 E2E runs, or the five sizes in [After Phase 1](./Benchmarks.md#after-phase-1) with the hash check. Reopen if seen | [#77](https://github.com/ShivaanjayNarula/Zippy/issues/77) |
| B13 | Leaving `/share` doesn't disconnect the socket: `SocketProvider` never calls `socket.disconnect()` on unmount, so the token stays registered on the server | `SocketProvider.tsx` | ✅ Fixed: the socket connects on mount and disconnects on unmount, so the server frees the token when you leave `/share`. Checked under StrictMode in dev. Client only, no protocol change | [#78](https://github.com/ShivaanjayNarula/Zippy/issues/78) |
| B14 | Two sessions on one machine (e.g. normal and incognito Chrome) never connect: Chrome hides host candidates behind `.local` mDNS names, and the caller has only dead TURN and no STUN, so ICE fails. Not a regression. Workaround: `--disable-features=WebRtcHideLocalIpsWithMdns` (Firefox: `media.peerconnection.ice.obfuscate_host_addresses=false`) | `lib/transfer/peer.ts` | ✅ Fixed by [1.5](#15-ice-servers-stun-turn-from-env-trickle-ice) (STUN on both sides, TURN from env, trickle). Manual check passed: normal and incognito Chrome on one machine connect | [#85](https://github.com/ShivaanjayNarula/Zippy/issues/85) |
| B15 | Share links and the QR code point at `zippy-two.vercel.app`, which is no longer active, so every shared link opened a dead site | `ShareLink.tsx` | ✅ Fixed: `SHARE_BASE_URL` is `https://zippy-iota.vercel.app`; an E2E test checks the link in the share dialog (domain and token). Since 3.3 links use the page's origin, see the 3.3 row in the roadmap | [#93](https://github.com/ShivaanjayNarula/Zippy/issues/93) |
| B16 | A trailing slash in `CORS_ORIGINS` (e.g. `https://zippy-iota.vercel.app/`) matches no origin, so the live site is refused | `Server/src/server.ts` | ✅ Fixed: `parseCorsOrigins()` normalises entries (trim, strip trailing `/`, lowercase); tests cover slash, case, spaces | [#95](https://github.com/ShivaanjayNarula/Zippy/issues/95) |
| B17 | Browser tests fail under load: the sender's short success toast is checked only after the receiver has hashed the file, so under suite load it can be gone and the test flakes (seen in the 3.7 runs) | `Client/e2e/smoke.spec.ts`, `Client/e2e/batch.spec.ts`, `Client/e2e/speedEta.spec.ts`, `Client/playwright.config.ts`, `Client/lib/transfer/sink.ts`, `Client/tests/unit/sink.test.ts` | ✅ Fixed: toasts are watched from before the step that ends the transfer (`smoke.spec.ts`, `batch.spec.ts`); speedEta uses 100 MB, not 300; Playwright runs 2 workers; the "sender leaves mid-batch" test closes the tab like a user. App bug found on the way: a cancelled file could stay on disk while locked, so the delete is now retried (`sink.ts`, unit tests). Three clean full local runs were reached with B20 | [#112](https://github.com/ShivaanjayNarula/Zippy/issues/112) |
| B18 | The `/share` card and the landing page say both people must be on the same network, which is untrue since TURN (1.5); the sender toast reads "Sended file successfully" | `ShareCard.tsx`, `page.tsx` | ✅ Fixed: "Send files straight to another browser.", "Peer-to-peer file sharing, straight from browser to browser." and "File sent"; the smoke E2E checks all three | [#125](https://github.com/ShivaanjayNarula/Zippy/issues/125) |
| B19 | Per-IP limits (the 2.5 connection cap and the 3.4 failed-lookup limit) use the first `X-Forwarded-For` entry when `TRUST_PROXY=1`, which the client sends, so a new fake value per connection dodges both limits | `Server/src/server.ts` | ✅ Fixed: with `TRUST_PROXY=1` the address is `CF-Connecting-IP` (Cloudflare on Render), else the first `X-Forwarded-For` entry, else the socket address; server tests cover both settings. Live check after deploy pending (see [API.md §2](./API.md#rate-limits-25)) | [#119](https://github.com/ShivaanjayNarula/Zippy/issues/119) |
| B20 | On a slow connection, Terminate or leaving `/share` mid-transfer can show the other side "Connection lost" instead of "disconnected", because `cancel` waits behind file data and `terminate()` closes after 500 ms | `ShareCard.tsx` | ✅ Fixed: the leaver's data channel closes once its send queue is empty, so the goodbye is delivered first, with a 10 s limit; the screen resets at once; `cancel` no longer waits for a full queue. Tests: slow-channel tests (`tests/support/slowChannel.ts`, `resume.spec.ts`). Three clean full local runs reached | [#129](https://github.com/ShivaanjayNarula/Zippy/issues/129) |
| B21 | Terminate after a call is answered but before it connects leaves `calledId` set, so every incoming call gets "busy" until the user calls someone or reloads. A failed connection caused it too | `ShareCard.tsx` | ✅ Fixed: a call that ends before it connects (Terminate, a failed connection, or the partner leaving right after accepting) frees the caller: the call timer, `calledId`, "Connecting to…" and the Connect spinner are cleared. Tests: `decline.spec.ts` and `resume.spec.ts`, with `tests/support/deadIce.ts` | [#131](https://github.com/ShivaanjayNarula/Zippy/issues/131) |
| B22 | The pause test (`pauseCancel.spec.ts`) failed now and then: the progress still moved after the pause. The app stops as it should; data sent before the pause was still arriving, and the test took half a second of silence as "stopped" | `Client/e2e/pauseCancel.spec.ts` | ✅ Fixed: the test waits until the receiver has everything the sender sent, then both sides must stay still for 1 s | [#133](https://github.com/ShivaanjayNarula/Zippy/issues/133) |
| B23 | Accept answered the code in the "Peer's code" box, not the person in the request, so changing the box or calling someone else before accepting connected to the wrong person or left the card "busy" | `ShareCard.tsx` | ✅ Fixed: Accept ends an own call and always connects to the request's caller; the screen and transfers use the real partner, not the box text. An answer from the person you called drops their own waiting request, so calling back someone whose call timed out connects. A request still waiting when a call connects is declined busy. Tests: `decline.spec.ts` and `resume.spec.ts` | [#134](https://github.com/ShivaanjayNarula/Zippy/issues/134) |
| B24 | Cancel transfer does nothing after a declined or unanswered Reconnect | `ShareCard.tsx`, `Client/e2e/resume.spec.ts` | ✅ Fixed: Cancel works on a suspended transfer whether or not a call is ringing or was declined; the partner is told on the next connect; a cancelled file is not offered again and the sender's queue stops. Tests in `resume.spec.ts` | [#136](https://github.com/ShivaanjayNarula/Zippy/issues/136) |
| B25 | No "didn't answer" when two people call each other at once and nobody accepts: ICE candidates from the refused call stop the timer | `ShareCard.tsx`, `Client/e2e/decline.spec.ts` | ✅ Fixed: only an `answer` stops the call timer and shows Terminate, so an unanswered call still gets "didn't answer" after 30 s. Test in `decline.spec.ts` | [#137](https://github.com/ShivaanjayNarula/Zippy/issues/137) |

Other defects from the earlier review are fixed as part of a phase item: worker chunk-size mismatch (1.1, ✅ done), worker counters not reset between files (1.3), lost MIME type (1.3), caller and callee using different ICE config (1.5), client-trusted `socketId` (2.4 ✅), endless spinner on unknown token (2.4 ✅), SDP in logs (2.6), `nodemon` in production (2.7), wrong share-link domain (B15, ✅ fixed); `nanoid` not declared was fixed in 5.4 B.

---

## 🔴 Phase 1: Fix the transfer engine

Biggest gains. Changes the data channel protocol, so [API.md §3](./API.md#3-webrtc-data-channel-protocol) and [Events.md §3](./Events.md#3-data-channel-messages) must be updated with it. Target protocol: [API.md §7](./API.md#7-planned-protocol-v2).

### 1.0 One peer module, shared by caller and callee
`tooling` `perf` `client` · Issue [#1](https://github.com/ShivaanjayNarula/Zippy/issues/1)

**Status: ✅ Done** (also closes #44). Fixes B2 and B8. Peer setup and the data channel dispatch live in `lib/transfer/peer.ts`; `ShareCard` and `Chat` use it. Chat is now written through `peer.write`, so during a transfer it waits behind file chunks already queued (accepted).

`callUser` and `acceptUser` in `ShareCard.tsx` each build a `Peer` and repeat the same `data`, `close` and `error` handlers; the caller passes its own ICE config (TURN only) while the callee gets simple-peer's default (STUN only); `Chat` adds a second `data` listener of its own. Every Phase 1 change would otherwise have to be made twice.

- Move peer creation and message dispatch out of the ~480-line component into `lib/transfer/peer.ts`: one `createPeer({ initiator })` returning `{ peer, send, subscribe }`, one ICE constant, one `on("data")` that parses once and fans out to subscribers.
- `ShareCard` and `Chat` subscribe instead of adding raw `peer.on("data")` listeners; `Chat`'s unsubscribe runs in effect cleanup.
- The ICE constant is still used by the **caller only**. Giving the callee the caller's list (TURN only, one dead) would make it wait up to simple-peer's 5 s ICE timeout on every accept. 1.5 unifies the two sides.
- The `signal` socket listener is registered once, on mount, and routed to the current peer (a per-peer listener leaks when Connect is clicked twice, because the orphaned peer never closes). All socket listeners are removed by name in effect cleanup, which also makes React StrictMode in dev safe.
- The sender loop and receive worker stay in `ShareCard` until 1.1 rewrites them.
- No protocol or UI change. Fixes B2 (duplicate listeners) and B8 (chat history across sessions); B10 (missed registration) was fixed earlier in #46; removes the unused `SocketId`/`setSocketId` context fields and a debug `console.log`.

**Acceptance:** exactly one `new Peer(` and one `on("data"` in the client; the E2E suite (4.2 A) passes, plus new tests for Connect clicked twice, reconnect after Terminate (chat shown once, old history gone), and leaving the page; E2E also passes against `npm run dev` (StrictMode). Plan: [docs/superpowers/plans/2026-12-07-1.0-one-peer-module.md](./superpowers/plans/2026-12-07-1.0-one-peer-module.md).

### 1.1 Send raw bytes, not JSON
`perf` `client` · ADR: [ADR-013](./Technical_Decisions.md#adr-013-binary-frames-with-a-typed-control-envelope) · Issue [#2](https://github.com/ShivaanjayNarula/Zippy/issues/2)

**Status: ✅ Done.** Benchmark: 2.6–3.8× the baseline ([Benchmarks.md](./Benchmarks.md#after-11)). Protocol: [API.md §3](./API.md#3-webrtc-data-channel-protocol).

Today each 16 KiB chunk goes through `Array.from(uint8ArrayChunk)` and `JSON.stringify`, so every byte becomes text like `"123,"`: about 3–4× more data on the wire, and CPU spent encoding and decoding on both sides.

- Send file bytes as binary frames; keep JSON only for small control messages (file offer, end-of-file, chat).
- Every frame starts with a 1-byte type tag (`0x01` control JSON, `0x02` file data). `simple-peer` can deliver strings to `data` as a `Buffer`, so `typeof` cannot tell control messages from file bytes.
- Control messages use a typed envelope `{ v: 2, type: "...", ... }` instead of dispatch by "which key is truthy".
- Chat moves onto the same framing.
- Messages this item introduces: `hello {v, features}` (both sides on `connect`; a mismatched `v` shows "please reload"), `chat {text}`, `file-offer {fileId, name, size, mime}` and `file-end {fileId}`. The sender streams data frames right after `file-offer`; the accept step comes in 1.3 ([API.md §7.3](./API.md#73-data-channel-v2)).
- One module, `lib/transfer/protocol.ts`, holds `FRAME_SIZE = 16 * 1024` (type byte included, so a data frame carries 16 383 file bytes) and the frame types. Sender, receiver and worker import it. The receiver computes progress from bytes received / `size`, so it reaches 100% (the worker's separate 16 000 goes away).
- Progress moves out of per-chunk React state into `lib/transfer/progress.ts`: a small store read with `useSyncExternalStore` that notifies at most once per animation frame **and** at most ~10 times per second, shown by a small progress component. Without it, the faster sender would trigger over 1 000 `setState` calls per second.

**Acceptance:** bytes on the wire ≈ file size (+ < 1% framing); no `JSON.stringify` of file bytes anywhere; chat still works; a unit test (4.1 A) round-trips encode → decode for both frame types; receiver progress reaches exactly 100%; progress re-renders ≤ ~10/s; E2E green; benchmark before/after in the PR. The E2E test "chat works during a transfer" (4.2 A), which could fail under load with the JSON sender, passed in every 1.1 run without changes to its assertions. Backpressure was needed for large files; it is done in 1.2.

### 1.2 Backpressure
`perf` `client` · Depends on 1.1 · ADR: [ADR-014](./Technical_Decisions.md#adr-014-sender-backpressure) · Issue [#3](https://github.com/ShivaanjayNarula/Zippy/issues/3)

**Status: ✅ Done.** The sender waits for `drain` when `write()` returns `false` and reads with `slice().arrayBuffer()`. Gate result: 100 MB at 20.0 MB/s with the 64 KiB cap, 19.7 MB/s with 1 MiB, so [1.6](#16-replace-simple-peer-with-a-native-peer-module) is not needed. Benchmark: [Benchmarks.md](./Benchmarks.md#after-12). Protocol unchanged; [API.md §3](./API.md#3-webrtc-data-channel-protocol).

The send loop writes chunks as fast as the file can be read. On large files the buffer fills up and the transfer stalls or the tab runs out of memory.

- Pause reading when the buffer is full; resume when it drains. First approach: honour `peer.write()` returning `false` and wait for `drain` (simple-peer already holds writes while `channel.bufferedAmount` is high).
- If benchmarks show that caps LAN throughput, switch to the channel's `bufferedAmountLowThreshold` / `bufferedamountlow` with a larger high-water mark (see ADR-014).
- Read the file with `Blob.slice().arrayBuffer()` (or `file.stream()`) instead of a new `FileReader` per chunk.

- simple-peer holds writes once `bufferedAmount` passes a fixed 64 KiB (`MAX_BUFFERED_AMOUNT`), which may cap throughput on fast or high-latency links. After this item, run `BENCH_SIZES=100,1024 npm run bench`: if 100 MB runs below 20 MB/s (3× the v0.1 baseline) because of that cap, do [1.6](#16-replace-simple-peer-with-a-native-peer-module) next instead of reaching into simple-peer's private `_channel`; otherwise close 1.6 as not needed, with the numbers.

**Acceptance:** `BENCH_SIZES=100,1024 npm run bench`: the sender tab's peak memory is about the same for 1 GB as for 100 MB (judge the sender only; the receiver still holds the whole file until 1.3); no stalls; throughput is not lower than after 1.1 alone.

### 1.3 Stream received files to disk
`perf` `client` · Depends on 1.1, 1.2 · ADR: [ADR-015](./Technical_Decisions.md#adr-015-stream-received-files-to-disk) · Issue [#4](https://github.com/ShivaanjayNarula/Zippy/issues/4)

`receiveWorker.ts` keeps every chunk in an array and builds one Blob at the end, so a 4 GB file needs about 4 GB of RAM.

- Write chunks to disk as they arrive: File System Access API (`showSaveFilePicker`) where supported, **StreamSaver.js** as the fallback, an in-memory Blob only as a last resort (and only for files under a size cap).
- `showSaveFilePicker` needs a user click, so the receiver must **accept the incoming file** before the sender starts. This adds a `file-offer` → `file-accept` step to the protocol, which Phase 3 (queue, pause/resume) also needs.
- Self-host StreamSaver's `mitm.html` / service worker instead of using the default third-party page. *(Replaced in the PR: our own same-origin service worker, no StreamSaver dependency; see the status below.)*
- Messages this item adds: `file-accept {fileId, offset}`, `file-reject {fileId}` and `ack {fileId, bytes}` ([API.md §7.3](./API.md#73-data-channel-v2)).
- Fixes along the way: reset all counters between files; keep the sender's MIME type; delete `file-saver` and the worker's Blob assembly. (The shared frame-size constant arrives earlier, in 1.1.)
- Firefox joins the E2E suite in [4.2](#42-end-to-end-tests-playwright) B, which moved out of this PR to [#21](https://github.com/ShivaanjayNarula/Zippy/issues/21).

**Acceptance:** `BENCH_SIZES=4096 npm run bench`: the receiver tab's memory stays roughly flat in Chrome (FSA path; headless Playwright can't drive the native save picker, so the bench stubs `showSaveFilePicker` with an origin-private-file-system handle via `page.addInitScript`), and a 4 GB manual run does the same in Firefox (StreamSaver path); progress reaches exactly 100%; the saved file has the right name.

**Status: done** (`perf/1.3-stream-to-disk`, [#4](https://github.com/ShivaanjayNarula/Zippy/issues/4)). Decided in the brief and PR: the fallback is our own same-origin service worker (`public/zippy-download-sw.js`, scope `/zippy-download/`), not StreamSaver.js ([ADR-015](./Technical_Decisions.md#adr-015-stream-received-files-to-disk), Q2); Firefox E2E moved to [#21](https://github.com/ShivaanjayNarula/Zippy/issues/21) (Q3). Acceptance, measured ([Benchmarks.md](./Benchmarks.md#after-13)): progress reaches 100%, the saved file has the right name, and the Chrome receiver is **bounded, not flat** (+24, +85, +144 MiB for 100 MB, 1 GB, 4 GB). The Firefox 4 GB run completes with a matching hash, but its memory is not separated from Playwright's download capture; the real-Firefox run was done in [4.2](#42-end-to-end-tests-playwright) B ([Benchmarks](./Benchmarks.md#real-firefox-receiver-2-gb-42-b)).

### 1.4 SHA-256 integrity check
`feature` `client` · Depends on 1.1, 1.3 · ADR: [ADR-016](./Technical_Decisions.md#adr-016-incremental-sha-256-integrity-check) · Issue [#5](https://github.com/ShivaanjayNarula/Zippy/issues/5)

The sender computes a SHA-256 of the file and the receiver checks it at the end, showing **"verified ✓"** or an error.

- `crypto.subtle.digest` can't hash incrementally, so use an incremental hasher (e.g. `hash-wasm`) in a worker on both sides.
- Messages: adds `sha256` to `file-end` and adds `file-verified {fileId, ok}` ([API.md §7.3](./API.md#73-data-channel-v2)).
- **Change from the original plan:** send the hash in the end-of-file message, not in the up-front metadata. Hashing before sending means reading the whole file twice and delaying the start of large transfers; hashing while sending costs nothing extra.

**Acceptance:** an untouched transfer shows "verified ✓"; a test that corrupts one byte shows a clear error; hashing doesn't lower throughput by more than ~10%.

**Status: done** (`feature/1.4-sha256-verify`, [#5](https://github.com/ShivaanjayNarula/Zippy/issues/5)). `hash-wasm` runs in a worker on both sides ([ADR-016](./Technical_Decisions.md#adr-016-incremental-sha-256-integrity-check)). Protocol v4 adds `sha256` to `file-end` and `file-verified` ([API.md §3](./API.md#3-webrtc-data-channel-protocol)). The receiver deletes a damaged file and both sides say so; the sender's success toast waits for `file-verified`. Measured in [Benchmarks.md](./Benchmarks.md#after-14): hash mode −1% (100 MB) and −2% (1 GB), save mode −2% at 500 MB; 100 MB in save mode is within run-to-run noise. The E2E corrupt-one-byte test shows the damaged-file error on both sides and the next transfer still works. C7 (resume re-hash) waits for [3.2](#32-pause-resume-cancel-and-resume-after-a-dropped-connection). [B12](#bugs-found-in-code-review) was closed in 4.5 B (not reproduced).

### 1.5 ICE servers: STUN, TURN from env, trickle ICE
`perf` `client` `server` · ADR: [ADR-017](./Technical_Decisions.md#adr-017-ice-configuration-from-the-server-and-trickle-ice) · Issue [#6](https://github.com/ShivaanjayNarula/Zippy/issues/6)

**Status: ✅ Done.** C7 passed by hand after deploy: a phone on mobile data and a laptop on Wi-Fi connect through TURN, and normal and incognito Chrome on one machine connect (B14). The TURN env vars are set on Render. Config in `Server/src/config.ts`, the `ice-servers` event in `shared/protocol.ts`, one `createPeer()` with trickle on both sides. Event names stay the same (Q1); TURN credentials were static until 4.4 (Q3). Connect time is in [Benchmarks.md](./Benchmarks.md#after-15).

The code uses public demo TURN credentials (`openrelayproject`, and `numb.viagenie.ca`, which no longer works), and the two sides differ: the caller's config replaces simple-peer's default, so it has TURN but no STUN; the callee has simple-peer's default STUN (Google, Twilio) but no TURN. This also fixes [B14](#bugs-found-in-code-review) (two sessions on one machine never connect).

**Do after [2.1](#21-migrate-the-server-to-typescript)**: this item rewrites server signaling, and 2.1 moves the server to TypeScript first so that code is written once.

- Add `stun:stun.l.google.com:19302`.
- Read TURN settings from server environment variables. The server hands out short-lived TURN credentials (coturn `use-auth-secret`, or Metered's credentials API) through a socket event with an ack, `ice-servers` → `{ iceServers, ttl }`, which the client sends before each new peer. No HTTP endpoint: it would need CORS (today Express refuses every cross-origin read) and a second request to a cold server. No long-lived secret ships in the client bundle; anything in `NEXT_PUBLIC_*` is public.
- TURN relays cost bandwidth, so credentials go only to allowed origins (2.3's `allowRequest` check, which lands first) and `ice-servers` is limited per socket (e.g. 10 per minute) until 2.5's general limits exist.
- Use the same config for caller and callee (the `createPeer` from 1.0 is the one place to change).
- Turn on `trickle: true`. Trickle sends many signal messages per side, so: relay every signal message (not just one offer and one answer); the callee must **queue** candidates that arrive before the user clicks accept; incoming candidates must not re-trigger the "incoming connection" UI.

**Acceptance:** two browsers on different networks connect through TURN in a manual test; same-network connection is faster than today (measure time from Connect to `connect`); no TURN secret in the client bundle.

### 1.6 Replace simple-peer with a native peer module
`perf` `client` · Gated by 1.2's benchmark · ADR: [ADR-022](./Technical_Decisions.md#adr-022-native-rtcpeerconnection-instead-of-simple-peer) · Issue [#47](https://github.com/ShivaanjayNarula/Zippy/issues/47)

**Status: not needed (closed with the 1.2 PR).** The gate ran 100 MB at 20.0 MB/s with the 64 KiB cap and 19.7 MB/s with a 1 MiB cap, so the cap is not the bottleneck and simple-peer stays. Numbers: [Benchmarks.md](./Benchmarks.md#after-12).

simple-peer has had no release since 2022, caps data in flight at a fixed 64 KiB, hides the data channel's own flow control behind a private field, delivers strings as `Buffer`s, and brings Node polyfills into the `/share` bundle.

- Keep `createPeer`, `send` and `subscribe` from 1.0. The `peer` field (a simple-peer instance in 1.0) becomes equivalent `signal()` / `destroy()` methods and `connect` / `close` / `error` events, so `ShareCard`'s `startPeer` changes in this PR. Reimplement on `RTCPeerConnection` with one ordered data channel, `binaryType = "arraybuffer"` (strings arrive as strings, binary as `ArrayBuffer`) and `bufferedAmountLowThreshold` for backpressure (ADR-014 option 2).
- Remove `simple-peer` and `@types/simple-peer`.
- **Only if the gate in [1.2](#12-backpressure) says so.** It did not, so this item is closed.

**Acceptance:** E2E green; throughput at least 1.2's result; `/share` first-load JS smaller (numbers in the PR); ADR-002 marked *Superseded*.

---

## 🟠 Phase 2: Harden the server

### 2.1 Migrate the server to TypeScript
`tooling` `server` · ADR: [ADR-018](./Technical_Decisions.md#adr-018-server-hardening-typescript-validation-rate-limits-structured-logs) · Issue [#7](https://github.com/ShivaanjayNarula/Zippy/issues/7)

**Status: ✅ Done**, except C7 (the Render and Vercel settings), which change at merge (see the PR). Server in `Server/src/` (TypeScript; `createServer()` in `server.ts`, listen in `index.ts`), tests in `Server/test/`, shared protocol in `shared/protocol.ts`, Docker build from the repo root.

Matches the client. Do it first in Phase 2, and before 1.5, so the remaining server items are written once.

- Socket event names, payload types and error codes live once in repo-root `shared/protocol.ts`, imported by both packages. No hand-kept duplicate types.
- The server's Docker build context becomes the repo root (Render: Dockerfile path `Server/Dockerfile`, context `.`). The client imports only types from `shared/protocol.ts` through a `@shared/*` path (no `experimental.externalDir`; the typed Socket checks the event names).
- Sets up Vitest for the server with a first integration test (`socket.io-client` against a server on a random port). That starts [4.1](#41-unit-and-integration-tests-vitest) B; each later 2.x item adds its tests.

**Acceptance:** `tsc --noEmit` passes in strict mode; `npm run build` outputs JS; Docker image runs the built output; Render and Vercel both deploy from the new layout; `npm test` passes in `Server/`.

### 2.2 Fix the `userRoomMap` leak
`bug` `server` · Issue [#8](https://github.com/ShivaanjayNarula/Zippy/issues/8)

The `disconnect` handler cleans `userIdMap` and `uniqueIdMap` but never `userRoomMap`. The room feature (`joinRoom`, `message`, `ack`, `roomMsg`) is not used by the client. **Recommended:** delete the room code entirely. If [3.4](#34-short-room-codes) ends up needing rooms, it will have its own design.

**Status: ✅ Done.** The room feature (`joinRoom`, `message`, `ack`, `roomMsg`, `userRoomMap`) is deleted from the server and `shared/protocol.ts`. A socket that sends `details` with a new token drops its old one if that still points to it. Tests: `Server/test/server.test.ts` (the maps are read through `createServer().registry`). Not in this item: a forged `socketId` in `details` can still leave a `userIdMap` entry; it is fixed by 2.4, which registers with `socket.id` (decision Q3).

**Acceptance:** no map holds an entry for a disconnected socket (covered by a test in 4.1).

### 2.3 CORS allowlist from env
`security` `server` · Issue [#9](https://github.com/ShivaanjayNarula/Zippy/issues/9)

**Status: ✅ Done**, except the Render `CORS_ORIGINS` setting (C6), which changes at merge (see the PR).

Today Express gets `["*"]`, which matches no origin, and **Socket.io gets `origin: "*"`, so any website can open a signaling socket**. Replace both with `CORS_ORIGINS`, a comma-separated list, used by both Express and Socket.io.

Browsers don't apply CORS to WebSockets, and engine.io's `cors` option only omits the response header; it never rejects a connection. So Socket.io also gets an `allowRequest` check that refuses a handshake whose `Origin` header isn't in `CORS_ORIGINS`.

**Acceptance:** an HTTP request and a websocket-only Socket.io client (`transports: ["websocket"]`) from an origin not in the list are both refused (test in 4.1 B); local dev works with `CORS_ORIGINS=http://localhost:3000`.

### 2.4 Validate inputs and report errors
`security` `bug` `server` `client` · Issue [#10](https://github.com/ShivaanjayNarula/Zippy/issues/10)

**Status: ✅ Done.** Every signaling payload is checked by hand-written guards (`Server/src/validate.ts`). Bad input or an unknown token gets an `error` (`INVALID_PAYLOAD`, `PEER_NOT_FOUND`). A token held by another live socket gets `TOKEN_TAKEN` unless the page's secret matches. Tokens are bound to `socket.id`. `send-signal` and `accept-signal` became `signal`; the old names are relayed for one release. The client shows one toast per code and gives up after 30 s. Tests: `Server/test/server.test.ts`, `Client/e2e/smoke.spec.ts`. Rate limits are [2.5](#25-rate-limiting).

- Check that `send-signal` / `accept-signal` have a string `to` and that the target exists. If not, emit an `error` event (`{ code: "PEER_NOT_FOUND" | "INVALID_PAYLOAD" | ..., message }`) to the sender instead of failing silently.
- Register the caller with `socket.id`, not the `socketId` from the payload (today any client can redirect someone else's token). Refuse a token already owned by another live socket, but let the same page take it back after a reconnect (it proves this with a random per-page secret sent at registration).
- Client: stop the spinner and show the error; add a ~30 s timeout for a callee who never accepts.

**Acceptance:** connecting to an unknown token shows an error within a second; a forged `socketId` has no effect; tests cover each error code.

### 2.5 Rate limiting
`security` `server` · Issue [#11](https://github.com/ShivaanjayNarula/Zippy/issues/11)

Limit connections per IP and signaling events per socket (token bucket, in memory; `rate-limiter-flexible` or ~30 lines of code). Over the limit: emit `error` `{ code: "RATE_LIMITED" }`, and disconnect repeat offenders.

**Acceptance:** a script sending 1 000 `signal` events per second gets limited; normal use is never limited.

**Status: ✅ Done.** Per socket, a hand-written token bucket (`Server/src/rateLimit.ts`, no package) on `details`, `signal`, `send-signal` and `accept-signal`: 100 events, refilled at 20/s. Over it the event is dropped and the sender gets one `error` `RATE_LIMITED` per streak; 50 drops in a row disconnect the socket. Per IP, at most 50 live sockets; the 51st gets `RATE_LIMITED` (`event: "connection"`) and is disconnected. The IP is `CF-Connecting-IP` when `TRUST_PROXY=1` (set on Render; without it every user shares one cap), so the per-IP cap is best effort without Cloudflare in front. B19 replaced the first `X-Forwarded-For` entry, which a client could fake. Limits are constants in `Server/src/config.ts`. The client shows one toast per code, with a separate message for the connection refusal. Tests: `Server/test/server.test.ts`, `Client/e2e`. Docs: [API.md §2](./API.md#rate-limits-25), [Events.md](./Events.md), [Database.md](./Database.md).

### 2.6 Structured logging
`security` `server` · Issue [#12](https://github.com/ShivaanjayNarula/Zippy/issues/12)

- **✅ Done: Part A (in JS, step 5):** delete the `console.log(signalData)` lines (they print SDP, which contains IP addresses), the `partnerSocketId` log and the full map dumps. Keep one startup line.
- **✅ Done: Part B (after 2.1):** `pino` JSON lines with levels; `LOG_LEVEL` (default `info`, lowercase values; an unknown value stops the server at startup). Logs carry event names, socket ids, error codes and disconnect reasons only; never SDP, ICE candidates, tokens, secrets, IPs or payloads, at any level. Tests: `Server/test/logging.test.ts`. Docs: [Architecture.md §7](./Architecture.md#7-deployment-topology), [ADR-018](./Technical_Decisions.md#adr-018-server-hardening-typescript-validation-rate-limits-structured-logs).

**Acceptance:** A: no SDP, token or map dump reaches the logs during a pairing (checked by running the server locally). B: `grep console.log Server/` finds nothing; logs are JSON lines.

### 2.7 Health check, graceful shutdown, production start
`tooling` `server` · Issue [#13](https://github.com/ShivaanjayNarula/Zippy/issues/13)

- `GET /health` → `200 {"status":"ok","uptime":…,"connections":…}`.
- On `SIGTERM`/`SIGINT`: stop accepting, close Socket.io, exit within a timeout.
- `start` runs the built server with `node`; `nodemon` moves to a `dev` script and `devDependencies`. Done in 2.1, except the health check and shutdown.

**Acceptance:** `curl /health` returns 200; `docker stop` exits cleanly in under ~10 s; the image no longer contains nodemon.

**Status: ✅ Done.** `GET /health` is in `Server/src/server.ts` (no `Origin` passes, an unlisted one gets 403). `Server/src/index.ts` handles `SIGTERM`/`SIGINT`: `io.close()` closes the transports and the HTTP server, exit 0; after 5 s exit 1. Browsers reconnect on their own. Tests: `Server/test/ops.test.ts` (run `npm run build` first). Docs: [API.md §1](./API.md#1-http-endpoints), [Architecture.md §4](./Architecture.md#4-backend-server), [ADR-018](./Technical_Decisions.md#adr-018-server-hardening-typescript-validation-rate-limits-structured-logs). Render's Health Check Path (`/health`) is set by the user after the merge.

### 2.8 Security headers
`security` `client` · Issue [#48](https://github.com/ShivaanjayNarula/Zippy/issues/48)

The client sends no security headers. Zippy's consent model rests on one Accept button, which another site could frame and trick users into clicking.

- `next.config` `headers()` for every route: CSP `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`.
- A full `script-src` CSP in `Content-Security-Policy-Report-Only` first; enforce it once reports are clean (Next's inline scripts need nonces).

**Status: ✅ Done.** Headers in `Client/next.config.mjs` `headers()`, with the CSP enforced now (not report-only): `script-src` allows `'unsafe-inline'` because Next.js's inline scripts have no nonces yet. A nonce-based strict `script-src` (dynamic pages) and a `report-uri`/`report-to` endpoint are a later step; the server has no report endpoint. The socket origin in `connect-src` comes from `NEXT_PUBLIC_SOCKET_SERVER_URL` at build time, and a scheme-less value fails the build. Architecture §7 lists the policy.

**Acceptance:** the headers are present on `/` and `/share`; `/share` can't be shown in an iframe; E2E green.

---

## 🟡 Phase 3: Features

All Phase 3 items use the framed protocol from Phase 1 ([API.md §7](./API.md#7-planned-protocol-v2)).

### 3.1 Multiple files and folders, with a queue
`feature` `client` · Depends on 1.3 · Issue [#14](https://github.com/ShivaanjayNarula/Zippy/issues/14)

**Status: ✅ Done.** Part A (several files and drag and drop, a queue with one file in flight, one-click batch accept; protocol v5, [API.md §3](./API.md#3-webrtc-data-channel-protocol)) and part B (folders with relative paths: picked or dropped, written into matching subfolders on Chromium, flat elsewhere; optional `relativePath` on batch offers, no version change).

Select several files, a whole folder (`webkitdirectory`), or drag and drop. Transfers run one after another from a queue; each file has its own `fileId`, offer/accept, progress and hash. Folder transfers keep relative paths (written into a picked directory with `showDirectoryPicker` where supported).

Accept-all can't open one save picker per file, because each picker needs its own user gesture. Chromium opens one `showDirectoryPicker()` for the whole batch; other browsers get one service-worker download per file (the browser may ask once to allow multiple downloads). Zip streaming is out of scope.

**Acceptance:** sending 50 files and one 1 GB file in one batch works; the receiver accepts the batch with one click (one directory picker on Chromium). Part B: a folder sent on Chromium arrives with the same tree (checked by e2e); the real-folder drop and the real-Chrome picker are checked by hand.

### 3.2 Pause, resume, cancel, and resume after a dropped connection
`feature` `client` · Depends on 1.3, 3.1 · Issue [#15](https://github.com/ShivaanjayNarula/Zippy/issues/15)

- `pause` / `resume` / `cancel` control messages, from either side.
- The receiver periodically confirms bytes written to disk (`ack`). After a dropped connection the two peers re-pair **manually** (the caller presses Connect, the callee accepts) and the sender continues from the last confirmed offset. Automatic reconnection is out of scope.
- Limit: resume works while both tabs stay open (the sender's `File` and the receiver's open file handle live in page memory). Resuming after a page reload is out of scope.

**Acceptance:** pulling the network cable mid-transfer and reconnecting resumes from the last confirmed chunk, and the hash still verifies. The drop is simulated in e2e (a test-only `RTCPeerConnection` close, `tests/support/dropConnection.ts`); the real network-off check is manual.

**Status: part A and part B ✅ done** (pause, resume and cancel from either side, and resume after a dropped connection; protocol v6, [API.md §3](./API.md#3-webrtc-data-channel-protocol)). Known limits are listed in API.md §3.

### 3.3 QR code and share-link fixes
`bug` `feature` `client` · Issue [#16](https://github.com/ShivaanjayNarula/Zippy/issues/16)

**Status: ✅ Done** (the short code, C4, came with [3.4](#34-short-room-codes)). `buildShareUrl(origin, code)` in `ShareLink.tsx` builds every link from `window.location.origin` (client only). One `ShareQr` (black on white, level M, quiet zone) shows 128 px in the dialog and 176 px centred on the card from `md` up. "Share via…" appears when `navigator.share` is a function; cancel does nothing, other errors copy the link. Manual phone scan of a Vercel preview is still open; e2e checks the origin and the pre-filled code.

The QR code already exists. Remaining work: make `buildShareUrl` in `ShareLink.tsx` use `window.location.origin` instead of the hard-coded `SHARE_BASE_URL` (`zippy-iota.vercel.app` since [B15](#bugs-found-in-code-review)); it is the only place the URL is built; show the QR code larger on the main card on desktop; on phones, offer the native share sheet (`navigator.share`) next to Copy; with [3.4](#34-short-room-codes), encode the short code.

**Acceptance:** scanning the QR with a phone opens the right deployment with the code pre-filled.

### 3.4 Short room codes
`feature` `client` `server` · ADR: [ADR-019](./Technical_Decisions.md#adr-019-server-issued-short-room-codes) · Issue [#17](https://github.com/ShivaanjayNarula/Zippy/issues/17)

**Status: ✅ Done.** The server issues `ZIP-XXXX` codes (4 Crockford base32 characters) on `details` and answers `registered {code}`; the client shows them with copy, QR and share link. A code expires 10 minutes after its page leaves (`CODE_EXPIRED`), and at most 10 000 expired codes are kept. Failed lookups are limited to 20 a minute per address. Tokens stay internal (2.4 reclaim, 3.2 resume). Rules and rollout: [ADR-019 Outcome](./Technical_Decisions.md#adr-019-server-issued-short-room-codes), [API.md §2](./API.md#2-socketio-api). The lookup limit's address is fixed with B19 ([#119](https://github.com/ShivaanjayNarula/Zippy/issues/119)). Open: a server restart issues new codes, and a suspended transfer can't resume across one: calling the new code drops it (B23).

Codes like `ZIP-7K4Q` (Crockford base32; length decided in this item, see ADR-019) instead of pasting a 10-character token. The server issues codes, guarantees they're unique among live sessions, expires them, and rate-limits lookups (short codes are easy to guess; explicit accept stays required).

**Acceptance:** two people can pair by reading a code aloud; an expired code returns a clear error.

### 3.5 Transfer speed and time remaining
`feature` `client` · Issue [#18](https://github.com/ShivaanjayNarula/Zippy/issues/18)

**Status: ✅ Done.** The progress store takes `set(doneBytes, totalBytes)`; each snapshot is `{ percent, bytesPerSec, etaSec }`, computed at publish time. Speed is an EMA with τ 2 s, after a 1 s warm-up (no speed or ETA before it). The line under each bar reads e.g. "12.3 MB/s · 0:42 left" (decimal MB; `h:mm:ss` from 1 h), shows "…" until there is data, and is hidden when done or reset. Its height is fixed, so the card doesn't shift. It is not `aria-live`; the bar keeps its name and `aria-valuenow`. The sender counts bytes handed to the channel (at most 8 MiB ahead of the receiver). QA: unit tests, e2e on both sides; bench median 9.6 MB/s, unchanged. Docs: [Architecture.md §3](./Architecture.md#3-frontend-client), [PRD FR-30](./PRD.md).

Show MB/s (smoothed, e.g. exponential moving average over ~2 s) and an ETA in the progress bar, on both sides. Built on the throttled progress store from [1.1](#11-send-raw-bytes-not-json); no new React state per chunk.

**Acceptance:** speed and ETA update at most a few times per second and don't cause visible re-render jank.

### 3.6 PWA (optional)
`feature` `client` · Issue [#19](https://github.com/ShivaanjayNarula/Zippy/issues/19)

**Status: ✅ Done.** Web app manifest `Client/app/manifest.ts` (served at `/manifest.webmanifest`; `start_url` `/share`, `display` standalone, `name`/`description` from `lib/appInfo.ts`). Icons: 192 and 512 and a 512 maskable in `Client/public/`, the 180 Apple touch icon in `Client/app/apple-icon.png`; Apple tags from `appleWebApp` in `layout.tsx` (`black` status bar, so the navbar isn't drawn under it). **No service worker:** Chrome doesn't need one to offer install, and Zippy can't work offline (it needs the signaling server). Leaving it out also keeps any worker off the `/zippy-download/` scope. Lighthouse 12 removed its PWA category, so the check is Chrome's own installability check (`e2e/pwa.spec.ts`). Web Share Target stays Later.

Web app manifest, icons and installable on phones. Later: Web Share Target so "Share → Zippy" works from the phone's share sheet.

**Acceptance:** Chrome's own installability check (`Page.getInstallabilityErrors`) reports no errors other than `in-incognito` (Playwright runs in incognito; checked in `Client/e2e/pwa.spec.ts`, with the manifest and icon sizes). Installs on Android Chrome and iOS Safari (Add to Home Screen): checked by hand on the phones after merge.

### 3.7 Keep transfers alive
`feature` `client` · Issue [#49](https://github.com/ShivaanjayNarula/Zippy/issues/49)

**Status: ✅ Done.** `lib/useKeepAlive.ts` (`startKeepAlive()` and `useKeepAlive(active)`), called once in `ShareCard`. The leave prompt runs only while a transfer is active (sender from the offer until done, declined or disconnected; receiver from Accept until done). Tests: `Client/tests/unit/useKeepAlive.test.ts` and `Client/e2e/keepAlive.spec.ts` (Chrome and Firefox). The Android 1 GB screen-on check (C3) is a manual check on the user's phone after merge. Docs: [Events.md §5](./Events.md#5-dom--ui-events), [Architecture.md §3](./Architecture.md#3-frontend-client).

Phones dim and lock during long transfers, and the browser then throttles or kills the tab. Closing the tab by mistake loses the transfer.

- Hold a Screen Wake Lock (`navigator.wakeLock.request("screen")`) while sending or receiving; re-acquire it when the page becomes visible again; release it when the transfer ends.
- Ask before leaving (`beforeunload`) while a transfer is active.

**Acceptance:** on Android Chrome the screen stays on through a 1 GB transfer; closing the tab mid-transfer asks first; no prompt when idle.

### 3.8 Safety code
`security` `feature` `client` · Issue [#50](https://github.com/ShivaanjayNarula/Zippy/issues/50)

**Status: ✅ Done.** `safetyCode(local, remote)` in `Client/lib/safetyCode.ts` hashes the two DTLS fingerprints; the word list is `Client/lib/wordlist.ts`, loaded with `import()` after connect. The SDPs come from `sdps()` in `peer.ts`, which reads simple-peer's `_pc` (private, pinned version). Each side must have exactly one distinct fingerprint, or no code is shown ("Safety code unavailable"). Firefox keeps extra fingerprint lines in `remoteDescription`, so counting every line would let a server make the codes match. Decision: [ADR-023](./Technical_Decisions.md#adr-023-safety-code-from-dtls-fingerprints). No protocol or server change. Tests: `Client/tests/unit/safetyCode.test.ts` and `Client/e2e/safetyCode.spec.ts` (Chrome and Firefox).

The signaling server relays the SDP, so a malicious or compromised server could put itself between the two browsers. A code that both people compare detects that.

- Both sides show a code derived from SHA-256 of the two DTLS fingerprints (`a=fingerprint` lines of the local and remote SDP, sorted so both sides compute the same input).
- The code carries **at least 64 bits**, e.g. six words from a 2 048-word list (~66 bits). The server must forward an offer carrying a fingerprint it chose before the callee's own certificate exists, so it cannot choose both sides' fingerprints at once. Matching the two codes is then a second-preimage search (~2^66 for 66 bits), not a birthday search (a birthday search would give only ~2^33). A short code (6 digits ≈ 20 bits) would still fall in seconds. The SDPs already pass through the app's `signal` handlers.
- Shown next to "Connected to …", with one line explaining when to compare it.

**Acceptance:** the code matches on both sides of a real connection; a unit test shows that changing one fingerprint changes the code; the code has ≥ 64 bits.

### 3.9 Decline and busy
`feature` `client` `server` · Issue [#51](https://github.com/ShivaanjayNarula/Zippy/issues/51)

**Status: ✅ Done.** `decline` and `declined` in `shared/protocol.ts`, relayed by `server.ts` (offline target dropped silently). The callee's busy check is in `onSignal` ([ShareCard.tsx#L343-L374](../Client/app/ShareCard.tsx#L343-L374)); the Decline button sits under Connect. Protocol: [API.md §2](./API.md#2-socketio-api). Two people who call each other at the same moment both get "busy". Tests: server integration and `Client/e2e/decline.spec.ts`.

Today a callee can only ignore a request, and a second caller's request replaces the first one's offer, even while connected. Accepting it replaces the live peer: since 1.0 the old connection is closed rather than left open, so the first call drops (this item fixes it).

- Client → server `decline { to, reason: "declined" | "busy" }`; server → caller `declined { from, reason }` ([API.md §7.2](./API.md#72-socketio-v2)). The server accepts the new event alongside the existing events for one release.
- The callee gets a Decline button. A callee that is already connected, or already showing a prompt, declines new requests with `busy` automatically.

**Acceptance:** the caller sees "<id> declined" or "<id> is busy" within 1 s; an incoming request never replaces a live connection (E2E).

---

## 🟢 Phase 4: Engineering quality

### 4.1 Unit and integration tests (Vitest)
`tooling` `client` `server` · Issue [#20](https://github.com/ShivaanjayNarula/Zippy/issues/20)

**Status: done** (parts A and B; [#20](https://github.com/ShivaanjayNarula/Zippy/issues/20) closed with part B). [`Client/tests/unit/`](../Client/tests/unit/) has Vitest in `Client/` (`npm test`, [`vitest.config.ts`](../Client/vitest.config.ts)) with 5 `truncate` tests. The client CI job runs them in a `Unit` step. Part B is done: [`Server/test/`](../Server/test/) has the first Vitest integration tests (`socket.io-client` against `createServer()` on a random port: registration, relay, the B11 guard, `GET /`). The 2.x items added theirs, and [#20](https://github.com/ShivaanjayNarula/Zippy/issues/20) is closed.

Vitest for: frame encode/decode, chunking, hashing helpers, speed/ETA maths, `truncate`; and the server's signaling logic using `socket.io-client` against a test server started on a random port (registration, relay, errors, rate limits, disconnect cleanup).

- **Part A (step 9, before 1.1):** Vitest in `Client/` with `npm test`, a first test (`truncate`), and a `unit` step in CI. 1.1's codec test lands on it.
- **Part B (from 2.1 on):** Vitest in `Server/`, set up by 2.1; each 2.x item adds its integration tests.

**Acceptance:** `npm test` passes in both packages and in CI; signaling handlers are covered.

### 4.2 End-to-end tests (Playwright)
`tooling` `client` · Issue [#21](https://github.com/ShivaanjayNarula/Zippy/issues/21)

**Status: done** (part A and part B; [#21](https://github.com/ShivaanjayNarula/Zippy/issues/21) closes with part B). [`Client/e2e/smoke.spec.ts`](../Client/e2e/smoke.spec.ts) has 19 tests. The `e2e` project runs all 19 in Chrome; the 5 tagged `@firefox` also run in Playwright Firefox (`e2e-firefox`): the service-worker download path (1 MB, 10 MB, scope `/zippy-download/`, terminate mid-receive) and chat both ways. The Chrome-only tests cover the save picker, the 1 MB and 10 MB transfers with a SHA-256 check, chat during a transfer, the B5 double click, and the 1.0 reconnect and leave checks. Run `npm run e2e` (builds and starts the production client and the server; needs Google Chrome, and `npx playwright install firefox` once). The `e2e` CI job installs Firefox and runs both projects. `PW_CLIENT_PORT` and `PW_SERVER_PORT` override the ports. Firefox transfers finish in under 30 s, so they do not exercise the keepalive; the real-Firefox run in [Benchmarks](./Benchmarks.md#real-firefox-receiver-2-gb-42-b) covers it.

Open two browser contexts, pair them, transfer a real file, compare SHA-256 of sent and received files.

- **Part A (step 7, before 1.0):** an `e2e` Playwright project reusing `tests/support/` (pair, transfer a 1 MB file and compare SHA-256, chat both ways, chat during a transfer, a double click on Upload sends one intact file (B5)), `npm run e2e`, and an `e2e` job in CI (Chrome).
- **Part B (done, after 1.3, [#21](https://github.com/ShivaanjayNarula/Zippy/issues/21)):** a Firefox project (`e2e-firefox`) that runs the `@firefox` tests for the service-worker download path.

**Selectors (from 4.6):** use the role/label helpers in `tests/support/sharePage.ts`. Chat input: `getByRole("textbox", { name: "Message", exact: true })` (`getByLabel("Message")` also matches the Send button). Status: `getByRole("status", { name: "Connection Status" })`; react-hot-toast also renders `role="status"`, so a bare `getByRole("status")` is ambiguous.

**Acceptance:** E2E passes locally and in CI against a locally started client and server.

### 4.3 GitHub Actions CI
`tooling` `infra` · Issue [#22](https://github.com/ShivaanjayNarula/Zippy/issues/22)

**Status: done** (part 1 and part B; [#22](https://github.com/ShivaanjayNarula/Zippy/issues/22) closes with part B). [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) runs on every PR and push to `main`: client `npm ci` → lint → type-check → build (Next build cache reused); server `npm ci` → type-check → build → test, and a Docker build from the repo root (2.1). Lint is its own step (`eslint .`, flat config in `eslint.config.mjs` since 5.4 B; Next 16 builds no longer lint), and lint is at 0 errors. The E2E job already runs ([4.2](#42-end-to-end-tests-playwright) A); the client job runs a `Unit` step (`npm test`) since [4.1](#41-unit-and-integration-tests-vitest) A. 

**Part B (step 9): guards** for the no-duplication rule and the docs:
- `knip`: fails on unused files, exports and dependencies.
- `jscpd`: fails on any copy-paste clone of 6+ lines / 50+ tokens in `app`, `lib`, `components` (including `components/ui/`), `tests`, `e2e` and `bench`.
- Offline Markdown link check (`lychee --offline --include-fragments`) over `docs/`, `CLAUDE.md` and the READMEs: catches broken file links and heading anchors after renames.

The bundle-size report moved to [5.6](#56-bundle-and-render-performance).

**Acceptance:** a PR with a type error or failing test is marked red.

### 4.4 docker-compose
`tooling` `infra` · Issue [#23](https://github.com/ShivaanjayNarula/Zippy/issues/23)

`docker-compose.yml` that runs the client, server and a coturn server with one command. coturn needs its relay UDP port range published (Docker Desktop on macOS can't use host networking), and a shared secret matching the server's TURN settings from 1.5.

**Status: ✅ Done.** `docker compose up` starts the client (`Client/Dockerfile`), the server (`Server/Dockerfile`) and coturn on localhost. coturn publishes 3478 and the 49160–49200/udp relay range. `TURN_SECRET` turns on short-lived TURN credentials on the server (coturn `use-auth-secret`, 24 h default); without it the static 1.5 credentials apply. Settings are in the root [.env.example](../.env.example). The relay check is [Client/e2e/turn.spec.ts](../Client/e2e/turn.spec.ts), opt-in with `TURN_E2E=1`. See [Architecture §7](./Architecture.md#local-stack-docker-compose-44) and [ADR-017](./Technical_Decisions.md#adr-017-ice-configuration-from-the-server-and-trickle-ice).

**Acceptance:** `docker compose up` gives a working local setup, including TURN relaying when direct connections are blocked.

### 4.5 Benchmarks
`tooling` `docs` · Issue [#24](https://github.com/ShivaanjayNarula/Zippy/issues/24)

**Status: done (parts A and B).** The harness is `Client/bench/` (`npm run bench`), the baseline is in [Benchmarks.md](./Benchmarks.md#baseline-v01), and the "after" numbers are in [After Phase 1](./Benchmarks.md#after-phase-1) and the README's Performance section.

Measure transfer speed and peak memory for 10 MB, 100 MB and 1 GB files **before** Phase 1 (part A, on today's code) and **after** (part B). Keep the harness in the repo (Playwright-driven, so it's repeatable) and put the table in the README, e.g. "4× faster, constant memory for multi-GB files".

**Acceptance:** a script reproduces the table; the README shows before/after with the machine and browser used.

### 4.6 Accessible names and stable selectors
`tooling` `client` · Issue [#52](https://github.com/ShivaanjayNarula/Zippy/issues/52)

**Status: ✅ Done.** Every icon-only button on `/share` has an `aria-label` (Copy token, Share link, Copy link, Send file, Download file, Send message, Toggle theme, Connect while loading). Inputs and labels are paired (`peer-token`, `aria-labelledby` on the token and status boxes, chat "Message", "Share link URL"). The connection status is a `role="status"` live region. Progress bars are named ("Upload progress" / "Download progress") and expose `aria-valuenow`. `tests/support/sharePage.ts` uses `getByRole` / `getByLabel`. Lighthouse accessibility on `/share` (prod build): 100.

Icon-only buttons (copy token, share, copy link, upload, download, send) have no accessible name, three labels share `htmlFor="name"` while only one input has that id, and connection status changes aren't announced. The test helpers fall back to lucide icon classes and CSS for the same reason.

- `aria-label` on every icon-only button; unique `id`/`htmlFor` pairs; connection status in a `role="status"` live region.
- `tests/support/sharePage.ts` switches to `getByRole` / `getByLabel`.

**Acceptance:** no icon-only button without an accessible name; Lighthouse accessibility ≥ 95 on `/share`; the benchmark still runs.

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

**Status: ✅ Done.** The root README said "z1ppie", listed Node v14 and repeated the Client and Server READMEs. It now has the live demo link (canonical domain, [PRD R3](./PRD.md#10-risks-and-open-questions)), an architecture diagram (sender → signaling server → receiver, TURN as fallback), the benchmark table from 4.5, a GIF of a transfer, and setup instructions (local and docker compose). `Client/README.md` covers the client's layout, setup and commands, and `Server/README.md` how to run, configure and deploy the server. All three share one format (table of contents, overview, how it works, file structure, setup, usage). The code is MIT-licensed (`LICENSE`); copied third-party code is credited in `THIRD_PARTY_NOTICES.md`.

### 5.4 Upgrade dependencies
`tooling` `client` `server` · Issue [#28](https://github.com/ShivaanjayNarula/Zippy/issues/28)

- **✅ Done: Part A (step 5): security patches inside the current majors.** `npm audit --omit=dev` reports critical/high advisories in the client (`next@14.2.15`; `ws`, `socket.io-parser`, `postcss`, `nanoid` transitively) and in the internet-facing server (`express`, `body-parser`, `path-to-regexp`, `proxy-addr`, `engine.io`, `socket.io-parser`, `ws`). Done: `next` 14.2.35 (last 14.x), express 4.22.3, socket.io 4.8.4 in both packages, `npm audit fix` without `--force`, `images.unoptimized` in `next.config.mjs` until the Next major, and `.github/dependabot.yml` (weekly, grouped; npm majors are ignored and come through roadmap items such as part B). The server has no advisories left. The client keeps 6 that need a major upgrade or have no in-range fix, including Next.js's own, so part B moved to step 6.
- **✅ Done: Part B (step 6): major upgrades.** Next.js 16.5.1 (Turbopack), React 19.3, ESLint 9 flat config (`eslint.config.mjs`), Node 24 LTS (`node:24-alpine` in Docker, CI 24, `.nvmrc` 24, `engines >=22`), `nanoid` ^6, socket.io 4.8.4, `react-loader-spinner` replaced by `LoadingDots`. `images.unoptimized` kept by choice. The `ws` advisory left then is since fixed (`ws` 8.23).
- Node: the plan said Node 20+, but Node 20 reached end-of-life in April 2026. Decided: Node 24 LTS in Docker and CI, `engines >=22`, `.nvmrc`.
- Next.js: decided to go straight to 16 (the plan said 14 → 15). This brings React 19, which affects `@types/react`, Radix, framer-motion and `next-themes` versions. The app reads search params with the client `useSearchParams` hook, so the async request-API change mainly affects server components (little impact here).
- Done: `nanoid` declared explicitly (^6).
- `simple-peer` (no release since 2022) is decided by the benchmark gate in [1.6](#16-replace-simple-peer-with-a-native-peer-module), not here.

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
| Share URL in `ShareLink.tsx` | ✅ One `buildShareUrl(origin, code)` helper, computed once per render. Since 3.3 the base URL is `window.location.origin` (`zippy-iota.vercel.app` before, B15) |
| Server room feature (`joinRoom`, `message`, `userRoomMap`) | ✅ Removed in 2.2 |
| `file-saver`, the receive worker's Blob assembly | Done in 1.3 |
| Two toast systems (shadcn `Toaster` + `react-hot-toast`) | ✅ `AppToaster` (in the root layout) is the only toast outlet; shadcn `toast.tsx`, `toaster.tsx` and `hooks/use-toast.ts` deleted |

**Acceptance:** `knip` reports no unused files or dependencies; build and manual smoke test pass. (Checked with an import scan; `knip` runs in CI since 4.3 B.)

### 5.6 Bundle and render performance
`perf` `client` · Issue [#30](https://github.com/ShivaanjayNarula/Zippy/issues/30)

**Status: ✅ Done.** Landing effects and /share stars load lazily and are skipped under low motion, QR and navbar animation are lazy, CI reports bundle size against a budget. /share first-load JS fell 14.0% and / 31.8% ([Benchmarks.md](./Benchmarks.md#bundle-size-56)); the React Profiler shows no per-chunk card renders.

- Load `tsparticles` (`SparklesCore`), `BackgroundBeams` and the star backgrounds with `next/dynamic` (`ssr: false`), and skip them under `prefers-reduced-motion` and on low-end mobile.
- `/share` doesn't import landing-page effects; keep its first-load JS minimal.
- Check with the React Profiler that the progress store from 1.1 keeps the ~480-line card from re-rendering per chunk.
- Bundle-size report for `/` and `/share` from `next build`, posted on every PR by CI (moved here from 4.3); fail if `/share` first-load JS grows by more than ~10% without a note in the PR.
- Record first-load JS for `/` and `/share` before and after in the PR.

**Acceptance:** `/share` first-load JS is measurably smaller than before; React Profiler shows no full-card re-renders during a transfer.

### 5.7 Wake the server early
`perf` `client` · Issue [#53](https://github.com/ShivaanjayNarula/Zippy/issues/53)

**Status: ✅ Done.** The landing page sends one `no-cors` fetch to the server on mount. `SocketProvider` shows a bottom-center loading toast (id `waking-server`) when the socket isn't connected 2 s after mount, or after a disconnect while `socket.active`; it is dismissed on connect and on unmount. The fixed 8 s notice in `AppToaster` is gone. Measured in QA with a simulated 8 s cold start: the token showed ~3.5 s after arriving on `/share` from `/`, vs ~8.5 s opening `/share` directly. The live Render check after merge is still open. Docs: [API.md §6](./API.md), [Events.md](./Events.md), [PRD FR-17, FR-37](./PRD.md).

Render's free tier sleeps, and the socket only starts connecting once `/share` loads. Every page load shows an 8 s cold-start notice, even when the server is warm.

- The landing page sends one `fetch(NEXT_PUBLIC_SOCKET_SERVER_URL, { mode: "no-cors" })` on mount, so the server is waking while the user reads it.
- `/share` shows "Waking up the server…" only if the socket hasn't connected after 2 s, and removes it on connect. The fixed notice in `AppToaster` goes away.

**Acceptance:** coming from `/` to a cold server, the token appears sooner than when opening `/share` directly (measured); no notice when the server is warm.

## Later (not scheduled)

| Item | Notes |
|---|---|
| Horizontal scaling: Redis registry + `@socket.io/redis-adapter` | See [Database.md §4a](./Database.md#4a-presence-registry-in-redis-for-horizontal-scaling) |
| Multi-peer rooms (one sender, many receivers) | Needs a mesh or one connection per receiver |
| Privacy-preserving metrics | See [Database.md §4b](./Database.md#4b-anonymous-transfer-metrics-postgresql) and [PRD §7](./PRD.md#7-success-metrics) |
| Move off Render's free tier, or add an uptime ping | Removes the cold start (the waking toast then stays hidden) |
