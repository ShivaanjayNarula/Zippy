# CLAUDE.md

Guide for Claude Code (and humans) working in this repository.

## What Zippy is

Browser-to-browser file sharing. A small Socket.io **signaling server** introduces two browsers; files and chat then go **directly between the browsers** over a WebRTC data channel (`simple-peer`). The server never sees file bytes. There is no database.

- Live client: Vercel (`zippy-two.vercel.app` is hard-coded in share links; `zippy-iota.vercel.app` appears only in a commented-out server line; not settled yet). Server: Docker on Render free tier (cold starts).
- GitHub: https://github.com/ShivaanjayNarula/Zippy

## Docs are the source of truth

Read the relevant doc before changing behaviour, and **update it in the same PR**.

| Doc | Use it for |
|---|---|
| [docs/ROADMAP.md](docs/ROADMAP.md) | The improvement plan. Every item has an ID (`1.1`, `2.4`, `B2` …), acceptance criteria and a recommended order |
| [docs/Architecture.md](docs/Architecture.md) | How it works now (§1–8) and the target design (§9) |
| [docs/API.md](docs/API.md) | Socket.io events, data channel messages, planned v2 protocol (§7) |
| [docs/Events.md](docs/Events.md) | Every event with file:line, sequence diagrams, planned v2 flows (§6) |
| [docs/Technical_Decisions.md](docs/Technical_Decisions.md) | ADRs. 001–012 describe today's code; 013+ are *Proposed* for the plan |
| [docs/Database.md](docs/Database.md) | In-memory server and browser state (no DB) |
| [docs/PRD.md](docs/PRD.md) | User stories, requirements, targets, release plan |
| [docs/Benchmarks.md](docs/Benchmarks.md) | How transfer speed and memory are measured, and the results (baseline v0.1; "after" numbers once 1.1–1.4 land) |

Each doc separates **current (v0.1)** from **planned** sections. When a PR implements something planned: move it into the "current" section, mark the ADR *Accepted* (and the old one *Superseded*), and tick the roadmap item. File links in docs use line anchors (`ShareCard.tsx#L120`); fix them when code moves.

## Working agreement

- **One roadmap item → one GitHub issue → one PR.** Don't bundle items. Issues #1–#33 (and newer ones for items added later) map to roadmap items (each item in ROADMAP.md links its issue); [#34](https://github.com/ShivaanjayNarula/Zippy/issues/34) tracks them in the recommended order. Tick it when a PR merges.
- Branch: `<type>/<id>-<slug>`, e.g. `perf/1.1-binary-chunks`. Never commit straight to `main`.
- Issue title: `[<id>] <title>`. PR body: `Closes #<n>`, what changed, how it was tested, which docs were updated.
- Labels: `phase-1`…`phase-5`, `bug`/`perf`/`security`/`feature`/`tooling`/`docs`, `client`/`server`/`infra`.
- Follow the **recommended order** in ROADMAP.md. Done: renames, hygiene and dead-code removal (5.1, 5.2, 5.5), CI skeleton (4.3 part 1), baseline benchmarks (4.5 A), bugs B1/B3/B4. Next: security patches (5.4 A, 2.6 A), bugs B5/B6/B7/B9, accessible names (4.6), E2E smoke (4.2 A), then 1.0 (one peer module), then unit tests and CI guards (4.1 A, 4.3 B) before the rest of Phase 1. The server moves to TypeScript (2.1) before 1.5.
- `gh` must be logged in (`gh auth login`) before creating issues or PRs.

## Engineering principles: no duplication, optimised by default

These are review criteria for every PR, not nice-to-haves.

**Don't duplicate**
- Before writing a helper, component, type or constant, search the repo for an existing one and reuse or extend it. If two places need the same logic, extract it once and import it; don't copy it.
- One source of truth for shared values: chunk size, protocol version, frame types, ICE config, share-URL builder, error codes. Each lives in one module and both sides import it.
- Client and server share socket event names and payload types from one place (ROADMAP 2.1), not two hand-kept copies.
- Peer setup exists once: one `createPeer()` with one data handler, used by caller and callee (ROADMAP 1.0).
- One toast system (`react-hot-toast` via `AppToaster`), one loading indicator (`LoadingDots`), one shimmer button. Don't add `_v2` copies of components; add a prop instead.
- Delete dead code rather than leaving it "for later": unused components, unused deps, unused socket events. Git history keeps it.

**Optimise**
- Never put file bytes through JSON, and never hold a whole file in memory. Stream, respect backpressure, and keep memory bounded (Phase 1).
- Keep per-chunk work off React state. Throttle progress, speed and ETA updates (≤ ~10/s, e.g. `requestAnimationFrame`) and keep them in a small component so the whole card doesn't re-render.
- CPU-heavy work (hashing) runs in a Web Worker.
- Heavy visual effects (`tsparticles`, `framer-motion` backgrounds) load lazily with `next/dynamic` and never block `/share`. Add a dependency only if nothing in the repo or platform already does the job, and check its bundle cost.
- Clean up every listener, timer, worker and object URL in effect cleanup. No leaks on reconnect or unmount.
- Performance claims need numbers: run `npm run bench` (ROADMAP 4.5) for transfer-engine changes and compare with the baseline in [docs/Benchmarks.md](docs/Benchmarks.md) in the PR.

## Layout

```
Client/   Next.js 14 App Router, React 18, TS strict, Tailwind, shadcn/ui (new-york), deployed to Vercel
  app/layout.tsx       Root layout: ThemeProvider, Navbar, AppToaster
  app/AppToaster.tsx   The only toast outlet (react-hot-toast) + Render cold-start notice
  app/share/page.tsx   /share route: <Suspense><SocketProvider><Share/></SocketProvider></Suspense>
  app/SocketProvider.tsx  Socket context: socket.io client, nanoid(10) token, shared peer
  app/ShareCard.tsx    Core logic: signaling, peer setup, file send/receive (~480 lines)
  app/receiveWorker.ts Web Worker that collects received chunks into a Blob
  app/FileUpload.tsx, FileUploadButton.tsx, FileDownload.tsx, truncate.ts
  app/Chat.tsx         Chat over the same data channel
  app/ShareLink.tsx    Share dialog with link + QR code; buildShareUrl() is the only place share URLs are made
  components/ui/       shadcn primitives + Aceternity-style effects (copied-in source); LoadingDots in dots.tsx
  tests/support/       Playwright helpers shared by bench and E2E: SharePage (selectors), test files, browser settings
  bench/               Transfer benchmark (Playwright); results in bench/results/
  playwright.config.ts Starts server + production client; projects: bench (E2E is added in 4.2)
Server/   Express + Socket.io 4 signaling server, one file: index.js (~110 lines), Dockerfile
docs/     Project documentation (see above); docs/superpowers/plans/ holds implementation plans for upcoming items
```

Path alias: `@/*` → `Client/*`.

## Commands

```bash
# Client (http://localhost:3000)
cd Client && npm install
npm run dev
npm run lint           # must report 0 errors (warnings are allowed for now)
npm run typecheck      # tsc --noEmit
npm run build          # also runs lint and fails on lint errors
npm run bench          # transfer benchmark: builds + starts client and server, needs Google Chrome; see docs/Benchmarks.md

# Server (http://localhost:8000)
cd Server && npm install
npm start              # runs nodemon (also in Docker, see ROADMAP 2.7)
curl localhost:8000/   # "hello from server"
```

Env: `Client/.env` (git-ignored) needs `NEXT_PUBLIC_SOCKET_SERVER_URL=http://localhost:8000`. The server reads `PORT` (default 8000). CORS is hard-coded in `Server/index.js`: Express gets `["*"]` (matches nothing), Socket.io gets `"*"` (allows every origin). Moving to `CORS_ORIGINS`, ROADMAP 2.3.

CI ([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs on every PR and on pushes to `main`: client `npm ci` → lint → type-check → build; server `npm ci` → `node --check`. Run the same commands locally before pushing. **No tests exist yet** (Vitest + Playwright are planned, 4.1/4.2). To check a change by hand: run both apps, open `/share` in two browser windows, connect one to the other's token, accept, send a file, and compare the downloaded file.

Use Node 22+ locally (Node 20 is end-of-life; Docker/CI move to 24 LTS in 5.4). The README's "Node v14" is wrong.

## Gotchas

- The root `.gitignore` covers `.DS_Store`, `.idea/`, `.env*` and `node_modules/`. Never commit an `.env`; add a `.env.example` instead.
- `simple-peer` may hand text messages to `on("data")` as a `Buffer`. Don't tell control messages from file bytes by `typeof`; the v2 protocol uses a 1-byte frame type (ADR-013).
- The current wire format JSON-encodes bytes (`Array.from(uint8)`), there is no backpressure, and the receiver holds the whole file in memory. That's Phase 1, not a style issue to fix in passing.
- Peers use `trickle: false`. The caller's ICE config (dead/demo TURN, no STUN) replaces simple-peer's default; the callee passes none and gets simple-peer's default STUN. Phase 1.5.
- Known bugs in the code today: see B2 and B5–B10 in ROADMAP.md (upload while disconnected or twice corrupts the received file, download before the file is complete, connecting to your own token, chat history across sessions, copy on non-secure origins, missed registration). Also the worker uses chunk size 16 000 vs the sender's 16 384, so receive progress stops short of 100% (≈ 97% computed, 92–97% observed; ROADMAP 1.1 counts bytes instead).
- The server trusts the `socketId` sent by the client and logs full SDP (contains IPs). Never add logging of SDP, ICE candidates or tokens.
- Client and server deploy separately: protocol changes must be backward compatible on the server for one release, and the server deploys first.
- Toasts: `react-hot-toast` only, through the single `<AppToaster />` in the root layout. Don't mount another `<Toaster />`; it would show every toast twice.
- `components/ui/` is copied shadcn/Aceternity code. Prefer composing it over rewriting it, and delete anything that becomes unused.
- Existing duplication to remove, not copy: `callUser` and `acceptUser` in `ShareCard.tsx` repeat the same `data`/`close`/`error` handlers (fixed by ROADMAP 1.0).
- Dependencies: `npm audit --omit=dev` reports critical/high advisories in both packages. ROADMAP 5.4 A fixes what patch/minor updates can; Next.js's own advisories need the major upgrade in 5.4 B. Don't add packages with known advisories.
