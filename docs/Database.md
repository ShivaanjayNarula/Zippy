# Database

**Zippy has no database.** It has no persistent storage on the server or the client, no ORM, and no migrations. This is intentional for a P2P tool: files go directly between browsers, and the server only needs to know who is online right now.

This document covers:
1. The in-memory state that stands in for a database on the server
2. Transient state held in the browser
3. Consequences of this design
4. A proposed schema, if persistence is ever added
5. In-memory state planned by the improvement plan ([ROADMAP.md](./ROADMAP.md)). The plan adds **no database**; [ADR-008](./Technical_Decisions.md#adr-008-in-memory-server-state-no-database) still holds

Last updated: 2026-12-20.

---

## 1. Server in-memory state

Defined in [Server/src/server.ts](../Server/src/server.ts#L54-L58). All four are JavaScript `Map`s in the Node process.

### `uniqueIdMap`: token → socket (the main registry)

| Key | Value | Example |
|---|---|---|
| `uniqueId: string` (10-char nanoid token) | `socketId: string` | `"V1StGXR8_Z"` → `"x8WIv7-mJelg7on_ALbx"` |

- **Written:** on `details`
- **Read:** on `signal` (and the old names), to route offers and answers
- **Deleted:** on `disconnect` (via `userIdMap` lookup), only if the token still maps to the disconnecting socket; and on `details`, when the same socket registers a new token, its old token is deleted first if it still maps to that socket

### `userIdMap`: socket → token (reverse index)

| Key | Value |
|---|---|
| `socketId: string` | `uniqueId: string` |

- **Written:** on `details`
- **Read / deleted:** on `disconnect`, to find which token to remove from `uniqueIdMap`

### `secretMap`: token → secret

| Key | Value |
|---|---|
| `uniqueId: string` | `secret: string`, the per-page random value sent with `details` |

- **Written:** on `details` that sends a `secret`; a `details` without one clears the entry
- **Read:** on `details`, to decide a takeover with a constant-time compare (`sameSecret` in [validate.ts](../Server/src/validate.ts#L9))
- **Deleted:** with the token, on `disconnect` or when the socket registers a new token. Never logged. Stored as is, not hashed: an in-memory map that is never logged gains nothing from hashing

### `socketsPerIp`: client address → live sockets (2.5)

| Key | Value |
|---|---|
| `ip: string`: the first `X-Forwarded-For` entry when `TRUST_PROXY=1`, else the socket address | `count: number` of live sockets |

- **Written:** on `connection`, +1 after the cap check (`MAX_SOCKETS_PER_IP`, 50). A refused socket returns before the increment and its `disconnect` handler is never attached
- **Read:** on `connection`, to refuse the 51st socket with `RATE_LIMITED`
- **Deleted:** on `disconnect`, −1; the entry is removed when it reaches 0. Never logged. The key is best effort: the header can be faked (see [API.md §2](./API.md#rate-limits-25))

### Per-socket signaling bucket (not a map, 2.5)

Each connection's closure holds a token bucket (`createTokenBucket` in [rateLimit.ts](../Server/src/rateLimit.ts)) and a drop counter, shared by `details`, `signal`, `send-signal` and `accept-signal`. It has no key and sits in no map, so `disconnect` frees it with the closure.

### Lifecycle of a registry entry

```
page load ──► socket "connect" ──► emit "details" ──► INSERT both maps
                                                         │
                         peers look up the token ◄───────┤ (signal)
                                                         │
tab closed, /share left, or network drop ──► "disconnect" ──► DELETE both maps
```

Leaving `/share` (client-side navigation) disconnects the socket on purpose, so the token is freed at once. Coming back to `/share` registers a new token. On a Socket.io reconnect the client fires `connect` again and re-sends `details` with the **same token** and a **new socket id**, so the entry is updated in place. The `disconnect` for the old socket deletes the token from `uniqueIdMap` only if the token still points to the old socket id. If the reconnect registration has already run, the token points to the new socket and is left alone, so it stays reachable (fixed in [B11](./ROADMAP.md#bugs-found-in-code-review)).

### Integrity rules

| Rule | Enforced today? | Planned |
|---|---|---|
| Token is unique | Yes (2.4): a second registration is refused with `TOKEN_TAKEN` unless the owner's `secret` matches (the same page reconnecting) | Done in 2.4 |
| Token belongs to the socket that registered it | Yes (2.4): the server uses `socket.id`; the payload's `socketId` is ignored | Done in 2.4 |
| Both maps stay consistent | Yes ([2.2](./ROADMAP.md#22-fix-the-userroommap-leak)): `disconnect` deletes the token only if it still points to the disconnecting socket (B11), and `details` from a socket that already had another token deletes that old token first. A forged `socketId` can no longer leave a `userIdMap` entry (2.4) | Done in 2.4 |
| Size bound / TTL | No. Bounded only by live connections | Room codes get a TTL ([3.4](./ROADMAP.md#34-short-room-codes)); connections per IP are rate-limited ([2.5](./ROADMAP.md#25-rate-limiting)) |

---

## 2. Browser state

All browser state is in React component memory and disappears on refresh.

| Data | Owner | Lifetime |
|---|---|---|
| Own token (`userId`) | `SocketProvider` context, `useMemo(() => nanoid(10))` | Until the page reloads or `/share` is left. Reloading or coming back gives a new token |
| Partner token, connection flags | `ShareCard` `useState` | Page |
| Active peer | `SocketProvider.peerState` and `ShareCard.peerRef`, both a `PeerConnection` from `lib/transfer/peer.ts` | Until `close`, or until a newer peer replaces it |
| Selected file (`FileList`) | `ShareCard.fileUpload` | Until a new file is picked or the peer closes |
| Outgoing hash state | `ShareCard.sendChunks`: a `Hasher` (worker plus one pending batch of at most 1 MiB) | Until the `file-end` digest is taken, or the send ends (the worker is terminated in `finally`) |
| Received file in progress | `ShareCard.incomingRef`: `fileId`, `size`, `received`, `written`, `lastAck`, `aborted`, the open `Sink` from `lib/transfer/sink.ts` ([1.3](./ROADMAP.md#13-stream-received-files-to-disk)) and the `Hasher` from `lib/transfer/hasher.ts` (a worker plus one pending batch of at most 1 MiB; [1.4](./ROADMAP.md#14-sha-256-integrity-check)) | Until `file-end` closes the sink, or the sink is aborted (disconnect, size mismatch, write failure, decline). The data goes to disk as it arrives; nothing is kept in React state |
| Memory sink (files up to 500 MB, only when there is no save picker and no service worker) | `sink.ts`: an array of `Uint8Array` parts | Until `close()`; then one `Blob` behind an object URL, revoked 10 s later |
| Chat history | `Chat.messages` | Until the peer changes (cleared for each new peer, B8) |
| Theme | `next-themes` (`localStorage` key `theme`) | Persistent. The only persisted value |

---

## 3. Consequences

**Benefits**
- Nothing to provision, back up, or secure, and no user data at rest.
- Server restarts are close to harmless. Clients reconnect and re-register.
- Privacy: file contents and chat are never stored, or even seen, by the server.

**Limits**
- **No horizontal scaling.** Two server instances have two separate registries, so a caller on instance A can't reach a callee on instance B. Fix: a shared registry (Redis) plus the Socket.io Redis adapter.
- **A restart drops pending handshakes.** Any offer in flight is lost.
- **No history or analytics.** Transfer counts, sizes, and success rates are not recorded anywhere (see [PRD.md](./PRD.md#7-success-metrics)).
- **Tokens are not stable.** A user can't keep a token across reloads or devices.

---

## 4. Proposed schema (if persistence is added)

> **Proposal only. Nothing here exists in the code.** Add this only when a roadmap item needs it (multi-instance scaling, stable identities, or metrics). See [ROADMAP.md](./ROADMAP.md).

### 4a. Presence registry in Redis (for horizontal scaling)

```
HSET  zippy:token:{uniqueId}  socketId {socketId}  node {instanceId}  ts {epochMs}
EXPIRE zippy:token:{uniqueId} 120          # refreshed by heartbeat
HSET  zippy:socket:{socketId} uniqueId {uniqueId}
```

Use it together with `@socket.io/redis-adapter` so `io.to(socketId).emit(...)` works across instances.

### 4b. Anonymous transfer metrics (PostgreSQL)

Store no file names, contents, or IP addresses. Only aggregate-friendly facts:

```sql
CREATE TABLE transfer_event (
  id            BIGSERIAL PRIMARY KEY,
  occurred_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  event         TEXT        NOT NULL CHECK (event IN
                  ('signal_sent','signal_accepted','peer_connected',
                   'transfer_started','transfer_completed','transfer_failed')),
  session_hash  TEXT        NOT NULL,      -- hash of (callerToken, calleeToken, day); not reversible to a token
  size_bucket   TEXT,                      -- '<1MB','1-10MB','10-100MB','>100MB'
  duration_ms   INTEGER,
  ice_type      TEXT                       -- 'host','srflx','relay' (did TURN get used?)
);

CREATE INDEX ON transfer_event (occurred_at);
CREATE INDEX ON transfer_event (event, occurred_at);
```

### 4c. Stable identities (only if accounts are introduced)

```sql
CREATE TABLE device (
  id          UUID PRIMARY KEY,
  token       CHAR(10) UNIQUE NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen   TIMESTAMPTZ
);
```

The browser would keep `device.id` in `localStorage` and receive its token from the server instead of generating one, which also prevents token impersonation.

---

## 5. Planned in-memory state (improvement plan)

> **Planned, not implemented.** Everything below stays in process or browser memory. Nothing is persisted.

### 5a. Server

| Structure | Key → value | Written | Deleted | Item |
|---|---|---|---|---|
| `codeToSocket` | `ZIP-XXXX` → `{ socketId, expiresAt }` | `register` | `disconnect`, or TTL sweep (e.g. every 60 s) | [3.4](./ROADMAP.md#34-short-room-codes) |
| `socketToCode` | `socket.id` → code | `register` | `disconnect` | 3.4 |

The 2.4 maps (`uniqueIdMap`, `userIdMap`, `secretMap`) and the 2.5 state (`socketsPerIp`, the per-socket bucket) are current (§1). The secret is stored as is, not hashed, and compared in constant time (2.4 decision Q7).

Rule for every map: whatever `connection`/`register` adds, `disconnect` removes, and a test in [4.1](./ROADMAP.md#41-unit-and-integration-tests-vitest) checks that all maps are empty after every client disconnects.

Each structure is still per process, so the single-instance limit in §3 still applies. If Zippy ever runs more than one instance, these maps move to Redis as in §4a.

### 5b. Browser

| Data | Owner | Lifetime | Item |
|---|---|---|---|
| Send queue: `{ fileId, File, relativePath, status }[]` | Sender | Page | [3.1](./ROADMAP.md#31-multiple-files-and-folders-with-a-queue) |
| Per-file send state: `offset`, `ackedBytes` | Sender | Until `file-verified` or `cancel` | [1.2](./ROADMAP.md#12-backpressure), [3.2](./ROADMAP.md#32-pause-resume-cancel-and-resume-after-a-dropped-connection) |
| Per-file receive state: open sink (FSA writable or service-worker stream), `written` | Receiver | Until `file-end` + verify, or `cancel` | [1.3](./ROADMAP.md#13-stream-received-files-to-disk) (done), 3.2 |
| Queued ICE candidates from a not-yet-accepted caller | Callee | Until Accept or timeout | [1.5](./ROADMAP.md#15-ice-servers-stun-turn-from-env-trickle-ice) |
| Progress store: bytes done (1.1), plus speed samples over ~2 s (3.5); notifies React at most ~10×/s | Both, `lib/transfer/progress.ts` | Per file | [1.1](./ROADMAP.md#11-send-raw-bytes-not-json), [3.5](./ROADMAP.md#35-transfer-speed-and-time-remaining) |
| PWA cache (app shell) | Service worker | Persistent, until the next deploy | [3.6](./ROADMAP.md#36-pwa-optional) |

Resume after a dropped connection ([3.2](./ROADMAP.md#32-pause-resume-cancel-and-resume-after-a-dropped-connection)) relies on the sender's `File` and the receiver's open sink staying in page memory. Neither survives a reload, and IndexedDB would not help: a `File` from an `<input>` can't be reopened later without the user picking it again. So resume across reloads is out of scope.
