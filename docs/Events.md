# Events

Zippy has four event layers. This document lists every event in each, with the code that emits and handles it.

| Layer | Transport | Between |
|---|---|---|
| [1. Socket.io](#1-socketio-events) | WebSocket | Browser ↔ signaling server |
| [2. simple-peer](#2-simple-peer-events) | In-process EventEmitter | `simple-peer` → app code |
| [3. Data channel messages](#3-data-channel-messages) | WebRTC data channel | Browser ↔ browser |
| [4. Web Worker messages](#4-web-worker-messages) | `postMessage` | `ShareCard` ↔ `receiveWorker.ts` |
| [5. DOM / UI events](#5-dom--ui-events) | Browser | User → app |
| [6. Planned events (v2)](#6-planned-events-v2) | all of the above | Target design from [ROADMAP.md](./ROADMAP.md) |

Sections 1–5 describe the code **as it is today (v0.1)**. Section 6 is the plan; move parts of it into sections 1–5 as PRs implement them.

Payload types are in [API.md](./API.md).

---

## 1. Socket.io events

### Catalogue

| Event | Direction | Emitted in | Handled in | Used by client? |
|---|---|---|---|---|
| `connect` | built-in, client | socket.io-client | [ShareCard.tsx:94](../Client/app/ShareCard.tsx#L94) | ✅ |
| `details` | C → S | [ShareCard.tsx:78](../Client/app/ShareCard.tsx#L78) | [index.js:52](../Server/index.js#L52) | ✅ |
| `send-signal` | C → S | [ShareCard.tsx:182](../Client/app/ShareCard.tsx#L182) | [index.js:60](../Server/index.js#L60) | ✅ |
| `signaling` | S → C | [index.js:63](../Server/index.js#L63) | [ShareCard.tsx:95](../Client/app/ShareCard.tsx#L95) | ✅ |
| `accept-signal` | C → S | [ShareCard.tsx:188](../Client/app/ShareCard.tsx#L188) | [index.js:70](../Server/index.js#L70) | ✅ |
| `callAccepted` | S → C | [index.js:73](../Server/index.js#L73) | [ShareCard.tsx:96](../Client/app/ShareCard.tsx#L96) | ✅ |
| `disconnect` | built-in, server | socket.io | [index.js:79](../Server/index.js#L79) | ✅ |
| `joinRoom` | C → S | none | [index.js:41](../Server/index.js#L41) | ❌ dead code |
| `ack` | S → C | [index.js:44](../Server/index.js#L44) | none | ❌ dead code |
| `message` | C → S | none | [index.js:47](../Server/index.js#L47) | ❌ dead code |
| `roomMsg` | S → C (room) | [index.js:49](../Server/index.js#L49) | none | ❌ dead code |

### Server-side effects

| Event received | Reads | Writes | Emits |
|---|---|---|---|
| `details` | none | `userIdMap[socketId] = uniqueId`, `uniqueIdMap[uniqueId] = socketId` | none |
| `send-signal` | `uniqueIdMap[to]` | none | `signaling` → target socket |
| `accept-signal` | `uniqueIdMap[to]` | none | `callAccepted` → target socket |
| `disconnect` | `userIdMap[socket.id]` | deletes both entries | none |
| `joinRoom` | none | `userRoomMap[socket.id] = n`; `socket.join(n)` | `ack` → sender |
| `message` | `userRoomMap[socket.id]` | none | `roomMsg` → room |

### Client listener lifecycle

| Listener | Registered | Removed |
|---|---|---|
| `connect` | `ShareCard` mount as `register`, which also runs once on mount if the socket is already connected | `socket.off("connect", register)` in the mount effect cleanup |
| `signaling` | `ShareCard` mount | same |
| `callAccepted` | `ShareCard` mount, once. Routed to the current peer in `peerRef`, and ignored if that peer is destroyed | `socket.off("callAccepted", ...)` in the same cleanup. Connect clicks no longer add listeners ([ROADMAP B2](./ROADMAP.md#bugs-found-in-code-review)) |

---

## 2. simple-peer events

Both peers are created by `createPeer()` in `lib/transfer/peer.ts` with `trickle: false`, so `signal` fires once per side. `startPeer` is the only place these events are wired, for both sides.

| Event | Caller (`callUser()`, `startPeer(true)`) | Callee (`acceptUser()`, `startPeer(false)`) |
|---|---|---|
| `signal` | Emit `send-signal` with the offer | Emit `accept-signal` with the answer; hide the accept button; status shows "Connecting to …" |
| `data` | `createPeer` decodes each binary frame once (`decodeFrame`) and fans it out to subscribers: `ShareCard` handles `hello` and file frames, `Chat` takes `chat` | Same |
| `close` | Reset partner, connection, upload state; toast "<id> disconnected"; `setpeerState(undefined)` | Same. A `close` from a replaced peer is ignored |
| `error` | `console.log(err)` | Same |
| `connect` | `onPeerConnected`: stop spinner, status "Connected to …", publish peer via `setpeerState`, toast success | Same |

Success is reported only on `connect`, when the data channel is open, on both sides (fixed in B4, [#33](https://github.com/ShivaanjayNarula/Zippy/issues/33)). Connection errors are still only logged; surfacing them is [ROADMAP 2.4](./ROADMAP.md#24-validate-inputs-and-report-errors).

`Chat` subscribes to `peerState` with `PeerConnection.subscribe` in an effect and returns the unsubscribe as cleanup. It clears its message list when the peer changes (B8).

---

## 3. Data channel messages

All messages are binary frames: byte 0 is the type (`0x01` control with UTF-8 JSON, `0x02` data with raw file bytes). The wire format and field list are in [API.md §3](./API.md#3-webrtc-data-channel-protocol). A file transfer looks like this:

```mermaid
sequenceDiagram
    participant S as Sender (ShareCard)
    participant R as Receiver (ShareCard)
    participant W as Receiver Worker (receiveWorker.ts)

    S->>R: 0x01 {type:"file-offer", fileId, name, size, mime}
    R->>W: "reset"
    Note over R: download bar shown, expected size recorded
    loop until size bytes are sent (16 383 bytes per frame)
        S->>R: 0x02 file bytes
        R->>W: bytes (transferred, not copied)
        Note over R: received += bytes.length → downloadProgress (throttled)
    end
    S->>R: 0x01 {type:"file-end", fileId}
    alt received === size
        R->>W: "download"
        W-->>R: {blob}
        Note over R: progress 100%, toast "File received successfully"<br/>Download button → saveAs(blob, name)
    else received !== size
        R->>W: "reset"
        Note over R: toast "File transfer was incomplete", no download
    end
```

| Frame | Receiver handling (`ShareCard.handleFrame` / `receiveData`) | UI effect |
|---|---|---|
| `0x02` data | Ignored unless a file is open and the bytes fit within `size`; counted and forwarded to the worker | Download bar advances (throttled store) |
| `hello` | `v` ≠ 2 → toast, connection destroyed | Mismatch toast |
| `file-offer` | Resets worker and progress; records `fileId`, `size` | Download bar appears with the file name |
| `file-end` | Ignored unless `fileId` matches the open offer | Blob download, or incomplete toast |
| `chat` | Handled by `Chat` | Appends bubble on the left |

Sender-side UI events during upload: `fileSending` true when the offer is sent; `uploadProgress` is updated per data frame (bytes handed to the channel) and set to 100 at `file-end`; the "Sended file successfully" toast follows.

---

## 4. Web Worker messages

Worker: [Client/app/receiveWorker.ts](../Client/app/receiveWorker.ts), created on `ShareCard` mount and terminated on unmount.

### Main → Worker

| Message | When | Worker effect |
|---|---|---|
| `Uint8Array` (file bytes) | on each data frame | Pushes the buffer into `chunks` (transferred, not copied) |
| `"reset"` | on `file-offer`, on an incomplete `file-end`, on `close` | Clears `chunks` |
| `"download"` | on a complete `file-end` | Builds `Blob(chunks, "application/octet-stream")`, posts it, clears `chunks` |

### Worker → Main

| Message | Main-thread effect |
|---|---|
| `{ blob: Blob }` | `setdownloadFile(blob)`, `fileReceiving = false` |

Progress is not sent by the worker: `ShareCard` counts bytes and publishes through the `downloadProgress` store ([Architecture §6](./Architecture.md#6-file-transfer-pipeline)).

---

## 5. DOM / UI events

| Trigger | Component | Action |
|---|---|---|
| Click copy icon | `ShareCard` | Copy own token; toast "Token copied", or "Couldn't copy the token" on failure |
| Click share icon | `ShareLink` | Open dialog with link and QR code |
| Click link icon in dialog | `ShareLink` | Copy share URL; toast "Link copied", or "Couldn't copy the link" on failure |
| Type in "Peer's Token" | `ShareCard` | `setpartnerId` |
| Click **Connect** | `ShareCard` | Own token → toast "That's your own token" (no call); otherwise validate length is 10, then `callUser()` (`startPeer(true)`) |
| Click "Click here to connect to …" | `ShareCard` footer | `acceptUser()` (`startPeer(false)`) |
| Click **Terminate** | `ShareCard` | `peerRef.current.destroy()` → `close` on both sides |
| Click **Select File** | `FileUploadButton` | Opens hidden `<input type="file">` |
| File chosen | `FileUploadButton` | `setfileUpload(e.target.files)` |
| Click upload icon | `FileUpload` | `handleWebRTCUpload()`; button disabled unless connected and idle |
| Click download icon | `FileDownload` | `saveAs(blob, fileName)` |
| `Enter` in the chat input | `Chat` | Sends the message (ignored while an IME is composing) |
| `Enter` in "Peer's Token" | `ShareCard` form `onSubmit` | Same as **Connect** (no page reload); ignored while connected |
| `⌘K` / `Ctrl+K` | `Chat` | Focuses chat input |
| Theme toggle | `ThemeButton` | Switches light/dark |
| App load | `AppToaster` (layout) | Shows the "backend hosted on Render free plan" notice once (fixed toast id) |

### Toast inventory (all react-hot-toast)

| Message | Type | Trigger |
|---|---|---|
| 📌 The backend is hosted on Render's free plan… | default, 8 s | Every page load |
| Token copied / Link copied | success | Copy actions, after the write resolves |
| Couldn't copy the token / Couldn't copy the link | error | Copy actions when `navigator.clipboard` is unavailable (non-secure origin) or the write fails |
| That's your own token | error | Connect with your own token |
| Invalid token entered. | error | Connect with a token whose length isn't 10 |
| Successful connection with <id> | success | Both sides: peer `connect` (data channel open) |
| <id> disconnected | error | Peer `close` |
| The other side runs a different version of Zippy. Please reload the page. | error | `hello` with `v` ≠ 2; connection ended |
| File transfer was incomplete | error | `file-end` arrives with fewer bytes than the offer; no download |
| Could not read the file | error | Sender's file read fails mid-send (1.2); sending stops, state resets so the user can retry |
| Sended file successfully | success | `file-end` sent (all data frames handed to the channel) |
| File received successfully | success | Complete `file-end` received |

---

## 6. Planned events (v2)

> **Planned, not implemented.** Payloads are in [API.md §7](./API.md#7-planned-protocol-v2); rationale in [Technical_Decisions.md](./Technical_Decisions.md#proposed-decisions-improvement-plan).

### 6.1 Pairing with trickle ICE ([ROADMAP 1.5](./ROADMAP.md#15-ice-servers-stun-turn-from-env-trickle-ice), [2.4](./ROADMAP.md#24-validate-inputs-and-report-errors))

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser B (caller)
    participant S as Signaling server
    participant A as Browser A (callee)

    B->>S: ice-servers (ack → {iceServers, ttl})
    B->>S: signal {to: A, data: offer}
    S->>A: signal {from: B, data: offer}
    Note over A: show "Accept connection from B"
    loop trickle
        B->>S: signal {to: A, data: candidate}
        S->>A: signal {from: B, data: candidate}
        Note over A: queued until Accept
    end
    A->>S: ice-servers (ack → {iceServers, ttl})
    A->>A: click Accept → new Peer, signal(offer), then queued candidates
    A->>S: signal {to: B, data: answer}
    S->>B: signal {from: A, data: answer}
    A-->>B: candidates both ways (trickle)
    B-->>A: data channel open → peer "connect" on both sides
    A->>B: hello {v:2}
    B->>A: hello {v:2}
```

If `to` isn't registered, the server replies `error {code: "PEER_NOT_FOUND"}` right away and the caller's spinner stops. If the callee never accepts, the caller gives up after ~30 s. If A clicks Decline, or is already connected or showing a prompt, A sends `decline {to: B, reason: "declined" | "busy"}` and B receives `declined {from: A, reason}` ([3.9](./ROADMAP.md#39-decline-and-busy)); queued candidates are dropped.

### 6.2 File transfer ([ROADMAP 1.1–1.4](./ROADMAP.md#-phase-1-fix-the-transfer-engine))

> **1.1 and 1.2 are done** (binary frames, `file-offer`, `file-end {fileId}`, byte-counted progress through the store, and the sender's `drain` wait; see [§3](#3-data-channel-messages)). The diagram below is the target after 1.4; the frames 1.3–1.4 add are still planned.

```mermaid
sequenceDiagram
    participant S as Sender
    participant R as Receiver
    participant D as Receiver disk (FSA / StreamSaver)

    S->>R: file-offer {fileId, name, size, mime}
    Note over R: user clicks Accept → showSaveFilePicker()
    R->>S: file-accept {fileId, offset: 0}
    loop until offset = size
        S->>R: 0x02 data frame (≤ 16 KiB)
        Note over S: write() returned false → wait for drain
        R->>D: write(bytes) + update hash
        R-->>S: ack {fileId, bytes} (every ~1 MiB)
    end
    S->>R: file-end {fileId, sha256}
    R->>D: close()
    Note over R: compare hashes → "verified ✓" or error
    R->>S: file-verified {fileId, ok}
```

The diagram is the end state after 1.4. Which item adds what: 1.1 brings `file-offer`, data frames and `file-end {fileId}` (the sender streams right after the offer, no accept step); 1.2 added the `drain` wait (done); 1.3 adds `file-accept`, `ack` and the disk sink; 1.4 adds `sha256` to `file-end`, hashing and `file-verified`.

Progress on both sides comes from bytes counted (sender) and bytes written (receiver), published through a throttled store (≤ ~10 updates/s, [1.1](./ROADMAP.md#11-send-raw-bytes-not-json)); speed and ETA ([3.5](./ROADMAP.md#35-transfer-speed-and-time-remaining)) are smoothed over ~2 s.

### 6.3 Pause, cancel and resume after a dropped connection ([ROADMAP 3.2](./ROADMAP.md#32-pause-resume-cancel-and-resume-after-a-dropped-connection))

| Event | Sender | Receiver |
|---|---|---|
| `pause` (either side) | Stops reading the file | Keeps the file open |
| `resume` (either side) | Continues from the current offset | — |
| `cancel` (either side) | Stops; moves to the next queued file | Aborts the writable (no partial file left where possible) |
| Peer `close` mid-transfer | Keeps the `File` and last acked offset | Keeps the open writable and bytes written |
| Re-paired with the same peer | Re-sends `file-offer` with the same `fileId` | Replies `file-accept {fileId, offset: <bytes written>}` |

Resume only works while both tabs stay open.

### 6.4 New and changed UI events

| Trigger | Action | Item |
|---|---|---|
| Incoming `file-offer` | Show file name, size, Accept / Decline | 1.3 |
| Accept file | Open save picker (or StreamSaver), send `file-accept` | 1.3 |
| Drop files or a folder on the card | Add to the send queue | 3.1 |
| Pause / Resume / Cancel buttons | Send the control message | 3.2 |
| `file-verified` / local hash check | Show "verified ✓" or an error | 1.4 |
| Socket `error` | Toast with a readable message per `code`; stop spinners | 2.4 |
| Click Decline on an incoming request | Send `decline {reason: "declined"}`; hide the prompt | 3.9 |
| Incoming request while connected or already prompting | Send `decline {reason: "busy"}` automatically; the live connection is untouched | 3.9 |
| Socket `declined` | Stop the caller's spinner; toast "<id> declined" or "<id> is busy" | 3.9 |
