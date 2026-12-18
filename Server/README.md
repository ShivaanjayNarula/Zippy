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

## Deploy on Render

The server deploys from the repo root because it imports `shared/protocol.ts`. Create a Web Service from this repo with:

- **Root Directory:** empty (repo root)
- **Dockerfile Path:** `./Server/Dockerfile`
- **Docker Build Context Directory:** `.`
- **Build Filters, Included Paths:** `Server/**`, `shared/**`
- **Environment:** `CORS_ORIGINS=https://zippy-iota.vercel.app` (add other origins comma-separated; a trailing slash or capitals are normalised away)

Set `CORS_ORIGINS` before deploying a build that includes 2.3: the default only covers local dev, so without it the live client is refused.

## Usage

The server runs on `http://localhost:8000` by default. You can connect to it using your frontend application.