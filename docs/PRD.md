# Product Requirements Document: Zippy

| | |
|---|---|
| Product | Zippy: peer-to-peer file sharing in the browser |
| Status | v0.1 live (client on Vercel, signaling server on Render). Improvement plan in progress, see [ROADMAP.md](./ROADMAP.md) |
| Repo | https://github.com/ShivaanjayNarula/Zippy |
| Last updated | 2026-12-20 |

---

## 1. Summary

Zippy lets two people send a file directly from one browser to another without uploading it to a cloud service. Each visitor gets a short room code, like `ZIP-7K4Q`. One person enters the other's code (or opens their link or QR code), the other accepts, and a direct WebRTC connection opens for file transfer and text chat. There is no install, no sign-up, and no server-side storage.

## 2. Problem

Moving a file between two nearby devices is still awkward:
- Cloud drives and messaging apps upload the file to a third party, are slow for large files, and often require accounts on both ends.
- AirDrop and Nearby Share are tied to one platform.
- Email and chat apps cap attachment sizes.

Users want something that works in any modern browser, needs no account, and keeps the file off other people's servers.

## 3. Target users

| Persona | Need |
|---|---|
| **Cross-platform user** | Phone ↔ laptop transfer between iOS, Android, Windows, macOS and Linux |
| **Student / developer on a shared network** | Quick handoff of a file to a classmate or teammate in the same room |
| **Privacy-conscious user** | Wants no copy of the file stored on a server |

## 4. Goals and non-goals

### Goals
- G1. Send a file from browser A to browser B in under 30 seconds from opening the site, for a first-time user.
- G2. Keep file bytes off Zippy's servers.
- G3. Work on desktop and mobile browsers with no install and no account.
- G4. Let users pair by token, link, or QR code.

### Non-goals (for now)
- Cloud storage, or links that work after the sender leaves
- User accounts and contacts
- Group or multi-recipient transfers
- Native apps

## 5. User stories

| ID | As a… | I want to… | So that… | Status |
|---|---|---|---|---|
| US-1 | visitor | get a token as soon as I open the share page | others can reach me | ✅ Shipped |
| US-2 | sender | copy my token, or share it as a link or QR code | my peer can connect without typing | ✅ Shipped |
| US-3 | receiver | open a link and have the token pre-filled | pairing is one click | ✅ Shipped (`/share?code=`) |
| US-4 | user | explicitly accept an incoming connection | strangers can't connect without my consent | ✅ Shipped |
| US-5 | user | pick a file and send it with progress shown | I know it's working | ✅ Shipped |
| US-6 | receiver | see receive progress and download the file | I get the file with its original name | ✅ Shipped (the file has no MIME type) |
| US-7 | user | chat with my peer while connected | we can coordinate | ✅ Shipped |
| US-8 | user | end the connection | I control the session | ✅ Shipped (Terminate) |
| US-9 | user | switch light/dark theme | I can read the page comfortably | ✅ Shipped |
| US-10 | user | send several files or a folder at once | I don't repeat the flow per file | ✅ 3.1 A and B ([3.1](./ROADMAP.md#31-multiple-files-and-folders-with-a-queue)) |
| US-11 | user | drag and drop files | sending is faster | ✅ 3.1 A and B ([3.1](./ROADMAP.md#31-multiple-files-and-folders-with-a-queue)) |
| US-12 | user | pause, resume or cancel an in-progress transfer | I can stop a mistake or free up bandwidth | ✅ 3.2 A ([3.2](./ROADMAP.md#32-pause-resume-cancel-and-resume-after-a-dropped-connection)) |
| US-13 | user | see a clear error when a token is wrong or the peer is offline | I'm not left with a spinner | ✅ Done ([2.4](./ROADMAP.md#24-validate-inputs-and-report-errors)) |
| US-14 | user | send to someone on another network | location doesn't matter | ⚠️ Partial: depends on TURN, fixed by [1.5](./ROADMAP.md#15-ice-servers-stun-turn-from-env-trickle-ice) |
| US-15 | receiver | send and receive multi-GB files without the tab crashing | big videos and archives work | ⏳ In progress: [1.1](./ROADMAP.md#11-send-raw-bytes-not-json), [1.2](./ROADMAP.md#12-backpressure) and [1.3](./ROADMAP.md#13-stream-received-files-to-disk) done; a real-Firefox multi-GB check is open in [#21](https://github.com/ShivaanjayNarula/Zippy/issues/21) |
| US-16 | receiver | see that the file arrived intact ("verified ✓") | I can trust the copy | ✅ 1.4 ("Received · verified ✓" on the receiver, "Sent · verified ✓" on the sender; a damaged file is deleted and both sides are told) |
| US-17 | receiver | accept or decline each incoming file, and choose where it's saved | I stay in control of my disk | ✅ 1.3 (accept or decline each file; the save picker chooses the location in Chromium, the browser's download folder elsewhere) |
| US-18 | user | have a transfer continue after a brief network drop | I don't restart a 2 GB file at 90% | ✅ 3.2 B ([3.2](./ROADMAP.md#32-pause-resume-cancel-and-resume-after-a-dropped-connection)) |
| US-19 | user | pair with a short code like `ZIP-7K4Q` | I can read it aloud or type it on a phone | ✅ Done ([3.4](./ROADMAP.md#34-short-room-codes)) |
| US-20 | user | see speed and time remaining | I know how long to wait | ✅ Done ([3.5](./ROADMAP.md#35-transfer-speed-and-time-remaining)) |
| US-21 | phone user | install Zippy on my home screen | it feels like an app | ✅ Done ([3.6](./ROADMAP.md#36-pwa-optional)) |
| US-22 | privacy-conscious user | see a safety code that matches my peer's | I can detect someone sitting between us | ✅ Done ([3.8](./ROADMAP.md#38-safety-code)) |
| US-23 | phone user | keep my screen awake, and be warned before closing, during a transfer | a long transfer doesn't die halfway | ✅ 3.7 (Android 1 GB check pending user) ([3.7](./ROADMAP.md#37-keep-transfers-alive)) |
| US-24 | receiver | decline a request, and have new callers told I'm busy while connected | nobody can take over my session | ✅ 3.9 (Decline button; busy while connected, calling or prompting) |

## 6. Functional requirements

### 6.1 Identity and pairing
- FR-1. On `/share`, generate a random 10-character token per page load and register it with the signaling server.
- FR-2. Show the room code (`ZIP-XXXX`, since 3.4; the token before) with **Copy** and **Share** (link + QR) actions. Disable both until the socket has connected.
- FR-3. Accept a peer code or token by text input or `?code=` URL parameter.
- FR-4. Reject tokens that aren't exactly 10 characters before any network call.
- FR-5. On an incoming request, show the caller's token and require an explicit click to accept.
- FR-6. Show connection status ("No connection" / "Connecting to <token>…" / "Connected to <token>"). "Connected" appears only once the data channel is open.
- FR-7. Provide **Terminate**, which closes the peer on both sides.

### 6.2 File transfer
- FR-8. Let the user pick one file at a time via a file picker.
- FR-9. Send the file over the peer connection in 16 KiB chunks, preceded by metadata (name, size, type) and followed by a completion message.
- FR-10. Show upload progress to the sender and download progress to the receiver.
- FR-11. On completion, show a success toast on both sides. The receiver saves the file under the original name.
- FR-12. Never send file contents through the signaling server.

### 6.3 Chat
- FR-13. Show a chat panel only while a peer connection exists.
- FR-14. Send messages with the button or Enter. ⌘K / Ctrl+K focuses the input.
- FR-15. Show own messages on the right (blue) and peer messages on the left.

### 6.4 General
- FR-16. Landing page with a tagline, a link to `/share`, and a GitHub link.
- FR-17. The landing page wakes the signaling server (Render free tier cold starts). `/share` shows "Waking up the server…" only if the socket hasn't connected within 2 s (FR-37).
- FR-18. Dark theme by default, with a toggle.

### 6.5 Planned requirements (improvement plan)

These replace or extend the requirements above as [ROADMAP.md](./ROADMAP.md) items ship. When an item ships, fold its requirement into §6.1–6.4.

| ID | Requirement | Replaces | Item |
|---|---|---|---|
| FR-19 | Send file bytes as binary frames; JSON only for control messages. Progress reaches 100% and updates at most ~10×/s | FR-9 encoding | ✅ 1.1 |
| FR-20 | Sender never queues more than a few MiB in memory, regardless of file size | — | ✅ 1.2 |
| FR-21 | Receiver accepts or declines each file (or a whole batch) before any bytes are sent, and picks a save location where the browser allows | — | ✅ 1.3 |
| FR-22 | Receiver writes to disk as data arrives; memory stays roughly constant for multi-GB files | FR-11 save step | ✅ 1.3 (bounded in Chrome; Firefox multi-GB open in [#21](https://github.com/ShivaanjayNarula/Zippy/issues/21)) |
| FR-23 | Both sides compute SHA-256; receiver shows "verified ✓" or an error | — | ✅ 1.4 |
| FR-24 | Peers use STUN, plus TURN as a fallback with credentials from the server; both sides use the same config | — | ✅ 1.5 (static TURN credentials from env); ✅ 4.4 (short-lived credentials with `TURN_SECRET`) |
| FR-25 | Signaling errors (unknown peer, bad input, rate limit) reach the user within 1 s; a request the callee ignores times out after ~30 s | — | ✅ 2.4; rate limit ✅ 2.5 |
| FR-26 | Several files or a folder can be queued; each has its own progress and verification | FR-8 | ✅ 3.1 A and B |
| FR-27 | Pause, resume and cancel from either side; resume from the last confirmed byte after a dropped connection while both tabs stay open | — | 3.2 A and B done |
| FR-28 | Share link and QR code use the current site's origin and the room code | FR-2 link | ✅ 3.3 (origin), 3.4 (room code) |
| FR-29 | Server issues short room codes `ZIP-XXXX`, unique among live sessions, with a TTL | FR-1, FR-4 | ✅ 3.4 |
| FR-30 | Progress shows transfer speed and time remaining | FR-10 | ✅ 3.5 |
| FR-31 | Installable as a PWA (optional) | — | ✅ 3.6 (manifest and icons; no service worker) |
| FR-32 | During a transfer the screen stays awake where supported, and leaving the page asks for confirmation | — | ✅ 3.7 (Android 1 GB check pending user) |
| FR-33 | Both sides show the same safety code (≥ 64 bits, e.g. six words) derived from the connection's DTLS fingerprints | — | ✅ 3.8 |
| FR-34 | The callee can decline a request; a callee that is connected or already prompting declines new requests as busy; the caller is told within 1 s | FR-5 | ✅ 3.9 |
| FR-35 | Pages send security headers; `/share` can't be framed | — | ✅ 2.8 |
| FR-37 | The landing page wakes the signaling server; `/share` shows a "waking up" notice only when the socket is slow to connect | FR-17 | 5.7 |
| FR-36 | Upload is possible only while connected and idle; download only once the file is complete; connecting to your own token is refused; copy actions report failure | — (tightens FR-2, FR-4, FR-8, FR-11) | B5, B6, B7, B9 |

## 7. Success metrics

> Zippy doesn't collect analytics today, so these metrics are targets to instrument. A privacy-preserving approach is proposed in [Database.md](./Database.md#4b-anonymous-transfer-metrics-postgresql).

| Metric | Definition | Target |
|---|---|---|
| Pairing success rate | `peer_connected` / `signal_sent` | ≥ 90% on the same network |
| Transfer completion rate | `transfer_completed` / `transfer_started` | ≥ 95% |
| Time to first transfer | Page load → first `transfer_completed` | p50 < 30 s |
| Throughput (LAN) | bytes / duration | ≥ 20 MB/s for 100 MB on the benchmark machine (3× the v0.1 baseline of 6.7 MB/s, [Benchmarks.md](./Benchmarks.md#baseline-v01)) |
| TURN reliance | share of sessions with `ice_type = relay` | Tracked (cost driver) |

## 8. Non-functional requirements

| Area | Requirement | Current state | After the plan |
|---|---|---|---|
| Privacy | No file or chat content on the server | ✅ Met | ✅ Kept; server logs hold no SDP, ICE candidates, tokens, secrets, IPs or payloads (2.6 B) |
| Security | Explicit consent before connecting; DTLS-encrypted data channel | ✅ Met (WebRTC default) | ✅ Kept, plus per-file accept (1.3) |
| Security | Server must not allow token impersonation | ✅ Bound to `socket.id`; a takeover needs the page's secret (2.4) | ✅ Done (2.4) |
| Security | Abuse limits on signaling | ✅ Rate limits per socket and per IP (2.5); ✅ CORS allowlist from `CORS_ORIGINS` (2.3) | ✅ Done (2.5) |
| Security | No known critical/high advisories in production dependencies | ✅ Client: only `ws` left (Node-only path, no fix in range). Server: 2 moderate via `nodemon` until 2.7. Dependabot on (5.4 A) |
| Security | The user can check that nobody intercepted the connection; consent can't be clickjacked | ✅ Safety code (3.8, six words from the DTLS fingerprints; users must compare it, R8) and `frame-ancestors 'none'` (2.8) | ✅ Done (2.8, 3.8) |
| Performance | UI stays responsive during large transfers | ⚠️ Partial: reassembly runs in a worker; frame decoding runs on the main thread (no per-chunk React state since 1.1) | ✅ No per-chunk JSON; hashing in a worker |
| Performance | Throughput on a LAN | 4.9–6.7 MB/s between two local browsers (baseline v0.1). After 1.1 (binary frames): 16–18 MB/s ([Benchmarks.md](./Benchmarks.md#after-11)) | ≥ 3× the v0.1 baseline (≥ 20 MB/s at 100 MB), measured in 4.5 B |
| Capacity | Large files | ⚠️ Limited by receiver RAM (whole file in memory). JSON overhead removed in 1.1 | ✅ Multi-GB with bounded receiver memory (1.2, 1.3; Chrome measured, Firefox open in [#21](https://github.com/ShivaanjayNarula/Zippy/issues/21)) |
| Integrity | Received file equals sent file | Unchecked | ✅ SHA-256 verified (1.4) |
| Availability | Signaling server reachable within 5 s | ⚠️ Free-tier cold starts can take longer; ✅ `/health` for uptime checks and Render health checks (2.7); ✅ the landing page wakes the server early (5.7) | ✅ Kept |
| Compatibility | Latest Chrome, Edge, Firefox, Safari (desktop + mobile) | Assumed; not tested | Chromium and Firefox covered by E2E (4.2); Safari tested manually |
| Accessibility | Keyboard reachable, labelled controls | ✅ Enter handler fixed (B3); every control on `/share` has an accessible name, labels are unique, connection status is a live region (4.6) | ✅ Kept |
| Quality | Automated checks on every change | ⚠️ CI runs lint, type-check, build, client unit tests (Vitest, 4.1 A), the E2E smoke test and the guards (knip, jscpd, doc links; 4.3 B) on every PR; no server tests yet | ✅ CI: lint, type-check, unit (4.1), E2E (4.2), unused/duplicate code and doc-link guards (4.3 B) |
| Maintainability | No duplicated logic; no unused code or dependencies | ✅ One peer module (1.0); unused files, deps and the second toast system removed (5.5); `knip` + `jscpd` in CI (4.3 B) | ✅ Kept; new duplication or dead code fails CI |
| Performance | Small first-load JS on `/share`; no per-chunk React re-renders | ✅ Lazy landing and /share effects, skipped under low motion, bundle budget in CI (5.6); progress kept out of card state (1.1) | ✅ Throttled progress store (1.1), lazy effects and a bundle report on every PR (5.6) |

## 9. UX flow

```
Landing "/" ──"Start sharing files"──► /share
                                          │
              ┌───────────────────────────┴────────────────────────────┐
              │ Person A                                    Person B   │
              │ sees My Token ──share link / QR / copy──►  opens link  │
              │                                            or pastes   │
              │                                            → Connect   │
              │ "Click here to connect to <B>" ◄── request             │
              │ click → connected ◄────────────────────────► connected │
              │ Chat panel appears on both sides                       │
              │ Select File → Upload ──── chunks ────► Download ready  │
              │ Terminate (either side) → both reset                   │
              └────────────────────────────────────────────────────────┘
```

## 10. Risks and open questions

| # | Risk / question | Notes |
|---|---|---|
| R1 | Public TURN relays may stop working | Cross-network transfers would then fail. Decide whether to pay for TURN (Twilio, Metered, self-hosted coturn) |
| R2 | Large files crash low-memory mobile browsers | Mitigated in 1.3: files stream to disk; the in-memory fallback is capped at 500 MB |
| R3 | Share links hard-coded `zippy-two.vercel.app`, which is no longer active (the live client is `zippy-iota.vercel.app`) | Fixed in B15 ([#93](https://github.com/ShivaanjayNarula/Zippy/issues/93)): links use `zippy-iota.vercel.app`. CORS part done in 2.3: `CORS_ORIGINS` lists the allowed origins. ✅ 3.3 builds links from `window.location.origin` |
| Q1 | Should tokens persist across reloads? | Better for repeat pairs, but tokens become linkable |
| Q2 | Is "same network only" the intended positioning, or a TURN workaround? | ✅ Answered: a workaround. TURN (1.5) connects different networks, so the app no longer says it (B18, [#125](https://github.com/ShivaanjayNarula/Zippy/issues/125)) |
| Q3 | Should a receiver be able to auto-accept from a known peer? | Convenience vs consent |
| R4 | File System Access API is Chromium-only | Firefox and Safari use our own same-origin download service worker ([ADR-015](./Technical_Decisions.md#adr-015-stream-received-files-to-disk)); Firefox is measured, Safari is not checked yet |
| R5 | TURN relaying costs bandwidth | Track how many sessions relay ([§7](#7-success-metrics)); cap or rate-limit if costs grow |
| R6 | Short room codes are guessable | Rate-limit lookups, expire codes, keep explicit accept ([ADR-019](./Technical_Decisions.md#adr-019-server-issued-short-room-codes)) |
| R7 | The v2 data channel protocol is not compatible with v0.1 | Both peers load the same deployed client; `hello {v}` detects a stale tab. The server must accept old and new socket events for one release ([API.md §7.2](./API.md#72-socketio-v2)) |
| Q4 | ✅ Answered: `zippy-iota.vercel.app` is the live demo; `zippy-two` is inactive (share links fixed in B15, #93) | Needed for 3.3 and the README (5.3) |
| Q5 | Next 15 (as planned) or straight to Next 16? | **Answered:** Next 16.5 (5.4 B) |
| R8 | The safety code (3.8) only protects users who compare it | Keep it visible but unobtrusive, with one line on when to compare |
| R9 | Moving shared types to a repo-root `shared/` changes both deploy setups (Render build context, Vercel files outside the root) | Verify both deploys in the 2.1 PR ([ADR-018](./Technical_Decisions.md#adr-018-server-hardening-typescript-validation-rate-limits-structured-logs)) |

## 11. Release plan

| Release | Contents | User-visible result |
|---|---|---|
| v0.1.x | Done: repo hygiene, renames and dead-code removal (5.1, 5.2, 5.5), CI skeleton (4.3), baseline benchmark (4.5 A), bug fixes B1, B3, B4, security patches (5.4 A), SDP logging removed (2.6 A), JSON logs with levels (2.6 B), Next.js 16 / React 19 / Node 24 upgrade (5.4 B), B10 (#46), B5, B6, B7, B9, accessible names and stable selectors (4.6), E2E smoke test (4.2 A), one peer module (1.0, fixes B2, B8), Vitest unit tests (4.1 A), CI guards: knip, jscpd, doc links (4.3 B), binary frames and throttled progress (1.1), sender backpressure (1.2), receiver streaming to disk (1.3). Firefox E2E (4.2 B), SHA-256 verified (1.4) | Fewer crashes, stuck states and corrupt files; patched dependencies |
| v0.2 | 1.1–1.4 (done; 1.6 not needed per the 1.2 benchmark gate), Firefox E2E (4.2 B), benchmark after (4.5 B) | Faster transfers, multi-GB files, "verified ✓" |
| v0.3 | Server in TypeScript (2.1), origin allowlist incl. WebSockets (2.3), ICE + trickle (1.5), 2.2, 2.4 (done), 2.5–2.8, server tests (4.1 B), bundle and render performance (5.6), early server wake-up (5.7) | Cross-network connections, clear error messages, a safer server |
| v0.4 | Phase 3 (3.1–3.9) | Multi-file and folder queue, pause/resume, room codes, speed and ETA, decline/busy, safety code, keep-alive, installable app |
| v1.0 | docker compose (4.4, done), README rewrite (5.3, done: demo, diagram, benchmarks) | Public-ready project with demo, diagram and benchmarks |
