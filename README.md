# Zippy

Send files straight from one browser to another, with no account and no upload to a file server.

**Live demo: <https://zippy-iota.vercel.app>** (the signaling server runs on a free plan, so the first connection after a quiet spell can take a while).

![Two Zippy windows side by side. The sender types the receiver's room code and connects, the receiver accepts, then accepts holiday-video.mp4; progress bars fill on both sides and both end with "verified".](docs/assets/demo.gif)

## What it does

- **Pair two browsers** with a short room code (`ZIP-XXXX`), a share link or a QR code. The other side has to accept before anything connects.
- **Send files and folders**, by picker or drag and drop. The receiver accepts or declines before any bytes are sent.
- **Pause, resume or cancel** from either side. If the connection drops, pair again and the transfer continues where it stopped.
- **Check integrity**: both sides compute a SHA-256 of each file, and the receiver is told if they differ.
- **Compare a safety code**: six words derived from the encrypted connection. Compare them by phone or in person, not in the chat: if they match, nobody is sitting in between.
- **Chat** over the same connection.
- **Install it** as an app from the browser.

Limits:

- Both tabs must stay open for the whole transfer. Reloading a page ends it for good.
- Received files are written to disk as they arrive. If a browser supports neither the save dialog nor the streaming download, the file is held in memory, up to 500 MB.
- A received folder keeps its subfolders in Chrome and Edge. Firefox and Safari save its files without the folder structure.
- Automated tests run in Chrome and Firefox. Safari is not covered by them.
- On strict networks a direct connection can fail unless the server has a TURN relay configured.

## How it works

```mermaid
flowchart LR
    A["Sender's browser"]
    B["Receiver's browser"]
    S["Signaling server<br/>(Socket.io)"]
    T["TURN relay<br/>(fallback)"]

    A <-- "connection setup" --> S
    S <-- "connection setup" --> B
    A <== "files and chat, direct (WebRTC)" ==> B
    A <-. "if no direct path" .-> T
    T <-. "if no direct path" .-> B
```

1. Each browser registers with the signaling server and gets a room code.
2. The server passes the WebRTC setup messages (offer, answer, network candidates) between the two, and tells them which STUN and TURN servers to use.
3. Files and chat then travel over an encrypted WebRTC data channel, directly between the browsers, or through a TURN relay when no direct path exists.

The signaling server never sees file contents, file names or chat messages, and there is no database. It does see who connects to whom, their IP addresses and the connection setup messages. A TURN relay forwards only encrypted data. As with any direct connection, the other person's browser can see your IP address, and so can the STUN server, which is Google's public one.

## Performance

Median speed, and the receiver's extra memory over idle (worst run):

| File | Speed, v0.1 | Speed now | Memory, v0.1 | Memory now |
|---|---|---|---|---|
| 10 MB | 6.1 MB/s | 12.5 MB/s | 181 MiB | 175 MiB |
| 100 MB | 6.7 MB/s | 15.1 MB/s | 343 MiB | 232 MiB |
| 500 MB | not measured | 16.1 MB/s | not measured | 316 MiB |
| 1 GB, not saved to disk | | | 1 379 MiB | 98 MiB |
| 4 GB, not saved to disk | | | not measured | 163 MiB |

How this was measured: two headless Chrome browsers on one machine (Apple M2, 8 GB RAM), so real networks will be slower. "v0.1" kept files in memory, so the comparison is not like for like. In the runs up to 500 MB the receiver writes to disk, and memory still grows with file size. The 1 GB and 4 GB runs only hash the received bytes, use less memory for that reason, and were run once each. "Now" means after the transfer engine rewrite. Full tables, commands and caveats: [docs/Benchmarks.md](docs/Benchmarks.md#after-phase-1).

## Run it yourself

```bash
git clone https://github.com/ShivaanjayNarula/Zippy.git
cd Zippy
```

### With Docker Compose

Starts the client, the signaling server and a TURN relay:

```bash
docker compose up
```

Then open <http://localhost:3000/share> in two windows. The defaults are for this machine only. To change ports, the TURN secret or the relay address, copy [`.env.example`](.env.example) to `.env`, edit it, and run `docker compose up --build` (the client has the server's address built in).

### Without Docker

You need Node.js 24 (22.12 or a later 22.x also works).

Terminal 1, the server on port 8000:

```bash
cd Server
npm ci
npm run dev
```

Terminal 2, the client on port 3000:

```bash
cd Client
npm ci
echo "NEXT_PUBLIC_SOCKET_SERVER_URL=http://localhost:8000" > .env
npm run dev
```

Then open <http://localhost:3000/share> in two windows.

The server URL in `.env` must start with `http://` or `https://`, or the build fails. Server settings (all optional) are listed in [Server/README.md](Server/README.md#configuration).

## Tests

```bash
# in Client/
npm run lint
npm run typecheck
npm test               # unit tests
npm run build
npx playwright install firefox   # once
npm run e2e            # end-to-end tests; needs Google Chrome
npm run bench          # transfer benchmark; needs Google Chrome

# in Server/
npm run typecheck && npm run build && npm test
```

## Project layout

| Path | Contents |
|---|---|
| [`Client/`](Client) | Next.js and React web app |
| [`Server/`](Server) | Express and Socket.io signaling server |
| [`shared/`](shared) | Event names and payload types used by both |
| [`docs/`](docs) | [Architecture](docs/Architecture.md), [API](docs/API.md), [events](docs/Events.md), [decisions](docs/Technical_Decisions.md), [state](docs/Database.md), [requirements](docs/PRD.md), [roadmap](docs/ROADMAP.md), [benchmarks](docs/Benchmarks.md) |

## Contributing

Issues and pull requests are welcome. Branch from `main`, keep one change per pull request, run the tests above, and update the matching page in `docs/` when behaviour changes.

## Licence

[MIT](LICENSE) for Zippy's own code. The UI components copied from shadcn/ui, Aceternity UI and others keep their own terms: see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
