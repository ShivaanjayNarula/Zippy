# CLAUDE.md

Guide for Claude Code (and humans) working in this repository.

## What Zippy is

Browser-to-browser file sharing. A small Socket.io **signaling server** introduces two browsers; files and chat then go **directly between the browsers** over a WebRTC data channel (`simple-peer`). The server never sees file bytes. There is no database.

- Live client: Vercel (`zippy-iota.vercel.app` in CORS, `zippy-two.vercel.app` in share links; not settled yet). Server: Docker on Render free tier (cold starts).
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

Each doc separates **current (v0.1)** from **planned** sections. When a PR implements something planned: move it into the "current" section, mark the ADR *Accepted* (and the old one *Superseded*), and tick the roadmap item. File links in docs use line anchors (`ShareCard.tsx#L120`); fix them when code moves.

## Working agreement

- **One roadmap item → one GitHub issue → one PR.** Don't bundle items. Issues #1–#33 map to roadmap items (each item in ROADMAP.md links its issue); [#34](https://github.com/ShivaanjayNarula/Zippy/issues/34) tracks them in the recommended order. Tick it when a PR merges.
- Branch: `<type>/<id>-<slug>`, e.g. `perf/1.1-binary-chunks`. Never commit straight to `main`.
- Issue title: `[<id>] <title>`. PR body: `Closes #<n>`, what changed, how it was tested, which docs were updated.
- Labels: `phase-1`…`phase-5`, `bug`/`perf`/`security`/`feature`/`tooling`/`docs`, `client`/`server`/`infra`.
- Follow the **recommended order** in ROADMAP.md: renames, hygiene and dead-code removal (5.1, 5.2, 5.5), then the CI skeleton (4.3), then **baseline benchmarks (4.5 A) before any Phase 1 change**, then bug fixes, then 1.0 (one peer module) before the rest of Phase 1.
- `gh` must be logged in (`gh auth login`) before creating issues or PRs.

## Engineering principles: no duplication, optimised by default

These are review criteria for every PR, not nice-to-haves.

**Don't duplicate**
- Before writing a helper, component, type or constant, search the repo for an existing one and reuse or extend it. If two places need the same logic, extract it once and import it; don't copy it.
- One source of truth for shared values: chunk size, protocol version, frame types, ICE config, share-URL builder, error codes. Each lives in one module and both sides import it.
- Client and server share socket event names and payload types from one place (ROADMAP 2.1), not two hand-kept copies.
- Peer setup exists once: one `createPeer()` with one data handler, used by caller and callee (ROADMAP 1.0).
- One toast system (`react-hot-toast`), one loading indicator, one shimmer button. Don't add `_v2` copies of components; add a prop instead.
- Delete dead code rather than leaving it "for later": unused components, unused deps, unused socket events. Git history keeps it.

**Optimise**
- Never put file bytes through JSON, and never hold a whole file in memory. Stream, respect backpressure, and keep memory bounded (Phase 1).
- Keep per-chunk work off React state. Throttle progress, speed and ETA updates (≤ ~10/s, e.g. `requestAnimationFrame`) and keep them in a small component so the whole card doesn't re-render.
- CPU-heavy work (hashing) runs in a Web Worker.
- Heavy visual effects (`tsparticles`, `framer-motion` backgrounds) load lazily with `next/dynamic` and never block `/share`. Add a dependency only if nothing in the repo or platform already does the job, and check its bundle cost.
- Clean up every listener, timer, worker and object URL in effect cleanup. No leaks on reconnect or unmount.
- Performance claims need numbers: run the benchmark harness (ROADMAP 4.5) for transfer-engine changes and put before/after in the PR.

## Layout

```
Client/   Next.js 14 App Router, React 18, TS strict, Tailwind, shadcn/ui (new-york), deployed to Vercel
  app/share/page.tsx   /share route: <Suspense><SP><Share/></SP></Suspense>
  app/SP.tsx           Socket context: socket.io client, nanoid(10) token, shared peer  (→ SocketProvider.tsx in 5.2)
  app/ShareCard.tsx    Core logic: signaling, peer setup, file send/receive (~480 lines)
  app/w.ts             Web Worker that collects received chunks into a Blob     (→ receiveWorker.ts)
  app/FU.tsx, FUButton.tsx, FD.tsx, f.ts                                       (→ FileUpload, FileUploadButton, FileDownload, truncate)
  app/Chat.tsx         Chat over the same data channel
  app/ShareLink.tsx    Share dialog with link + QR code (QR already exists)
  components/ui/       shadcn primitives + Aceternity-style effects (copied-in source)
Server/   Express + Socket.io 4 signaling server, one file: index.js (~110 lines), Dockerfile
docs/     Project documentation (see above)
```

Path alias: `@/*` → `Client/*`.

## Commands

```bash
# Client (http://localhost:3000)
cd Client && npm install
npm run dev
npm run build          # ESLint is skipped during builds (next.config.mjs), so also run:
npm run lint
npx tsc --noEmit

# Server (http://localhost:8000)
cd Server && npm install
npm start              # runs nodemon (also in Docker, see ROADMAP 2.7)
curl localhost:8000/   # "hello from server"
```

Env: `Client/.env` (git-ignored) needs `NEXT_PUBLIC_SOCKET_SERVER_URL=http://localhost:8000`. The server reads `PORT` (default 8000). CORS origins are hard-coded in `Server/index.js` (moving to `CORS_ORIGINS`, ROADMAP 2.3).

**No tests exist yet** (Vitest + Playwright are planned, 4.1/4.2). To check a change by hand: run both apps, open `/share` in two browser windows, connect one to the other's token, accept, send a file, and compare the downloaded file.

Use Node 22+ locally (Node 20 is end-of-life; Docker/CI move to 24 LTS in 5.4). The README's "Node v14" is wrong.

## Gotchas

- **`Server/.git` is a stale nested repo.** Run git from the repo root, or you'll be in the wrong repository. Removed in 5.1.
- No root `.gitignore` yet: don't commit `.DS_Store`, `.idea/`, or any `.env`. The tracked file `DS_Store` (no dot) is junk to be deleted in 5.1.
- `simple-peer` may hand text messages to `on("data")` as a `Buffer`. Don't tell control messages from file bytes by `typeof`; the v2 protocol uses a 1-byte frame type (ADR-013).
- The current wire format JSON-encodes bytes (`Array.from(uint8)`), there is no backpressure, and the receiver holds the whole file in memory. That's Phase 1, not a style issue to fix in passing.
- Peers use `trickle: false` and only the caller has ICE servers (dead/demo TURN). Phase 1.5.
- Known bugs in the code today: `const [setname] = useState()` crashes on file-info (B1); duplicate socket and peer listeners (B2); a global Enter key handler in `Chat` (B3); the worker uses chunk size 16 000 vs the sender's 16 384.
- The server trusts the `socketId` sent by the client and logs full SDP (contains IPs). Never add logging of SDP, ICE candidates or tokens.
- Client and server deploy separately: protocol changes must be backward compatible on the server for one release, and the server deploys first.
- Two toast systems coexist: shadcn `Toaster` (load notice only) and `react-hot-toast` (everything else). Use `react-hot-toast` for app messages.
- `components/ui/` is copied shadcn/Aceternity code. Prefer composing it over rewriting it. Several files there are unused or duplicated (`compare`, `cover`, `indieCard`, `hover-border-gradient`, `dropdown-menu`, `dots2`, `shimmerButton2`; `Dots_v3` is defined in both `dots.tsx` and `dotsv3.tsx`). These are removed in ROADMAP 5.5, so don't build on them.
- Existing duplication to remove, not copy: `callUser` and `acceptUser` in `ShareCard.tsx` repeat the same `data`/`close`/`error` handlers; the share URL is hard-coded three times in `ShareLink.tsx`.
