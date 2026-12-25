# Zippy Server — The Signaling Server

[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Express](https://img.shields.io/badge/Express-HTTP-000000?style=for-the-badge&logo=express&logoColor=white)](https://expressjs.com/)
[![Socket.io](https://img.shields.io/badge/Socket.io-Signaling-010101?style=for-the-badge&logo=socketdotio&logoColor=white)](https://socket.io/)
[![Docker](https://img.shields.io/badge/Docker-Ready-2496ED?style=for-the-badge&logo=docker&logoColor=white)](Dockerfile)

Introduces two browsers so they can connect directly. It **never receives file bytes** and has **no database**.

**Whole project:** [root README](../README.md)

---

## Table of Contents
- [Overview](#overview)
- [Features](#features)
- [How It Works](#how-it-works)
- [File Structure](#file-structure)
- [Getting Started](#getting-started)
  - [Prerequisites](#prerequisites)
  - [Installation](#installation)
  - [Environment Configuration](#environment-configuration)
- [Usage](#usage)
  - [Running and Testing](#running-and-testing)
  - [Logs](#logs)
  - [Health and Shutdown](#health-and-shutdown)
- [Deploy on Render](#deploy-on-render)

---

## Overview

Two browsers can't find each other on their own. This server gives each one a room code and passes their connection setup messages back and forth. Once they are connected, files and chat no longer involve it.

Everything it knows is held in memory, so a restart gives every open page a new room code.

---

## Features

- **Room Codes**: Short codes (`ZIP-XXXX`) that stop working once their page has disconnected.
- **Origin Allow List**: Only the sites you list can connect.
- **Input Checks**: Malformed messages are refused with an error code.
- **Rate Limits**: Per connection for messages, and per address for connections and wrong room codes.
- **TURN Support**: Static credentials from a provider, or short-lived ones for your own coturn.
- **Private Logs**: No setup messages, room codes, secrets or IP addresses, at any level.

---

## How It Works

1. **Register**: A browser connects and gets its room code.
2. **Relay**: The server forwards offers, answers, network candidates and declines to the browser with the matching code.
3. **ICE Servers**: It tells both browsers which STUN and TURN servers to use.

Events and payloads: [docs/API.md](../docs/API.md).

---

## File Structure

```
Server/
├── src/
│   ├── index.ts            # Reads settings, starts and shuts down
│   ├── server.ts           # HTTP routes and Socket.io events
│   ├── codes.ts            # Room codes: issue, look up, expire
│   ├── validate.ts         # Checks on incoming messages
│   ├── rateLimit.ts        # Rate limits
│   ├── config.ts           # Settings, STUN and TURN, limit values
│   └── logger.ts           # JSON logs
├── test/                   # Integration tests (Vitest)
├── .env.example            # Every setting with a safe default
└── Dockerfile              # Built from the repo root, because it needs shared/
```

---

## Getting Started

### Prerequisites

- **Node.js**: 24 recommended (22.12 or a later 22 release also works)
- **npm**

### Installation

```bash
cd Server
npm ci
npm run dev        # http://localhost:8000, rebuilds on change
```

### Environment Configuration

Every setting is optional. Copy [`.env.example`](.env.example) to `.env` for local runs (`dotenv` reads it).

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `8000` | Listen port |
| `CORS_ORIGINS` | `http://localhost:3000` | Comma-separated browser origins allowed to connect. Each entry is `scheme://host[:port]`; trailing slashes and case are normalised, so `https://Zippy-Iota.vercel.app/` works. Applies to HTTP and Socket.io; other origins get 403 (HTTP) or a refused handshake (Socket.io). Requests with no `Origin` (curl, health checks) still get HTTP 200 |
| `TRUST_PROXY` | unset | Set to `1` only behind Cloudflare, as on Render. The per-IP limits (connections and failed code lookups) then use `CF-Connecting-IP` (else the first `X-Forwarded-For` entry) instead of the proxy's address. Any other proxy must remove `CF-Connecting-IP` and overwrite `X-Forwarded-For`, or clients can fake their address. Leave unset when the server is reached directly |
| `TURN_URLS` | none | Comma-separated `turn:`/`turns:` URLs for peers behind strict NATs, handed out by the `ice-servers` event. Empty means STUN only (`stun:stun.l.google.com:19302`) |
| `TURN_USERNAME`, `TURN_CREDENTIAL` | none | Static TURN credentials. Both are needed with `TURN_URLS`. Browsers receive them, so treat them as public: rotate at the provider if abused. Ignored when `TURN_SECRET` is set |
| `TURN_SECRET` | none | Shared with coturn (`use-auth-secret`). With `TURN_URLS`, every `ice-servers` reply gets a short-lived credential (`<expiry>:zippy` and its HMAC-SHA1), so the static pair is not used. Letters, digits and dashes only: the bundled coturn image evaluates its arguments. Never log it |
| `TURN_CREDENTIAL_TTL_S` | `86400` | Lifetime of those credentials in seconds (24 h). Empty or invalid means the default. coturn checks expiry only when an allocation is created, so a relay already running is not cut |
| `LOG_LEVEL` | `info` | pino level, lowercase: `fatal`, `error`, `warn`, `info`, `debug`, `trace` or `silent`. An unknown value stops the server at startup |

---

## Usage

### Running and Testing

```bash
npm run build && npm start   # production
npm run typecheck            # types
npm run build && npm test    # tests; build first, they start dist/
```

### Logs

One JSON line per event on stdout. At `info`: `listening` (port, number of allowed origins, whether TURN is set), `connection`, and `disconnect` (socket id, reason). At `warn`: `RATE_LIMITED` and `TOKEN_TAKEN` errors. At `debug`: `INVALID_PAYLOAD`, `PEER_NOT_FOUND`, and each relayed event name. Lines hold event names, socket ids, error codes and disconnect reasons only. They never contain SDP, ICE candidates, tokens, secrets, IP addresses or payloads, at any level.

### Health and Shutdown

- `GET /health` returns `200 {"status":"ok","uptime":<seconds>,"connections":<n>}`. Requests with no `Origin` (curl, Render) get 200; an unlisted `Origin` gets 403.
- On `SIGTERM` or `SIGINT` the server closes its connections and exits 0 within 5 s (exit 1 if it can't). Browsers reconnect to the next server by themselves.

---

## Deploy on Render

The server deploys from the repo root because it imports `shared/protocol.ts`. Create a Web Service from this repo with:

- **Root Directory:** empty (repo root)
- **Dockerfile Path:** `./Server/Dockerfile`
- **Docker Build Context Directory:** `.`
- **Build Filters, Included Paths:** `Server/**`, `shared/**`
- **Health Check Path:** `/health` (Settings → Health & Alerts). Render starts the new instance and waits for it to answer before it switches traffic
- **Environment:** `CORS_ORIGINS=https://zippy-iota.vercel.app` (add other origins comma-separated; a trailing slash or capitals are normalised away), `TRUST_PROXY=1` (behind Cloudflare on Render; without it every user shares Render's address and one 50-socket cap), and `TURN_URLS`, `TURN_USERNAME`, `TURN_CREDENTIAL` from your TURN provider (e.g. Metered). Leave `TURN_SECRET` unset on Render: when it is set, the server ignores the static pair and sends credentials that Metered cannot verify. Relaying then fails while the startup log still says `turnConfigured: true`. Without TURN, peers get STUN only and transfers across strict NATs fail

Set `CORS_ORIGINS` before the first deploy: the default only covers local development, so without it the live client is refused.
