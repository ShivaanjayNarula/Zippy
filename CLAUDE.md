# CLAUDE.md

Guide for Claude Code (and humans) working in this repository. It loads in every session and every agent, so keep it short.

## What Zippy is

Browser-to-browser file sharing. A small Socket.io **signaling server** introduces two browsers. Files and chat then go **directly between the browsers** over a WebRTC data channel (`simple-peer`). The server never sees file bytes, and there is no database.

- Live client: https://zippy-iota.vercel.app (Vercel). `zippy-two.vercel.app` is inactive; share links use the page's origin since 3.3 (live domain since B15 before that, [#93](https://github.com/ShivaanjayNarula/Zippy/issues/93)). Server: https://zippy-8wnu.onrender.com (Docker on Render free tier, cold starts).
- GitHub: https://github.com/ShivaanjayNarula/Zippy

## Project facts

- Reuse existing code first (helpers, components, types, constants, error handling). Never duplicate (see Engineering principles).
- Never break existing code. Improve it only when the task needs it, and keep its current behaviour: lint, type-check, build and any existing tests still pass, and socket events and data channel messages stay the same unless the docs say otherwise. List every such change in the brief.
- Client and server deploy separately. Protocol changes must stay backward compatible on the server for one release, and the server deploys first.
- New env variables go into a `.env.example` with a safe default. Never write secrets.
- `docs/` is the source of truth. If two docs conflict, or a doc conflicts with the code, ask the user. The facts in this file override all docs.

## Docs (`docs/`)

Read the relevant doc before changing behaviour, and **update it in the same PR**.

| Doc | Use it for |
|---|---|
| [docs/ROADMAP.md](docs/ROADMAP.md) | The improvement plan. Every item has an ID (`1.1`, `2.4`, `B2` …), acceptance criteria and a recommended order. Start here |
| [docs/Architecture.md](docs/Architecture.md) | How it works now (§1–8) and the target design (§9) |
| [docs/API.md](docs/API.md) | Socket.io events, data channel messages, planned v2 protocol (§7) |
| [docs/Events.md](docs/Events.md) | Every event with file:line, sequence diagrams, planned v2 flows (§6) |
| [docs/Technical_Decisions.md](docs/Technical_Decisions.md) | ADRs. 001–012 describe today's code; 013+ are *Proposed* for the plan |
| [docs/Database.md](docs/Database.md) | In-memory server and browser state (no DB) |
| [docs/PRD.md](docs/PRD.md) | User stories, requirements, targets, release plan (the "why") |
| [docs/Benchmarks.md](docs/Benchmarks.md) | How transfer speed and memory are measured, and the results (baseline v0.1; "after" numbers once 1.1–1.4 land) |
| `docs/superpowers/plans/` | Implementation plans for upcoming items |

- Each doc separates **current (v0.1)** from **planned** sections. When a change implements something planned: move it into the "current" section, mark the ADR *Accepted* (and the old one *Superseded*), and tick the roadmap item.
- File links in docs use line anchors (`ShareCard.tsx#L122`). Fix them when code moves.
- Before any task, read the item's entry in ROADMAP.md, then only the docs for the task type:
  - Signaling / data channel → API.md and Events.md
  - Transfer engine / performance → Architecture.md §9, the ADR, Benchmarks.md
  - Design choice → Technical_Decisions.md
  - "Why" → PRD.md
- Don't open large docs whole: list headings with `grep -n '^#' <doc>` and read only the section's lines. (`graphify section` doesn't work on this graph: doc nodes are concepts, not headings.) Every brief to an agent names the exact doc files and sections, and the agent reads them before writing code or tests.

## Roadmap order and tracking

- **One roadmap item → one GitHub issue → one branch → one PR.** Don't bundle items. Issues #1–#33 (and newer ones for later items) map to roadmap items, and each item in ROADMAP.md links its issue. [#34](https://github.com/ShivaanjayNarula/Zippy/issues/34) tracks them in the recommended order; tick it when a PR merges.
- Follow the **recommended order** in ROADMAP.md.
  - Done: renames, hygiene and dead-code removal (5.1, 5.2, 5.5), CI skeleton (4.3 part 1), baseline benchmarks (4.5 A), bugs B1/B3/B4/B5/B6/B7/B9/B10/B11/B13/B15/B17/B18/B19/B20/B21/B22/B23/B24/B25, one peer module (1.0, fixes B2 and B8), security patches (5.4 A), SDP logging removal (2.6 A), the Next.js 16 / React 19 / Node 24 major upgrade (5.4 B), accessible names with stable selectors (4.6), E2E smoke (4.2 A), Vitest unit tests (4.1 A), binary frames and throttled progress (1.1), sender backpressure (1.2), receiver streaming to disk (1.3), Firefox E2E for the service-worker download path (4.2 B), CI guards (4.3 B), the SHA-256 integrity check (1.4), the "after" benchmarks (4.5 B), server TypeScript and the shared protocol (2.1, starts 4.1 B), the CORS allowlist from `CORS_ORIGINS` (2.3), its trailing-slash fix (B16), and ICE servers from the server with trickle ICE (1.5, fixes B14; manual check C7 passed), and the `userRoomMap` leak fixed by removing the unused room feature (2.2), input validation with error events, socket.id identity and the signal rename (2.4), and per-socket and per-IP rate limits with `RATE_LIMITED` (2.5), and pino JSON logs with levels (2.6 B), and `/health` with graceful shutdown on SIGTERM/SIGINT (2.7), and security headers with an enforced CSP (`frame-ancestors 'none'`, 2.8), and bundle and render performance (lazy effects, low-motion skip, bundle budget in CI, 5.6), the early server wake-up from the landing page with a waking toast on `/share` (5.7), and share links from the page origin with a QR on the card (md+), a bigger dialog QR and "Share via…" (3.3), and speed and time remaining under the bars (3.5), and decline and busy for incoming requests (3.9), and screen kept awake and a leave prompt during transfers (3.7), and several files with drag and drop, queue and one-click batch accept (3.1 A), and folders with relative paths (3.1 B), and pause, resume and cancel from either side (3.2 A), and resume after a dropped connection (3.2 B), and short room codes with expiry and lookup limits (3.4), and the safety code from the DTLS fingerprints (3.8), and the installable app (3.6), and docker compose with short-lived TURN credentials (4.4), and the README rewrite with demo, diagram and benchmarks (5.3).
  - Roadmap order complete (5.3 was last). 1.6 is not needed (the 1.2 gate kept simple-peer).
  - If an item's dependency in this order isn't done, flag it.
- Branch: `<type>/<id>-<slug>`, e.g. `perf/1.1-binary-chunks`. Never commit straight to `main`.
- Issue title: `[<id>] <title>`. PR body: `Closes #<n>`, what changed, how it was tested, which docs were updated.
- Labels: `phase-1`…`phase-5`, `bug`/`perf`/`security`/`feature`/`tooling`/`docs`, `client`/`server`/`infra`.
- `gh` must be logged in (`gh auth login`) before creating issues or PRs.

## Engineering principles: no duplication, optimised by default

These are review criteria for every change, not nice-to-haves.

**Don't duplicate**
- Before writing a helper, component, type or constant, search the repo for an existing one and reuse or extend it. If two places need the same logic, extract it once and import it.
- One source of truth for shared values: chunk size, protocol version, frame types, ICE config, share-URL builder, error codes. Each lives in one module and both sides import it.
- Client and server share socket event names and payload types from one place (ROADMAP 2.1), not two hand-kept copies.
- Peer setup exists once: one `createPeer()` with one data handler, used by caller and callee (ROADMAP 1.0).
- One toast system (`react-hot-toast` via `AppToaster`), one loading indicator (`LoadingDots`), one shimmer button. Don't add `_v2` copies of components; add a prop instead.
- Delete dead code rather than leaving it "for later": unused components, deps and socket events. Git history keeps it.

**Optimise**
- Never put file bytes through JSON, and never hold a whole file in memory. Stream, respect backpressure, and keep memory bounded (Phase 1).
- Keep per-chunk work out of React state. Throttle progress, speed and ETA updates (≤ ~10/s, e.g. `requestAnimationFrame`) and keep them in a small component so the whole card doesn't re-render.
- CPU-heavy work (hashing) runs in a Web Worker.
- Heavy visual effects (`tsparticles`, `framer-motion` backgrounds) load lazily with `next/dynamic` and never block `/share`. Add a dependency only if nothing in the repo or platform already does the job, and check its bundle cost.
- Clean up every listener, timer, worker and object URL in effect cleanup. No leaks on reconnect or unmount.
- Performance claims need numbers: run `npm run bench` (ROADMAP 4.5) for transfer-engine changes and compare with the baseline in [docs/Benchmarks.md](docs/Benchmarks.md).

## Layout

```
Client/   Next.js 16 App Router, React 19, TS strict, Tailwind, shadcn/ui (new-york), deployed to Vercel
  eslint.config.mjs    ESLint 9 flat config (`eslint .`)
  Dockerfile           Client image, built from the repo root because it imports `shared/` (4.4)
  knip.jsonc, .jscpd.json  Guard config for `npm run knip` and `npm run dup` (next to vitest.config.ts)
  AGENTS.md            Generated by `next dev` (committed)
  app/layout.tsx       Root layout: ThemeProvider, Navbar, AppToaster, Apple and app metadata (3.6)
  app/manifest.ts      Web app manifest at /manifest.webmanifest, start /share, standalone (3.6); icons in public/, apple-icon.png in app/
  lib/appInfo.ts       APP_NAME and APP_DESCRIPTION, the one source for layout and manifest (3.6)
  app/AppToaster.tsx   The only toast outlet (react-hot-toast)
  app/share/page.tsx   /share route: <Suspense><SocketProvider><Share/></SocketProvider></Suspense>
  app/SocketProvider.tsx  Socket context: socket.io client, nanoid(10) token, shared peer
  app/ShareCard.tsx    Core logic: signaling, file offer/accept, receive, sinks, drop and resume, queue and screen (~1150 lines)
  app/BatchDownload.tsx Receiver batch card: Accept all / Decline, then progress and the summary (3.1 A)
  app/FileUpload.tsx, FileUploadButton.tsx, FileDownload.tsx, truncate.ts
  app/Chat.tsx         Chat over the same data channel
  lib/transfer/protocol.ts Binary frame codec (0x01 control JSON, 0x02 data), FRAME_SIZE, ACK_BYTES, MAX_UNACKED_BYTES, decodeFrame (never throws)
  lib/transfer/sender.ts `sendFile()` (117): sends one file (offer, ack window, hash, pause, cancel, reconnect wait); no React, the screen is passed in as callbacks
  lib/transfer/sink.ts Receive sinks: save picker, then own service worker, then memory up to 500 MB (1.3); deleting a cancelled file is retried while it is locked (B17)
  lib/transfer/folder.ts Folder walk on drop and picker (3.1 B): `filesFromDrop` (entries read before the first await, `readEntries` looped), `pickedFromList` (`webkitRelativePath`); returns `{ file, relativePath }` with the folder part only
  lib/transfer/batch.ts Batch rules (3.1 A): `batchOfferAction` (auto-accept only inside the accepted batch's count and bytes), `runQueue` (one file in flight, declined first file or lost connection ends the batch)
  lib/transfer/hasher.ts Incremental SHA-256 per transfer (1.4): 1 MiB batches to the worker; `digest()` rejects at once after a worker error; `ready()` holds the resume re-hash while 4 batches are in flight (3.2 B)
  lib/transfer/hashWorker.ts SHA-256 worker (hash-wasm, 1.4), loaded only by the worker
  public/zippy-download-sw.js Same-origin download service worker, scope /zippy-download/ (1.3)
  lib/transfer/progress.ts Throttled progress store (useSyncExternalStore; ≤ ~10/s, final value always delivered; `set(doneBytes, totalBytes)` in, `{percent, bytesPerSec, etaSec}` out, speed and ETA 3.5)
  lib/transfer/peer.ts Peer setup for caller and callee: one simple-peer, trickle on, ICE config from `ice-servers`, one data listener fanning out to subscribers
  lib/useKeepAlive.ts Screen wake lock + leave prompt while a transfer is active (3.7)
  app/ShareLink.tsx    Share dialog with link, QR (`ShareQr`, also on the card on md+) and "Share via…"; buildShareUrl(origin, code) is the only place share URLs are made, from window.location.origin (client only)
  lib/shareCode.ts    Room code rules for "Peer's code" (3.4): `isCode`, `normalizeCode`, used on Connect and blur
  lib/safetyCode.ts    Safety code (3.8): six BIP-39 words from SHA-256 of the two DTLS fingerprints, one per side, else null
  lib/wordlist.ts      BIP-39 English word list (3.8), loaded with import() after connect
  lib/useLowMotion.ts Skips decorative effects: reduced motion, Save-Data, deviceMemory or cores <= 4 (5.6)
  scripts/bundle-report.mjs Bundle report for CI (5.6); budget in bundle-budget.json (/share x1.10 rule)
  components/ui/       shadcn primitives + Aceternity-style effects (copied-in source); LoadingDots in dots.tsx
  tests/unit/          Vitest unit tests (4.1 A), run with npm test; vitest.config.ts (node env, tests/unit only)
  tests/support/       Playwright helpers shared by bench and E2E: SharePage (role/label selectors, no CSS or test ids), savePicker.ts (save-dialog stub), browser settings, corruptFrame.ts (test-only: flips one received data byte, 1.4), dropConnection.ts (test-only: closes the page's RTCPeerConnections and lists its sent control frames, 3.2 B), `slowChannel.ts` (test-only: holds a page's send queue, B20), `deadIce.ts` (test-only: keeps ICE from connecting, B21)
  bench/               Transfer benchmark (Playwright); results in bench/results/
  e2e/                 Playwright E2E smoke tests (4.2 A and B), run with npm run e2e; turn.spec.ts (4.4) runs only with TURN_E2E=1 against a running compose stack
  playwright.config.ts Starts server + production client; 2 workers; projects: bench, e2e (Chrome), e2e-firefox (@firefox tests in Firefox) (ports: PW_CLIENT_PORT, PW_SERVER_PORT)
Server/   Express + Socket.io 4 signaling server in TypeScript: src/server.ts (createServer, handlers, ice-servers limit), src/codes.ts (room codes: issue, expiry, cap, 3.4), src/validate.ts (payload guards, secret compare, 2.4), src/config.ts (parseCorsOrigins, parseIceServers, parseTurnSecret and turnServer for short-lived TURN credentials (4.4), STUN, rate limit constants), src/rateLimit.ts (token bucket, 2.5), src/index.ts (PORT, CORS_ORIGINS, TURN env, listen, SIGTERM/SIGINT shutdown), src/logger.ts (pino, LOG_LEVEL, 2.6 B), test/ (Vitest), Dockerfile (build context = repo root)
docker-compose.yml, .env.example (repo root): local stack of client, server and coturn with `docker compose up` (4.4)
shared/   protocol.ts: Socket.io event names and payload types, imported by Client (types only) and Server (2.1)
docs/     Project documentation (see above)
docs/assets/demo.gif  Transfer GIF for the README (5.3)
LICENSE, THIRD_PARTY_NOTICES.md  MIT licence for Zippy's own code; notices for copied shadcn and Aceternity code (5.3)
```

Path alias: `@/*` → `Client/*`.

## Commands

```bash
# Client (http://localhost:3000)
cd Client && npm install
npm run dev
npm run lint           # eslint . (must report 0 errors)
npm run typecheck      # next typegen && tsc --noEmit (Next 16 generates image/route types first)
npm test               # Vitest unit tests (tests/unit)
npm run build          # next build
npm run bundle:report  # after build: first-load JS for / and /share vs bundle-budget.json (fails if /share > budget x1.10)
npm run bench          # transfer benchmark: builds + starts client and server, needs Google Chrome; see docs/Benchmarks.md
npm run e2e            # E2E smoke, projects e2e and e2e-firefox: builds + starts client and server, needs Google Chrome and Playwright Firefox (`npx playwright install firefox` once); PW_CLIENT_PORT / PW_SERVER_PORT for spare ports
npm run knip           # unused files, exports and dependencies (must exit 0)
npm run dup            # copy-paste clones of 6+ lines (must exit 0)
# Doc links and anchors (from repo root; needs Docker, or `brew install lychee`)
docker run --rm -v "$PWD":/repo -w /repo lycheeverse/lychee:latest --offline --include-fragments --no-progress docs CLAUDE.md README.md Client/README.md Server/README.md

# Server (http://localhost:8000)
cd Server && npm install
npm run dev            # nodemon: rebuilds and restarts on change (src, shared)
npm run build && npm start   # tsc to Server/dist, then node dist/Server/src/index.js (also in Docker, see ROADMAP 2.7)
npm run typecheck && npm run build && npm test   # tsc --noEmit; build first, the tests start dist/; Vitest integration tests in Server/test
curl localhost:8000/   # "hello from server"

# Local stack (4.4), from the repo root: client :3000, server :8000, coturn; settings in .env (see .env.example)
docker compose up      # --build after changing ports or build args
# Relay check, with the stack running, from Client/ (header of Client/e2e/turn.spec.ts)
TURN_E2E=1 PW_CLIENT_PORT=3000 PW_SERVER_PORT=8000 npx playwright test --project=e2e turn.spec.ts
```

- Env: `Client/.env` (git-ignored) needs `NEXT_PUBLIC_SOCKET_SERVER_URL=http://localhost:8000`, a full http(s) URL (the build fails without a scheme; it feeds the CSP at build time, 2.8). The server reads `PORT` (default 8000), `CORS_ORIGINS` (default `http://localhost:3000`) and `LOG_LEVEL` (default `info`), and TURN (`TURN_URLS`, plus `TURN_SECRET` for short-lived credentials, 4.4); see [Server/.env.example](Server/.env.example).
- CORS: `CORS_ORIGINS` (comma-separated, trimmed, trailing `/` stripped, lowercased by `parseCorsOrigins()`) is the only allow list, for Express and Socket.io (ROADMAP 2.3). Socket.io refuses a handshake with no `Origin` or an unlisted one; Express returns 403 for an unlisted `Origin`.
- CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs on every PR and on pushes to `main`: client `npm ci` → lint → type-check → unit (`npm test`) → build → bundle report (`npm run bundle:report`, 5.6); server `npm ci` → typecheck → build → test, and `docker compose config -q && docker compose build` from the repo root (builds the server and client images, 4.4); the `e2e` job installs Playwright Firefox and runs `npm run e2e` (both projects); the `guards` job runs `npm run knip`, `npm run dup` and the lychee check above. Run the same commands locally before committing.
- **E2E smoke tests exist** (`npm run e2e`, Playwright). Client unit tests exist (`npm test`, Vitest); server integration tests exist since 2.1 (`npm test` in Server, 4.1 B). Manual check: run both apps, open `/share` in two browser windows, connect one to the other's token, accept, send a file, and compare the downloaded file.
- Use Node 24 LTS locally (`.nvmrc` is 24; `engines` is `>=22`). Docker and CI run 24.

## Gotchas

- The root `.gitignore` covers `.DS_Store`, `.idea/`, `.env*` and `node_modules/`. Never commit an `.env`; add a `.env.example` instead.
- `simple-peer` may hand text messages to `on("data")` as a `Buffer`. Don't tell control messages from file bytes by `typeof`; the v2 protocol uses a 1-byte frame type (ADR-013).
- The wire format is binary frames (ADR-013, `lib/transfer/protocol.ts`). Control messages are JSON after the type byte; file bytes are never JSON. The sender honours backpressure (1.2, waits for `drain` and for acks, at most 8 MiB unacked); the receiver writes each file to a sink as it arrives (1.3: save picker, own service worker, or memory up to 500 MB). Keep the sink order and the ack window; they are the memory bound. The receiver also hashes as bytes arrive (1.4): at `file-end` it waits for all writes, compares the digest, then closes or aborts the sink. Keep that order.
- `relativePath` (3.1 B) is optional on batch offers only (folder part, `/`-separated); the receiver cleans it in `cleanPath()` (sink.ts). No version change for it.
- v6 (3.2 A) is not compatible with v5 tabs: a v5 tab gets the reload toast on `hello`. `pause`, `resume` and `cancel` are control frames a v5 tab would ignore. v5 (3.1 A) is not compatible with v4 tabs: a v4 tab gets the reload toast on `hello`. The batch fields on `file-offer` are optional (all three or none); a receiver auto-accepts a batch offer only inside `batchCount` and `batchBytes` and never after the batch is done.
- v4 (1.4) is not compatible with v0.1, v2 or v3 tabs. A peer on another version is detected only if it sends `hello` (v2+); a v0.1 tab sends none and stays silent. A v2 tab streams without waiting for `file-accept`, so v4 must not reach it. Keep the `hello` shape stable in every version.
- Peers use `trickle: true` (1.5). Both sides get the same ICE config from `ice-servers` (STUN, plus TURN from env in `Server/src/config.ts`) through `createPeer()`. If that call gets no ack in 5 s, the peer has no config and simple-peer's default STUN applies. Only the offer shows the prompt; the callee queues candidates until Accept. Event names: `signal` both ways since 2.4; the old names are relayed for one release (API §2).
- TURN_SECRET (4.4): with it set, the server mints short-lived TURN credentials and ignores TURN_USERNAME/TURN_CREDENTIAL. Leave it unset on Render (Metered's static credentials). Letters, digits and dashes only: the coturn image evaluates its arguments.
- Rollout (1.5): deploy the server first. A tab loaded before the client deploy runs the old protocol: a new caller can't pair with a pre-1.5 callee tab until that tab is reloaded. Render TURN env vars are set by the user (Server/README.md).
- Rollout (3.4): deploy the server first. A pre-3.4 tab keeps pairing by token and shows its token; a new caller reaches a pre-3.4 callee only by its token. A server restart issues new codes, so a suspended transfer can't resume across it: calling the new code drops it.
- Rollout (2.4): deploy the server first. A tab loaded before the client deploy sends the old names and pairs only with other old tabs until it reloads. A new caller to an old callee sees "didn't answer" after 30 s.
- Rollout (3.9): server first; a new client with an old server: `decline` is ignored, so the caller waits 30 s.
- B14 (two sessions on one machine never connected) is fixed by 1.5 (manual check passed). Pre-1.5 builds need the workaround in ROADMAP.md B14.
- The server binds each token to `socket.id` and ignores the payload's `socketId`. A reconnect from the same page reclaims its token with the per-page `secret` (2.4); another page gets `TOKEN_TAKEN`. Never add logging of SDP, ICE candidates, tokens or secrets.
- Rate limits (2.5): `TRUST_PROXY=1` must be set on Render, or every user shares Render's address and one 50-socket cap. With `TRUST_PROXY=1` the address is `CF-Connecting-IP` (B19), which Cloudflare sets on Render; `TRUST_PROXY=1` is meant for servers behind Cloudflare. Any other proxy must remove `CF-Connecting-IP` and overwrite `X-Forwarded-For`, or clients can fake their address. Without Cloudflare in front the per-IP cap is best effort; the per-socket bucket guards against event floods. The failed code lookup limit (3.4) keys on the same address, so it has the same caveat.
- Toasts: `react-hot-toast` only, through the single `<AppToaster />` in the root layout. Another `<Toaster />` would show every toast twice.
- `components/ui/` is copied shadcn/Aceternity code. Compose it rather than rewriting it, and delete anything that becomes unused.
- Lockfiles: write them with CI's npm (11.19.x, `npx -y npm@11.19.1 install`); older npm (e.g. 11.5) leaves out optional platform entries (e.g. `lightningcss` bindings) and CI's `npm ci` then fails.
- Dependencies: client `npm audit --omit=dev` reports 0. Server: `nodemon` is a dev dependency since 2.1, so `npm audit --omit=dev` reports 0; the 2 moderate `minimatch` advisories (via `nodemon`, dev tree only) have no in-range fix. `images.unoptimized` stays on by choice. Don't add packages with known advisories.

## graphify

This project has a knowledge graph at `graphify-out/` with god nodes, community structure and cross-file relationships.

- When `graphify-out/graph.json` exists, use the graph before your first grep, search or source-file read for a codebase question, and put this rule in every agent brief that explores code.
- Precise structural lookups (terse `file:line` output): `graphify def NAME`, `graphify callers NAME` / `graphify callees NAME` (add `--depth 3` for callers of callers), `graphify chain FROM TO`, `graphify importers FILE`, `graphify tests NAME`, `graphify outline FILE`. `callers` cross-checks with rg when ripgrep is installed; if it prints "rg cross-check skipped", confirm call sites with grep.
- Broad questions: `graphify query "<question>"`. Relationships: `graphify path "<A>" "<B>"`. Focused concepts: `graphify explain "<concept>"`.
- Read raw files only for the lines these commands point to. Grep large files; never read them whole.
- If `graphify-out/wiki/index.md` exists, use it for broad navigation. Read `graphify-out/GRAPH_REPORT.md` only for broad architecture review or when query/path/explain don't surface enough.
- After modifying code, run `graphify update .` (AST-only, no API cost). It doesn't refresh doc nodes; after big doc changes run `/graphify . --update` (uses LLM tokens).
- A committed `graphify-out/graph.json` is rewritten whole on every build, so a large diff to it is expected. Don't flag it as churn or suggest skipping the rebuild or its hooks.

## How to reply

- Short points, plain words, minimal words. No long paragraphs.
- If the message is only a greeting ("hello", "hi"): reply with exactly 5 points from the progress file: 1) working on 2) done 3) in progress 4) pending 5) next step / blockers (including open questions). No progress yet → say so and ask for the task inputs.

## Task inputs (per person)

Each person keeps their inputs in `CLAUDE.local.md` (never committed):

```text
Roadmap item: 1.1          (ID from docs/ROADMAP.md)
GitHub issue: #<n>
Work on: <part of the item, or: all>
```

- Before any work: if the file or any value is missing, ask for it, then write it there yourself. Never assume.
- First run on a machine: add `CLAUDE.local.md` and `progress/` to `.git/info/exclude`.

## Progress (resume point, this machine only)

- One file per roadmap item: `progress/<id>.md`. Create it on first use; update it after every step. Never commit it.
- New chat: read it and continue from "Next step" automatically.

```markdown
# <id> - <title>
Issue: #<n> · Branch: <branch> · Base commit: <hash> · Depends on: <ids>
## Scope (acceptance criteria from ROADMAP.md)
| Criterion | Files | Status | Commit |
(Status: Not started / Briefed / Building / QA / Fixing / Done / Reviewed / Rework)
## Briefs
## Decisions & answers
## QA
## Next step
```

## Workflow (main session)

1. **Check inputs.** Run `git fetch` and tell the user if the branch is behind (don't pull or merge). Read the progress file. Check the item's place in the recommended order.
2. **Brief first, no code.**
   - Scope = every acceptance criterion of the roadmap item. Cover all of them. "Work on" picks what to do now; the rest stay listed as pending. If a criterion can't be done (missing info, blocked), write why.
   - Read the docs as in "Docs" and look up the affected code with graphify. Reply in points:
     - What: the task
     - Why: the user or performance reason (PRD, ROADMAP)
     - Required: inputs, outputs, rules, socket events / data channel messages, client and server sides, backward compatibility
     - Where it helps: code it plugs into, how users will notice it
     - Affected: files, client/server/infra, docs to update
     - Reuse: existing code to build on, and any existing code that must change (what, why, how its behaviour is kept)
     - Verification: lint/typecheck/build, bench numbers if transfer engine, tests or manual check
     - Questions: gaps, each with a suggested answer and who should answer it
   - Save it to the progress file. Wait for the user's "go" (and answers).
3. **Branch.** If not already on it, create `<type>/<id>-<slug>` from `main`.
4. **Build:** `developer` agent.
5. **Verify:** `qa` agent, one pass.
6. **Defects:** stage the task files, then a new `developer` fixes all in one go, then a new `qa` re-checks only those. After 2 failed rounds, stop and ask the user.
7. **QA PASS:** commit only the task's code, tests and doc updates (`<type>(<id>): <title>`). Never push or open a PR unless the user asks.
8. **All acceptance criteria done:** `architect` reviews `git diff <base commit>..HEAD`. Findings get one fix round as in step 6. After APPROVED, the `docs` agent updates `docs/` and the commit is amended or followed by a `docs(<id>)` commit.
9. **Report in points:** criteria done vs pending, commits, open questions, and the PR body draft (`Closes #<n>`, what changed, how tested, docs updated).

You coordinate; don't implement or test yourself.

## Agents

Spawn general-purpose sub-agents with these models; no forks. Where the karpathy-guidelines skill conflicts with this file, this file wins (e.g. delete dead code the task makes unused; don't just mention it). Briefs ≤10 lines, pointing to the progress file and the doc sections, and including the graphify rule. Agents read this file automatically and end with ≤10 lines: STATUS, FILES, EVIDENCE, QUESTIONS.

| Role | Model | Job |
| :--- | :--- | :--- |
| `developer` | `sonnet` | Build or fix |
| `qa` | `sonnet` | Test and review, one pass |
| `architect` | `opus` | Item review |
| `docs` | `haiku` | Update `docs/` for the item |

**developer**: Invoke the karpathy-guidelines skill first. Read the doc sections in the brief, then only the code you need (graphify first). Build only what the brief asks; reuse, don't duplicate. Change existing code only where the brief lists it, keeping its behaviour. No comments unless the logic is non-obvious; no commented-out code, TODOs or debug logs; never drop validation or error handling to save lines. Unclear point, new package or change outside the task → stop and return a QUESTION. Never edit tests to make them pass. Run `npm run lint`, `npm run typecheck` and `npm run build` in `Client/` once, or `npm run typecheck` and `npm run build` in `Server/`; no test runs. Run `graphify update .` after changes. No commits, no secrets.

**qa**: Invoke the karpathy-guidelines skill first. Check the change against the brief, the acceptance criteria and the docs, not the code. Where a test setup exists (Vitest, Playwright E2E, `tests/support/`), write tests there: success path, each rule, error and edge cases (disconnects, reconnects, own token, empty and large files), and cleanup of listeners/timers/workers. Run lint, type-check, build and the full suite once; report failures only. For transfer-engine changes run `npm run bench` and compare with docs/Benchmarks.md. Where no tests exist yet, do the manual two-window check and compare the downloaded file. Any existing check that now fails is a defect. Review uncommitted changes (on re-check: only the unstaged fix diff): nothing beyond the brief, no unlisted changes to existing code, no duplication, no needless comments, Engineering principles met. Write results and numbered defects (steps, expected, actual, file hint) in the progress file's QA section; after PASS, shrink it to one line. Never weaken an assertion; a flaky test is a defect.

**architect**: Review only; never edit code. Run lint, type-check, build and the full suite once, and smoke-test the item's main flow (two browsers, send a file, chat): `npm run e2e` once 4.2 A lands; until then `BENCH_SIZES=1 BENCH_RUNS=1 BENCH_LABEL=smoke npm run bench` (one real transfer; delete `bench/results/smoke.*` after) plus a manual chat check. Check against the docs and ADRs: every acceptance criterion covered or explained; consistency (naming, event names, frame types, error codes, single source of truth); backward compatibility for the server; security basics (no SDP/ICE/token logging, no secrets, no packages with advisories); memory and performance (Engineering principles); simplicity. Write APPROVED or numbered findings in the progress file.

**docs**: Update the docs the item touches, per the Docs rules: move planned → current, mark ADRs *Accepted* / *Superseded*, tick the roadmap item, fix line anchors, add bench numbers to Benchmarks.md if measured. Change only what the item changed.

## Stop on user decisions

- A step that needs a user decision (QA or agent QUESTIONS, a conflict between docs and code, a change to existing behaviour or a protocol change) is a hard stop. Don't start the next agent until the user answers.
- Ask at the moment it comes up, as the only thing in the reply, with a recommended answer. Never bury it in a report.
- After an agent returns, put its QUESTIONS first, before the status.
- Never write "see chat" in the progress file. List each question under "Decisions & answers" with the status "Open", and block the next step while any are Open.
