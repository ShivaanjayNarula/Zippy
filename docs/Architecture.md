# Architecture

Zippy is a browser-to-browser (P2P) file sharing app. A small Node.js signaling server introduces two browsers to each other; after that, files and chat messages travel directly between the browsers over a WebRTC data channel and never pass through the server.

Sections 1–8 describe the code **as it is today (v0.1)**. [Section 9](#9-target-architecture-after-the-improvement-plan) describes where the improvement plan in [ROADMAP.md](./ROADMAP.md) takes it. Last updated: 2026-12-20.

## 1. System overview

```mermaid
flowchart LR
    subgraph BrowserA["Browser A (sender or receiver)"]
        UIA["Next.js UI<br/>/share"]
        PA["simple-peer<br/>RTCPeerConnection"]
        WA["Save sink<br/>(sink.ts)"]
    end

    subgraph BrowserB["Browser B"]
        UIB["Next.js UI<br/>/share"]
        PB["simple-peer<br/>RTCPeerConnection"]
        WB["Save sink<br/>(sink.ts)"]
    end

    S["Signaling server<br/>Express + Socket.io<br/>(Server/src/server.ts)"]
    T["STUN / TURN servers<br/>(STUN default, TURN from server env)"]

    UIA <-- "Socket.io (WebSocket)<br/>details, ice-servers, signal" --> S
    UIB <-- "Socket.io (WebSocket)" --> S
    PA <-. "WebRTC data channel<br/>binary frames: file data + chat" .-> PB
    PA -. "ICE" .- T
    PB -. "ICE" .- T
    PA --> WA
    PB --> WB
```

| Concern | Where it happens |
|---|---|
| Identity | The browser makes a `nanoid(10)` token ([SocketProvider.tsx](../Client/app/SocketProvider.tsx#L69-L74)); the server issues the room code `ZIP-XXXX` that users see (3.4) |
| Discovery / signaling | Socket.io server, in-memory maps ([server.ts](../Server/src/server.ts#L55-L216)) |
| File transfer | WebRTC data channel via `simple-peer`, binary frames from `lib/transfer/protocol.ts` ([sender.ts](../Client/lib/transfer/sender.ts#L37) sender, [#L661](../Client/app/ShareCard.tsx#L661) receiver) |
| File saving | Streamed to disk through `lib/transfer/sink.ts`: save picker (File System Access), else a same-origin service-worker download, else an in-memory Blob up to 500 MB ([ADR-015](./Technical_Decisions.md#adr-015-stream-received-files-to-disk)) |
| Chat | Same WebRTC data channel, sent through the same `peer.write` queue as file chunks ([Chat.tsx](../Client/app/Chat.tsx)) |
| Persistence | None. See [Database.md](./Database.md) |

## 2. Repository layout

```
Zippy/
├── README.md                   Project front page: demo, diagram, benchmarks, setup (5.3)
├── LICENSE                     MIT licence for Zippy's own code (5.3)
├── THIRD_PARTY_NOTICES.md      Notices for copied shadcn and Aceternity code (5.3)
├── docs/assets/demo.gif        Transfer GIF used in the README (5.3)
├── CLAUDE.md                   Guide for Claude Code / contributors working in this repo
├── .github/workflows/ci.yml    CI: client lint, type-check, build; server install + syntax check
├── .gitignore                  Root ignore file (.DS_Store, .idea/, .env*, node_modules/ …)
├── Client/                     Next.js 16 (App Router) frontend, deployed to Vercel
│   ├── app/
│   │   ├── layout.tsx          Root layout: ThemeProvider, Navbar, AppToaster, Apple and app metadata (3.6)
│   │   ├── manifest.ts         Web app manifest, served at /manifest.webmanifest (3.6)
│   │   ├── apple-icon.png      180 px Apple touch icon (3.6)
│   │   ├── page.tsx            Landing page "/"
│   │   ├── share/page.tsx      "/share" route: wraps Share in <SocketProvider> + Suspense
│   │   ├── SocketProvider.tsx  Socket context provider: socket.io client, userId, shared peer
│   │   ├── AppToaster.tsx      The single react-hot-toast outlet
│   │   ├── Share.tsx           Share page layout: ShareCard + Chat + background effects
│   │   ├── ShareCard.tsx       Core logic: signaling, file offer/receive, queue and screen (peer setup in lib/transfer/peer.ts, sending in lib/transfer/sender.ts)
│   │   ├── Chat.tsx            Text chat over the data channel
│   │   ├── FileUpload.tsx / FileUploadButton.tsx / FileDownload.tsx   File upload row, file picker, file offer with Accept / Decline and download progress
│   │   ├── ShareLink.tsx       Share dialog: link + QR code
│   │   ├── truncate.ts         truncateString helper
│   │   └── Navbar, Footer, ThemeButton, ThemeProvider
│   ├── components/ui/          shadcn/ui primitives, Aceternity-style visual effects, LoadingDots
│   ├── lib/utils.ts            cn() class-name helper
│   ├── lib/safetyCode.ts       safetyCode(): six words from SHA-256 of the two DTLS fingerprints (3.8); lib/wordlist.ts is the BIP-39 list, loaded after connect
│   ├── lib/transfer/peer.ts    createPeer(): one simple-peer wrapper (ICE config from `ice-servers`, one data listener, subscribers); used by ShareCard and Chat (1.0)
│   ├── lib/transfer/sender.ts  sendFile(): sends one file (offer, ack window, hashing, pause, cancel, reconnect wait); no React, the screen is passed in as callbacks (117)
│   ├── tests/unit/             Vitest unit tests (ROADMAP 4.1 A), run with `npm test`; config in vitest.config.ts
│   ├── tests/support/          Playwright helpers shared by the benchmark and E2E tests
│   ├── bench/                  Transfer benchmark (ROADMAP 4.5), results in bench/results/
│   ├── e2e/                    Playwright E2E smoke tests (ROADMAP 4.2 A), run with `npm run e2e`
│   └── playwright.config.ts    Starts the server and a production client; projects: bench, e2e (ports: PW_CLIENT_PORT, PW_SERVER_PORT)
├── Server/                     Socket.io signaling server, deployed via Docker (Render.com)
│   ├── src/server.ts           createServer(): Express, Socket.io and the handlers (~180 lines)
│   ├── src/config.ts           CORS origins and ICE servers (STUN, TURN from env; short-lived TURN credentials, 4.4) (1.5)
│   ├── src/validate.ts         Hand-written guards for incoming payloads; constant-time secret compare (2.4)
│   ├── src/index.ts            Reads PORT and listens
│   ├── src/logger.ts           pino JSON logger, level from LOG_LEVEL (2.6 B)
│   ├── test/                   Vitest + socket.io-client integration tests
│   └── Dockerfile
├── shared/                     Socket.io event names and payload types, shared by Client and Server (2.1)
└── docs/                       This documentation
```

## 3. Frontend (Client)

**Stack:** Next.js 16.5 (App Router, Turbopack), React 19, TypeScript (strict), Tailwind CSS 3, shadcn/ui (`new-york` style), Radix primitives, framer-motion and tsparticles for effects, `next-themes` (dark by default).

### Component tree for `/share`

```
RootLayout (ThemeProvider, Navbar, AppToaster: react-hot-toast outlet)
└── share/page.tsx
    └── <Suspense>                    required because ShareCard calls useSearchParams()
        └── <SocketProvider>          SocketContext: { socket, userId, peerState, setpeerState, ... }
            ├── <Share>
            │   ├── <ShareCard>       token display, connect, accept, upload, download
            │   │   ├── <ShareLink>   link + QR dialog
            │   │   ├── <FileUploadBtn> / <FileUpload>
            │   │   └── <FileDownload>
            │   ├── <Chat>            rendered only when peerState is set
            │   └── ShootingStars / StarsBackground
```

### State ownership

- **`SocketProvider` (context)** owns the long-lived objects: one Socket.io connection per `/share` visit (created with `useMemo`, connected on mount, disconnected on unmount), the user's 10-character token, the room code from `registered` (3.4), and `peerState`, the active `PeerConnection` from `lib/transfer/peer.ts`, shared with `Chat`.
- **`ShareCard`** owns everything else in local `useState`: partner token, connection flags, selected file, upload/download progress, and the incoming offer. It also owns the open save sink (`incomingRef`) and the current `PeerConnection` (`peerRef`), created by `createPeer()` in `lib/transfer/peer.ts`.
- Nothing is stored in `localStorage`, cookies or the URL except the optional `?code=` query parameter used to pre-fill the partner code (or an old token).

### Save sink

`ShareCard` opens a sink from `openSink()` in `lib/transfer/sink.ts` when the receiver accepts an offer. The sink is chosen in this order: the File System Access save picker (`showSaveFilePicker`, Chromium), a same-origin service-worker download (`public/zippy-download-sw.js`, scope `/zippy-download/`), then an in-memory Blob for files up to 500 MB. Writes go to the sink in order. The receiver acks only after a write lands, and the sender waits when it is too far ahead. The main thread decodes each frame with `decodeFrame` in `lib/transfer/protocol.ts` and passes file bytes to the sink. Progress is counted from bytes written and published through the throttled store in `lib/transfer/progress.ts`, which the `TransferProgress` component reads. The store also gives a smoothed speed and ETA (3.5): `set(doneBytes, totalBytes)` takes bytes in, and each published snapshot is `{ percent, bytesPerSec, etaSec }`, computed once per publish, not per chunk. The service-worker path talks to its worker over a `MessageChannel`; see [Events.md](./Events.md#4-service-worker-messages-download-sink). Deleting a partial file after a cancel or abort is retried up to 4 times over about 1 s while the browser still holds its lock (B17), and the retry stops if a newer file with the same name is opened.

### Lazy effects and low motion (5.6)

The landing effects (`SparklesCore`, `BackgroundBeams`, `TypewriterEffectSmooth`), the `/share` star backgrounds, the navbar `LettersPullUp` and the QR code are loaded with `next/dynamic` and `ssr: false`, so they are not in the first-load JS of pages that do not use them. `/share` imports no landing effects. `Client/lib/useLowMotion.ts` decides when effects are skipped: `prefers-reduced-motion`, Save-Data, `deviceMemory` at most 4, or `hardwareConcurrency` at most 4. The server snapshot is `true`, so the server render and hydration both use the static fallback. Measured sizes are in [Benchmarks.md](./Benchmarks.md#bundle-size-56).

### Safety code (3.8)

`ShareCard` calls `safetyCode()` in `lib/safetyCode.ts` from `onPeerConnected`. It reads the local and remote SDP through `sdps()` in `lib/transfer/peer.ts`, which reads simple-peer's private `_pc` (one typed cast, pinned version). The code is six words from the BIP-39 list (`lib/wordlist.ts`, loaded with `import()`), shown under "Connection Status" while connected, and cleared on close or a new connection. No socket event or data channel message is involved. The rules are in [ADR-023](./Technical_Decisions.md#adr-023-safety-code-from-dtls-fingerprints).

### Install as an app (3.6)

`app/manifest.ts` is the web app manifest (`start_url` `/share`, standalone, 192, 512 and maskable 512 icons from `public/`). `app/apple-icon.png` and the `appleWebApp` metadata in `layout.tsx` cover iOS Add to Home Screen. Name and description come from `lib/appInfo.ts`. There is no service worker: the only worker is the download worker at `/zippy-download/` ([ADR-015](./Technical_Decisions.md#adr-015-stream-received-files-to-disk)).

### Keep-alive during transfers (3.7)

`Client/lib/useKeepAlive.ts` holds a screen wake lock and the leave prompt while a transfer is active. `startKeepAlive()` requests the lock, re-requests it on `visibilitychange` to visible, and adds `beforeunload`; it returns a cleanup that releases all three. `useKeepAlive(active)` wraps it in one effect, called once in `ShareCard` with a derived boolean (sender `fileSending`, receiver `opening` or `receiving`). Without `navigator.wakeLock` only the leave prompt is set. Events: [Events.md §5](./Events.md#5-dom--ui-events).

## 4. Backend (Server)

**Stack:** Node.js 24 (`node:24-alpine` in Docker), TypeScript (strict, `tsc` to `dist/`), Express 4, Socket.io 4.8, `cors`, `dotenv`. `createServer()` in [server.ts](../Server/src/server.ts) builds the HTTP server, Socket.io and the handlers without listening; [index.ts](../Server/src/index.ts) reads `PORT` and listens. Event names and payload types come from [shared/protocol.ts](../shared/protocol.ts).

The server has two HTTP routes (`GET /`, `GET /health`) and one Socket.io namespace (`/`). It does five things:

1. **Registry:** maps each browser's token (`uniqueId`) to its current `socket.id` (`details` event), with the page's `secret` so a reconnect can reclaim it. It also issues the page's room code (`registered`, 3.4).
2. **Relay:** forwards every WebRTC signal message, the offer or answer and then the ICE candidates, to the socket that owns the target code or token (`signal`, 3.4). Bad input or an unknown token gets an `error` back to the sender; the old names are relayed for one release.
3. **ICE config:** answers `ice-servers` with the STUN list plus TURN from env, rate limited per socket ([`config.ts`](../Server/src/config.ts#L30-L47): `parseTurnSecret`, `turnServer`, `parseIceServers`; the handler is in [server.ts](../Server/src/server.ts#L80-L91)).
4. **Cleanup:** removes registry entries on `disconnect`.
5. **Limits (2.5):** each socket has a token bucket for `details`, `signal`, `send-signal` and `accept-signal` (100 events, refilled at 20/s); a client address may hold 50 live sockets. Over a limit the event is dropped or the socket refused with `error` `RATE_LIMITED`; a socket that keeps sending past the limit is disconnected ([API.md §2](./API.md#rate-limits-25)). Failed code lookups are limited to 20 a minute per address (3.4).

It never sees file contents or chat messages. It does see SDP offers and answers, but it does not log them (2.6 A). Logs (2.6 B) are JSON lines from pino, level from `LOG_LEVEL` (default `info`). They carry only event names, socket ids, error codes and disconnect reasons; never SDP, ICE candidates, tokens, secrets, IPs or payloads.

**Operations (2.7):** `GET /health` returns `{status, uptime, connections}` for uptime checks and Render ([API.md §1](./API.md#1-http-endpoints)). On `SIGTERM` or `SIGINT` the server closes its Socket.io transports and HTTP server and exits 0 within 5 s; if it can't close in time it exits 1. The closed transports make each browser reconnect by itself to the next server, which gets its token again from `details`. File transfers run peer to peer and keep going while the server is down.

## 5. Connection lifecycle

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser B (caller)
    participant S as Signaling server
    participant A as Browser A (callee)

    A->>S: connect, then emit details {uniqueId: tokenA, secret}
    B->>S: connect, then emit details {uniqueId: tokenB, secret}
    Note over A,B: A shares codeA by copy, link (/share?code=codeA) or QR
    B->>S: ice-servers (ack: {iceServers, ttl})
    B->>B: createPeer({initiator:true, iceServers}) (trickle:true)
    B->>S: signal {to: codeA, data: offer}
    S->>A: signal {from: codeB, data: offer}
    A->>A: show "Click here to connect to codeB"; queue later signals from codeB
    A->>S: ice-servers (ack: {iceServers, ttl})
    A->>A: click Accept: createPeer({initiator:false, iceServers}).peer.signal(offer), then queued candidates
    A->>S: signal {to: codeB, data: answer}
    S->>B: signal {from: codeA, data: answer}
    B->>B: peer.signal(answer)
    loop ICE candidates, both ways
        B->>S: signal {to: codeA, data: candidate}
        S->>A: signal {from: codeB, data: candidate}
        A->>S: signal {to: codeB, data: candidate}
        S->>B: signal {from: codeA, data: candidate}
    end
    B-->>A: WebRTC data channel open (ICE via STUN/TURN)
    B->>A: file-offer, then (after A's file-accept) data frames × N, then file-end
    A-->>B: chat {text}
```

`trickle: true` means each side sends its offer or answer and then each ICE candidate as it is found. The server relays every message. Only the offer shows the prompt, and candidates that reach the callee before Accept are queued. Both sides get the same ICE config from `ice-servers`. If that call gets no answer within 5 s, the peer is built with no config and simple-peer's default STUN applies. Rules and limits: [API.md §2](./API.md#2-socketio-api).

## 6. File transfer pipeline

```
Sender                                                   Receiver
──────                                                   ────────
send file-offer {fileId, name, size, mime} ───────────►  show Accept / Decline
                                 ◄───────────────────────  Accept → openSink() → file-accept {fileId, offset: 0}   (or file-reject)
await file-accept (or file-reject)
loop until offset ≥ size:
  wait while paused or offset − acked > 8 MiB
  await file.slice(o, o+16 383).arrayBuffer()
  sendData(bytes) → frame [0x02 | bytes] → peer.write; if false, await drain  ─── 0x02 ──►  decodeFrame → sink.write(bytes), received += n
  uploadProgress.set(offset / size)                                  every 1 MiB written: ◄── ack {fileId, bytes}
send file-end {fileId, sha256} ─────────────────────────────────►  received === size ? then digest === sha256 ?
                                 ◄───────────────────────────────────   yes, digest matches: sink.close(), final ack {bytes: size}, file-verified {ok: true}, toast "File received successfully"
                                                                       size short: sink.abort() (partial file removed), toast "File transfer was incomplete"
                                                                       digest differs: sink.abort(), file-verified {ok: false}, toast "The file arrived damaged and was deleted"
```

What this design implies:
- The send loop is `sendFile` in [lib/transfer/sender.ts](../Client/lib/transfer/sender.ts#L37) (117). `ShareCard` keeps the queue, the screen and the pause and cancel state.
- The sender waits for `drain` when `write()` returns `false`, so queued writes stay bounded ([1.2](./ROADMAP.md#12-backpressure), done). A read error mid-send stops the loop with the toast "Could not read the file".
- The receiver writes each chunk to the sink as it arrives ([1.3](./ROADMAP.md#13-stream-received-files-to-disk), done). Receiver memory no longer grows with the file. Measured numbers, and the Firefox caveat, are in [Benchmarks.md](./Benchmarks.md#after-13).
- The sender also waits for acks: it pauses while more than 8 MiB is unacknowledged, so a slow disk slows the sender too.
- The receiver hashes the bytes as they arrive and compares its digest with the sender's `sha256` after the last write ([1.4](./ROADMAP.md#14-sha-256-integrity-check), done). A mismatch deletes the file and is reported on both sides; the sender's success toast waits for `file-verified`.

Several files (3.1 A, done) are a queue of single-file transfers in the same pipeline. `runQueue` in `lib/transfer/batch.ts` sends one file at a time, waits for its `file-verified` (or `file-reject`) and then offers the next one. Each file has its own `fileId`, hash and progress. The offers carry a `batchId`, `batchCount` and `batchBytes`, so the receiver shows one card ("Accept all" / "Decline") in `app/BatchDownload.tsx`; later offers of that batch are accepted inside the agreed count and bytes only. The ack window and the one-file-in-flight memory bound are unchanged. Folders (3.1 B, done): a dropped or picked folder is walked into `File` objects with their folder path (`lib/transfer/folder.ts`; no bytes are read during the walk). The batch offer carries that path as `relativePath`, and the Chromium sink writes the file into matching subfolders of the picked folder ([API.md §3](./API.md#3-webrtc-data-channel-protocol)).

Pause, resume and cancel (3.2 A, done): each is a control message with only `fileId`, from either side. While paused, the sender's loop waits before it reads the next chunk, so nothing is read, sent or buffered, and the ack window is unchanged. Cancel stops the current file and the rest of the batch; the receiver aborts the sink and removes the partial file.

Resume after a dropped connection (3.2 B, done): a drop that is not an intended end keeps both sides' state while both tabs stay open. The receiver keeps its sink and hash state, and the sender keeps its `File`. After the caller reconnects, the sender re-sends `file-offer` with the same `fileId`, and the receiver answers `file-accept {offset}` with the bytes it has written. The sender re-hashes bytes 0..`offset` in the hash worker, with at most 4 MiB in flight, and then sends from `offset`, so the digest at `file-end` still covers the whole file. The rules and limits are in [API.md §3](./API.md#3-webrtc-data-channel-protocol); the measured re-hash cost is in [ADR-016](./Technical_Decisions.md#adr-016-incremental-sha-256-integrity-check).

The wire format is done ([1.1](./ROADMAP.md#11-send-raw-bytes-not-json)): frame overhead is one byte per 16 383 bytes, and progress counts bytes. The rest of the target pipeline is in [§9.2](#92-transfer-pipeline).

## 7. Deployment topology

| Part | Host | Evidence in repo |
|---|---|---|
| Client | Vercel | Live at `https://zippy-iota.vercel.app`. Share links use the page's origin since [ROADMAP 3.3](./ROADMAP.md#33-qr-code-and-share-link-fixes) (`buildShareUrl` in [ShareLink.tsx](../Client/app/ShareLink.tsx#L26)); before that they used the live domain ([B15](./ROADMAP.md#bugs-found-in-code-review)) |
| Server | Render.com free plan, Docker | Waking toast in [SocketProvider.tsx](../Client/app/SocketProvider.tsx#L42); landing page wake-up in [page.tsx](../Client/app/page.tsx#L66-L71); [Dockerfile](../Server/Dockerfile) exposes 8000 |
| STUN/TURN | Server: `stun:stun.l.google.com:19302` plus TURN from env, handed out by `ice-servers`: short-lived credentials with `TURN_SECRET` (4.4), else static `TURN_USERNAME`/`TURN_CREDENTIAL` (1.5). Client: no ICE config in the bundle; one `createPeer()` for both sides ([peer.ts](../Client/lib/transfer/peer.ts#L14)) | [config.ts](../Server/src/config.ts#L1-L47) |

Render's free plan sleeps idle services, so the first socket connection after idle can take several seconds. The landing page sends one request to wake the server while the visitor reads it, and `/share` shows "Waking up the server…" only if the socket hasn't connected within 2 s ([ROADMAP 5.7](./ROADMAP.md#57-wake-the-server-early)). Render checks `/health` (Health Check Path, set after the 2.7 merge) and sends `SIGTERM` to the old instance on each deploy; traffic moves only once the new instance answers.

### Local stack (docker compose, 4.4)

`docker compose up` from the repo root (settings in [.env.example](../.env.example)):

```
docker compose up
 ├── client   Next.js (Client/Dockerfile)  :3000   NEXT_PUBLIC_SOCKET_SERVER_URL baked in at build time
 ├── server   signaling (Server/Dockerfile) :8000   CORS_ORIGINS=http://localhost:3000, TURN_URLS and TURN_SECRET → coturn
 └── coturn   coturn 4.19.2 (TURN/STUN)     :3478 udp+tcp, relay 49160-49200/udp (published on TURN_EXTERNAL_IP, default 127.0.0.1)
```

coturn uses `use-auth-secret` with the same `TURN_SECRET` as the server, so the credentials from `ice-servers` work. Its `--denied-peer-ip` rules refuse private and loopback peers, except coturn's own container address, so two relayed browsers meet there. Browsers reach relays through `TURN_EXTERNAL_IP`; set it to your LAN IP to relay for other devices. The client and server URLs stay on localhost, so a phone on the LAN still needs the app's URL changed. The relay check is [Client/e2e/turn.spec.ts](../Client/e2e/turn.spec.ts) (opt-in, `TURN_E2E=1`).

### Configuration

| Variable | Side | Default | Purpose |
|---|---|---|---|
| `NEXT_PUBLIC_SOCKET_SERVER_URL` | Client (build-time) | none (becomes the string `"undefined"`) | Socket.io server URL, a full `http://` or `https://` URL, e.g. `http://localhost:8000`. It feeds the CSP `connect-src` at build time, so a scheme-less value stops the build (2.8) |
| `PORT` | Server | `8000` | HTTP/Socket.io listen port |
| `TURN_URLS` | Server | none (STUN only) | Comma-separated `turn:`/`turns:` URLs handed out by `ice-servers`. Needs `TURN_USERNAME` and `TURN_CREDENTIAL` too |
| `TURN_SECRET` | Server | none | Shared with coturn (`use-auth-secret`). Set: each `ice-servers` reply carries a short-lived TURN credential, and `TURN_USERNAME`/`TURN_CREDENTIAL` are ignored (4.4). Letters, digits and dashes only, because the compose coturn image evaluates its arguments. Never set it on Render with a provider's static credentials |
| `TURN_CREDENTIAL_TTL_S` | Server | `86400` | Lifetime of those credentials in seconds; empty or invalid falls back to the default (4.4) |
| `TURN_USERNAME`, `TURN_CREDENTIAL` | Server | none | Static TURN credentials (1.5), used when `TURN_SECRET` is unset. Visible to any allowed-origin page |
| `TRUST_PROXY` | Server | unset (socket address) | Set `1` on Render, behind Cloudflare (2.5): the per-IP cap then uses `CF-Connecting-IP`, else the first `X-Forwarded-For` entry. Without Cloudflare in front a client can fake either, so the cap is best effort |
| `NODE_ENV` | Server | none | Only passed to `dotenv`'s `silent` option |
| `LOG_LEVEL` | Server | `info` | pino level, lowercase: `fatal`, `error`, `warn`, `info`, `debug`, `trace` or `silent`. An unknown value stops the server at startup (2.6 B) |

CORS comes from `CORS_ORIGINS` (default `http://localhost:3000`). [index.ts](../Server/src/index.ts#L6) passes it to `parseCorsOrigins()` in [config.ts](../Server/src/config.ts#L6-L12), which trims entries, strips trailing `/` and lowercases them (B16). The list is applied in [server.ts](../Server/src/server.ts#L20-L51). Express refuses an unlisted `Origin` with 403. Socket.io refuses handshakes over polling and WebSocket unless `Origin` is listed. See [API.md §1](./API.md#cors).

### Security headers

`Client/next.config.mjs` `headers()` sends these on every route (2.8). Pages can't be framed, and scripts, styles, connections and workers come only from Zippy's own origin and the signaling server. The Render server serves no pages, so it sends none. Vercel adds HSTS.

| Header | Value | Why |
|---|---|---|
| `Content-Security-Policy` | see below | Blocks injected scripts, framing and data sent to other hosts |
| `X-Content-Type-Options` | `nosniff` | Browsers never sniff a response into another type |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | Cross-site requests get only the origin, not the path |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` | Zippy uses none of these features |

The CSP, one line per directive:

- `default-src 'self'`: anything not listed below loads from Zippy's own origin only.
- `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'`: own scripts, plus the inline scripts Next.js injects (no nonces yet, hence `'unsafe-inline'`), plus WebAssembly for hash-wasm. `'unsafe-eval'` is added in `next dev` only.
- `style-src 'self' 'unsafe-inline'`: Tailwind, and the inline styles of tsparticles and framer-motion.
- `img-src 'self' data: blob:`: own images, `data:` icons and the QR code, `blob:` object URLs.
- `font-src 'self'`: `next/font` files, served from the own origin.
- `connect-src 'self' <origin> <ws origin>`: the signaling server from `NEXT_PUBLIC_SOCKET_SERVER_URL` (HTTP and WebSocket), and nothing else.
- `worker-src 'self'`: the hash worker and the same-origin download service worker (`/zippy-download/`).
- `object-src 'none'`: no plugins.
- `base-uri 'self'`: an injected `<base>` tag can't move relative URLs to another host.
- `form-action 'self'`: forms can post only to Zippy.
- `frame-ancestors 'none'`: no site can frame a page, so the Accept button can't be clickjacked.

A nonce-based strict `script-src` and a report endpoint are later steps (ROADMAP 2.8 note).

## 8. Scaling and limits

- **Single server instance only.** The token→socket registry is a process-local `Map`. A second instance would not see tokens registered on the first. Scaling out would need a shared store (e.g. Redis with `@socket.io/redis-adapter`) and sticky sessions.
- **Server load is small.** Each connection costs one WebSocket and two short relay messages, because file bytes never touch the server.
- **TURN dependency.** When a direct path fails (symmetric NAT, strict firewalls), transfers need a TURN relay. TURN is set through server env. With no TURN env, only STUN is used, and strict NATs fail.
- **One peer at a time** per page, one file at a time per transfer.

## 9. Target architecture (after the improvement plan)

> **Planned, not implemented.** This is where [ROADMAP.md](./ROADMAP.md) Phases 1–5 lead. Decisions are in the proposed ADRs ([ADR-013](./Technical_Decisions.md#adr-013-binary-frames-with-a-typed-control-envelope) onwards). Update sections 1–8 as each PR lands, and shrink this section.

### 9.1 System overview

```mermaid
flowchart LR
    subgraph Sender["Sender browser"]
        SUI["UI: queue, pause/resume,<br/>speed + ETA"]
        SP2["Peer (simple-peer)<br/>backpressure"]
        SH["Hash worker<br/>incremental SHA-256"]
    end

    subgraph Receiver["Receiver browser"]
        RUI["UI: accept file,<br/>verified ✓"]
        RP["Peer (simple-peer)"]
        RH["Hash worker"]
        DISK[("Disk<br/>File System Access API<br/>or service worker")]
    end

    SIG["Signaling server (TypeScript)<br/>Express + Socket.io<br/>validation · rate limits · pino<br/>/health · ICE config over the socket · room codes"]
    STUN["STUN<br/>stun.l.google.com:19302"]
    TURN["TURN (coturn or Metered)<br/>fallback relay"]

    SUI <-- "Socket.io: details, registered, signal (trickle), error" --> SIG
    RUI <-- "Socket.io" --> SIG
    SP2 <-. "WebRTC data channel<br/>binary frames: 0x01 control JSON, 0x02 file bytes" .-> RP
    SP2 -. "ICE" .- STUN
    RP -. "ICE" .- STUN
    SP2 -. "relay only if direct fails" .- TURN
    RP -. "relay only if direct fails" .- TURN
    SIG -. "short-lived TURN credentials" .- TURN
    SP2 --> SH
    RP --> RH
    RP --> DISK
```

What changes compared with §1:

| Concern | v0.1 | Target | Roadmap |
|---|---|---|---|
| Wire format | JSON number arrays | Done in 1.1: binary frames with a 1-byte type; typed JSON control envelope | 1.1 |
| Flow control | Done in 1.2: sender waits for `drain` when `write()` returns `false` | Same | 1.2 |
| Receiver storage | All chunks in worker memory, one Blob | Done in 1.3: streamed to disk as it arrives (save picker or service worker); memory only up to 500 MB | 1.3 |
| Integrity | None | Done in 1.4: incremental SHA-256 in a worker on both sides, checked at `file-end`; a mismatch deletes the file | 1.4 |
| ICE | Done in 1.5: STUN + TURN from server env on both sides (`ice-servers`), trickle | Same | 1.5 |
| Identity | Client-chosen 10-char token, trusted blindly | Done in 2.4: bound to `socket.id`, takeovers need the page's secret. Done in 3.4: server-issued `ZIP-XXXX` codes are what users see | 2.4 ✅, 3.4 ✅ |
| Server | ~90 lines of JS, startup log only | Done in 2.1–2.7: TypeScript, validated inputs, error events, rate limits, pino, `/health`, graceful shutdown | 2.1–2.7 |
| Transfers | One file, no control | Queue of files/folders, pause/resume/cancel, resume after drop | 3.1, 3.2 |
| Consent and trust | Accept only; a second request can replace a live connection; no way to detect a swapped connection; page can be framed | Done in 2.8: `frame-ancestors 'none'`, so no page can be framed. Done in 3.9: Decline, and busy while connected, calling or prompting. Done in 3.8: a safety code (six BIP-39 words, 66 bits) from the DTLS fingerprints, shown on both sides once connected, so users can detect a swapped connection by comparing it | 2.8 ✅, 3.9 ✅, 3.8 ✅ |
| Peer library | simple-peer behind one `createPeer` (from 1.0) | simple-peer (kept: the 1.2 gate did not call for a native module) | 1.0, 1.6 |

### 9.2 Transfer pipeline

```
Sender                                                  Receiver
──────                                                  ────────
file-offer {fileId, name, size, mime} ────────────────► show Accept / Decline
                                                        click Accept → sink (save picker, service worker or memory)
                                      ◄──────────────── file-accept {fileId, offset}
loop:
  blob.slice(o, o+chunk).arrayBuffer()
  hash.update(bytes)                   (hash worker)
  frame = [0x02 | bytes]
  if !peer.write(frame) → await "drain"  ─── 0x02 ────► sink.write(bytes); hash.update(bytes)
                                      ◄──────────────── ack {fileId, bytes}   (every ~1 MiB)
file-end {fileId, sha256} ────────────────────────────► all writes done; hash.digest(); compare with sha256
                                      ◄──────────────── sink.close(), ack, file-verified {ok: true}   or   sink.abort(), file-verified {ok: false}
```

Memory on both sides stays bounded by the buffers (a few MiB), not the file size.

### 9.3 Code layout after the plan

```
Zippy/
├── README.md                     demo, diagram, benchmarks, GIF, setup (5.3, done)
├── LICENSE                       MIT licence for Zippy's own code (5.3)
├── THIRD_PARTY_NOTICES.md        notices for copied third-party code (5.3)
├── docs/assets/demo.gif          transfer GIF for the README (5.3)
├── CLAUDE.md
├── .gitignore                    root ignore file (5.1)
├── .nvmrc                        Node 24 LTS (5.4 B, done)
├── docker-compose.yml            client + server + coturn (4.4)
├── shared/protocol.ts            socket event names, payloads, error codes for client and server (2.1)
├── .github/workflows/ci.yml      lint, type-check, unit, build, E2E (4.3)
├── Client/
│   ├── app/
│   │   ├── SocketProvider.tsx    was SP.tsx (5.2)
│   │   ├── FileUpload.tsx        was FU.tsx
│   │   ├── FileUploadButton.tsx  was FUButton.tsx
│   │   ├── FileDownload.tsx      was FD.tsx
│   │   └── truncate.ts           was f.ts
│   ├── lib/transfer/             peer.ts (1.0), protocol.ts frame codec + constants (1.1), progress.ts throttled store with speed and ETA (1.1, 3.5), sink.ts save sinks (1.3), hasher.ts and hashWorker.ts SHA-256 (1.4), sender.ts sendFile (117)
│   ├── tests/ and e2e/           Vitest unit tests, Playwright E2E + benchmark harness (4.1, 4.2, 4.5)
│   └── public/                   icons-192, icon-512, icon-maskable-512 (3.6), download service worker zippy-download-sw.js (1.3)
├── Server/
│   ├── src/                      TypeScript: index, config, signaling, validation, rate limit, logger (2.6)
│   ├── test/                     Vitest + socket.io-client integration tests (4.1)
│   └── Dockerfile                node:24-alpine, runs dist/ with node
└── docs/
```

`lib/transfer/peer.ts` (1.0), `protocol.ts` and `progress.ts` (1.1), `sink.ts` (1.3) and `sender.ts` (117) exist now. `shared/protocol.ts`, `Server/src/server.ts`, `index.ts` and `Server/test/` (2.1) exist now, `Server/src/config.ts` (1.5) and `Server/src/logger.ts` (2.6 B). Other module names under `lib/transfer/` and `Server/src/` are suggestions; the PRs that create them decide.

### 9.4 Configuration after the plan

| Variable | Side | Purpose | Roadmap |
|---|---|---|---|
| `NEXT_PUBLIC_SOCKET_SERVER_URL` | Client | Signaling server URL | (exists) |
| `PORT` | Server | Listen port, default 8000 | (exists) |
| `CORS_ORIGINS` | Server | Comma-separated allowed origins (trimmed, trailing `/` stripped, lowercased), default `http://localhost:3000` | (exists) |
| `LOG_LEVEL` | Server | pino level, default `info` (done in 2.6 B) | 2.6 B |
| `TURN_URLS` | Server | Comma-separated `turn:`/`turns:` URLs (done in 1.5) | 1.5 |
| `TURN_SECRET` | Server | coturn `static-auth-secret`, used to mint short-lived credentials | 4.4 (done) |
| `TURN_USERNAME`, `TURN_CREDENTIAL` | Server | Static credentials (done in 1.5) | 1.5 |

No TURN secret lives in the client. `NEXT_PUBLIC_*` values are compiled into the public bundle.
