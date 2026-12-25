# Zippy — Browser-to-Browser File Sharing

[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Next.js](https://img.shields.io/badge/Next.js-App_Router-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![WebRTC](https://img.shields.io/badge/WebRTC-Peer_to_Peer-333333?style=for-the-badge&logo=webrtc&logoColor=white)](https://webrtc.org/)
[![Socket.io](https://img.shields.io/badge/Socket.io-Signaling_Only-010101?style=for-the-badge&logo=socketdotio&logoColor=white)](https://socket.io/)
[![CI](https://img.shields.io/github/actions/workflow/status/ShivaanjayNarula/Zippy/ci.yml?branch=main&style=for-the-badge&label=CI)](https://github.com/ShivaanjayNarula/Zippy/actions/workflows/ci.yml)
[![Licence: MIT](https://img.shields.io/badge/Licence-MIT-success?style=for-the-badge)](LICENSE)

Send files and folders straight from one browser to another, with **no account, no file server and no database**. Two people pair with a short room code, a link or a QR code, and the files travel over an encrypted WebRTC connection.

**Live demo:** [zippy-iota.vercel.app](https://zippy-iota.vercel.app) (the signaling server runs on a free plan, so the first connection after a quiet spell can take a while)

![Two Zippy windows side by side. The sender types the receiver's room code and connects, the receiver accepts, then accepts holiday-video.mp4; progress bars fill on both sides and both end with "verified".](docs/assets/demo.gif)

---

## Table of Contents
- [Overview](#overview)
  - [Target Audience](#target-audience)
- [Features](#features)
- [How It Works](#how-it-works)
  - [Connection Architecture](#connection-architecture)
  - [Transfer Pipeline](#transfer-pipeline)
  - [Privacy](#privacy)
- [File Structure](#file-structure)
- [Getting Started](#getting-started)
  - [Prerequisites](#prerequisites)
  - [Installation](#installation)
  - [Environment Configuration](#environment-configuration)
- [Usage](#usage)
  - [Sending a File](#sending-a-file)
  - [Running with Docker Compose](#running-with-docker-compose)
  - [Running the Tests](#running-the-tests)
- [Performance Metrics](#performance-metrics)
- [Known Limits](#known-limits)
- [Future Scope and Improvements](#future-scope-and-improvements)
- [Contributing](#contributing)
- [Licence](#licence)
- [Author & Connect](#author--connect)

---

## Overview

Moving a file between two devices is still awkward. Cloud drives and messaging apps upload it to someone else's server first, email caps the size, and AirDrop-style tools are tied to one platform.

**Zippy** needs only a browser on each side. A small signaling server introduces the two browsers, then steps aside. The files go directly between them, or through a relay that sees only encrypted data when no direct path exists.

### Target Audience
- **People with mixed devices**: Move files between phones and laptops, whatever system they run.
- **Students and teammates**: Hand over a file or folder quickly, without an account on either side.
- **Privacy-minded users**: Share a file without leaving a copy on a server.
- **Developers**: Study a working WebRTC app with streaming to disk, flow control, resume and browser tests.

---

## Features

- **Three Ways to Pair**: Short room code (`ZIP-XXXX`), share link or QR code. The other side must accept before anything connects.
- **Files and Folders**: Pick them or drag and drop. The receiver accepts or declines before any bytes are sent.
- **Pause, Resume and Cancel**: From either side, while a transfer is running.
- **Survives Dropped Connections**: Pair again and the transfer continues where it stopped.
- **Integrity Check**: Both sides compute a SHA-256 of each file, and the receiver is told if they differ.
- **Safety Code**: Six words derived from the encrypted connection. Compare them by phone or in person, not in the chat: if they match, nobody is sitting in between.
- **Live Progress**: Speed and time remaining on both sides. The screen stays awake during a transfer where the browser supports it.
- **Chat**: Text messages over the same connection.
- **Installable**: Add it as an app from the browser.

---

## How It Works

### Connection Architecture

```
┌───────────────────────────────────────────────────────────┐
│               Signaling Server (Socket.io)                │
│  Issues room codes and passes on connection setup only    │
└─────────┬───────────────────────────────────────┬─────────┘
          │ setup messages                        │ setup messages
          ▼                                       ▼
┌───────────────────┐                   ┌───────────────────┐
│                   │  files and chat   │                   │
│ Sender's Browser  │◄═════════════════►│ Receiver's Browser│
│                   │  direct, WebRTC   │                   │
└─────────┬─────────┘                   └─────────┬─────────┘
          │                                       │
          │      only if no direct path           │
          ▼                                       ▼
┌───────────────────────────────────────────────────────────┐
│                  TURN Relay (Fallback)                    │
│             Forwards encrypted data only                  │
└───────────────────────────────────────────────────────────┘
```

1. **Register**: Each browser connects to the signaling server and gets a room code.
2. **Introduce**: The server passes the WebRTC setup messages (offer, answer, network candidates) between the two, and tells them which STUN and TURN servers to use.
3. **Connect**: Files and chat then travel over an encrypted WebRTC data channel between the browsers.

### Transfer Pipeline

1. **Offer**: The sender announces the file's name and size. Nothing else is sent until the receiver accepts.
2. **Stream**: The file is read and sent in small pieces. The sender waits for the receiver to confirm, so memory stays bounded.
3. **Save**: The receiver writes pieces to disk as they arrive, through the save dialog or a streaming download.
4. **Verify**: Both sides hash the file while it moves. The receiver compares the two results before calling it verified.

### Privacy

- The signaling server never sees file contents, file names or chat messages. It does see who connects to whom, their IP addresses and the connection setup messages.
- A TURN relay forwards only encrypted data.
- As with any direct connection, the other person's browser can see your IP address. So can the STUN server, which is Google's public one.

---

## File Structure

```
Zippy/
├── Client/                 # Next.js and React web app
│   ├── app/                # Pages, share card, chat, progress and dialogs
│   ├── components/ui/      # Copied UI components and visual effects
│   ├── lib/transfer/       # Transfer engine: peer, protocol, sender, save, hashing
│   ├── e2e/                # Browser tests (Playwright)
│   ├── tests/              # Unit tests and shared test helpers
│   └── bench/              # Transfer benchmark and its results
├── Server/                 # Express and Socket.io signaling server
│   ├── src/                # Room codes, relaying, validation, limits, logging
│   └── test/               # Integration tests
├── shared/
│   └── protocol.ts         # Event names and payload types used by both sides
├── docs/                   # Architecture, API, events, decisions, benchmarks
├── .github/workflows/      # Checks that run on every pull request
├── docker-compose.yml      # Client, server and TURN relay in one command
└── README.md
```

More detail: [client](Client/README.md), [server](Server/README.md), [architecture](docs/Architecture.md), [API](docs/API.md), [events](docs/Events.md), [state](docs/Database.md), [decisions](docs/Technical_Decisions.md), [requirements](docs/PRD.md) and [roadmap](docs/ROADMAP.md).

---

## Getting Started

### Prerequisites

- **Node.js**: 24 recommended (22.12 or a later 22 release also works)
- **npm**
- **Docker**: (Optional, to run everything with one command)
- **Google Chrome**: (Optional, for the browser tests and the benchmark)

### Installation

```bash
git clone https://github.com/ShivaanjayNarula/Zippy.git
cd Zippy
```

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

### Environment Configuration

The client needs one setting, in `Client/.env` (the steps above create it):

```env
NEXT_PUBLIC_SOCKET_SERVER_URL=http://localhost:8000
```

The URL must start with `http://` or `https://`, or the build fails. The server needs no settings to run locally. Its optional ones are listed in [Server/README.md](Server/README.md#environment-configuration).

---

## Usage

### Sending a File
1. Open the [live demo](https://zippy-iota.vercel.app/share) or your local copy on both devices.
2. On one device, enter the other's room code and connect, or open its link or QR code.
3. Accept the connection on the other device.
4. Choose or drop your files, send them, and accept them on the receiving side.

Keep both tabs open until the transfer is verified.

### Running with Docker Compose
Start the client, the signaling server and a TURN relay together:

```bash
docker compose up
```

Then open <http://localhost:3000/share> in two windows. The defaults are for this machine only. To change ports, the TURN secret or the relay address, copy [`.env.example`](.env.example) to `.env`, edit it, and run `docker compose up --build` (the client has the server's address built in).

### Running the Tests

```bash
# in Client/
npm run lint
npm run typecheck
npm test                         # unit tests
npm run build
npx playwright install firefox   # once
npm run e2e                      # browser tests in Chrome and Firefox
npm run bench                    # transfer benchmark

# in Server/
npm run typecheck && npm run build && npm test
```

---

## Performance Metrics

Median speed, and the receiver's extra memory over idle (worst run):

| File | Speed | Receiver's extra memory |
|---|---|---|
| 10 MB | 12.5 MB/s | 175 MiB |
| 100 MB | 15.1 MB/s | 232 MiB |
| 500 MB | 16.1 MB/s | 316 MiB |
| 1 GB, not saved to disk | not comparable | 98 MiB |
| 4 GB, not saved to disk | not comparable | 163 MiB |

- **Faster by Streaming**: About twice the speed of the original design, which held the whole file in memory (6.1 MB/s at 10 MB and 6.7 MB/s at 100 MB).
- **Less Memory for Large Files**: The original design needed 1,379 MiB extra to receive 1 GB. The figure is now 98 MiB when the file is not saved to disk.
- **Quick to Connect**: About 2 seconds from starting to pair until the connection is up.

**How this was measured:** two headless Chrome browsers on one machine (Apple M2, 8 GB RAM), so real networks will be slower. Up to 500 MB, the receiver writes to disk and each size ran three times. The 1 GB and 4 GB runs only hash the received bytes, which uses less memory and limits their speed, and they ran once each. The original design kept files in memory, so the comparison is not like for like. Full tables, commands and caveats: [docs/Benchmarks.md](docs/Benchmarks.md#after-phase-1).

---

## Known Limits

- **Keep Both Tabs Open**: Reloading a page ends the transfer for good.
- **Memory Fallback**: If a browser supports neither the save dialog nor the streaming download, the file is held in memory, up to 500 MB.
- **Folders**: Chrome and Edge keep a received folder's subfolders. Firefox and Safari save its files without the folder structure.
- **Safari**: The automated tests run in Chrome and Firefox only.
- **Strict Networks**: A direct connection can fail unless the server has a TURN relay configured.

---

## Future Scope and Improvements

Ideas that follow from the limits above, not promises:

- **Safari Test Coverage**: Run the browser tests in Safari's engine too.
- **Resume After a Reload**: Continue a transfer even when a page was reloaded.
- **Folder Structure Everywhere**: Keep subfolders in Firefox and Safari as well.

---

## Contributing

Issues and pull requests are welcome. Branch from `main`, keep one change per pull request, run the tests above, and update the matching page in `docs/` when behaviour changes.

---

## Licence

[MIT](LICENSE) for Zippy's own code. The UI components copied from shadcn/ui, Aceternity UI and others keep their own terms: see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

---

## Author & Connect

Built by **Shivaanjay Narula**.

- **Live Demo**: [zippy-iota.vercel.app](https://zippy-iota.vercel.app)
- **GitHub**: [@ShivaanjayNarula](https://github.com/ShivaanjayNarula)
- **Questions and Bugs**: [Open an issue](https://github.com/ShivaanjayNarula/Zippy/issues)
