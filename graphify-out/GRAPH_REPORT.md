# Graph Report - Zippy  (2026-12-22)

## Corpus Check
- 164 files · ~107,126 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 10 file(s) not represented in the graph (top: (none) 7, .ico 1, .jsonc 1)

## Summary
- 1181 nodes · 2211 edges · 93 communities (65 shown, 28 thin omitted)
- Extraction: 95% EXTRACTED · 5% INFERRED · 0% AMBIGUOUS · INFERRED: 111 edges (avg confidence: 0.84)
- Token cost: 290,805 input · 0 output

## Graph Freshness
- Built from commit: `d22542d9`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- compilerOptions
- pair
- 1.0 One Peer Module implementation plan
- with
- Server/package.json
- dependencies
- Client Dev Tooling
- cn
- Data Channel Transfer Protocol
- TypeScript Config
- protocol.ts
- shadcn Config
- Requirements and UX Items
- Server Hardening Items
- Peer Module and ICE
- Tailwind Config
- Signaling Events
- Receive Streaming and Integrity
- Zippy Roadmap
- Throughput and Native Peer
- Socket Registry State
- sink.ts
- Client npm Scripts
- Binary Frames
- react
- Tests CI and Shared Types
- Protocol v2 Target
- Next Config
- PostCSS Config
- Scaling and State
- runOnce
- steps
- AGENTS.md
- ShareLink.tsx
- createHasher
- ci.yml
- CORS and Deployment
- Unused Room Events
- Bench Methodology
- updates
- batch.spec.ts
- createProgressStore
- playwright.config.ts
- UI Events Inventory
- Wake Lock Item
- Repo Hygiene Item
- Rename Files Item
- B9 Copy Bug
- ADR-010 UI Stack
- SharePage
- server
- client
- ShareCard
- e2e
- on
- folder.ts
- server.ts
- zippy-download-sw.js
- @playwright/test
- @radix-ui/react-slot
- shared/protocol.ts
- react
- FileDownload.tsx
- ShareCard.tsx
- ops.test.ts
- shared/package.json
- Button
- logging.test.ts
- server.test.ts
- codes.test.ts
- bundle-report.mjs
- bundleReport.test.ts
- eslint
- useKeepAlive.test.ts
- resume.spec.ts
- Roadmap revision implementation plan
- transfer.bench.ts
- createFailureLimit
- Karpathy guidelines
- layout.tsx
- Zippy README (P2P file sharing app)
- WebRTC data channel (simple-peer)
- Benchmarks doc
- Goals G1-G4

## God Nodes (most connected - your core abstractions)
1. `SharePage` - 60 edges
2. `ShareCard()` - 60 edges
3. `cn()` - 39 edges
4. `react` - 30 edges
5. `@playwright/test` - 24 edges
6. `Button` - 23 edges
7. `pair()` - 20 edges
8. `stubSavePicker()` - 17 edges
9. `createServer()` - 16 edges
10. `compilerOptions` - 16 edges

## Surprising Connections (you probably didn't know these)
- `Zippy-Client README` --semantically_similar_to--> `Zippy README (P2P file sharing app)`  [INFERRED] [semantically similar]
  Client/README.md → README.md
- `Simplicity first` --semantically_similar_to--> `Engineering principles: no duplication, optimised by default`  [INFERRED] [semantically similar]
  .claude/skills/karpathy-guidelines/SKILL.md → CLAUDE.md
- `/graphify skill trigger` --semantically_similar_to--> `graphify usage rule`  [INFERRED] [semantically similar]
  .claude/CLAUDE.md → CLAUDE.md
- `API Reference doc` --references--> `Zippy Backend Server README`  [EXTRACTED]
  docs/API.md → Server/README.md
- `Transfer benchmark baseline v0.1` --rationale_for--> `Engineering principles: no duplication, optimised by default`  [INFERRED]
  Client/bench/results/baseline-v0.1.md → CLAUDE.md

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Planned v2 transfer protocol (frames, control messages, flow)** — docs_api_binary_frames_v2, docs_api_control_messages_v2, docs_events_file_transfer_v2_flow, docs_architecture_target_transfer_pipeline [EXTRACTED 0.95]
- **Baseline v0.1 benchmark size results** — client_bench_results_baseline_v0_1_10mb, client_bench_results_baseline_v0_1_100mb, client_bench_results_baseline_v0_1_1gb [EXTRACTED 1.00]
- **Karpathy coding guideline principles** — _claude_skills_karpathy_guidelines_skill_think_first, _claude_skills_karpathy_guidelines_skill_simplicity, _claude_skills_karpathy_guidelines_skill_surgical, _claude_skills_karpathy_guidelines_skill_goal_driven [EXTRACTED 1.00]
- **Phase 1 transfer engine items (1.0-1.4) build in sequence** — docs_roadmap_1_0, docs_roadmap_1_1, docs_roadmap_1_2, docs_roadmap_1_3, docs_roadmap_1_4 [EXTRACTED 1.00]
- **Roadmap revision decisions shaping the v2 protocol** — docs_superpowers_plans_2026_12_07_roadmap_revision_d3_ice_socket, docs_superpowers_plans_2026_12_07_roadmap_revision_d4_protocol, docs_superpowers_plans_2026_12_07_roadmap_revision_d5_frame_size, docs_superpowers_plans_2026_12_07_roadmap_revision_d6_progress_store, docs_superpowers_plans_2026_12_07_roadmap_revision_d7_shared_types [EXTRACTED 1.00]
- **Items implementing ADR-018 server hardening** — docs_roadmap_2_1, docs_roadmap_2_3, docs_roadmap_2_4, docs_roadmap_2_5, docs_roadmap_2_6, docs_roadmap_2_7 [EXTRACTED 1.00]
- **Server in-memory registry maps** — docs_database_uniqueidmap, docs_database_useridmap, docs_database_userroommap [EXTRACTED 1.00]
- **v0.1 ADRs replaced by proposed ADRs** — docs_technical_decisions_adr_005, docs_technical_decisions_adr_006, docs_technical_decisions_adr_007, docs_technical_decisions_adr_009 [EXTRACTED 1.00]
- **v0.1 signaling handshake** — docs_api_details_event, docs_api_send_signal_event, docs_api_signaling_event, docs_api_accept_signal_event, docs_api_callaccepted_event [EXTRACTED 1.00]

## Communities (93 total, 28 thin omitted)

### Community 0 - "compilerOptions"
Cohesion: 0.13
Nodes (13): extends, include, compilerOptions, esModuleInterop, module, moduleResolution, outDir, rootDir (+5 more)

### Community 1 - "pair"
Cohesion: 0.15
Nodes (9): peer(), midTransfer(), peer(), peers(), open(), QR, randomFile(), stubSavePicker() (+1 more)

### Community 2 - "1.0 One Peer Module implementation plan"
Cohesion: 0.19
Nodes (10): 100 MB: 6.7 MB/s, receiver peak 343 MiB, 10 MB: 6.1 MB/s, 1 GB: 4.9 MB/s, receiver peak 1379 MiB, Transfer benchmark baseline v0.1, createPeer() and PeerConnection (lib/transfer/peer.ts), E2E smoke tests (4.2 A) pinning transfer and chat, 1.0 One Peer Module implementation plan, SharePage Playwright helper (+2 more)

### Community 3 - "with"
Cohesion: 0.18
Nodes (11): with, args, cache, cache-dependency-path, fail, key, lycheeVersion, name (+3 more)

### Community 4 - "Server/package.json"
Cohesion: 0.06
Nodes (40): cors, dotenv, express, nodemon, socket.io, @types/cors, @types/express, author (+32 more)

### Community 5 - "dependencies"
Cohesion: 0.06
Nodes (33): dependencies, class-variance-authority@^0.7.1, clsx@^2.1.1, framer-motion@^11.18.2, lucide-react@^0.577.0, nanoid@^6.0.2, qrcode.react@^4.2.0, @radix-ui/react-dialog@^1.3.2 (+25 more)

### Community 6 - "Client Dev Tooling"
Cohesion: 0.10
Nodes (27): devDependencies, jscpd@^5.4.3, knip@^6.55.0, @playwright/test@^1.65.2, postcss@^8, rolldown@^1.4.0, @types/node@^24.19.4, @types/react@^19.3.3 (+19 more)

### Community 7 - "cn"
Cohesion: 0.21
Nodes (11): SiteFooter(), BackgroundBeams, Home(), SparklesCore, StaticHeadline(), TypewriterEffectSmooth, words, BackgroundBeams (+3 more)

### Community 8 - "Data Channel Transfer Protocol"
Cohesion: 0.11
Nodes (20): Binary frames (0x01 control, 0x02 data), v2 control messages (hello, file-offer, file-accept, ack, file-end, file-verified), Data channel JSON protocol (v0.1), useSocket client context API, v0.1 file transfer pipeline (JSON chunks), receiveWorker Web Worker, ShareCard component, SocketProvider context (+12 more)

### Community 9 - "TypeScript Config"
Cohesion: 0.10
Nodes (19): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+11 more)

### Community 10 - "protocol.ts"
Cohesion: 0.08
Nodes (25): createPeer(), pc(), PeerConnection, ControlInput, ControlMessage, decodeFrame(), DistributiveOmit, encodeControl() (+17 more)

### Community 11 - "shadcn Config"
Cohesion: 0.12
Nodes (16): aliases, components, hooks, lib, ui, utils, rsc, $schema (+8 more)

### Community 12 - "Requirements and UX Items"
Cohesion: 0.13
Nodes (16): Functional requirements FR-1 to FR-37, Non-functional requirements, UX flow: landing, share, pair, transfer, 2.8 Security headers, 3.8 Safety code, 3.9 Decline and busy, 4.2 End-to-end tests (Playwright), 4.6 Accessible names and stable selectors (+8 more)

### Community 13 - "Server Hardening Items"
Cohesion: 0.15
Nodes (16): R3/Q4 Canonical domain undecided (zippy-two vs zippy-iota), R7 v2 protocol incompatible with v0.1, Risks and open questions, 2.2 Fix userRoomMap leak, 2.4 Validate inputs and report errors, 2.5 Rate limiting, 2.6 Structured logging, 2.7 Health check, graceful shutdown, production start (+8 more)

### Community 14 - "Peer Module and ICE"
Cohesion: 0.20
Nodes (10): 1.0 One peer module (createPeer), 1.5 ICE servers: STUN, TURN from env, trickle ICE, 2.3 CORS allowlist from env, 4.4 docker-compose, B10 Missed token registration, B2 Duplicate listeners, B8 Chat history across sessions, ADR-006 Non-trickle ICE (+2 more)

### Community 15 - "Tailwind Config"
Cohesion: 0.20
Nodes (8): tailwindcss-animate@^1.0.7, tailwindcss@^3.4.19, colors, config, {
  default: flattenColorPalette,
}, defaultTheme, tailwindcss, tailwindcss-animate

### Community 16 - "Signaling Events"
Cohesion: 0.20
Nodes (9): accept-signal event, callAccepted event, decline / declined events, ice-servers event (ack with fresh TURN credentials), send-signal event, signal event (v2, replaces send-signal/accept-signal), signaling event, Connection lifecycle (offer/answer via server) (+1 more)

### Community 17 - "Receive Streaming and Integrity"
Cohesion: 0.29
Nodes (10): Target personas, User stories US-1 to US-24, 1.3 Stream received files to disk, 1.4 SHA-256 integrity check, 3.1 Multiple files and folders with a queue, 3.2 Pause, resume, cancel, resume after drop, 3.6 PWA (optional), ADR-015 Stream received files to disk (+2 more)

### Community 18 - "Zippy Roadmap"
Cohesion: 0.47
Nodes (9): API Reference doc, Architecture doc, Database doc, Events doc, Product Requirements Document: Zippy, Release plan v0.1.x to v1.0, Zippy Roadmap, Recommended order (+1 more)

### Community 19 - "Throughput and Native Peer"
Cohesion: 0.31
Nodes (8): Success metrics and targets, Throughput target 20 MB/s (3x v0.1 baseline 6.7 MB/s), 1.2 Backpressure, 1.6 Replace simple-peer with native peer module, 4.5 Benchmarks, ADR-002 simple-peer as WebRTC wrapper, ADR-014 Sender backpressure, ADR-022 Native RTCPeerConnection instead of simple-peer

### Community 20 - "Socket Registry State"
Cohesion: 0.25
Nodes (8): details event, Socket.io API (v0.1), Signaling server (Express + Socket.io), Planned in-memory server state (code maps, rate limits), Reconnect registration race, uniqueIdMap (token to socket registry), userIdMap (socket to token), Socket.io event catalogue

### Community 21 - "sink.ts"
Cohesion: 0.06
Nodes (27): ACK_BYTES, activeWorker(), cleanPath(), DirectoryPicker, openDirectorySink(), openFileSystemSink(), openMemorySink(), openServiceWorkerSink() (+19 more)

### Community 22 - "Client npm Scripts"
Cohesion: 0.17
Nodes (12): scripts, bench, build, bundle:report, dev, dup, e2e, knip (+4 more)

### Community 23 - "Binary Frames"
Cohesion: 0.29
Nodes (7): 1.1 Send raw bytes, not JSON, 3.5 Transfer speed and time remaining, 5.6 Bundle and render performance, ADR-005 JSON-encoded chunks, ADR-007 Web Worker for chunk reassembly, ADR-013 Binary frames with typed control envelope, Frame format: 1-byte type tag (0x01 control, 0x02 data), FRAME_SIZE 16 KiB

### Community 24 - "react"
Cohesion: 0.15
Nodes (15): page(), Share(), ShootingStars, StarsBackground, SocketProvider(), DELAYS, LoadingDots(), LoadingDotsProps (+7 more)

### Community 25 - "Tests CI and Shared Types"
Cohesion: 0.33
Nodes (6): 2.1 Migrate server to TypeScript, 4.1 Unit and integration tests (Vitest), 4.3 GitHub Actions CI, 5.5 Remove dead and duplicate code, shared/protocol.ts single source of truth, ADR-020 Testing and CI stack

### Community 26 - "Protocol v2 Target"
Cohesion: 0.50
Nodes (4): v2 error codes, Planned protocol v2, Local docker compose stack (client, server, coturn), Target architecture after improvement plan

### Community 30 - "runOnce"
Cohesion: 0.15
Nodes (12): openSide(), runOnce(), expectFrozen(), percentOf(), startMidTransfer(), acceptedAndMidFile(), percent(), expectSavedMatches() (+4 more)

### Community 31 - "steps"
Cohesion: 0.44
Nodes (9): steps, steps, steps, steps, if, name, run, uses (+1 more)

### Community 33 - "ShareLink.tsx"
Cohesion: 0.20
Nodes (14): copyText(), CopyToClipboard(), buildShareUrl(), nativeShare(), noopSubscribe(), QRCodeSVG, ShareLink(), ShareQr() (+6 more)

### Community 34 - "createHasher"
Cohesion: 0.09
Nodes (12): createHasher(), flush(), post(), release(), Hasher, chain, hasher, HashRequest (+4 more)

### Community 35 - "ci.yml"
Cohesion: 0.18
Nodes (10): concurrency, cancel-in-progress, group, name, runs-on, jobs, guards, name (+2 more)

### Community 39 - "updates"
Cohesion: 0.15
Nodes (12): minor-and-patch, dependency-name, update-types, update-types, interval, updates, directory, groups (+4 more)

### Community 40 - "batch.spec.ts"
Cohesion: 0.12
Nodes (21): expectDownloads(), finishSavedBatch(), midBatch(), pairedPeers(), peer(), sha256OfStream(), smallFiles(), clearSavedFiles() (+13 more)

### Community 42 - "createProgressStore"
Cohesion: 0.28
Nodes (3): createProgressStore(), flush(), publish()

### Community 43 - "playwright.config.ts"
Cohesion: 0.38
Nodes (5): CLIENT_PORT, e2eProject, SERVER_PORT, firefoxLaunchOptions, webrtcLaunchOptions

### Community 50 - "SharePage"
Cohesion: 0.08
Nodes (6): offerBatch(), sendFolder(), reconnect(), pairByTyping(), peer(), SharePage

### Community 51 - "server"
Cohesion: 0.29
Nodes (7): defaults, run, server, working-directory, defaults, name, runs-on

### Community 53 - "client"
Cohesion: 0.33
Nodes (6): env, name, runs-on, NEXT_PUBLIC_SOCKET_SERVER_URL, NEXT_TELEMETRY_DISABLED, client

### Community 55 - "ShareCard"
Cohesion: 0.06
Nodes (57): ShareCard(), abortIncoming(), acceptBatch(), acceptOffer(), acceptUser(), act(), callUser(), cancelTransfer() (+49 more)

### Community 56 - "e2e"
Cohesion: 0.40
Nodes (5): env, name, runs-on, CI, e2e

### Community 57 - "on"
Cohesion: 0.50
Nodes (4): on, pull_request, push, branches

### Community 59 - "folder.ts"
Cohesion: 0.18
Nodes (11): Entry, entryFile(), filesFromDrop(), folderOf(), PickedFile, pickedFromList(), readAll(), walk() (+3 more)

### Community 62 - "server.ts"
Cohesion: 0.20
Nodes (14): CODE_EXPIRY_MS, CODE_LOOKUP_FAIL_LIMIT, CODE_LOOKUP_WINDOW_MS, MAX_CONSECUTIVE_DROPS, MAX_SOCKETS_PER_IP, parseCorsOrigins(), parseIceServers(), SIGNAL_BUCKET_SIZE (+6 more)

### Community 65 - "@playwright/test"
Cohesion: 0.18
Nodes (12): csp, newPeer(), offerAndAccept(), openPeers(), Peers, sendCorruptedAndExpectDamage(), test, corruptNextDataFrame() (+4 more)

### Community 67 - "shared/protocol.ts"
Cohesion: 0.13
Nodes (14): AcceptSignalPayload, CallAcceptedPayload, DeclinedPayload, DeclinePayload, DeclineReason, DetailsPayload, ErrorCode, ErrorPayload (+6 more)

### Community 68 - "react"
Cohesion: 0.23
Nodes (9): LettersPullUp, Navbar(), LettersPullUp(), getSnapshot(), query(), subscribe(), useLowMotion(), next@^16.5.1 (+1 more)

### Community 69 - "FileDownload.tsx"
Cohesion: 0.09
Nodes (25): BatchDownload(), BatchView, FileDownload(), fileDownloadProps, formatSize(), IncomingPhase, UNITS, FileUpload() (+17 more)

### Community 70 - "ShareCard.tsx"
Cohesion: 0.26
Nodes (13): ERROR_TOASTS, Pauser, PendingOffer, Side, Card, CardContent, CardDescription, CardFooter (+5 more)

### Community 71 - "ops.test.ts"
Cohesion: 0.13
Nodes (8): Chat(), SocketContext, useSocket(), children, Client, clients, ClientToServerEvents, ServerToClientEvents

### Community 73 - "Button"
Cohesion: 0.24
Nodes (11): fileUploadBtn, FileUploadBtn(), ThemeButton(), Button, ButtonProps, buttonVariants, Input, InputProps (+3 more)

### Community 74 - "logging.test.ts"
Cohesion: 0.16
Nodes (6): pino, pino@^10.4.0, logger, LEVELS, setup(), sockets

### Community 75 - "server.test.ts"
Cohesion: 0.20
Nodes (8): createTokenBucket(), Client, client(), clients, Err, start(), wait(), IceServersResponse

### Community 76 - "codes.test.ts"
Cohesion: 0.13
Nodes (15): createCodes(), drop(), Entry, isCode(), randomCode(), MAX_EXPIRED_CODES, createServer(), isId() (+7 more)

### Community 77 - "bundle-report.mjs"
Cohesion: 0.29
Nodes (6): budget, kb(), rows, share, stats, table

### Community 78 - "bundleReport.test.ts"
Cohesion: 0.24
Nodes (3): PeakMemory, run, treeRss()

### Community 80 - "eslint"
Cohesion: 0.40
Nodes (4): eslint@^9.39.5, eslint-config-next@^16.5.1, eslint, eslint-config-next

### Community 81 - "useKeepAlive.test.ts"
Cohesion: 0.13
Nodes (11): startKeepAlive(), acquire(), onVisible(), useKeepAlive(), fakeSentinel(), fakeTarget(), Handler, KEYS (+3 more)

### Community 82 - "resume.spec.ts"
Cohesion: 0.21
Nodes (11): dropAndExpectLost(), droppedMidFile(), expectResumedOffset(), page(), peers(), code(), peer(), sameCode() (+3 more)

### Community 83 - "Roadmap revision implementation plan"
Cohesion: 0.18
Nodes (11): docs/ as source of truth, One roadmap item, one issue, one branch, one PR, D10 decline and busy (3.9), D4 protocol messages introduced per item, D5 FRAME_SIZE 16 KiB incl. 1-byte type, D6 throttled progress store (progress.ts), D7 shared/protocol.ts shared types, Findings F1-F25 (doc/code inconsistencies) (+3 more)

### Community 84 - "transfer.bench.ts"
Cohesion: 0.13
Nodes (12): markdownTable(), median(), RunResult, RUNS, Side, SIZES_MB, Status, DIR (+4 more)

### Community 87 - "Karpathy guidelines"
Cohesion: 0.25
Nodes (5): /graphify skill trigger, Karpathy guidelines, Main-session workflow and agent roles (developer, qa, architect, docs), graphify usage rule, Progress files and CLAUDE.local.md task inputs

### Community 88 - "layout.tsx"
Cohesion: 0.16
Nodes (11): AppToaster(), inter, metadata, RootLayout(), ThemeProvider(), APP_DESCRIPTION, APP_NAME, next-themes@^0.4.6 (+3 more)

### Community 90 - "Zippy README (P2P file sharing app)"
Cohesion: 0.25
Nodes (8): Repo layout (Client, Server, docs), Socket.io signaling server, Zippy (browser-to-browser file sharing), Zippy-Client README, NEXT_PUBLIC_SOCKET_SERVER_URL env variable, Technologies: Next.js, WebRTC, Socket.io, React, Tailwind, Aceternity and Shadcn, Zippy README (P2P file sharing app), Zippy Backend Server README

### Community 91 - "WebRTC data channel (simple-peer)"
Cohesion: 0.29
Nodes (7): Gotchas (JSON-encoded bytes, no backpressure, trickle false, ICE per side), Known bugs B2 and B5-B10, WebRTC data channel (simple-peer), Bugs B2, B8, B10 fixed by 1.0, Socket and peer listener lifecycle (onSocketConnect, onSignaling, onCallAccepted), React StrictMode double-listener risk, New roadmap items (B5-B10, 1.6, 2.8, 3.7, 3.8, 3.9, 4.6, 5.7)

## Knowledge Gaps
- **69 isolated node(s):** `UX flow: landing, share, pair, transfer`, `2.8 Security headers`, `B6 Download before file complete`, `ADR-003 Socket.io for signaling`, `2.5 Rate limiting` (+64 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 435 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **28 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `@playwright/test` connect `@playwright/test` to `pair`, `Client Dev Tooling`, `batch.spec.ts`, `playwright.config.ts`, `wakeServer.spec.ts`, `resume.spec.ts`, `SharePage`, `transfer.bench.ts`?**
  _High betweenness centrality (0.117) - this node is a cross-community bridge._
- **What connects `UX flow: landing, share, pair, transfer`, `2.8 Security headers`, `B6 Download before file complete` to the rest of the system?**
  _69 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `compilerOptions` be split into smaller, more focused modules?**
  _Cohesion score 0.13333333333333333 - nodes in this community are weakly interconnected._
- **Why does `react` connect `Button` to `ShareLink.tsx`, `react`, `FileDownload.tsx`, `ShareCard.tsx`, `cn`, `ops.test.ts`, `Client Dev Tooling`, `dependencies`, `useKeepAlive.test.ts`, `react`, `layout.tsx`?**
  _High betweenness centrality (0.064) - this node is a cross-community bridge._
- **Should `pair` be split into smaller, more focused modules?**
  _Cohesion score 0.14855072463768115 - nodes in this community are weakly interconnected._
- **Why does `SharePage` connect `SharePage` to `pair`, `@playwright/test`, `batch.spec.ts`, `wakeServer.spec.ts`, `resume.spec.ts`, `transfer.bench.ts`, `runOnce`?**
  _High betweenness centrality (0.052) - this node is a cross-community bridge._
- **Should `Server/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.06219512195121951 - nodes in this community are weakly interconnected._