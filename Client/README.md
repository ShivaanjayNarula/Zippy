# Zippy Client — The Web App

[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Next.js](https://img.shields.io/badge/Next.js-App_Router-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-Styling-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Playwright](https://img.shields.io/badge/Playwright-Chrome_and_Firefox-2EAD33?style=for-the-badge)](https://playwright.dev/)

The page people use to pair, send files and chat. It also holds the whole transfer engine, because files go **directly between browsers** and never through the server.

**Whole project:** [root README](../README.md)

---

## Table of Contents
- [Overview](#overview)
- [How It Works](#how-it-works)
- [File Structure](#file-structure)
- [Getting Started](#getting-started)
  - [Prerequisites](#prerequisites)
  - [Installation](#installation)
  - [Environment Configuration](#environment-configuration)
- [Usage](#usage)
  - [Everyday Commands](#everyday-commands)
  - [Browser Tests and Benchmark](#browser-tests-and-benchmark)

---

## Overview

The client has two pages: the landing page (`/`) and the sharing page (`/share`). It talks to the [signaling server](../Server/README.md) only to get a room code and set up a connection.

---

## How It Works

1. **Pair**: `app/SocketProvider.tsx` connects to the signaling server, and `app/ShareCard.tsx` handles codes, calls and answers.
2. **Connect**: `lib/transfer/peer.ts` opens the WebRTC connection, the same way for both sides.
3. **Send**: `lib/transfer/sender.ts` reads the file in small pieces and waits for the receiver to confirm them.
4. **Save**: `lib/transfer/sink.ts` picks the best way to save: the save dialog, then a streaming download, then memory for files up to 500 MB.
5. **Verify**: `lib/transfer/hasher.ts` computes the SHA-256 in a background worker on both sides.

---

## File Structure

```
Client/
├── app/                    # Pages and the components they use
│   ├── page.tsx            # Landing page
│   ├── share/page.tsx      # Sharing page
│   ├── ShareCard.tsx       # Pairing, receiving, queue and screen
│   ├── SocketProvider.tsx  # Connection to the signaling server
│   └── Chat.tsx            # Chat over the same connection
├── components/ui/          # Copied UI components and visual effects
├── lib/
│   ├── transfer/           # Peer, protocol, sender, save, hashing, progress
│   ├── shareCode.ts        # Room code rules
│   └── safetyCode.ts       # Six-word safety code
├── public/                 # App icons and the download service worker
├── tests/
│   ├── unit/               # Unit tests (Vitest)
│   └── support/            # Helpers shared by browser tests and benchmark
├── e2e/                    # Browser tests (Playwright)
├── bench/                  # Transfer benchmark and its results
└── next.config.mjs         # Security headers
```

---

## Getting Started

### Prerequisites

- **Node.js**: 24 recommended (22.12 or a later 22 release also works)
- **npm**
- **A running signaling server**: see [Server/README.md](../Server/README.md#getting-started)

### Installation

```bash
cd Client
npm ci
echo "NEXT_PUBLIC_SOCKET_SERVER_URL=http://localhost:8000" > .env
npm run dev        # http://localhost:3000
```

### Environment Configuration

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SOCKET_SERVER_URL` | The signaling server's full `http://` or `https://` URL. It is read at build time, so rebuild after changing it. The build fails if the scheme is missing |

---

## Usage

### Everyday Commands

```bash
npm run dev             # development server
npm run build           # production build
npm start               # serve the production build
npm run lint            # code style
npm run typecheck       # types
npm test                # unit tests
npm run knip            # unused files, exports and dependencies
npm run dup             # copy-pasted code
npm run bundle:report   # page size against the budget (after a build)
```

### Browser Tests and Benchmark
Both build and start the client and the server by themselves. They need the server's packages (`npm ci` in `Server/`) and Google Chrome.

```bash
npx playwright install firefox   # once
npm run e2e                      # browser tests in Chrome and Firefox
npm run bench                    # transfer speed and memory
```

They use ports 3000 and 8000. If a development server is already running there, stop it or choose other ports with `PW_CLIENT_PORT` and `PW_SERVER_PORT`. Results and method: [docs/Benchmarks.md](../docs/Benchmarks.md).
