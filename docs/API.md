# API Reference

Zippy has no REST API to speak of. Its interfaces are:

1. [HTTP endpoints](#1-http-endpoints) on the signaling server (`GET /` and `GET /health`)
2. [Socket.io API](#2-socketio-api): the signaling protocol
3. [Data channel protocol](#3-webrtc-data-channel-protocol): messages exchanged directly between peers
4. [Client routes](#4-client-routes) and the [client context API](#5-client-context-api-usesocket)

Sections 1–6 describe the code **as it is today (v0.1, with the transfer changes of 1.1–1.3)**. [Section 7](#7-planned-protocol-v2) is the **planned v2 protocol** from the improvement plan ([ROADMAP.md](./ROADMAP.md)). When a PR implements part of section 7, move that part into sections 1–6 and delete what it replaces.

Event-by-event timing and sequencing is in [Events.md](./Events.md).

---

## 1. HTTP endpoints

Base URL: the value of `NEXT_PUBLIC_SOCKET_SERVER_URL` (local default `http://localhost:8000`).

### `GET /`

Liveness check.

| | |
|---|---|
| Auth | None |
| Response | `200 text/html`, body `hello from server` |

```bash
curl http://localhost:8000/
# hello from server
```

### `GET|POST /socket.io/*`

### `GET /health`

Health check for uptime monitors and Render. The response has the live connection count, so the route is public.

| | |
|---|---|
| Auth | None |
| Response | `200 application/json`, body `{"status":"ok","uptime":<s>,"connections":<n>}` |
| Errors | `403 origin not allowed` when an `Origin` header is sent and isn't in `CORS_ORIGINS`. No `Origin` (curl, Render) gets `200` |

`uptime` is whole seconds since the process started. `connections` is the number of live Socket.io clients. No ids are shown.

```bash
curl http://localhost:8000/health
# {"status":"ok","uptime":12,"connections":0}
```

### `GET|POST /socket.io/*`

Socket.io's own transport endpoint (polling plus WebSocket upgrade). Clients don't call it directly; `socket.io-client` uses it.

### CORS

The allowed origins come from `CORS_ORIGINS`, a comma-separated list of origins (`scheme://host[:port]`). Each entry is trimmed, loses trailing `/`s and is lowercased by `parseCorsOrigins()` ([config.ts#L6-L12](../Server/src/config.ts#L6-L12), called from [index.ts#L6](../Server/src/index.ts#L6)), so `https://Zippy-Iota.vercel.app/` allows `https://zippy-iota.vercel.app`. Empty entries are dropped. Unset or empty, it defaults to `http://localhost:3000`. The browser's `Origin` is matched exactly against that list. It is applied in [server.ts](../Server/src/server.ts#L20-L51):

| Layer | Setting | Effect |
|---|---|---|
| Express (`cors`, `credentials: true`) | Origin check middleware, then `cors({ origin: corsOrigins })` ([server.ts#L20-L33](../Server/src/server.ts#L20-L33)) | A request whose `Origin` isn't listed gets `403`, preflights included, with no CORS header. Requests with no `Origin` (curl, health checks) get `200`. Listed origins get `Access-Control-Allow-Origin` |
| Socket.io | `cors: { origin: corsOrigins }` and `allowRequest` ([server.ts#L45-L50](../Server/src/server.ts#L45-L50)) | Handshakes over polling and WebSocket are refused unless `Origin` is listed. A missing `Origin` is refused too. Browsers always send `Origin` |

Browsers don't apply CORS to WebSockets, and engine.io's `cors` option never rejects a connection, so the `allowRequest` check is what keeps other sites off the signaling socket. [ROADMAP 2.3](./ROADMAP.md#23-cors-allowlist-from-env) added this. Render's `CORS_ORIGINS` setting is in [Server/README.md](../Server/README.md#deploy-on-render).

---

## 2. Socket.io API

Namespace `/`, Socket.io v4. There is no authentication; any client that can connect can use every event.

Event names and payload types are defined once in [shared/protocol.ts](../shared/protocol.ts) (2.1). The server and the client both import them, so keep this section in step with that file.

### Identifiers

| Name | Type | Source | Meaning |
|---|---|---|---|
| `socketId` | `string` | Socket.io | One per connection; changes on reconnect. The server's identity for the connection (`socket.id`); clients never send it |
| `code` / room code | `ZIP-XXXX`: `ZIP-` + 4 Crockford base32 characters (no I, L, O, U) | Server, `registered` (3.4) | The public name shown to users: read aloud, typed, or put in a link. Unique among live pages; kept while the page stays connected, expired 10 min after it leaves |
| `uniqueId` / token | `string`, 10 chars, alphabet `A–Z a–z 0–9 _ -` | `nanoid(10)` in the browser | The server's internal identity for the page (2.4 reclaim, 3.2 resume). Not shown to users since 3.4, except as a fallback when the server sends no code. Stable for the life of the page. Old tabs and old links still use it as `to` |

### Client → Server

#### `details`

Registers the caller's token so other peers can reach it. The client sends it on every `connect` event, and once on mount if the socket is already connected. The server answers with `registered {code}` (3.4).

```ts
socket.emit("details", {
  uniqueId: string, // 10-char token
  secret?: string,  // random value, made once per page; the current client always sends it
});
```

- The token is bound to the sender's `socket.id`. A `socketId` in the payload is ignored (old clients still send it).
- Server effect: `userIdMap.set(socket.id, uniqueId)`, `uniqueIdMap.set(uniqueId, socket.id)`, and `secretMap` (token → secret, never logged). If the socket already had a token that still maps to it, that old token and its secret are deleted first, so a repeat `details` with a new token stops the old one from reaching this socket.
- Token in use: if another live socket owns the token, the server replies `error {code: "TOKEN_TAKEN"}` unless the secret matches the owner's. The same page reconnecting proves it with the same secret. An owner with no secret (an old tab) can be taken over only by a payload with no secret, for one release.
- Bad payload (`uniqueId` not a string of 1–64 characters, or `secret` present but not valid): `error {code: "INVALID_PAYLOAD"}`, nothing registered.
- Success: `registered {code}` to the sender ([Server → Client](#server--client)). The code is issued once per token and secret: a socket reconnect with the same secret keeps it. A new token or secret gets a new code, and the old code is released (see [ADR-019](./Technical_Decisions.md#adr-019-server-issued-short-room-codes)).
- No free code (after 50 tries, not expected in practice): no `registered` is sent, and the client falls back to showing the token.

#### `ice-servers`

Asks for the ICE configuration (STUN, plus TURN when the server has it). Both sides call it before each new peer, with an ack callback.

```ts
socket.timeout(5000).emitWithAck("ice-servers"): Promise<{
  iceServers: IceServer[], // STUN first, then TURN if configured
  ttl: number,             // seconds the TURN credential is valid (TURN_CREDENTIAL_TTL_S with TURN_SECRET, else 3600)
}>
```

- Server reply without TURN (dev, CI): `{ iceServers: [{ urls: "stun:stun.l.google.com:19302" }], ttl: 3600 }`.
- TURN, short-lived (4.4): when `TURN_URLS` and `TURN_SECRET` are set, each reply adds `{ urls, username, credential }` with `username` = `<expiry unix seconds>:zippy` and `credential` = base64(HMAC-SHA1(`TURN_SECRET`, username)), the coturn `use-auth-secret` format. Expiry is now + `TURN_CREDENTIAL_TTL_S` (default 86400), and `ttl` is that same lifetime. `TURN_USERNAME` and `TURN_CREDENTIAL` are ignored then.
- TURN, static (1.5): without `TURN_SECRET`, `TURN_URLS`, `TURN_USERNAME` and `TURN_CREDENTIAL` all set add the same entry with the static pair, and `ttl` stays 3600.
- Over the rate limit the ack is STUN only, with `ttl` 3600.
- Config: [Server/src/config.ts](../Server/src/config.ts#L30-L47); handler in [server.ts](../Server/src/server.ts#L80-L91).
- Served only to allowed origins: the handshake check of [2.3](./ROADMAP.md#23-cors-allowlist-from-env) refuses other origins before the socket exists.
- Rate limit: 10 calls per minute per socket (fixed window). From the 11th call the ack carries STUN only. No `error` event is sent.
- Static TURN credentials (no `TURN_SECRET`) can be read by any allowed-origin page: rotate them at the provider if they are abused. Short-lived credentials (`TURN_SECRET`, 4.4) limit that to one TTL. coturn checks expiry only when an allocation is created, so a relay already running is not cut when its credential expires.
- Client timeout 5 s. With no ack (old server, slow cold start), the client builds the peer with no ICE config, so simple-peer's default STUN applies.
- Client call in [ShareCard.tsx](../Client/app/ShareCard.tsx#L734-L738), made before each new peer.

#### `decline`

The callee refuses a request ([3.9](./ROADMAP.md#39-decline-and-busy)). Sent when the user clicks Decline (`reason: "declined"`), or automatically when the callee is already connected, calling someone or showing another caller's prompt (`reason: "busy"`). A request still waiting when a call connects is declined the same way (B23).

```ts
socket.emit("decline", {
  to: string,                  // the caller's token
  reason: "declined" | "busy",
});
```

- Server effect: sends `declined {from, reason}` to the socket that owns `to` ([server.ts#L185-L188](../Server/src/server.ts#L185-L188)). `from` is the sender's code, or its token when `to` was a token (the mirror rule, 3.4).
- Errors, sent only to the sender as `error` with `event: "decline"`: `INVALID_PAYLOAD` when the sender has no token yet, `to` is not a valid id, or `reason` is neither value. An offline `to`, an unknown or expired code is dropped silently (no `PEER_NOT_FOUND` or `CODE_EXPIRED`): the callee can do nothing about it. A failed code lookup still counts toward the limit below.

#### `signal`

The caller's offer and each ICE candidate, and the callee's answer and each candidate. One event for both directions. It replaces `send-signal` and `accept-signal` (2.4).

```ts
socket.emit("signal", {
  to: string,       // the other side's token
  data: SignalData, // offer or answer first, then each ICE candidate
});
```

- Server effect: sends `signal {from, data}` to the socket that owns `to` ([server.ts#L179-L182](../Server/src/server.ts#L179-L182)). `from` is never a payload field: it is the sender's code, or its token when `to` was a token (the mirror rule, 3.4). Every message is relayed, in order.
- `to` is a room code (`ZIP-XXXX`, 3.4) or a token (old tabs and links). A code is looked up in the code store, a token in the registry.
- Errors, sent only to the sender as `error` with `event: "signal"`: `INVALID_PAYLOAD` when the sender has no token yet (no `details` sent), `to` is not a valid id, or `data` is not an object; `PEER_NOT_FOUND` when `to` is not registered on a connected socket, or is a code nobody uses (the toast "No one is using this code"); `CODE_EXPIRED` when `to` is a code whose page left less than 10 minutes ago. Each message is checked, so a trickle of candidates to an unknown token gives several errors; the client shows one toast per code.
- `decline` uses the same lookup and `from` rule, but an unknown, expired or offline `to` is dropped silently (see `decline`).

#### Rate limits (2.5)

- Per socket, for `details`, `signal`, `decline`, `send-signal` and `accept-signal`: a token bucket of 100 events, refilled at 20 per second (`SIGNAL_BUCKET_SIZE` and `SIGNAL_REFILL_PER_SECOND` in [config.ts#L50-L51](../Server/src/config.ts#L50-L51), bucket in [rateLimit.ts](../Server/src/rateLimit.ts)). An event over the limit is dropped: not relayed, no ack. The sender gets one `error` with `code: "RATE_LIMITED"` and `event` set to the event name per streak of drops; the next accepted event ends the streak. After 50 dropped events in a row (`MAX_CONSECUTIVE_DROPS`, [config.ts#L52](../Server/src/config.ts#L52)) the server disconnects the socket. The bucket lives in the socket's connection closure, so it is freed on disconnect.
- Per IP: at most 50 live sockets per client address (`MAX_SOCKETS_PER_IP`, [config.ts#L53](../Server/src/config.ts#L53)). The 51st connection gets `error` with `code: "RATE_LIMITED"` and `event: "connection"`, then is disconnected at once. The address comes from `TRUST_PROXY`: with `TRUST_PROXY=1` (set on Render) it is `CF-Connecting-IP`, else the first `X-Forwarded-For` entry, else the socket address; without it, the socket address ([server.ts#L66-L67](../Server/src/server.ts#L66-L67)). Behind Cloudflare, as on Render, Cloudflare sets `CF-Connecting-IP` and refuses a request that carries its own (tested 2026-12-23), so a client can't choose its address. If the header is missing, or without Cloudflare in front, the address can be faked and this cap is best effort. Render does not document passing `CF-Connecting-IP` on, and the live check after deploy is pending. `TRUST_PROXY=1` is meant for servers behind Cloudflare; any other proxy must remove `CF-Connecting-IP` and overwrite `X-Forwarded-For`, or clients can fake their address. The per-socket limit guards against event floods only, not against connections or code guessing across sockets.
- Failed code lookups (3.4): an unknown or expired `to` code counts once per client address. At most 20 per minute (`CODE_LOOKUP_FAIL_LIMIT` and `CODE_LOOKUP_WINDOW_MS` in [config.ts](../Server/src/config.ts)). Over the limit, `signal` and `decline` to a code get `error` `RATE_LIMITED` (`event` set) and the lookup is not made. The limit keys on the same address as the IP cap, so the same caveat applies: best effort without Cloudflare in front. The last `X-Forwarded-For` entry was rejected in [#119](https://github.com/ShivaanjayNarula/Zippy/issues/119): Cloudflare and Render's load balancer add entries, their number is not documented, so one proxy address could be shared by many users. Codes are never logged.
- `ice-servers` has its own limit (above) and never sends `error`.

#### Old names (deprecated)

`send-signal` and `accept-signal` are the v0.1 names. The server still accepts them for one release, with the same checks and errors (the `event` field carries the old name), and relays them only to the old receiver events. It never translates between the two sets, so a new tab and an old tab can't pair until the old one reloads.

- `send-signal`: `{ to, signalData }`. Relayed as `signaling` ([server.ts#L191-L194](../Server/src/server.ts#L191-L194)).
- `accept-signal`: `{ to, signalData }`. Relayed as `callAccepted` ([server.ts#L196-L199](../Server/src/server.ts#L196-L199)).

### Server → Client

#### `registered` (3.4)

```ts
socket.on("registered", (data: {
  code: string;     // "ZIP-XXXX", this page's room code
}) => { ... });
```

Sent to the socket after a successful `details`. The client shows the code in "Your code" (with copy, QR and share link). Until it arrives the box shows `LoadingDots`. If no `registered` arrives within 5 s (an old server, which sends none), the client shows the token instead. Restarting the server issues new codes: a code read out before a restart is no longer valid, and a suspended transfer can't resume across a restart: calling the new code drops it, and the file must be picked again (a known limit; see [ADR-019](./Technical_Decisions.md#adr-019-server-issued-short-room-codes)).

#### `signal`

```ts
socket.on("signal", (data: {
  from: string;     // sender's code, or its token when the caller dialled a token (mirror rule, 3.4)
  data: SignalData;
}) => { ... });
```

Client behaviour ([ShareCard.tsx#L343-L374](../Client/app/ShareCard.tsx#L343-L374)), routed by `from`:
- An offer (`data.type === "offer"`) is answered at once with `decline {reason: "busy"}` and changes nothing else when the user is connected, is calling someone, or already shows a prompt from another caller ([3.9](./ROADMAP.md#39-decline-and-busy)). Otherwise it shows the prompt "Click here to connect to …" (with a Decline button, which sends `decline {reason: "declined"}`), stores it as pending and sets the partner token to `from`. A repeat offer from the same caller replaces an unclaimed prompt, and any offer replaces an unclaimed prompt older than 30 s.
- Other messages from the pending caller are queued and fed to the peer after Accept. A candidate never re-opens the prompt.
- Every message from the partner the user called goes to the caller's peer. Only an `answer` stops the call timer, shows Terminate and sets the partner to `from`; candidates alone do not (B25). An `answer` from that partner also drops their own waiting request, so calling back someone whose call timed out connects (B23).
- Anything else is ignored.

#### `declined`

```ts
socket.on("declined", (data: {
  from: string;     // the callee's token
  reason: "declined" | "busy";
}) => { ... });
```

Sent only to the caller's socket when the callee sends `decline` ([3.9](./ROADMAP.md#39-decline-and-busy)). Client behaviour ([ShareCard.tsx#L375-L379](../Client/app/ShareCard.tsx#L375-L379)): ignored unless `from` is the partner being called. Otherwise the caller shows the toast "<id> declined" or "<id> is busy", stops the call timer and spinner, clears "Connecting to…", and gives up the call at once.

#### `error`

```ts
socket.on("error", (data: {
  code: ErrorCode;  // INVALID_PAYLOAD, PEER_NOT_FOUND, TOKEN_TAKEN, RATE_LIMITED, CODE_EXPIRED (see §6 and §7.2)
  message: string;  // for logs; the UI shows its own text per code
  event?: string;   // the client event that failed
}) => { ... });
```

Sent only to the socket that caused it. Client behaviour ([ShareCard.tsx#L380-L387](../Client/app/ShareCard.tsx#L380-L387)): one toast per code (toast id = code), so repeats don't stack. A `PEER_NOT_FOUND`, `CODE_EXPIRED` or `RATE_LIMITED` for `signal` ends the caller's call at once. `RATE_LIMITED` with `event: "connection"` has its own message.

#### `signaling` and `callAccepted` (deprecated)

Relays for the old names only: `signaling` `{ from, signalData, to }` and `callAccepted` `{ signalData, to }`. The current client doesn't listen for them. Removed after one release.

### Built-in events used

| Event | Side | Use |
|---|---|---|
| `connection` | server | Registers per-socket handlers |
| `connect` | client | Triggers `details` registration |
| `disconnect` | server | Deletes the socket's entry from `userIdMap`; deletes the token and its secret from `uniqueIdMap` and `secretMap` only if the token still maps to this socket |

---

## 3. WebRTC data channel protocol

After signaling, peers exchange **binary frames** over a single `simple-peer` data channel ([ADR-013](./Technical_Decisions.md#adr-013-binary-frames-with-a-typed-control-envelope), `Client/lib/transfer/protocol.ts`). Every send goes through `PeerConnection` in `lib/transfer/peer.ts`: `send(control)` for control messages, `sendData(bytes)` for file bytes. Both call `peer.write()` on the same channel. `sendData` honours backpressure (1.2): when `write()` returns `false` it resolves on `drain`, or earlier on `close`, `error` or a destroyed peer, so the sender never queues more than one chunk. Chat therefore waits only behind that chunk and simple-peer's 64 KiB buffer. One `data` listener in that module decodes each frame with `decodeFrame` and hands it to each subscriber.

Every frame starts with a 1-byte type:

| Byte 0 | Frame | Rest of the frame |
|---|---|---|
| `0x01` | control | UTF-8 JSON `{ v: 6, type, ... }` |
| `0x02` | data | raw bytes of the file being sent |

`FRAME_SIZE` (16 KiB) caps **data** frames, type byte included, so a data frame carries `MAX_DATA_BYTES` = 16 383 file bytes. Control frames are small JSON and are not capped by `FRAME_SIZE`. `PROTOCOL_VERSION` is 6 (since 3.2 A; 5 since 3.1 A; 4 since 1.4; 3 since 1.3, 2 before). v6 is not compatible with v5 tabs: a v5 peer gets the reload toast on `hello`. v5 was not compatible with v4 tabs either.

Control messages (`type` in the JSON):

| `type` | Fields | Sent by | Handled by |
|---|---|---|---|
| `hello` | `v`, `features: string[]` | both, on `connect` | `ShareCard`: `v` ≠ 6 → toast "The other side runs a different version of Zippy. Please reload the page." and `destroy()`. `features` is unused for now |
| `file-offer` | `fileId`, `name`, `size`, `mime`; optional `batchId`, `batchCount`, `batchBytes` (3.1 A: all three or none); optional `relativePath` (3.1 B: folder part only, batch offers only) | sender, before any data frame | `ShareCard`: shows the name and size with Accept and Decline (a batch's first offer also shows the batch card, "Accept all" / "Decline"). Nothing is sent until the receiver accepts. Offers with bad field types, or only some batch fields, are ignored |
| `file-accept` | `fileId`, `offset` (bytes already written; 0 for a new file) | receiver, after Accept and the sink is open; a resumed offer gets it after pending writes finish ([3.2](./ROADMAP.md#32-pause-resume-cancel-and-resume-after-a-dropped-connection) B) | `ShareCard` (sender): starts the data frames for `fileId` at `offset`. A non-zero `offset` first re-hashes bytes 0..`offset` (3.2 B) |
| `file-reject` | `fileId` | receiver: Decline, cancelled save dialog, a failed save, or a file too large for this browser | sender: toast "<partner> declined the file" before the data frames, "<partner> stopped the transfer" during them |
| `ack` | `fileId`, `bytes` (written to the sink so far) | receiver: every `ACK_BYTES` (1 MiB) written, and once after the file is closed, with `bytes` = `size` | sender: counts acknowledged bytes and pauses while more than `MAX_UNACKED_BYTES` (8 MiB) are unacknowledged. The sender's success toast waits for `file-verified`, not this `ack` |
| `chat` | `text` | both | `Chat`: subscribed through `PeerConnection.subscribe`, appends a bubble |
| `file-end` | `fileId`, `sha256` (64 lowercase hex, SHA-256 of all the file's bytes) | sender, after the last data frame | `ShareCard` (receiver): if received bytes ≠ `size`, aborts the sink and toasts "File transfer was incomplete". Otherwise waits for all writes, computes its digest and compares. Equal: closes the sink, sends the final `ack` and `file-verified {ok: true}`, shows "Received · verified ✓". Different: aborts the sink (partial file removed), sends `file-verified {ok: false}`, toasts "The file arrived damaged and was deleted". A hash worker failure: `file-reject`, toast "Could not verify the file" |
| `file-verified` | `fileId`, `ok` (boolean) | receiver, after the digest comparison (1.4) | `ShareCard` (sender): `ok: true` completes the upload (progress 100%, "Sent · verified ✓", toast "File sent"). `ok: false` toasts "<partner> received a damaged file" |
| `pause`, `resume`, `cancel` | `fileId` | either side, for the file in flight (3.2 A) | The other side's `ShareCard`, for the file with that `fileId`; a message for any other file is ignored. `pause` holds the sender before its next chunk and the receiver shows "Paused by <partner>"; `resume` lets either side resume a pause made by the other. `cancel` stops the current file and the rest of the batch: the sender marks the rest failed, and the receiver removes the partial file, as on a disconnect. Each side toasts "You cancelled the transfer" or "<partner> cancelled the transfer". Nothing is sent while paused; the ack window is unchanged. A `cancel` takes effect on the sender at once, also while its send queue is full. The receiver also answers a re-offer of a file it cancelled while disconnected with `cancel` (B24). |

Known limits (3.2 A): between two batch files, Pause and Cancel clicks are ignored (the card has no file in flight to act on). A Pause during the save step of a later batch file is ignored too (Cancel works). A Pause clicked during the verify step after the last chunk is ignored, and the next batch file starts unpaused. A tab that sends and receives at once shows two controls with the same labels.

Resume after a dropped connection (3.2 B). A drop is a close that is not an intended end. It keeps the transfer while both tabs stay open: the receiver keeps its open sink and hash state, the sender keeps the `File`, the queue and the last acked offset. Both cards show "Connection lost" with Cancel, and the leave prompt stays on.
- Only the original caller gets a "Reconnect to <partner>" button (`aria-label` "Reconnect"), which calls the same partner token. The callee sees "Connection lost. Waiting for <partner> to reconnect." and answers the usual incoming prompt. If both sides pressed Reconnect at once, the busy rule (3.9) would make each refuse the other.
- On the new connection the sender re-sends `file-offer` with the same `fileId` (and the batch fields, if any). The receiver accepts it without a click only when the partner token, `fileId`, `name` and `size` all match the suspended file. Anything else is a normal offer. It replies `file-accept {fileId, offset}`, where `offset` is the bytes written, sent after pending writes finish. The resumed offer is not counted twice in the batch, so the batch continues within `batchCount` and `batchBytes`.
- The sender re-hashes bytes 0..`offset` in the hash worker (card status "Resuming…"), then sends from `offset` with the ack window starting at `offset`. The receiver's hash state already covers those bytes, so the `file-end` digest still verifies the whole file. The re-hash is bounded: the sender waits on `hasher.ready()`, so at most 4 MiB batches wait in the worker. Measured: 1 GB re-hashes in about 4.3 s ([ADR-016](./Technical_Decisions.md#adr-016-incremental-sha-256-integrity-check)).
- A re-offer of a file the receiver already verified gets `file-verified {ok: true}` instead of data, so a lost final `file-verified` does not stall or duplicate the batch.
- Cancel while disconnected takes effect at once: the sender stops the queue and the receiver removes the partial file. The side that cancelled remembers the `fileId` and sends `cancel {fileId}` right after the next connect to the same partner, so the other side drops its suspended file too. This also works after a declined, unanswered or failed Reconnect, and while a call is still ringing (B24). A re-offer of the cancelled file is never shown: it is answered with `cancel` (not `file-reject`, which would let the sender's queue go on), or left to the `cancel` that our own connect is about to send.
- Calling someone else drops the suspended transfer and removes the partial file. This happens when the call starts, also after a declined or timed-out Reconnect, not only once connected (B23).
- An intended end wipes the transfer as before. Terminate and leaving `/share` in the app stop sending file data, send `cancel {fileId}`, and reset the leaver's screen at once. The old connection closes in the background: once its send queue is empty the data channel is closed, so the browser delivers what is queued first. After 10 s the connection is closed anyway, and then the partner can still show "Connection lost". Calling the same partner again waits until the old connection has closed. Only closing the tab (`pagehide`) is best effort. A `cancel` received within 2 s before a close marks that close as an intended end, so only a real drop or crash suspends.
- There is no timeout. A suspended transfer lasts until the tab closes, someone cancels, or the user calls someone else.

Known limits (3.2 B):
- If the connection drops right after the receiver accepts the first file, before the sender sees `file-accept`, the receiver waits for the partner and the sender gives up on the file (it is not resumable on the sender). The receiver must press Cancel.
- Terminate in the middle of a file shows the partner two toasts: "<partner> cancelled the transfer" and "<partner> disconnected".
- Pause and Cancel clicks in the gap between batch files are ignored, as in 3.2 A.
- Transfers in both directions at once are not handled specially.

Data frames (`0x02`) have no id or offset: the channel is ordered and one file is in flight at a time, so they belong to the last `file-offer` the receiver accepted.

Order of a file: `file-offer` → `file-accept` → data × ⌈size / 16 383⌉, with `ack`s coming back → `file-end` (with `sha256`) → final `ack` → `file-verified`. An empty file is `file-offer` → `file-accept` → `file-end` (the digest of no bytes). After a `file-reject` no data frames follow.

Batches (3.1 A). The sender sends a batch as a queue: one file in flight, and the next `file-offer` only after the previous file's `file-verified` (or `file-reject`). Every offer of a batch carries the same `batchId`, plus `batchCount` (files in the batch) and `batchBytes` (total bytes). Per-file `fileId`s are still unique.

Folders (3.1 B). `relativePath` is the folder part of a file's path, `/`-separated and without the file name (`"photos/2024"` for `photos/2024/a.jpg`). It is omitted for a file at the top level, and it is sent only on batch offers. A folder that holds one file is sent as a single file (no `relativePath`). A v5 receiver from before 3.1 B ignores the field and saves flat, so mixed pairs still work. Hidden files such as `.DS_Store` are sent too, and empty folders are not.

The receiver treats `relativePath` as untrusted: it splits on `/` and `\`, drops `""`, `.` and `..`, keeps at most 32 levels (`cleanPath()` in `lib/transfer/sink.ts`), and walks or creates the matching subfolders of the picked folder. An existing subfolder is reused, and a name clash inside it gets " (1)". A segment that clashes with an existing file makes that one file fail, and the batch goes on. Browsers without a folder picker (Firefox, Safari) save flat with the browser's own names.

Receiver rules for batches:
- The first offer of a new batch shows the batch card (count, total size, Accept all / Decline). Accepting opens one folder picker (Chromium) or sets up the service-worker downloads (other browsers); see [ADR-015](./Technical_Decisions.md#adr-015-stream-received-files-to-disk).
- Later offers with the accepted batch's `batchId` are accepted without a click only while the batch is not finished, the offers so far are fewer than `batchCount`, and the total of offered bytes plus this `size` is at most `batchBytes`. Any other offer with that `batchId` gets `file-reject`, so nothing beyond what the user accepted is written.
- A `file-reject` for the batch's first file (the user declined, or the first sink failed) ends the batch: the rest are not offered. The sender reads a first-file `file-reject` as "declined" and stops the batch. Known limit: a first-file sink failure (e.g. a memory-only browser and a first file over 500 MB, a name the folder rejects, or a subfolder from `relativePath` whose name clashes with an existing file) therefore also ends the batch, because the sender can't tell it from a decline without a protocol change. Sort small files first to avoid it.
- A failed or damaged file is removed as today and the batch goes on. A lost connection ends the batch.

Receiver rules:
- A frame that doesn't decode (empty, unknown type byte, bad JSON, wrong shape) is ignored.
- A data frame with no accepted open file is ignored. Bytes beyond `size` are ignored.
- A `file-end` whose `fileId` doesn't match the open file is ignored.
- Bytes are written in order to one sink from `openSink()` in `lib/transfer/sink.ts`: the File System Access save picker (Chromium), else a same-origin service-worker download (scope `/zippy-download/`), else an in-memory Blob up to 500 MB. With neither the picker nor the service worker, a larger file is declined.
- If the connection closes mid-receive, the sink is kept for a resume (3.2 B, above). An intended end or a connect to someone else aborts it and removes the partial file: `handle.remove()` for the save dialog, `removeEntry()` for a folder. If the browser still has the file locked, the delete is retried up to 4 times over about 1 s, and it stops if a newer file with the same name is opened.

---

## 4. Client routes

| Route | File | Description |
|---|---|---|
| `/` | [app/page.tsx](../Client/app/page.tsx) | Landing page with links to `/share` and GitHub |
| `/share` | [app/share/page.tsx](../Client/app/share/page.tsx) | Sharing UI |
| `/share?code=<code>` | same | Pre-fills "Peer's code" with `<code>` (any case, prefix or not; normalised as typed, see [lib/shareCode.ts](../Client/lib/shareCode.ts)). The user still clicks **Connect**. An old `?code=<token>` link still pre-fills the token (3.4) |

Share links and QR codes have the form `<page origin>/share?code=<code>` (the code since 3.4; the token before). Since 3.3 the origin is the page's own `window.location.origin` ([ShareLink.tsx](../Client/app/ShareLink.tsx#L26)), so a preview or local build links to itself. Before 3.3 it was always `https://zippy-iota.vercel.app` ([ROADMAP B15](./ROADMAP.md#bugs-found-in-code-review)).

---

## 5. Client context API (`useSocket`)

Defined in [SocketProvider.tsx](../Client/app/SocketProvider.tsx). Available only inside `<SocketProvider>`, which wraps the `/share` route.

```ts
const {
  socket,        // Socket.io client, created once per mount with io(NEXT_PUBLIC_SOCKET_SERVER_URL)
  userId,        // string: this browser's 10-char token
  peerState,     // PeerConnection ({ peer, send, sendData, subscribe }, lib/transfer/peer.ts), or undefined
  setpeerState,
} = useSocket();
```

---

## 6. Error handling summary

| Situation | Current behaviour |
|---|---|
| Entered text is neither a code nor a 10-char token (after normalising) | Toast "Invalid code entered." with no network call (3.4; was "Invalid token entered.") |
| Code typed or linked is the page's own | Toast "That's your own code", no call (3.4; was "That's your own token") |
| Code is not in use (never issued, or its page left more than 10 minutes ago and it was dropped) | `error` `PEER_NOT_FOUND` at once: toast "No one is using this code"; spinner stops (3.4) |
| Code's page left less than 10 minutes ago | `error` `CODE_EXPIRED` at once: toast "This code has expired. Ask for a new one."; spinner stops (3.4). Expired codes are kept for 10 minutes, at most 10 000 (see [Database.md](./Database.md#1-server-in-memory-state)); past that cap a released code is dropped at once and gives `PEER_NOT_FOUND` |
| Token (not code) is not registered | `error` `PEER_NOT_FOUND` at once: toast "No one is online with that token"; spinner stops (2.4) |
| Too many failed code lookups from one address (over 20 a minute) | `error` `RATE_LIMITED`: toast "Too many requests. Please wait a moment and try again."; spinner stops (3.4). Caveat: [§2 Rate limits](#rate-limits-25) |
| Token held by another live tab, and no matching page secret | `error` `TOKEN_TAKEN`: toast "This token is in use in another tab. Reload the page." (2.4) |
| Too many signaling events from one socket (over 100 in a burst, refilled at 20/s) | Excess events dropped; `error` `RATE_LIMITED` once per streak: toast "Too many requests. Please wait a moment and try again."; a caller's spinner stops (2.5). 50 dropped in a row: server disconnects the socket |
| 51st live socket from one address | `error` `RATE_LIMITED` (`event: "connection"`), then disconnect: toast "Too many connections from your network. Please try again later."; no token is registered until reload (2.5) |
| Malformed signaling or `details` payload | `error` `INVALID_PAYLOAD`: toast "Something went wrong. Please try again." (2.4) |
| Callee never accepts | After 30 s the caller's spinner stops and the toast "<token> didn't answer" shows. The callee's prompt stays; a late Accept just fails to connect (2.4) |
| Peer disconnects or Terminate clicked | `close` event: toast "<token> disconnected", state reset, partial incoming file discarded. The sender stops sending data frames (no success toast) |
| Peer error (ICE failure etc.) | `console.log(err)` only |
| Local file can't be read mid-send (moved or deleted) | Toast "Could not read the file"; sending stops and the user can retry. No `file-end` is sent, so the receiver's partial file is discarded when the connection closes |
| Peer runs a different protocol version (`hello` with `v` ≠ 6) | Toast "The other side runs a different version of Zippy. Please reload the page.", connection ended |
| Incoming file ends with fewer bytes than its offer | Toast "File transfer was incomplete"; no download |
| Received bytes don't match `sha256` | Receiver toast "The file arrived damaged and was deleted"; sink aborted, `file-verified` with `ok: false` sent. Sender toast "<partner> received a damaged file" |
| A v0.1 peer (no `hello`) | Nothing shown; its frames are ignored |
| Server asleep (Render cold start) | Landing page wakes it early (5.7). Socket connects late; if not connected after 2 s, the loading toast "Waking up the server…" shows and is dismissed on `connect`. No toast when the server forces a disconnect (`socket.active` is false) |

---

## 7. Planned protocol (v2)

> **Planned, not implemented.** Target design for Phases 1–3 of [ROADMAP.md](./ROADMAP.md). Rationale is in the proposed ADRs ([ADR-013](./Technical_Decisions.md#adr-013-binary-frames-with-a-typed-control-envelope) to [ADR-019](./Technical_Decisions.md#adr-019-server-issued-short-room-codes)). Details may change in the PR that implements them; update this section in that PR.

### 7.1 HTTP (v2)

`GET /` may stay as a plain liveness route. CORS origins come from `CORS_ORIGINS`. ICE configuration is **not** an HTTP endpoint: it comes over the socket (`ice-servers`, [§2](#2-socketio-api)), so it needs no CORS and no second request to a cold server.

### 7.2 Socket.io (v2)

The client (Vercel) and server (Render) deploy separately, so **the server must accept both the v0.1 and v2 event names for one release**, and be deployed before the client.

**Client → Server**

| Event | Payload | Item | Notes |
|---|---|---|---|
| `details` | `{ uniqueId, secret }` | 2.4 ✅ | `socketId` is ignored; the server uses `socket.id`. `secret` is a random value generated once per page. A token owned by another live socket is refused with `TOKEN_TAKEN`, **unless the secret matches** (the same page reconnecting before the server noticed the old socket drop). 3.4 ✅: the server answers with `registered`. No `register` event was added: `details` already carries the registration, so no extra round trip is needed |
| `signal` | `{ to: string, data: SignalData }` | 2.4 ✅ | Renames `send-signal` and `accept-signal`. Payloads and trickle behaviour are already current ([§2](#2-socketio-api)); only the name changes |
| `decline` | `{ to: string, reason: "declined" \| "busy" }` | 3.9 ✅ | Callee refuses an incoming request ([§2](#2-socketio-api)). A callee that is already connected, calling someone, or showing another caller's prompt sends `busy` automatically |

**Server → Client**

| Event | Payload | Notes |
|---|---|---|
| `registered` | `{ code: "ZIP-XXXX", expiresAt: number }` | Room code for this socket |
| `registered` | `{ code: "ZIP-XXXX" }` | 3.4 ✅ Room code for this socket, sent after `details` ([§2](#2-socketio-api)). `expiresAt` was dropped: a code lasts while the page is connected, then 10 minutes after it leaves |
| `signal` | `{ from: string, data: SignalData }` | Done in 2.4. Replaces `signaling` and `callAccepted`. The client shows the incoming-connection prompt only when `data.type === "offer"`; it queues other messages for that peer until the user accepts |
| `error` | `{ code: ErrorCode, message: string, event?: string }` | Done in 2.4. Sent instead of failing silently |
| `declined` | `{ from: string, reason: "declined" \| "busy" }` | 3.9 ✅ Relayed `decline` ([§2](#2-socketio-api)); the caller stops its spinner and shows why |

**Error codes**

| Code | When |
|---|---|
| `INVALID_PAYLOAD` (2.4 ✅) | Payload missing fields or wrong types |
| `PEER_NOT_FOUND` (2.4 ✅) | `to` is not a registered, connected token or code (3.4: an unused code gives "No one is using this code") |
| `TOKEN_TAKEN` (2.4 ✅) | `details` with a token owned by another live socket |
| `CODE_EXPIRED` (3.4 ✅) | `to` is a code whose page left less than 10 minutes ago |
| `RATE_LIMITED` (2.5 ✅, 3.4 ✅) | Over the per-socket or per-IP limit, or over the failed code lookup limit ([§2](#2-socketio-api) Rate limits) |

The room events (`joinRoom`, `message`, `ack`, `roomMsg`) were removed in [2.2](./ROADMAP.md#22-fix-the-userroommap-leak).

### 7.3 Data channel (v2)

Items marked *done* are implemented and described in [§3](#3-webrtc-data-channel-protocol). The rest stays planned.

**Frames** ([ADR-013](./Technical_Decisions.md#adr-013-binary-frames-with-a-typed-control-envelope), done in [1.1](./ROADMAP.md#11-send-raw-bytes-not-json); `v: 6` since [3.2](./ROADMAP.md#32-pause-resume-cancel-and-resume-after-a-dropped-connection) A; `v: 5` since [3.1](./ROADMAP.md#31-multiple-files-and-folders-with-a-queue) A; `v: 4` since [1.4](./ROADMAP.md#14-sha-256-integrity-check); `v: 3` since [1.3](./ROADMAP.md#13-stream-received-files-to-disk)). Every message is binary. A data frame is at most `FRAME_SIZE = 16 * 1024` bytes **including** the type byte, so it carries up to 16 383 file bytes. Control frames are small JSON and are not capped by `FRAME_SIZE`. The constants live in `Client/lib/transfer/protocol.ts`.

| Byte 0 | Rest of the frame |
|---|---|
| `0x01` control | UTF-8 JSON `{ v: 6, type: string, ... }` |
| `0x02` data | Raw bytes of the file currently being sent |

**Control messages**

| `type` | Fields | Direction | Item |
|---|---|---|---|
| `hello` | `v`, `features: string[]` | both, on `connect` | 1.1, done. Mismatched `v` → "please reload" toast. `v` and the shape must stay the same in every version; v0.1 tabs send no `hello` and can't be detected |
| `chat` | `text` | both | 1.1, done |
| `file-offer` | `fileId`, `name`, `size`, `mime`, `batchId?`, `batchCount?`, `batchBytes?`, `relativePath?` | sender → receiver | 1.1, done (`batchId`, `batchCount`, `batchBytes`: 3.1 A, done; `relativePath`: 3.1 B, done) |
| `pause` / `resume` / `cancel` | `fileId` | either side | 3.2 A, done ([§3](#3-webrtc-data-channel-protocol)) |
| `file-end` | `fileId`, `sha256` (hex) | sender → receiver | 1.1, done (`sha256`: 1.4, done) |
| `file-verified` | `fileId`, `ok: boolean` | receiver → sender | 1.4, done |

From 1.3 on, data frames follow a `file-accept` (done, [§3](#3-webrtc-data-channel-protocol)); `file-accept`, `file-reject` and `ack` are described there. The `offset` of `file-accept` and the resume use came with 3.2 B (done, [§3](#3-webrtc-data-channel-protocol)). Either way they belong to that `fileId`, in order, starting at `offset` (0 before 3.2). Only one file is in flight at a time; the queue ([3.1](./ROADMAP.md#31-multiple-files-and-folders-with-a-queue) A, done) sends the next `file-offer` after `file-verified` (or after a `file-reject`). The batch rules are in [§3](#3-webrtc-data-channel-protocol).

Sequence diagrams: [Events.md §6](./Events.md#6-planned-events-v2).
