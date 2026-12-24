# Events

Zippy has four event layers. This document lists every event in each, with the code that emits and handles it.

| Layer | Transport | Between |
|---|---|---|
| [1. Socket.io](#1-socketio-events) | WebSocket | Browser ↔ signaling server |
| [2. simple-peer](#2-simple-peer-events) | In-process EventEmitter | `simple-peer` → app code |
| [3. Data channel messages](#3-data-channel-messages) | WebRTC data channel | Browser ↔ browser |
| [4. Service worker messages](#4-service-worker-messages-download-sink) | `postMessage` | `sink.ts` ↔ `zippy-download-sw.js` |
| [5. DOM / UI events](#5-dom--ui-events) | Browser | User → app |
| [6. Planned events (v2)](#6-planned-events-v2) | all of the above | Target design from [ROADMAP.md](./ROADMAP.md) |

Sections 1–5 describe the code **as it is today (v0.1)**. Section 6 is the plan; move parts of it into sections 1–5 as PRs implement them.

Payload types are in [API.md](./API.md).

---

## 1. Socket.io events

### Catalogue

| Event | Direction | Emitted in | Handled in | Used by client? |
|---|---|---|---|---|
| `connect` | built-in, client | socket.io-client | [ShareCard.tsx:400](../Client/app/ShareCard.tsx#L400) | ✅ |
| `details` | C → S | [ShareCard.tsx:346](../Client/app/ShareCard.tsx#L346) | [server.ts:146](../Server/src/server.ts#L146) | ✅ |
| `registered` (3.4) | S → C | [server.ts:176](../Server/src/server.ts#L176) | [ShareCard.tsx:351](../Client/app/ShareCard.tsx#L351) | ✅ 3.4 |
| `ice-servers` | C → S (ack S → C) | [ShareCard.tsx:748](../Client/app/ShareCard.tsx#L748) | [server.ts:80](../Server/src/server.ts#L80) | ✅ |
| `signal` | C → S | [ShareCard.tsx:774](../Client/app/ShareCard.tsx#L774) | [server.ts:179](../Server/src/server.ts#L179) | ✅ |
| `signal` | S → C | [server.ts:181](../Server/src/server.ts#L181) | [ShareCard.tsx:355](../Client/app/ShareCard.tsx#L355) | ✅ |
| `decline` | C → S | [ShareCard.tsx:366](../Client/app/ShareCard.tsx#L366) (`busy`), [ShareCard.tsx:437](../Client/app/ShareCard.tsx#L437) (`busy`, a waiting request when a call connects), [ShareCard.tsx:854](../Client/app/ShareCard.tsx#L854) (`declined`) | [server.ts:185](../Server/src/server.ts#L185) | ✅ 3.9 |
| `declined` | S → C | [server.ts:187](../Server/src/server.ts#L187) | [ShareCard.tsx:387](../Client/app/ShareCard.tsx#L387) | ✅ 3.9 |
| `error` | S → C | [server.ts:71](../Server/src/server.ts#L71), [server.ts:95](../Server/src/server.ts#L95) | [ShareCard.tsx:392](../Client/app/ShareCard.tsx#L392) | ✅ |
| `send-signal` | C → S (old name) | not sent by the current client | [server.ts:191](../Server/src/server.ts#L191) | Relay only, one release |
| `signaling` | S → C (old name) | [server.ts:193](../Server/src/server.ts#L193) | not listened to | Relay only, one release |
| `accept-signal` | C → S (old name) | not sent by the current client | [server.ts:196](../Server/src/server.ts#L196) | Relay only, one release |
| `callAccepted` | S → C (old name) | [server.ts:198](../Server/src/server.ts#L198) | not listened to | Relay only, one release |
| `disconnect` | built-in, server | socket.io | [server.ts:201](../Server/src/server.ts#L201) | ✅ |

### Server-side effects

| Event received | Reads | Writes | Emits |
|---|---|---|---|
| `details` | `uniqueIdMap`, `secretMap` (takeover check), `codes` | `userIdMap[socket.id] = uniqueId`, `uniqueIdMap[uniqueId] = socket.id`, `secretMap[uniqueId] = secret` (if sent); the socket's previous token and secret are deleted first, and its previous code is released; a room code is issued for the token (`codes`, 3.4) | `registered {code}` to the sender (3.4); `error` `TOKEN_TAKEN` or `INVALID_PAYLOAD` to the sender when refused; `RATE_LIMITED` over the per-socket bucket (2.5) |
| `connection` (2.5) | `socketsPerIp[ip]` | `socketsPerIp[ip]` +1 after the cap check; the per-socket token bucket and drop counter are created | `error` `RATE_LIMITED` with `event: "connection"` and disconnect when the address already has 50 live sockets (the `ip` is `CF-Connecting-IP`, else the first `X-Forwarded-For` entry, when `TRUST_PROXY=1`; else the socket address) |
| `ice-servers` | the ICE config from `config.ts` (STUN, plus TURN: static from env, or with `TURN_SECRET` a fresh short-lived credential per reply) | per-socket call counter (fixed 60 s window, limit 10) | ack `{ iceServers, ttl }` to the sender (`ttl` is the TURN credential's lifetime with `TURN_SECRET`); STUN only over the limit |
| `signal` | `userIdMap[socket.id]` (sender), `uniqueIdMap[to]`, or `codes` when `to` is a code (3.4) | the per-socket token bucket (100 events, refilled 20/s) and drop counter; a failed code lookup counts toward the per-address window (3.4) | `signal {from, data}` → target socket (every message, in order; `from` is the sender's code, or its token when `to` was a token); `error` to the sender on bad input, an unused or expired code (`PEER_NOT_FOUND`, `CODE_EXPIRED`), or a rate-limited lookup; over the bucket the event is dropped, one `error` `RATE_LIMITED` per streak, disconnect after 50 drops in a row (2.5) |
| `decline` (3.9) | `userIdMap[socket.id]` (sender), `uniqueIdMap[to]`, or `codes` when `to` is a code (3.4) | the same token bucket and drop counter as `signal`, and the same per-address failed-lookup window | `declined {from, reason}` → target socket (`from` mirrors the form of the sender's `to`, 3.4); `error` `INVALID_PAYLOAD` to the sender on bad input or a `reason` other than `declined` or `busy`; an offline `to`, an unused or expired code is dropped silently; over the bucket as for `signal` |
| `send-signal`, `accept-signal` (old names) | same as `signal` | the same bucket | `signaling` / `callAccepted` → target socket, same checks and errors; one release |
| `disconnect` | `userIdMap[socket.id]` | deletes `userIdMap[socket.id]`; deletes `uniqueIdMap[token]` and `secretMap[token]` only if the token still maps to `socket.id`; decrements `socketsPerIp[ip]` (entry deleted at 0); releases the token's room code, which expires 10 minutes later (3.4) | none |

### Client listener lifecycle

| Listener | Registered | Removed |
|---|---|---|
| `connect` | `ShareCard` mount as `register`, which also runs once on mount if the socket is already connected | `socket.off("connect", register)` in the mount effect cleanup |
| `signal` | `ShareCard` mount as `onSignal`, routed by `from` | `socket.off("signal", ...)` in the same cleanup |
| `declined` (3.9) | `ShareCard` mount as `onDeclined`; ignored unless `from` is the partner being called | `socket.off("declined", ...)` in the same cleanup |
| `error` | `ShareCard` mount as `onError`; one toast per code | `socket.off("error", ...)` in the same cleanup, with the caller's 30 s timer |

### Pairing sequence

The current flow: trickle ICE (1.5) and the `signal` event both ways (2.4). The old names are relayed for one release ([API.md §2](./API.md#2-socketio-api)).

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser B (caller)
    participant S as Signaling server
    participant A as Browser A (callee)

    B->>S: ice-servers (ack → {iceServers, ttl})
    B->>S: signal {to: A, data: offer}
    S->>A: signal {from: B, data: offer}
    Note over A: show "Click here to connect to B"
    loop trickle, both sides
        B->>S: signal {to: A, data: candidate}
        S->>A: signal {from: B, data: candidate}
        Note over A: queued until Accept
    end
    A->>S: ice-servers (ack → {iceServers, ttl})
    A->>A: click Accept → createPeer, signal(offer), then queued candidates
    A->>S: signal {to: B, data: answer}
    S->>B: signal {from: A, data: answer}
    A->>S: signal {to: B, data: candidate}
    S->>B: signal {from: A, data: candidate}
    B-->>A: data channel open → peer "connect" on both sides
    A->>B: hello {v:6}
    B->>A: hello {v:6}
```

Only the offer shows the prompt. Messages from other tokens are ignored. A callee that is connected, calling someone, or showing another caller's prompt answers the offer with `decline {reason: "busy"}` at once, and the caller sees "<token> is busy" instead of waiting 30 s. Clicking Decline sends `decline {reason: "declined"}`. Two people who call each other at the same moment both get "busy", since each is calling when the other's offer arrives. Only an `answer` stops the caller's 30 s timer, so candidates from the refused call do not; if nobody accepts, the first caller still gets "didn't answer" (B25). An unknown `to` gets `error {code: "PEER_NOT_FOUND"}` at once, and the caller's spinner stops. If the callee never accepts, the caller gives up after 30 s (client timer, `CALL_TIMEOUT_MS`) and shows "<token> didn't answer"; the callee's prompt stays. The callee's `ice-servers` call is made after Accept, so the list is fresh for each peer. Accept ends an own call first and answers the caller in the prompt, never the text in the box. An `answer` from the person you called drops their own waiting request, so calling back someone whose call timed out connects (B23).

Socket lifecycle: `SocketProvider` connects the socket when `/share` mounts and disconnects it on unmount, so leaving `/share` frees the token on the server ([ROADMAP B13](./ROADMAP.md#bugs-found-in-code-review)). Automatic reconnection after a network drop is unchanged.

---

## 2. simple-peer events

Both peers are created by `createPeer()` in `lib/transfer/peer.ts` with `trickle: true` and the same ICE config (from `ice-servers`; no config if that call fails). So `signal` fires for the offer or answer, then once for each ICE candidate. `startPeer` is the only place these events are wired, for both sides.

| Event | Caller (`callUser()`, `startPeer(true)`) | Callee (`acceptUser()`, `startPeer(false)`) |
|---|---|---|
| `signal` | Emit `signal` `{to, data}` with the offer, then with each candidate ([ShareCard.tsx#L774](../Client/app/ShareCard.tsx#L774)) | Emit `signal` `{to, data}` with the answer, then with each candidate ([ShareCard.tsx#L774](../Client/app/ShareCard.tsx#L774)); Accept shows Terminate at once ([ShareCard.tsx#L842](../Client/app/ShareCard.tsx#L842)) |
| `data` | `createPeer` decodes each binary frame once (`decodeFrame`) and fans it out to subscribers: `ShareCard` handles `hello` and file frames, `Chat` takes `chat` | Same |
| `close` | Intended end (3.2 B: a `cancel` within 2 s before the close, or Terminate): reset partner, connection, upload state and transfer; toast "<id> disconnected"; `setpeerState(undefined)`. A close during a transfer that is not an intended end is a drop: keep the transfer, toast "Connection to <id> lost", show "Connection lost with <id>". A close before the connection opened (Terminate or a failed connection) also ends the call (B21): the call timer, `calledId`, "Connecting to…" and the Connect spinner are cleared, so the next caller gets the prompt, not "busy" | Same. A `close` from a replaced peer is ignored. The leaver resets at once on Terminate or leaving `/share`, not on `close`; frames, signals and the close of the old peer are then ignored |
| `error` | `console.log(err)` | Same |
| `connect` | `onPeerConnected`: stop spinner, status "Connected to …", publish peer via `setpeerState`, toast success; a waiting request from someone else is answered `busy` and its prompt goes (B23) | Same |

Success is reported only on `connect`, when the data channel is open, on both sides (fixed in B4, [#33](https://github.com/ShivaanjayNarula/Zippy/issues/33)). Connection errors are still only logged; surfacing them is [ROADMAP 2.4](./ROADMAP.md#24-validate-inputs-and-report-errors).

`Chat` subscribes to `peerState` with `PeerConnection.subscribe` in an effect and returns the unsubscribe as cleanup. It clears its message list when the peer changes (B8).

---

## 3. Data channel messages

All messages are binary frames: byte 0 is the type (`0x01` control with UTF-8 JSON, `0x02` data with raw file bytes). The wire format and field list are in [API.md §3](./API.md#3-webrtc-data-channel-protocol). A file transfer looks like this:

```mermaid
sequenceDiagram
    participant S as Sender (ShareCard)
    participant R as Receiver (ShareCard)
    participant D as Receiver sink (sink.ts)

    S->>R: 0x01 {type:"file-offer", fileId, name, size, mime}
    Note over R: Accept / Decline card shown
    alt Accept, and the sink opened
        R->>D: openSink(): save picker, else service worker, else memory
        R->>S: 0x01 {type:"file-accept", fileId, offset:0}
        loop until size bytes are sent (16 383 bytes per frame)
            Note over S: waits while more than 8 MiB is unacknowledged
            S->>R: 0x02 file bytes
            R->>D: write(bytes), in order
            Note over R: received += bytes.length → downloadProgress (throttled)
            R-->>S: 0x01 {type:"ack", fileId, bytes} (every 1 MiB written)
        end
        S->>R: 0x01 {type:"file-end", fileId, sha256}
        alt received === size
            Note over R: wait for all writes, then digest (hash worker)
            alt digest === sha256
                R->>D: close()
                R-->>S: 0x01 {type:"ack", fileId, bytes: size}
                R-->>S: 0x01 {type:"file-verified", fileId, ok: true}
                Note over R: progress 100%, "Received · verified ✓", toast "File received successfully"
                Note over S: toast "File sent", "Sent · verified ✓"
            else digest differs
                R->>D: abort() (partial file removed)
                R-->>S: 0x01 {type:"file-verified", fileId, ok: false}
                Note over R: toast "The file arrived damaged and was deleted"
                Note over S: toast "the partner received a damaged file"
            end
        else received !== size
            R->>D: abort() (partial file removed)
            Note over R: toast "File transfer was incomplete"
        end
    else Decline, picker cancelled, or save failed
        R->>S: 0x01 {type:"file-reject", fileId}
        Note over S: toast "partner declined the file"
    end
```

| Frame | Receiver handling (`ShareCard.handleFrame` / `receiveData`) | UI effect |
|---|---|---|
| `0x02` data | Ignored unless an accepted file is open and the bytes fit within `size`; written to the sink in order | Download bar advances (throttled store) |
| `hello` | `v` ≠ 6 → toast, connection destroyed | Mismatch toast |
| `pause` / `resume` / `cancel` | Applies only to the file whose `fileId` matches the receiver's open file (or the offer being accepted). `pause` and `resume` set the paused state shown on the card; `cancel` aborts the sink, removes the partial file and clears the batch | "Paused by <partner>" with Resume, or the cancel toast "<partner> cancelled the transfer" |
| `file-offer` | Records the offer; no sink yet. With batch fields (3.1 A): the first offer of a batch shows the batch card; a later offer of the accepted batch is accepted at once if it is within `batchCount` and `batchBytes` and the batch is not finished, otherwise `file-reject` is sent. With `relativePath` (3.1 B, batch offers only): the subfolders are walked or created in the picked folder, and the card shows the cleaned path. Clean rules and the first-file limit are in [API.md §3](./API.md#3-webrtc-data-channel-protocol) | Accept / Decline card with the name and size (the batch card for a batch's first file: "Accept all" / "Decline"); auto-accepted files show no card |
| `file-end` | Ignored unless `fileId` matches the open file. Short by bytes: incomplete toast. Otherwise the digest is compared with `sha256`: equal closes the sink and sends the final `ack` and `file-verified {ok: true}`; different aborts the sink and sends `file-verified {ok: false}` | "Received · verified ✓" and "File received successfully", or the damaged-file toast |
| `chat` | Handled by `Chat` | Appends bubble on the left |

Sender-side handling of the receiver's replies (`handleFrame`): `file-accept` starts the data loop, `file-reject` stops it (toast "<partner> declined the file" before data, "<partner> stopped the transfer" during), and `ack` raises the acknowledged count that the sender waits on. `file-verified` sets the result the sender waits on: `ok: true` gives the success toast and "Sent · verified ✓", `ok: false` gives "<partner> received a damaged file".

Sender-side UI events during upload: `fileSending` is true from the offer until the transfer ends; `awaitingAccept` shows "Waiting for <partner> to accept…" until `file-accept` or `file-reject`; `uploadProgress` is updated per data frame and set to 100 once `file-verified` arrives with `ok: true`, then the "File sent" toast follows (single files only).

Batches (3.1 A): the sender's queue (`runQueue` in `lib/transfer/batch.ts`) sends one file at a time and keeps a status per file (queued, sending, verified, failed) for the list under the card. A declined first file, or a lost connection, marks the rest failed. When every file is verified the sender shows "Sent N files successfully". The receiver's batch card (`BatchDownload`) shows "Receiving i of N: name" with the progress bar, then the summary "N received, verified ✓", or "X of N received, K failed". Those are text in the card, not toasts; each received file still shows "File received successfully".

---

## 4. Service worker messages (download sink)

Page side: [Client/lib/transfer/sink.ts](../Client/lib/transfer/sink.ts). Worker: [Client/public/zippy-download-sw.js](../Client/public/zippy-download-sw.js), registered by `openServiceWorkerSink()` with scope `/zippy-download/`, so it never controls other pages. It is used only when the browser has no save picker. Each file gets a hidden iframe at `/zippy-download/<id>`, which starts the browser download.

### Page → worker

| Message | When | Worker effect |
|---|---|---|
| `{id, name, mime, size}` plus a `MessageChannel` port | once per file, at open | Registers the download under `id` |
| `chunk {bytes}` (transferred) | each file write | Queues the bytes for the response stream. The page waits while more than 4 MiB is in flight |
| `close` | after the last byte | Ends the stream |
| `abort` | sink aborted (disconnect, size mismatch, failure) | Errors the stream and cancels the download |
| `keepalive` | every 10 s while the sink is open | Keeps Firefox from stopping an idle worker |

### Worker → page

| Message | Page effect |
|---|---|
| `ready` | The download is registered; the sink opens |
| `consumed {bytes}` | The browser read bytes out of the stream; in-flight count goes down |
| `cancelled` | The user cancelled the download; further writes fail |

If nothing is consumed for 60 s, the pending write rejects. The receiver then shows "Could not save the file" and sends `file-reject`.

---

## 5. DOM / UI events

| Trigger | Component | Action |
|---|---|---|
| Click copy icon | `ShareCard` | Copy own code (the token until the code arrives); toast "Code copied", or "Couldn't copy the code" on failure (3.4) |
| Click share icon | `ShareLink` | Open dialog with link and QR code |
| Click link icon in dialog | `ShareLink` | Copy share URL; toast "Link copied", or "Couldn't copy the link" on failure |
| Click "Share via…" in dialog (only if `navigator.share` exists) | `ShareLink` | Native share sheet with the share URL; cancel does nothing; other errors copy the URL (toast "Link copied") |
| Type in "Peer's code" | `ShareCard` | `setpartnerId` with the text as typed; it is not normalised per key (3.4) |
| Leave "Peer's code" (blur) | `ShareCard` | `setpartnerId(normalizeCode(...))`: the box shows the normalised code (3.4) |
| Click **Connect** | `ShareCard` | Normalises the text once (`normalizeCode`, [lib/shareCode.ts](../Client/lib/shareCode.ts)); own code or own token → toast "That's your own code" (no call); not a code or a 10-char token → toast "Invalid code entered."; otherwise `callUser(code)` (`startPeer(true)`) (3.4) |
| Click "Click here to connect to …" | `ShareCard` footer | `acceptUser()` (`startPeer(false)`): ends an own call first and connects to the caller in the prompt, not the box text (B23) |
| Click **Terminate** | `ShareCard` | Sends `cancel {fileId}` (3.2 B) and stops file data; resets the card at once. The old connection closes in the background: its data channel closes once the send queue is empty, and `peer.destroy()` runs after 10 s at most, which fires `close` on both sides |
| Click **Reconnect** (`aria-label` "Reconnect", 3.2 B) | `ShareCard` | Only the original caller sees it, while a transfer is suspended: "Reconnect to <partner>" calls the same token (`callUser()`); the callee sees "Connection lost. Waiting for <partner> to reconnect." instead |
| Click **Select files** | `FileUploadButton` | Opens hidden `<input type="file" multiple>` (3.1 A) |
| Files chosen | `FileUploadButton` | `setfileUpload(e.target.files)`: adds to the queue |
| Click **Select folder** | `FileUploadButton` | Opens hidden `<input type="file" webkitdirectory>` (3.1 B); the files keep their folder path |
| Drop files on the card | `ShareCard` | Adds the files to the queue; folders are walked (`filesFromDrop` in `lib/transfer/folder.ts`, 3.1 B); ignored before connecting and while a batch is sending (3.1 A) |
| Click upload icon | `FileUpload` | `handleWebRTCUpload()`; button disabled unless connected and idle |
| Click **Accept** (`aria-label` "Accept file") | `FileDownload` → `ShareCard` | Opens the sink (save picker first); sends `file-accept`, or `file-reject` if the picker is cancelled |
| Click **Decline** ("Decline file") | `FileDownload` → `ShareCard` | Sends `file-reject`; hides the offer |
| `Enter` in the chat input | `Chat` | Sends the message (ignored while an IME is composing) |
| `Enter` in "Peer's code" | `ShareCard` form `onSubmit` | Same as **Connect** (no page reload); ignored while connected. Connects on the first Enter, with the normalised code (3.4) |
| `⌘K` / `Ctrl+K` | `Chat` | Focuses chat input |
| Theme toggle | `ThemeButton` | Switches light/dark |
| Landing page load (`/`) | `page.tsx` | One `no-cors` `fetch` to `NEXT_PUBLIC_SOCKET_SERVER_URL` to wake the server; no UI, errors ignored |
| Socket not connected 2 s after mount, or disconnected while `socket.active` | `SocketProvider` | Shows the loading toast "Waking up the server…" (bottom-center, id `waking-server`); dismissed on `connect` or unmount |
| `visibilitychange` to visible (3.7) | `useKeepAlive` (`lib/useKeepAlive.ts`) | Re-requests the screen wake lock, only while a transfer is active and no lock is held; the browser drops the lock when the page is hidden |
| `beforeunload` (3.7) | `useKeepAlive` | Asks the browser's standard leave prompt (`preventDefault()`, `returnValue = ""`), only while a transfer is active: sender from sending the offer until done, declined or disconnected; receiver from Accept until done. Idle pages never prompt |

### Toast inventory (all react-hot-toast)

| Message | Type | Trigger |
|---|---|---|
| Waking up the server… | loading, bottom-center | Socket not connected 2 s after mount, or after a disconnect while `socket.active`; dismissed on connect |
| Code copied / Link copied | success | Copy actions, after the write resolves |
| Couldn't copy the code / Couldn't copy the link | error | Copy actions when `navigator.clipboard` is unavailable (non-secure origin) or the write fails |
| That's your own code | error | Connect with your own code or token (3.4) |
| Invalid code entered. | error | Connect with text that is neither a code nor a 10-character token, after normalising (3.4) |
| No one is using this code | error | Caller: server `error` `PEER_NOT_FOUND` for a code nobody uses (3.4); spinner stops |
| This code has expired. Ask for a new one. | error | Caller: server `error` `CODE_EXPIRED` (3.4); spinner stops |
| No one is online with that token | error | Caller: server `error` `PEER_NOT_FOUND` for a token (2.4); spinner stops |
| Something went wrong. Please try again. | error | Server `error` `INVALID_PAYLOAD` (2.4) |
| This token is in use in another tab. Reload the page. | error | Server `error` `TOKEN_TAKEN` (2.4) |
| Too many requests. Please wait a moment and try again. | error | Server `error` `RATE_LIMITED` for a signaling event (2.5) or a failed code lookup (3.4); a caller's spinner stops when it was `signal` |
| Too many connections from your network. Please try again later. | error | Server `error` `RATE_LIMITED` with `event: "connection"` (2.5); the socket is disconnected, so no token is registered until reload |
| <id> didn't answer | error | Caller: no Accept within 30 s (2.4); the call is given up |
| <id> declined | error | Caller: server `declined` with `reason: "declined"`; the call stops at once (3.9). The callee shows no toast |
| <id> is busy | error | Caller: server `declined` with `reason: "busy"`; the call stops at once (3.9). The callee shows no toast for an automatic busy |
| Successful connection with <id> | success | Both sides: peer `connect` (data channel open) |
| <id> disconnected | error | Peer `close` with no drop to keep: an intended end (Terminate, a `cancel` before the close) or no transfer in progress |
| Connection to <id> lost | error | Peer `close` that is a drop mid-transfer (3.2 B): the transfer is kept and the card shows "Connection lost with <id>" |
| Could not resume the transfer | error | Sender: the receiver's `offset` is past the file size (3.2 B); the sender stops |
| The other side runs a different version of Zippy. Please reload the page. | error | `hello` with `v` ≠ 6; connection ended |
| You cancelled the transfer | success | Either side's Cancel button (3.2 A); the file and the rest of the batch stop |
| <id> cancelled the transfer | error | Peer's `cancel` (3.2 A) |
| Sent N files successfully | success | Sender: every file of a batch verified (single files use "File sent") |
| File transfer was incomplete | error | `file-end` arrives with fewer bytes than the offer; sink aborted, partial file removed |
| The file arrived damaged and was deleted | error | Receiver: digest ≠ `sha256` at `file-end`; sink aborted (file removed), `file-verified` with `ok: false` sent |
| Could not verify the file | error | Receiver: the hash worker fails at `file-end`; sink aborted, `file-reject` sent |
| This browser can't save files this large | error | Accept on a file over 500 MB when there is neither a save picker nor a service worker; `file-reject` sent |
| Could not save the file | error | Receiver: a sink write fails or the download stalls; sink aborted, `file-reject` sent |
| <id> declined the file | error | Sender: `file-reject` before the data frames |
| <id> stopped the transfer | error | Sender: `file-reject` during the data frames |
| <id> received a damaged file | error | Sender: `file-verified` with `ok: false` |
| Could not read the file | error | Sender's file read or hash fails mid-send (1.2, 1.4); sending stops, state resets so the user can retry |
| File sent | success | `file-verified` with `ok: true` received: the receiver has closed the file and checked its hash |
| File received successfully | success | `file-end` digest matched; sink closed |

---

## 6. Planned events (v2)

> **Planned, not implemented.** Payloads are in [API.md §7](./API.md#7-planned-protocol-v2); rationale in [Technical_Decisions.md](./Technical_Decisions.md#proposed-decisions-improvement-plan).

### 6.1 Decline ([3.9](./ROADMAP.md#39-decline-and-busy))

> **Done (3.9).** The events are in §1 (`decline`, `declined`), the pairing flow in §1 and the toasts in §5. Queued candidates are dropped when the callee declines. Two people who call each other at the same moment both get "busy".


### 6.2 File transfer ([ROADMAP 1.1–1.4](./ROADMAP.md#-phase-1-fix-the-transfer-engine))

> **Done (1.1–1.4).** The flow, frames and toasts are in [§3](#3-data-channel-messages); the wire format is in [API.md §3](./API.md#3-webrtc-data-channel-protocol).

Progress on both sides comes from bytes counted (sender) and bytes written (receiver), published through a throttled store (≤ ~10 updates/s, [1.1](./ROADMAP.md#11-send-raw-bytes-not-json)); speed and ETA ([3.5](./ROADMAP.md#35-transfer-speed-and-time-remaining)) are smoothed over ~2 s.

### 6.3 Pause, cancel and resume after a dropped connection ([ROADMAP 3.2](./ROADMAP.md#32-pause-resume-cancel-and-resume-after-a-dropped-connection))

Pause, resume, cancel and resume after a dropped connection are done (3.2 A and B). The rules are in [API.md §3](./API.md#3-webrtc-data-channel-protocol).

| Event | Sender | Receiver |
|---|---|---|
| `pause` (either side, 3.2 A, done) | Holds before the next chunk; no bytes are read or sent | Keeps the file open; the card shows "Paused by <partner>" |
| `resume` (either side, 3.2 A, done) | Continues from the current offset | Clears the paused state |
| `cancel` (either side, 3.2 A, done) | Stops the current file and the rest of the batch; the queued files are marked failed | Aborts the writable and removes the partial file; the batch card is cleared |
| Peer `close` mid-transfer, a drop (3.2 B, done) | Keeps the `File`, the queue and the last acked offset; card "Connection lost with <partner>", toast "Connection to <partner> lost" | Keeps the open writable and bytes written; same card and toast |
| Reconnect to the same peer (3.2 B, done) | Original caller only: "Reconnect to <partner>" calls the same token; re-sends `file-offer` with the same `fileId`, waits for `file-accept`, re-hashes 0..offset ("Resuming…"), then sends from `offset` | Callee: "Connection lost. Waiting for <partner> to reconnect."; auto-accepts only if token, `fileId`, `name` and `size` match, and replies `file-accept {fileId, offset: <bytes written>}` |
| Cancel while disconnected (3.2 B, done) | Stops the queue at once, also after a declined or unanswered Reconnect or while it rings (B24); sends `cancel {fileId}` after the next connect to the same peer | Removes the partial file at once; tells the sender with `cancel` on the next connect, and answers a re-offer of that file with `cancel`; the partner drops its suspended file on that `cancel` |
| Call someone else (3.2 B, done) | Drops the suspended transfer when the call starts, also after a declined or timed-out Reconnect (B23). After a server restart a suspended transfer can't resume: calling the new code drops it, and the file must be picked again | Drops it and removes the partial file |

Resume works only while both tabs stay open. The sender's `File` and the receiver's open file live in page memory.

### 6.4 New and changed UI events

| Trigger | Action | Item |
|---|---|---|
| Incoming `file-offer` | Show file name, size, Accept / Decline | 1.3 (done) |
| Accept file | Open save picker (or service worker), send `file-accept` | 1.3 (done) |
| Drop files or folders on the card | Add to the send queue | 3.1 A and B (done) |
| Pause / Resume / Cancel buttons (aria-labels "Pause transfer", "Resume transfer", "Cancel transfer") | Send the control message. The card shows "Paused by you" or "Paused by <partner>" (`role="status"`), and the speed line shows "Paused" in place of speed and ETA | 3.2 A (done) |
| `file-verified` / local hash check | Show "verified ✓" or an error | 1.4 (done) |
| Socket `error` | Toast with a readable message per `code`; stop spinners | 2.4 |
| Click Decline on an incoming request | Send `decline {reason: "declined"}`; hide the prompt; a call of your own keeps its name in the box (B23) | 3.9 (done) |
| Incoming request while connected, calling or already prompting | Send `decline {reason: "busy"}` automatically; the live connection is untouched. A request still waiting when a call connects gets the same `busy` (B23) | 3.9 (done) |
| Socket `declined` | Stop the caller's spinner; toast "<id> declined" or "<id> is busy" | 3.9 (done) |
