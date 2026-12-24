# Technical Decisions

Architecture Decision Records (ADRs) for Zippy.

- **ADR-001 to ADR-012** describe the code as it is today (v0.1). The project didn't record decisions as it went, so these were **reconstructed from the code**.
- **ADR-013 onwards** are **proposed** decisions for the improvement plan in [ROADMAP.md](./ROADMAP.md). When the PR that implements one is merged, change its status to *Accepted* and mark the ADR it replaces as *Superseded*.

Last updated: 2026-12-22.

| ADR | Decision | Status |
|---|---|---|
| [001](#adr-001-webrtc-data-channels-for-file-transfer) | WebRTC data channels for file transfer | Accepted |
| [002](#adr-002-simple-peer-as-the-webrtc-wrapper) | `simple-peer` as the WebRTC wrapper | Accepted (watch); may be replaced by [022](#adr-022-native-rtcpeerconnection-instead-of-simple-peer) |
| [003](#adr-003-socketio-for-signaling) | Socket.io for signaling | Accepted |
| [004](#adr-004-client-generated-nanoid-tokens-as-identity) | Client-generated nanoid tokens as identity | Partly superseded by [019](#adr-019-server-issued-short-room-codes) (3.4): the token stays internal, the code is shown |
| [005](#adr-005-json-encoded-chunks-on-the-data-channel) | JSON-encoded chunks on the data channel | To be replaced by [013](#adr-013-binary-frames-with-a-typed-control-envelope) |
| [006](#adr-006-non-trickle-ice) | Non-trickle ICE | Superseded by [017](#adr-017-ice-configuration-from-the-server-and-trickle-ice) (1.5) |
| [007](#adr-007-web-worker-for-chunk-reassembly) | Web Worker for chunk reassembly | Superseded by [015](#adr-015-stream-received-files-to-disk) (1.3) |
| [008](#adr-008-in-memory-server-state-no-database) | In-memory server state, no database | Accepted |
| [009](#adr-009-hard-coded-public-turn-servers) | Hard-coded public TURN servers | Superseded by [017](#adr-017-ice-configuration-from-the-server-and-trickle-ice) (1.5) |
| [010](#adr-010-nextjs-app-router-with-shadcnui-and-aceternity-components) | Next.js App Router with shadcn/ui and Aceternity components | Accepted |
| [011](#adr-011-split-deployment-vercel--render-docker) | Split deployment: Vercel + Render (Docker) | Accepted |
| [012](#adr-012-explicit-accept-before-connecting) | Explicit accept before connecting | Accepted |
| [013](#adr-013-binary-frames-with-a-typed-control-envelope) | Binary frames with a typed control envelope | Accepted (1.1) |
| [014](#adr-014-sender-backpressure) | Sender backpressure | Accepted (1.2) |
| [015](#adr-015-stream-received-files-to-disk) | Stream received files to disk | Accepted (1.3; batch folder and downloads outcome, 3.1 A) |
| [016](#adr-016-incremental-sha-256-integrity-check) | Incremental SHA-256 integrity check | **Proposed** (1.4) |
| [017](#adr-017-ice-configuration-from-the-server-and-trickle-ice) | ICE configuration from the server, and trickle ICE | Accepted (1.5) |
| [018](#adr-018-server-hardening-typescript-validation-rate-limits-structured-logs) | Server hardening: TypeScript, validation, rate limits, structured logs | Accepted (2.1–2.7) |
| [019](#adr-019-server-issued-short-room-codes) | Server-issued short room codes | Accepted (3.4) |
| [020](#adr-020-testing-and-ci-stack) | Testing and CI stack | Partly accepted (4.3 part 1, 4.1 A); rest **Proposed** (4.1 B, 4.3 B) |
| [021](#adr-021-runtime-and-framework-versions) | Runtime and framework versions | Accepted (5.4 B) |
| [022](#adr-022-native-rtcpeerconnection-instead-of-simple-peer) | Native `RTCPeerConnection` instead of simple-peer | **Proposed**, gated (1.6) |
| [023](#adr-023-safety-code-from-dtls-fingerprints) | Safety code from DTLS fingerprints | Accepted (3.8) |

---

## Current decisions (v0.1)

### ADR-001: WebRTC data channels for file transfer

**Context.** The product promise is fast sharing without storing files on a server ([PRD G2](./PRD.md#4-goals-and-non-goals)).

**Decision.** Transfer bytes over a WebRTC `RTCDataChannel` directly between the two browsers.

**Consequences.**
- ➕ No storage or bandwidth cost for file bytes. Encrypted in transit (DTLS) by default. LAN transfers can be very fast.
- ➕ The server stays tiny (~90 lines).
- ➖ Connectivity depends on NAT traversal. Strict networks need TURN ([ADR-009](#adr-009-hard-coded-public-turn-servers), [ADR-017](#adr-017-ice-configuration-from-the-server-and-trickle-ice)).
- ➖ Both people must be online at the same time. No asynchronous "send and forget".

---

### ADR-002: `simple-peer` as the WebRTC wrapper

**Context.** The raw `RTCPeerConnection` API needs offer/answer, ICE, and data channel setup code.

**Decision.** Use `simple-peer` 9.11, which gives one `Peer` object with `signal` / `data` / `close` / `error` events and stream-style `write`.

**Consequences.**
- ➕ About 20 lines per side to establish a connection.
- ➖ The library has had no release since 2022. It also brings Node-style stream and `Buffer` polyfills into the browser bundle.
- ➖ It hides `bufferedAmount` behind stream buffering, which makes backpressure ([ADR-014](#adr-014-sender-backpressure)) less obvious.
- ➖ Received strings can arrive as `Buffer`s, so the receiver can't tell text from binary by type. [ADR-013](#adr-013-binary-frames-with-a-typed-control-envelope) works around this with a type byte.
- **Watch:** keep it through 1.0–1.2 (less churn; 1.0 puts it behind one `createPeer`). The benchmark gate after 1.2 decides whether [ADR-022](#adr-022-native-rtcpeerconnection-instead-of-simple-peer) replaces it ([ROADMAP 1.6](./ROADMAP.md#16-replace-simple-peer-with-a-native-peer-module)).

---

### ADR-003: Socket.io for signaling

**Context.** WebRTC peers need a channel to exchange the offer and answer before they can talk directly.

**Decision.** Run an Express + Socket.io 4 server that relays `send-signal` → `signaling` and `accept-signal` → `callAccepted` (v0.1 names; since 2.4 one `signal` event, the old names kept for one release) ([Events.md](./Events.md#1-socketio-events)).

**Alternatives considered (implicitly).** Plain `ws` (less code to ship, but no reconnection or rooms). Firebase or Supabase realtime (no server to run, but vendor lock-in). Manual copy-paste of SDP (no server at all, but poor UX).

**Consequences.**
- ➕ Automatic reconnection, polling fallback, and room support built in.
- ➖ Clients must use a matching `socket.io-client` (client and server 4.8, compatible).
- ➖ A long-running stateful process doesn't fit serverless platforms, which led to [ADR-011](#adr-011-split-deployment-vercel--render-docker).

---

### ADR-004: Client-generated nanoid tokens as identity

**Context.** Users need a short handle to find each other, with no accounts.

**Update (3.4).** Partly superseded by [ADR-019](#adr-019-server-issued-short-room-codes). Users now see the server-issued code, not the token. The token stays the server's internal identity (the 2.4 reclaim and the 3.2 resume), and old tabs still pair by it.

**Decision.** Each browser generates `nanoid(10)` on page load ([SocketProvider.tsx](../Client/app/SocketProvider.tsx#L69-L74)) and registers it with `details`. The client checks only that a token is 10 characters long.

**Consequences.**
- ➕ No server round-trip to get an identity. Easy to put in a URL or QR code.
- ➕ 64¹⁰ ≈ 1.15 × 10¹⁸ possible tokens, so random collisions are negligible.
- ➖ **The server trusted the client.** It accepted any `socketId` in the payload, so one client could take over another's token. Fixed in [ROADMAP 2.4](./ROADMAP.md#24-validate-inputs-and-report-errors).
- ➖ 10 random characters are hard to read aloud or type on a phone. Addressed by [ADR-019](#adr-019-server-issued-short-room-codes).

---

### ADR-005: JSON-encoded chunks on the data channel

**Status.** Superseded by [ADR-013](#adr-013-binary-frames-with-a-typed-control-envelope) (1.1). Kept for history.

**Context.** One channel carries file metadata, file bytes, and chat.

**Decision.** Every message is `JSON.stringify`'d. File bytes are sent as `Array.from(Uint8Array)`, a JSON array of numbers, in 16 KiB slices. Receivers tell message kinds apart by which key is present (`chunk`, `done`, `info`, `text`).

**Consequences.**
- ➕ One uniform message format that is easy to debug.
- ➖ **Size overhead of about 3–4×.** A byte like `200` becomes `"200,"` (4 bytes).
- ➖ CPU cost of `stringify` and `parse` on the main thread for every chunk.
- ➖ Dispatch by key is fragile, and the protocol has no version.
- **Replaced by** [ADR-013](#adr-013-binary-frames-with-a-typed-control-envelope).

---

### ADR-006: Non-trickle ICE

**Context.** Trickle ICE needs the signaling path to carry many candidate messages after the offer.

**Decision.** Create peers with `trickle: false`, so each side sends one signal containing all candidates.

**Consequences.**
- ➕ Signaling is exactly one offer and one answer, which keeps the server relay and the client UI simple.
- ➖ Connection setup waits for ICE gathering to finish. That can add seconds, especially while unreachable TURN servers (such as `numb.viagenie.ca`) time out.
- **Superseded by** [ADR-017](#adr-017-ice-configuration-from-the-server-and-trickle-ice) (1.5).

---

### ADR-007: Web Worker for chunk reassembly

**Status.** Superseded by [ADR-015](#adr-015-stream-received-files-to-disk) (1.3). Kept for history.

**Context.** Receiving thousands of chunks and building a large Blob can freeze the UI.

**Decision.** Collect the chunks and build the Blob in a dedicated worker (`receiveWorker.ts`, deleted in 1.3). The worker posted progress only when the whole-percent value changed.

**Consequences.**
- ➕ Fewer React re-renders (at most ~100 progress updates per file); allocation happens off the main thread.
- ➖ The main thread still parses every JSON chunk, so the gain is partial while [ADR-005](#adr-005-json-encoded-chunks-on-the-data-channel) stands.
- ➖ The whole file sits in worker memory, then in a Blob. No streaming.
- **Replaced by** [ADR-015](#adr-015-stream-received-files-to-disk). A worker stays useful for hashing ([ADR-016](#adr-016-incremental-sha-256-integrity-check)).

---

### ADR-008: In-memory server state, no database

**Context.** The server only needs to know which token belongs to which connected socket.

**Decision.** Use two process-local `Map`s (`uniqueIdMap`, `userIdMap`). See [Database.md](./Database.md).

**Consequences.**
- ➕ No infrastructure, nothing to secure at rest, and restarts are harmless.
- ➖ Limited to a single instance. Scaling out requires Redis plus the Socket.io adapter.
- ➖ No metrics or history.
- The improvement plan keeps this decision. Room codes ([ADR-019](#adr-019-server-issued-short-room-codes)) and rate-limit counters ([ADR-018](#adr-018-server-hardening-typescript-validation-rate-limits-structured-logs)) are also in memory.

---

### ADR-009: Hard-coded public TURN servers

**Context.** Peers behind symmetric NAT or strict firewalls can't connect directly.

**Decision.** The caller's `Peer` config lists two free public TURN servers with credentials in the source (`ICE_SERVERS` in [peer.ts](../Client/lib/transfer/peer.ts#L3-L15)). The callee uses `simple-peer`'s defaults. One `createPeer()` ([peer.ts](../Client/lib/transfer/peer.ts#L14)) builds both, and passes the list only when `initiator` is true. Giving the callee the list would make it wait for simple-peer's ICE timeout (about 5 s) on every accept ([ROADMAP 1.0](./ROADMAP.md#10-one-peer-module-shared-by-caller-and-callee)).

**Consequences.**
- ➕ Zero cost.
- ➖ Free public relays are unreliable. `numb.viagenie.ca` no longer works, and the `openrelayproject` demo credentials can stop at any time. The UI worked around this by telling users to "connect to the same network" (text removed in B18).
- ➖ The configuration differs between caller and callee: the caller's list replaces simple-peer's default, so it has TURN but no STUN; the callee has simple-peer's default STUN (Google, Twilio) but no TURN.
- **Superseded by** [ADR-017](#adr-017-ice-configuration-from-the-server-and-trickle-ice) (1.5).

---

### ADR-010: Next.js App Router with shadcn/ui and Aceternity components

**Context.** A small team wants a polished landing page and a single interactive page, deployed easily.

**Decision.** Next.js 16 App Router with TypeScript and Tailwind. shadcn/ui (Radix-based, `new-york` style) for form controls, dialogs, and toasts. Aceternity-style animated components (sparkles, beams, shooting stars, typewriter) for visual flair.

**Consequences.**
- ➕ Zero-config Vercel deploys and good looks for little effort. Components are copied into the repo, so they are fully editable.
- ➖ The share page is fully client-rendered (`"use client"`, browser-only APIs), so the App Router's server features bring little benefit there.
- ➖ The `tsparticles` and `framer-motion` effects add bundle weight to a utility page.
- Toasts use `react-hot-toast` only (the shadcn toast was removed in ROADMAP 5.5).
- Lint is its own step (`npm run lint`, ESLint 9 flat config since [ROADMAP 5.4](./ROADMAP.md#54-upgrade-dependencies) B), and CI blocks lint errors. `next build` doesn't lint.
- Version upgrade: [ADR-021](#adr-021-runtime-and-framework-versions).

---

### ADR-011: Split deployment: Vercel + Render (Docker)

**Context.** Vercel serverless functions can't hold long-lived WebSocket connections.

**Decision.** Deploy the client to Vercel and the signaling server separately as a Docker container (`node:24-alpine`, port 8000) on Render's free plan. The client finds the server through `NEXT_PUBLIC_SOCKET_SERVER_URL`.

**Consequences.**
- ➕ Each part runs on a platform that suits it, and both are free.
- ➖ Render's free plan sleeps when idle, causing a multi-second cold start. The landing page wakes the server early, and `/share` shows a waking toast only when the connection takes over 2 s (5.7).
- ➖ Two deploys must stay in sync: CORS origins in the server, and the server URL in the client env.
- ➖ The container ran `nodemon` (a dev tool) as its start command until 2.1, which made it run `node dist/Server/src/index.js`. Health check and graceful shutdown are done in [ROADMAP 2.7](./ROADMAP.md#27-health-check-graceful-shutdown-production-start).
- The image is pinned to `node:24-alpine`, not a moving tag ([ADR-021](#adr-021-runtime-and-framework-versions)).

---

### ADR-012: Explicit accept before connecting

**Context.** Anyone who learns a token could try to connect.

**Decision.** An incoming `signal` offer (v0.1: `signaling`) only shows a "Click here to connect to <token>" button. The callee's peer is created only after the click.

**Consequences.**
- ➕ Consent is required, and unknown requests can be ignored.
- ➖ There is no explicit "Decline". Ignored requests leave the caller waiting until the timeout added in [ROADMAP 2.4](./ROADMAP.md#24-validate-inputs-and-report-errors).
- Kept by the improvement plan. With short room codes ([ADR-019](#adr-019-server-issued-short-room-codes)), which are easier to guess, explicit accept matters more.

---

### ADR-021: Runtime and framework versions

**Status.** Accepted (5.4 B) · [ROADMAP 5.4](./ROADMAP.md#54-upgrade-dependencies)

**Context.** The README said Node v14, and the app ran Next 14 with Node 20 in Docker. Node 20 reached end-of-life in April 2026, and Next.js 16 has been out since late 2025.

**Decision.**
- **Node:** **24 LTS** in Docker (`node:24-alpine`, pinned major), CI (24) and `.nvmrc` (24). `engines` is `>=22` in both packages.
- **Next.js 16.5.3** (Turbopack) with **React 19.3**, and matching `@types/react`, Radix, framer-motion and `next-themes`. ESLint 9 with the flat config in `Client/eslint.config.mjs`.
- Codemods and the upgrade went in their own PR, with no feature changes mixed in.
- **Security patches don't wait for the majors:** [ROADMAP 5.4](./ROADMAP.md#54-upgrade-dependencies) A (patch/minor) landed first; this ADR's majors are part B.

**Consequences.**
- ➕ Supported runtimes and current security fixes.
- ➖ React 19 peer-dependency churn across the UI libraries.
- ➖ `next build` no longer runs lint; lint is its own step (`npm run lint`).

---

## Proposed decisions (improvement plan)

### ADR-013: Binary frames with a typed control envelope

**Status.** Accepted (implemented in [ROADMAP 1.1](./ROADMAP.md#11-send-raw-bytes-not-json)) · replaces [ADR-005](#adr-005-json-encoded-chunks-on-the-data-channel)

**Context.** JSON number arrays make the wire 3–4× bigger and cost CPU on both sides. Receivers dispatch on whichever key is truthy. `simple-peer` may deliver text messages as `Buffer`s, so the receiver can't rely on `typeof data === "string"`.

**Decision.**
- Every data channel message is binary and starts with a **1-byte frame type**:
  - `0x01` **control**: the rest is UTF-8 JSON `{ v: 2, type, ... }`
  - `0x02` **data**: the rest is raw file bytes for the file currently being sent
- A data frame is at most `FRAME_SIZE = 16 * 1024` bytes **including** the type byte, so it carries up to `FRAME_SIZE - 1` = 16 383 file bytes. `FRAME_SIZE` caps data frames only: control frames are small JSON and are not capped (chat text and file names are unbounded for now). 16 KiB works between all browsers; try 64 KiB in benchmarks. `FRAME_SIZE` and the frame types live once, in `Client/lib/transfer/protocol.ts`, imported by sender, receiver and worker (this also replaces the worker's separate 16 000).
- Data frames carry no file id or offset: the data channel is ordered and reliable, and only one file is in flight at a time. Offsets come from counting bytes, and `ack` control messages confirm them ([ADR-015](#adr-015-stream-received-files-to-disk)).
- Control message types, and the item that introduces each, are listed in [API.md §7.3](./API.md#73-data-channel-v2). This ADR's item (1.1) adds `hello`, `chat`, `file-offer` and `file-end`.

**Consequences.**
- ➕ Wire size ≈ file size. No per-chunk JSON work.
- ➕ One explicit, versioned protocol for files and chat; unknown types can be ignored safely.
- ➖ Breaking change: v0.1 and v2 clients can't talk to each other. Acceptable, because both peers load the same deployed client.
- ➖ Detection is one-way. `hello {v, type: "hello", features}` is sent on `connect`; a v2 peer that receives a different `v` shows "The other side runs a different version of Zippy. Please reload the page." and ends the connection. A v0.1 tab never sends `hello` and its JSON parse fails on binary frames, so it stays silent. Its user has to reload.
- ➖ The `hello` shape must stay stable in every future version (`v` a number, `features` a string array). If a newer `hello` no longer has that shape it is dropped, and the mismatch toast never shows.
- ➖ Copying each chunk into a frame with a header costs one 16 KiB copy per frame, which is negligible.

**Alternatives.** Separate data channels for control and data (no header needed, but two channels to manage and order between them is lost). Strings for control and `ArrayBuffer` for data (breaks because of the `Buffer` conversion above).

---

### ADR-014: Sender backpressure

**Status.** Accepted (option 1 built in [ROADMAP 1.2](./ROADMAP.md#12-backpressure); option 2 not needed, see the outcome below)

**Context.** The send loop ignores how much is queued. `simple-peer` is a Node-style stream: `write()` returns `false` when its buffer is full, and internally it holds writes while the channel's `bufferedAmount` is above 64 KiB (`MAX_BUFFERED_AMOUNT`, a fixed constant in simple-peer). Today the return value is ignored, so the stream's buffer grows without limit and the file is effectively loaded into memory.

**Decision.**
1. **First:** honour stream backpressure. When `peer.write(frame)` returns `false`, stop reading the file and wait for `drain`.
2. **If benchmarks show a throughput cap** (64 KiB in flight is small for fast or high-latency links): manage the `RTCDataChannel` directly, with `bufferedAmountLowThreshold` ≈ 1 MiB and pausing above a high-water mark of ≈ 4–8 MiB, resuming on `bufferedamountlow`. This needs `simple-peer`'s private `_channel`, or dropping `simple-peer` ([ADR-002](#adr-002-simple-peer-as-the-webrtc-wrapper)). Decided by the benchmark gate after 1.2: if 100 MB runs below 20 MB/s because of the 64 KiB cap, do [ROADMAP 1.6](./ROADMAP.md#16-replace-simple-peer-with-a-native-peer-module) ([ADR-022](#adr-022-native-rtcpeerconnection-instead-of-simple-peer)) rather than reach into `_channel`.
- Read the file with `blob.slice(a, b).arrayBuffer()` (or `file.stream()`), not a new `FileReader` per chunk.

**Outcome (1.2).** Option 1 is in place. `sendData(bytes)` in `lib/transfer/peer.ts` returns a Promise: it resolves at once when `write()` returns `true`, otherwise on `drain`, and also on `close`, `error` or when the peer is already destroyed (its listeners are then removed). The sender reads each chunk with `file.slice().arrayBuffer()` and stops when the peer is destroyed. The 1.2 benchmark gate passed: 100 MB ran at 20.0 MB/s with the 64 KiB cap and 19.7 MB/s with a 1 MiB cap, so the cap is not the bottleneck and option 2 (and [ROADMAP 1.6](./ROADMAP.md#16-replace-simple-peer-with-a-native-peer-module)) is not needed. Numbers: [Benchmarks.md](./Benchmarks.md#after-12).

**Consequences.**
- ➕ Sender memory is bounded no matter the file size (sender peak 1 GB: 62 MiB, 100 MB: 47 MiB, down from 212 and 127 MiB).
- ➖ Option 2 depends on a private field, or a library swap. Not taken, because the gate did not call for it.

---

### ADR-015: Stream received files to disk

**Status.** Accepted (1.3) · [ROADMAP 1.3](./ROADMAP.md#13-stream-received-files-to-disk) · replaces [ADR-007](#adr-007-web-worker-for-chunk-reassembly). Built with our own service worker instead of StreamSaver.js (see the outcome below)

**Context.** The receiver holds every chunk in memory and then builds one Blob, so memory use equals file size.

**Decision.** Choose a sink when the receiver accepts a file:

| Order | Sink | Browsers | Notes |
|---|---|---|---|
| 1 | File System Access API: `showSaveFilePicker()` → `FileSystemWritableFileStream` | Chromium desktop | Needs a user click (transient activation) |
| 2 | Own same-origin service worker: the download's body is a stream the page feeds over a `MessageChannel` (`public/zippy-download-sw.js`, scope `/zippy-download/`) | Firefox (measured); Safari and Chromium mobile not checked | No StreamSaver.js dependency (decided in the 1.3 brief, Q2). Pull-based: the page waits while 4 MiB is in flight |
| 3 | In-memory Blob | Anything else | Only below a size cap (e.g. 500 MB); warn above it |

- Because the save picker needs a user click, the protocol gains a **receiver accept step**: sender sends `file-offer`; receiver clicks Accept (opening the picker); receiver replies `file-accept`; only then does the sender stream data. This also gives the receiver a real way to decline a file.
- The receiver confirms progress with `ack { fileId, bytes }` after data is written (every ~1 MiB). The sender uses it for resume ([ROADMAP 3.2](./ROADMAP.md#32-pause-resume-cancel-and-resume-after-a-dropped-connection)), and both sides use it for progress.
- Writes happen in order on the main thread (FSA writable) or into the service-worker stream. The writer's own backpressure must not be ignored: if disk writes fall behind, stop acking, which stops the sender.

**Consequences.**
- ➕ Receiver memory no longer grows with the file in the Chrome benchmark (bounded, not flat; see the outcome below).
- ➕ The accept step makes multi-file queues and pause/resume straightforward.
- ➖ One more click for the receiver per file or batch. Accept-all ([ROADMAP 3.1](./ROADMAP.md#31-multiple-files-and-folders-with-a-queue)) can't open one save picker per file, because each picker needs its own user gesture: Chromium opens one `showDirectoryPicker()` for the batch; other browsers get one StreamSaver download per file (the browser may ask once to allow multiple downloads). Zip streaming is out of scope.
- ➖ The download service worker is ours to keep up to date. Its scope is `/zippy-download/`, so it never controls other pages. The PWA ([ROADMAP 3.6](./ROADMAP.md#36-pwa-optional)) shipped without a worker, so no other worker claims a scope; a future one must not claim `/zippy-download/`.

**Outcome (1.3).**
- Sink order: File System Access save picker, then the service worker, then an in-memory Blob up to 500 MB. With neither of the first two, a larger file is declined with the toast "This browser can't save files this large".
- `ack` every 1 MiB written (`ACK_BYTES`). The sender pauses while more than 8 MiB is unacknowledged (`MAX_UNACKED_BYTES`). Protocol version 3, from the accept step (`file-accept`, `file-reject`).
- Measured (Chrome, FSA stub): receiver peak +24, +85 and +144 MiB for 100 MB, 1 GB and 4 GB. Bounded, not flat. The Firefox 4 GB run completes, but its memory growth could not be separated from Playwright's own download capture. A real-Firefox run is open in [#21](https://github.com/ShivaanjayNarula/Zippy/issues/21). Numbers: [Benchmarks.md](./Benchmarks.md#after-13).

**Outcome (3.1 A).** A batch of files asks for one folder, not one save dialog per file. Chromium: one `showDirectoryPicker({ mode: "readwrite" })` per batch (read-only access would prompt again without a user click and fail); each file is created in that folder, and a name already there gets " (1)", " (2)" and so on. Other browsers: one service-worker download per file, started without a click. Firefox may ask once to allow multiple downloads; that prompt can outlast the service-worker sink's 60 s stall timeout, so that file fails (known limit). A memory-only browser keeps the in-memory sink per file (≤ 500 MB each). The batch rules (first decline ends the batch, auto-accept within `batchCount` and `batchBytes`) are in [API.md §3](./API.md#3-webrtc-data-channel-protocol).

**Outcome (3.1 B).** Folders reuse the same sinks. The Chromium directory sink walks the folder path from `relativePath` into subfolders of the picked folder, creating them as needed (no new picker). Other browsers save flat, as before. The path is untrusted and is cleaned in `cleanPath()`; the decision and the rules are in [API.md §3](./API.md#3-webrtc-data-channel-protocol). Protocol stays v5: the field is optional.

---

### ADR-016: Incremental SHA-256 integrity check

**Status.** Accepted (implemented in [ROADMAP 1.4](./ROADMAP.md#14-sha-256-integrity-check), protocol v4)

**Context.** Nothing confirms the received file matches the original. WebRTC data channels are reliable, but bugs in chunking, resume or disk writes would go unnoticed.

**Decision.**
- Both sides hash incrementally as bytes pass through, using a streaming SHA-256 (`hash-wasm`, chosen over `@noble/hashes` for speed) in a Web Worker. The library is loaded only inside the worker, so it stays out of the `/share` bundle. `crypto.subtle.digest` needs the whole input at once, so it can't be used for large files.
- The sender puts the hex digest in `file-end { fileId, sha256 }`. The receiver compares it with its own digest and shows **verified ✓** or an error.
- **Differs from the original plan**, which put the hash in the up-front metadata. That would mean reading the whole file twice and delaying the start of every large transfer.
- On resume, the sender re-hashes from the start of the file while streaming the remainder (hash state can't be serialised by every library). Measure the cost. Built in [3.2](./ROADMAP.md#32-pause-resume-cancel-and-resume-after-a-dropped-connection) B; see the outcome below.

**Consequences.**
- ➕ End-to-end proof of correctness, and a cheap assertion for E2E tests ([ROADMAP 4.2](./ROADMAP.md#42-end-to-end-tests-playwright)).
- ➖ Adds a WASM dependency and some CPU. Target < 10% throughput loss: met (hash mode −1% and −2%, save mode −2% at 500 MB, 100 MB within run-to-run noise; see [Benchmarks](./Benchmarks.md#after-14)).
- ➖ Protocol v4: v0.1, v2 and v3 tabs are refused through `hello`, as before.

**Outcome (3.2 B).** On resume the sender re-hashes bytes 0..`offset` in the same worker before it sends from `offset`; the receiver keeps its hash state. The re-hash is bounded by `hasher.ready()`: at most 4 MiB batches wait in the worker, so the file is never queued whole. Measured: 1 GB re-hashes in about 4.3 s.

---

### ADR-017: ICE configuration from the server, and trickle ICE

**Status.** Accepted (1.5; short-lived TURN credentials in 4.4) · [ROADMAP 1.5](./ROADMAP.md#15-ice-servers-stun-turn-from-env-trickle-ice), [ROADMAP 4.4](./ROADMAP.md#44-docker-compose) · supersedes [ADR-006](#adr-006-non-trickle-ice) and [ADR-009](#adr-009-hard-coded-public-turn-servers) (both now Superseded)

**Context.** The caller has dead or demo TURN servers and no STUN; the callee has simple-peer's default STUN and no TURN; setup is slow because it's non-trickle.

**Decision.**
- **STUN:** `stun:stun.l.google.com:19302` on both sides.
- **TURN:** configured on the server from env: `TURN_URLS` plus either `TURN_SECRET` (short-lived credentials, 4.4) or the static `TURN_USERNAME` and `TURN_CREDENTIAL` (1.5). With `TURN_SECRET`, each `ice-servers` reply carries `<expiry>:zippy` and an HMAC-SHA1 of it (coturn `use-auth-secret`), valid for `TURN_CREDENTIAL_TTL_S` (default 24 h). The server hands them out through a socket event with an ack, `ice-servers` → `{ iceServers, ttl }`, requested before each new peer. No HTTP endpoint, so no CORS and no second request to a cold server. Any `NEXT_PUBLIC_*` variable is public, so no secret goes in the bundle. Hosting: Metered's free tier (static credentials), or self-hosted coturn in docker compose (4.4, `TURN_SECRET` shared with coturn).
- **Limits:** `ice-servers` is answered only for allowed origins (2.3). Above 10 calls per minute per socket, the ack carries STUN only. If the ack doesn't arrive within 5 s, the client builds the peer without ICE config and simple-peer's default STUN applies.
- **Trickle:** `trickle: true` on both peers. Signaling then has to:
  - relay any number of signal messages per side;
  - tell an offer (`data.type === "offer"`) apart from candidates and renegotiation messages, so only the offer shows the incoming-connection prompt;
  - **queue** candidates that reach the callee before the user clicks Accept, and feed them to the peer after it's created.

**Consequences.**
- ➕ Faster setup (connect on the first working candidate), working cross-network transfers, no TURN secret in the repo.
- ➕ Event names were unchanged in 1.5 (`send-signal`, `accept-signal`, `signaling`, `callAccepted`); only `ice-servers` was new. The rename to `signal` came in [ROADMAP 2.4](./ROADMAP.md#24-validate-inputs-and-report-errors) (see [API.md §2](./API.md#2-socketio-api)).
- ➖ The signaling protocol and client state get a little more complex (see [API.md §2](./API.md#2-socketio-api)).
- ➖ With static credentials (no `TURN_SECRET`), one leaked credential works until it's rotated. With `TURN_SECRET` a leaked credential works only until its TTL ends; coturn checks expiry only when an allocation is created, so a relay already running is not cut at expiry.
- ➖ Running TURN costs bandwidth; track relay usage ([PRD §7](./PRD.md#7-success-metrics)).

---

### ADR-018: Server hardening: TypeScript, validation, rate limits, structured logs

**Status.** Accepted: the TypeScript, shared-types, CORS, validation and identity parts are Accepted (2.1, [ROADMAP 2.1](./ROADMAP.md#21-migrate-the-server-to-typescript); 2.3, [ROADMAP 2.3](./ROADMAP.md#23-cors-allowlist-from-env); 2.4, [ROADMAP 2.4](./ROADMAP.md#24-validate-inputs-and-report-errors)); the dead-code part is done (2.2, [ROADMAP 2.2](./ROADMAP.md#22-fix-the-userroommap-leak)); the rate-limit part is Accepted (2.5, [ROADMAP 2.5](./ROADMAP.md#25-rate-limiting)); the logging part is Accepted (2.6 B, [ROADMAP 2.6](./ROADMAP.md#26-structured-logging)); the operations part is Accepted (2.7, [ROADMAP 2.7](./ROADMAP.md#27-health-check-graceful-shutdown-production-start)). Security headers ([2.8](./ROADMAP.md#28-security-headers)) are not part of this ADR.

**Decision.**
- **TypeScript**, strict mode, compiled with `tsc` (no bundler) to `dist/`; run with `node dist/Server/src/index.js`.
- **Shared protocol types:** socket event names, payload types and error codes live once in repo-root `shared/protocol.ts`, imported by both packages. The server's Docker build context becomes the repo root (Render: Dockerfile path `Server/Dockerfile`, context `.`); the client imports only types from `shared/protocol.ts` through a `@shared/*` path (no `experimental.externalDir`, no `turbopack.root`; the typed Socket checks the event names). Data-channel constants stay client-only in `Client/lib/transfer/protocol.ts`. No hand-kept duplicate types.
- **Validation:** every incoming payload checked at the boundary (`zod`, or hand-written guards). Bad input → `error` event with a stable `code`; never a silent drop. Accepted (2.4): hand-written guards in [`Server/src/validate.ts`](../Server/src/validate.ts), no `zod`.
- **Identity:** a socket's token is bound to `socket.id` on the server; the payload's `socketId` is ignored. Accepted (2.4): a per-page `secret` lets the same page reconnect and reclaim its token; another page gets `TOKEN_TAKEN`.
- **CORS (Accepted, 2.3):** `CORS_ORIGINS` env, comma-separated exact origins, default `http://localhost:3000`, shared by Express and Socket.io. Socket.io also gets an `allowRequest` origin check, because browsers don't apply CORS to WebSockets and engine.io's `cors` option never rejects a connection.
- **Rate limiting (Accepted, 2.5):** an in-memory token bucket per socket for `details` and the signaling events (100 events, refilled at 20/s); 50 dropped in a row disconnects the socket. A cap of 50 live sockets per client address is a counter, not a bucket. The address is `CF-Connecting-IP` when `TRUST_PROXY=1` (Render, behind Cloudflare, which refuses a client's own `CF-Connecting-IP`), else the first `X-Forwarded-For` entry, else the socket address; without `TRUST_PROXY` it is the socket address. Without Cloudflare in front either header can be faked, so the cap is best effort; the per-socket bucket limits event floods on one socket. Limits are constants in `Server/src/config.ts`, not env.
- **Logging (Accepted, 2.6 B):** `pino` JSON lines on stdout, level from `LOG_LEVEL` (`fatal`, `error`, `warn`, `info`, `debug`, `trace` or `silent`; default `info`; an unknown value stops the server at startup). `info`: startup, connection, disconnect. `warn`: `RATE_LIMITED`, `TOKEN_TAKEN`. `debug`: `INVALID_PAYLOAD`, `PEER_NOT_FOUND`, relayed event names. Logs carry only event names, socket ids, error codes and disconnect reasons: never SDP, ICE candidates, tokens, secrets, IPs or payloads, at any level. No HTTP request logging.
- **Operations:** `GET /health`; graceful shutdown on `SIGTERM`/`SIGINT`.
- **Dead code (done in 2.2):** the unused room feature (`joinRoom`, `message`, `userRoomMap`) is removed instead of patching its leak.

**Consequences.**
- ➕ Predictable failures the UI can show; abuse is bounded; safe logs; container-friendly.
- ➖ A build step for the server, and slightly more code.

---

### ADR-019: Server-issued short room codes

**Status.** Accepted (3.4) · [ROADMAP 3.4](./ROADMAP.md#34-short-room-codes) · partly supersedes [ADR-004](#adr-004-client-generated-nanoid-tokens-as-identity) (the token stays internal)

**Context.** 10-character random tokens are hard to read aloud or type on a phone.

**Decision.**
- The server issues a code like `ZIP-7K4Q` when a client registers, unique among live sessions, and expires it after a TTL (e.g. 10 minutes without use, or on disconnect).
- **Code space:** 4 digits give only 10 000 codes, which is easy to enumerate. Prefer 4–6 characters from an unambiguous alphabet (Crockford base32: no I, L, O, U), e.g. 4 chars ≈ 1 M codes, 6 chars ≈ 1 G. Decide in the issue; the display format stays `ZIP-XXXX`.
- Lookups are rate-limited per socket and IP ([ADR-018](#adr-018-server-hardening-typescript-validation-rate-limits-structured-logs)); explicit accept ([ADR-012](#adr-012-explicit-accept-before-connecting)) remains required.
- The share link and QR code encode the room code.

**Consequences.**
- ➕ Easy to say and type; no client-chosen identities.
- ➖ The server becomes the source of identity (one round-trip before a code shows).
- ➖ Short codes are guessable by design; abuse protection depends on rate limits and consent.

**Outcome (3.4).** Accepted, with these decisions, which refine the proposal above:
- **Format:** `ZIP-` plus 4 Crockford base32 characters (32⁴ ≈ 1.05 M codes), drawn with `crypto.randomInt` and redrawn on a clash. Typed input is normalised by `normalizeCode` (any case, optional prefix, spaces and dashes ignored, O read as 0, I and L as 1).
- **Identity:** the token and its per-page secret stay inside the server, because the 2.4 reclaim and the 3.2 resume need them. `details` keeps its name and the server answers `registered {code}`; there is no separate `register` event. The planned `expiresAt` was dropped.
- **Lifetime:** a code lives while its page is connected and survives a socket reconnect with the same secret. When the page leaves, the code expires 10 minutes later: a lookup gives `CODE_EXPIRED`. At most 10 000 expired codes are kept; past that cap a released code is dropped at once, and a lookup gives `PEER_NOT_FOUND`.
- **Pairing by form:** `to` accepts a code or a token. The relayed `from` mirrors the form of the sender's `to`, so an old tab that dialled a token still matches its partner.
- **Limits:** 20 failed code lookups per address a minute give `RATE_LIMITED`. The address is the same as the cap's (`CF-Connecting-IP` behind Cloudflare, see the 2.5 bullet above), so this limit is best effort without Cloudflare in front. The last `X-Forwarded-For` entry was rejected in [#119](https://github.com/ShivaanjayNarula/Zippy/issues/119): Cloudflare and Render's load balancer add entries, their number is not documented, and one proxy address could be shared by many users. Explicit accept is unchanged.
- **Known limit:** a server restart issues new codes, so a suspended transfer can't resume across a restart: calling the new code drops it, and the file must be picked again. A later fix could send the last code on `details` and let the server reissue it when it is free.
- **Rollout:** server first. A pre-3.4 tab keeps pairing by token and shows its token; a new caller reaches a pre-3.4 callee only by its token.

---

### ADR-020: Testing and CI stack

**Status.** Partly accepted: the CI workflow (lint, type-check, build, client unit tests), the Playwright E2E smoke tests (CI `e2e` job) and the `guards` job (knip, jscpd, lychee; 4.3 B) exist. Vitest is accepted for the client (`npm test`, unit step in CI, 4.1 A); server Vitest is still proposed (4.1 B) · [ROADMAP 4.1–4.3](./ROADMAP.md#-phase-4-engineering-quality)

**Decision.**
- **Vitest** for unit tests in both packages (frame codec, chunking, hashing, speed/ETA, truncate) and for server integration tests with `socket.io-client` against a server on a random port.
- **Playwright** for end-to-end tests: two browser contexts pair and transfer a generated file; the test compares SHA-256 of sent and received bytes. The benchmark harness ([ROADMAP 4.5](./ROADMAP.md#45-benchmarks)) reuses this setup.
- **GitHub Actions** on every PR: lint → type-check → unit → build → E2E, on the Node version from [ADR-021](#adr-021-runtime-and-framework-versions), with npm caching.
- **Guards** (`guards` job, Client only until 2.1): `knip` fails on unused files, exports and dependencies; `jscpd` fails on any clone of 6+ lines / 50+ tokens (threshold 0, `components/ui/` included); `lychee --offline --include-fragments` checks file links and heading anchors in `docs/`, `CLAUDE.md` and the READMEs.

**Consequences.**
- ➕ Regressions in the transfer engine are caught automatically; hashes make E2E assertions exact.
- ➖ E2E in CI needs both servers started and Chromium installed (adds a few minutes per run).
- ➕ Dead code, copy-paste and broken doc anchors fail the PR instead of relying on review.

---

### ADR-022: Native RTCPeerConnection instead of simple-peer

**Status.** Proposed, gated · [ROADMAP 1.6](./ROADMAP.md#16-replace-simple-peer-with-a-native-peer-module) · would supersede [ADR-002](#adr-002-simple-peer-as-the-webrtc-wrapper)

**Context.** simple-peer has had no release since 2022. It holds writes once the channel's `bufferedAmount` passes a fixed 64 KiB (`MAX_BUFFERED_AMOUNT`), which can cap throughput on fast or high-latency links; the channel's own flow control (`bufferedAmountLowThreshold`) is reachable only through the private `_channel`. It delivers strings as `Buffer`s and brings Node stream and `Buffer` polyfills into the `/share` bundle.

**Decision.**
- **Gate:** after [ROADMAP 1.2](./ROADMAP.md#12-backpressure), run `BENCH_SIZES=100,1024 npm run bench`. If 100 MB runs below 20 MB/s (3× the v0.1 baseline of 6.7 MB/s) and the 64 KiB cap is the limit, replace simple-peer. Otherwise keep it and close 1.6 with the numbers.
- If replaced: keep `createPeer({ initiator })`, `send` and `subscribe` from 1.0; the simple-peer `peer` field becomes equivalent `signal()` / `destroy()` methods and `connect` / `close` / `error` events. Implement it on `RTCPeerConnection` with one ordered data channel, `binaryType = "arraybuffer"` and `bufferedAmountLowThreshold`-based backpressure ([ADR-014](#adr-014-sender-backpressure) option 2).

**Consequences.**
- ➕ Direct flow control, no Buffer-vs-string ambiguity, smaller `/share` bundle, no unmaintained dependency.
- ➖ The app owns the negotiation and ICE glue (~100–200 lines) and its edge cases (glare, ICE restarts).

---

### ADR-023: Safety code from DTLS fingerprints

**Status.** Accepted (3.8) · [ROADMAP 3.8](./ROADMAP.md#38-safety-code) · uses simple-peer's private `_pc` (pinned, see [ADR-002](#adr-002-simple-peer-as-the-webrtc-wrapper) and [ADR-022](#adr-022-native-rtcpeerconnection-instead-of-simple-peer))

**Context.** The signaling server relays the SDP. A server that swaps the DTLS fingerprints sits between the two browsers without either user noticing. Two people who compare a short code over a phone or in person can detect that.

**Decision.**
- **Input:** the `a=fingerprint` lines of the descriptions the browser applied (`localDescription.sdp` and `remoteDescription.sdp`, read in `sdps()` in `lib/transfer/peer.ts`). Each side must have exactly one distinct fingerprint, after trim and lowercase. The two values are sorted and joined with `\n`, then hashed with SHA-256 (`crypto.subtle`, on the main thread). Sorting makes both tabs hash the same input, whoever called.
- **Output:** the first 66 bits of the hash as six 11-bit indices into the BIP-39 English list (2 048 words, `lib/wordlist.ts`, loaded with `import()` after connect). Six words are 66 bits, above the 64-bit floor in the roadmap. Six digits are about 20 bits, which is not enough.
- **No code** (shown as "Safety code unavailable" while connected): fewer or more than one distinct fingerprint on a side, or the same fingerprint on both sides. The code is never guessed.
- **Lifetime:** computed on connect, cleared on close or a new connection. A stale result is dropped if the peer has changed.
- **Protocol:** none. No socket event, data channel message or server change. Older peers still connect; they show no code.

**Why six words and not digits.** The server controls the certificates it sends, so it can search for fingerprints until the two codes match. The search type depends on the order of commitment. To reach the callee, the server must forward an offer carrying a fingerprint it chose before the callee's own certificate exists. After the callee answers, only the fingerprint the server gives the caller is still free. Matching the two codes is then a second-preimage search, about 2^66 for 66 bits. A birthday search (two free choices meeting in the middle) would need only about 2^33 for 66 bits. A 6-digit code (about 20 bits) falls in seconds either way.

**Why one fingerprint per side.** Firefox keeps extra `a=fingerprint` lines in `remoteDescription.sdp` (session-level or a second media-level line) and connects if its certificate matches any of them. Hashing every line would let a server use one certificate for both legs and make the codes match. Chrome re-serialises the SDP and keeps only the line it uses. Counting lines and requiring one distinct value closes the gap.

**Consequences.**
- ➕ No protocol or server change; works with existing peers; one small module, lazily loaded.
- ➕ A stripped or odd SDP shows "unavailable" rather than a silent gap.
- ➖ Reads simple-peer's private `_pc`. A simple-peer upgrade must keep it or move to a native peer ([ADR-022](#adr-022-native-rtcpeerconnection-instead-of-simple-peer)); the unit and E2E tests catch a break.
- ➖ The code protects only users who compare it. The UI shows one line on when to compare ([R8](./PRD.md)).
- ➖ The word list adds about 6 KB gzip, loaded only after a connection.
