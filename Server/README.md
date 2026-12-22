# Zippy Backend Server

## Features

- Real-time messaging
- CORS enabled for specific origins
- RESTful API endpoints

## Getting Started

### Prerequisites

- Node.js
- npm

### Installation

1. Clone the repository:
   ```bash
   git clone https://github.com/ShivaanjayNarula/zippy.git
   cd server
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Build and start the server:
   ```bash
   npm run build
   npm start
   ```

## Configuration

Copy [`.env.example`](.env.example) to `.env` for local runs (`dotenv` reads it).

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `8000` | Listen port |
| `CORS_ORIGINS` | `http://localhost:3000` | Comma-separated browser origins allowed to connect. Each entry is `scheme://host[:port]`; trailing slashes and case are normalised, so `https://Zippy-Iota.vercel.app/` works. Applies to HTTP and Socket.io; other origins get 403 (HTTP) or a refused handshake (Socket.io). Requests with no `Origin` (curl, health checks) still get HTTP 200 |
| `TRUST_PROXY` | unset | Set to `1` behind a proxy such as Render. The per-IP connection cap then uses the first `X-Forwarded-For` entry instead of the proxy's address. The entry can be faked, so the cap is best effort. Leave unset when the server is reached directly
| `TURN_URLS` | none | Comma-separated `turn:`/`turns:` URLs for peers behind strict NATs, handed out by the `ice-servers` event. Empty means STUN only (`stun:stun.l.google.com:19302`) |
| `TURN_USERNAME`, `TURN_CREDENTIAL` | none | Static TURN credentials. Both are needed with `TURN_URLS`. Browsers receive them, so treat them as public: rotate at the provider if abused. Ignored when `TURN_SECRET` is set |
| `TURN_SECRET` | none | Shared with coturn (`use-auth-secret`). With `TURN_URLS`, every `ice-servers` reply gets a short-lived credential (`<expiry>:zippy` and its HMAC-SHA1), so the static pair is not used. Letters, digits and dashes only: the bundled coturn image evaluates its arguments. Never log it |
| `TURN_CREDENTIAL_TTL_S` | `86400` | Lifetime of those credentials in seconds (24 h). Empty or invalid means the default. coturn checks expiry only when an allocation is created, so a relay already running is not cut |
| `LOG_LEVEL` | `info` | pino level, lowercase: `fatal`, `error`, `warn`, `info`, `debug`, `trace` or `silent`. An unknown value stops the server at startup |

## Logs

One JSON line per event on stdout. At `info`: `listening` (port, number of allowed origins, whether TURN is set), `connection`, and `disconnect` (socket id, reason). At `warn`: `RATE_LIMITED` and `TOKEN_TAKEN` errors. At `debug`: `INVALID_PAYLOAD`, `PEER_NOT_FOUND`, and each relayed event name. Lines hold event names, socket ids, error codes and disconnect reasons only. They never contain SDP, ICE candidates, tokens, secrets, IP addresses or payloads, at any level.

## Deploy on Render

The server deploys from the repo root because it imports `shared/protocol.ts`. Create a Web Service from this repo with:

- **Root Directory:** empty (repo root)
- **Dockerfile Path:** `./Server/Dockerfile`
- **Docker Build Context Directory:** `.`
- **Build Filters, Included Paths:** `Server/**`, `shared/**`
- **Health Check Path:** `/health` (Settings → Health & Alerts). Render starts the new instance and waits for it to answer before it switches traffic
- **Environment:** `CORS_ORIGINS=https://zippy-iota.vercel.app` (add other origins comma-separated; a trailing slash or capitals are normalised away), `TRUST_PROXY=1` (without it every user shares Render's address and one 50-socket cap), and `TURN_URLS`, `TURN_USERNAME`, `TURN_CREDENTIAL` from your TURN provider (e.g. Metered). Leave `TURN_SECRET` unset on Render: when it is set, the server ignores the static pair and sends credentials that Metered cannot verify. Relaying then fails while the startup log still says `turnConfigured: true`. Without TURN, peers get STUN only and transfers across strict NATs fail

Set `CORS_ORIGINS` before deploying a build that includes 2.3: the default only covers local dev, so without it the live client is refused.

## Usage

The server runs on `http://localhost:8000` by default. You can connect to it using your frontend application.

- `GET /health` returns `200 {"status":"ok","uptime":<seconds>,"connections":<n>}`. Requests with no `Origin` (curl, Render) get 200; an unlisted `Origin` gets 403.
- On `SIGTERM` or `SIGINT` the server closes its connections and exits 0 within 5 s (exit 1 if it can't). Browsers reconnect to the next server by themselves.

Run `npm run build` before `npm test`: the server tests start `dist/`.