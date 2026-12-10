# Graph Report - Zippy  (2026-12-10)

## Corpus Check
- 82 files · ~48,398 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 8 file(s) not represented in the graph (top: (none) 6, .ico 1, .jsonc 1)

## Summary
- 678 nodes · 1124 edges · 54 communities (35 shown, 19 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 50 edges (avg confidence: 0.83)
- Token cost: 290,805 input · 0 output

## Graph Freshness
- Built from commit: `b41d9af7`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- Share UI Components
- SharePage
- Roadmap revision implementation plan
- CI Workflow
- Signaling Server
- dependencies
- Client Dev Tooling
- layout.tsx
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
- Product Goals and Roadmap
- Throughput and Native Peer
- Socket Registry State
- readAndSendChunk
- Client npm Scripts
- Binary Frames
- Client/package.json
- Tests CI and Shared Types
- Protocol v2 Target
- Next Config
- PostCSS Config
- Scaling and State
- Receive Worker
- eslint
- AGENTS.md
- transfer.bench.ts
- PeakMemory
- ci.yml
- CORS and Deployment
- Unused Room Events
- Bench Methodology
- updates
- smoke.spec.ts
- app/page.tsx
- @playwright/test
- createProgressStore
- UI Events Inventory
- Wake Lock Item
- Repo Hygiene Item
- Rename Files Item
- B9 Copy Bug
- ADR-010 UI Stack
- ProgressStore
- @radix-ui/react-dialog
- @radix-ui/react-label
- knip@^6.55.0

## God Nodes (most connected - your core abstractions)
1. `cn()` - 39 edges
2. `ShareCard()` - 31 edges
3. `react` - 28 edges
4. `SharePage` - 24 edges
5. `Button` - 19 edges
6. `compilerOptions` - 16 edges
7. `with` - 14 edges
8. `runOnce()` - 12 edges
9. `ShareLink()` - 11 edges
10. `scripts` - 11 edges

## Surprising Connections (you probably didn't know these)
- `/graphify skill trigger` --semantically_similar_to--> `graphify usage rule`  [INFERRED] [semantically similar]
  .claude/CLAUDE.md → CLAUDE.md
- `Zippy-Client README` --semantically_similar_to--> `Zippy README (P2P file sharing app)`  [INFERRED] [semantically similar]
  Client/README.md → README.md
- `Simplicity first` --semantically_similar_to--> `Engineering principles: no duplication, optimised by default`  [INFERRED] [semantically similar]
  .claude/skills/karpathy-guidelines/SKILL.md → CLAUDE.md
- `Findings F1-F25 (doc/code inconsistencies)` --conceptually_related_to--> `docs/ as source of truth`  [INFERRED]
  docs/superpowers/plans/2026-12-07-roadmap-revision.md → CLAUDE.md
- `Revised roadmap order` --conceptually_related_to--> `One roadmap item, one issue, one branch, one PR`  [INFERRED]
  docs/superpowers/plans/2026-12-07-roadmap-revision.md → CLAUDE.md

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

## Communities (54 total, 19 thin omitted)

### Community 0 - "Share UI Components"
Cohesion: 0.06
Nodes (65): Chat(), copyText(), FileDownload(), fileDownloadProps, FileUpload(), fileUploadProps, fileUploadBtn, FileUploadBtn() (+57 more)

### Community 1 - "SharePage"
Cohesion: 0.13
Nodes (3): runOnce(), pair(), SharePage

### Community 2 - "Roadmap revision implementation plan"
Cohesion: 0.05
Nodes (41): /graphify skill trigger, Karpathy guidelines, Main-session workflow and agent roles (developer, qa, architect, docs), docs/ as source of truth, Gotchas (JSON-encoded bytes, no backpressure, trickle false, ICE per side), graphify usage rule, Known bugs B2 and B5-B10, Repo layout (Client, Server, docs) (+33 more)

### Community 3 - "CI Workflow"
Cohesion: 0.07
Nodes (42): defaults, env, name, runs-on, steps, run, env, name (+34 more)

### Community 4 - "Signaling Server"
Cohesion: 0.06
Nodes (35): cors, dotenv, express, nodemon, socket.io, allowedOrigins, app, cors (+27 more)

### Community 5 - "dependencies"
Cohesion: 0.10
Nodes (20): dependencies, class-variance-authority@^0.7.1, file-saver@^2.0.5, framer-motion@^11.18.2, lucide-react@^0.577.0, nanoid@^6.0.2, qrcode.react@^4.2.0, @radix-ui/react-progress@^1.2.2 (+12 more)

### Community 6 - "Client Dev Tooling"
Cohesion: 0.10
Nodes (19): devDependencies, jscpd@^5.4.3, rolldown@^1.4.0, @types/file-saver@^2.0.7, @types/node@^24.19.4, @types/react@^19.3.3, @types/react-dom@^19.3.0, @types/simple-peer@^9.11.9 (+11 more)

### Community 7 - "layout.tsx"
Cohesion: 0.17
Nodes (12): AppToaster(), inter, metadata, RootLayout(), Navbar(), ThemeProvider(), next@^16.5.1, next-themes@^0.4.6 (+4 more)

### Community 8 - "Data Channel Transfer Protocol"
Cohesion: 0.11
Nodes (20): Binary frames (0x01 control, 0x02 data), v2 control messages (hello, file-offer, file-accept, ack, file-end, file-verified), Data channel JSON protocol (v0.1), useSocket client context API, v0.1 file transfer pipeline (JSON chunks), receiveWorker Web Worker, ShareCard component, SocketProvider context (+12 more)

### Community 9 - "TypeScript Config"
Cohesion: 0.11
Nodes (18): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+10 more)

### Community 10 - "protocol.ts"
Cohesion: 0.13
Nodes (17): createPeer(), ICE_SERVERS, PeerConnection, ControlInput, ControlMessage, decodeFrame(), DistributiveOmit, encodeControl() (+9 more)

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

### Community 18 - "Product Goals and Roadmap"
Cohesion: 0.30
Nodes (12): API Reference doc, Architecture doc, Benchmarks doc, Database doc, Events doc, Product Requirements Document: Zippy, Goals G1-G4, Release plan v0.1.x to v1.0 (+4 more)

### Community 19 - "Throughput and Native Peer"
Cohesion: 0.31
Nodes (8): Success metrics and targets, Throughput target 20 MB/s (3x v0.1 baseline 6.7 MB/s), 1.2 Backpressure, 1.6 Replace simple-peer with native peer module, 4.5 Benchmarks, ADR-002 simple-peer as WebRTC wrapper, ADR-014 Sender backpressure, ADR-022 Native RTCPeerConnection instead of simple-peer

### Community 20 - "Socket Registry State"
Cohesion: 0.25
Nodes (8): details event, Socket.io API (v0.1), Signaling server (Express + Socket.io), Planned in-memory server state (code maps, rate limits), Reconnect registration race, uniqueIdMap (token to socket registry), userIdMap (socket to token), Socket.io event catalogue

### Community 22 - "Client npm Scripts"
Cohesion: 0.18
Nodes (11): scripts, bench, build, dev, dup, e2e, knip, lint (+3 more)

### Community 23 - "Binary Frames"
Cohesion: 0.29
Nodes (7): 1.1 Send raw bytes, not JSON, 3.5 Transfer speed and time remaining, 5.6 Bundle and render performance, ADR-005 JSON-encoded chunks, ADR-007 Web Worker for chunk reassembly, ADR-013 Binary frames with typed control envelope, Frame format: 1-byte type tag (0x01 control, 0x02 data), FRAME_SIZE 16 KiB

### Community 24 - "Client/package.json"
Cohesion: 0.14
Nodes (13): clsx@^2.1.1, @radix-ui/react-icons@^1.3.2, @radix-ui/react-slot@^1.1.0, postcss@^8, engines, node, name, private (+5 more)

### Community 25 - "Tests CI and Shared Types"
Cohesion: 0.33
Nodes (6): 2.1 Migrate server to TypeScript, 4.1 Unit and integration tests (Vitest), 4.3 GitHub Actions CI, 5.5 Remove dead and duplicate code, shared/protocol.ts single source of truth, ADR-020 Testing and CI stack

### Community 26 - "Protocol v2 Target"
Cohesion: 0.50
Nodes (4): v2 error codes, Planned protocol v2, Local docker compose stack (client, server, coturn), Target architecture after improvement plan

### Community 31 - "eslint"
Cohesion: 0.40
Nodes (4): eslint@^9.39.5, eslint-config-next@^16.5.1, eslint, eslint-config-next

### Community 33 - "transfer.bench.ts"
Cohesion: 0.14
Nodes (10): markdownTable(), median(), RunResult, RUNS, Side, SIZES_MB, Status, DIR (+2 more)

### Community 34 - "PeakMemory"
Cohesion: 0.22
Nodes (4): PeakMemory, run, treeRss(), openSide()

### Community 35 - "ci.yml"
Cohesion: 0.18
Nodes (10): concurrency, cancel-in-progress, group, name, on, pull_request, push, permissions (+2 more)

### Community 39 - "updates"
Cohesion: 0.15
Nodes (12): minor-and-patch, dependency-name, update-types, update-types, interval, updates, directory, groups (+4 more)

### Community 40 - "smoke.spec.ts"
Cohesion: 0.31
Nodes (6): expectDownloadMatches(), newPeer(), openPeers(), Peers, test, sha256OfStream()

### Community 41 - "app/page.tsx"
Cohesion: 0.15
Nodes (14): SiteFooter(), Home(), BackgroundBeams, ParticlesProps, SparklesCore(), TypewriterEffectSmooth(), renderWords(), @tsparticles/engine@^3.5.0 (+6 more)

### Community 42 - "@playwright/test"
Cohesion: 0.32
Nodes (5): @playwright/test@^1.65.2, CLIENT_PORT, SERVER_PORT, webrtcLaunchOptions, @playwright/test

### Community 43 - "createProgressStore"
Cohesion: 0.38
Nodes (3): createProgressStore(), flush(), publish()

## Knowledge Gaps
- **70 isolated node(s):** `UX flow: landing, share, pair, transfer`, `2.8 Security headers`, `B6 Download before file complete`, `ADR-003 Socket.io for signaling`, `2.5 Rate limiting` (+65 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 260 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **19 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `@playwright/test` connect `@playwright/test` to `smoke.spec.ts`, `transfer.bench.ts`, `Client/package.json`?**
  _High betweenness centrality (0.075) - this node is a cross-community bridge._
- **What connects `UX flow: landing, share, pair, transfer`, `2.8 Security headers`, `B6 Download before file complete` to the rest of the system?**
  _70 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Share UI Components` be split into smaller, more focused modules?**
  _Cohesion score 0.058435255290234904 - nodes in this community are weakly interconnected._
- **Why does `react` connect `Share UI Components` to `Client/package.json`, `app/page.tsx`, `dependencies`, `layout.tsx`?**
  _High betweenness centrality (0.049) - this node is a cross-community bridge._
- **Should `SharePage` be split into smaller, more focused modules?**
  _Cohesion score 0.1341991341991342 - nodes in this community are weakly interconnected._
- **Why does `SharePage` connect `SharePage` to `smoke.spec.ts`, `transfer.bench.ts`, `@playwright/test`?**
  _High betweenness centrality (0.021) - this node is a cross-community bridge._
- **Should `Roadmap revision implementation plan` be split into smaller, more focused modules?**
  _Cohesion score 0.050170068027210885 - nodes in this community are weakly interconnected._