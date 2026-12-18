| Variant | Round | Connect (s) | Time (s) | MB/s | Sender peak +MiB | Receiver peak +MiB | Status |
|---|---|---|---|---|---|---|---|
| before | 1 | 7.34 | 10.17 | 9.83 | 106 | 109 | ok |
| after | 1 | 2.59 | 10.08 | 9.92 | 127 | 115 | ok |
| before | 2 | 7.3 | 10.5 | 9.52 | 86 | 90 | ok |
| after | 2 | 2.59 | 10.27 | 9.74 | 131 | 116 | ok |
| before | 3 | 7.28 | 10.2 | 9.8 | 81 | 111 | ok |
| after | 3 | 1.97 | 10.33 | 9.68 | 69 | 71 | ok |
| before | 4 | 7.29 | 10.07 | 9.93 | 59 | 28 | ok |
| after | 4 | 1.96 | 10.38 | 9.63 | 112 | 93 | ok |
| before | 5 | 7.65 | 10.36 | 9.65 | 116 | 94 | ok |
| after | 5 | 2.11 | 10.47 | 9.55 | 59 | 66 | ok |

| Variant | Completed | Connect (s, median) | Time (s, median) | MB/s (median) | Sender peak +MiB (median) | Receiver peak +MiB (median) |
|---|---|---|---|---|---|---|
| before | 5/5 | 7.3 | 10.2 | 9.8 | 86 | 94 |
| after | 5/5 | 2.11 | 10.33 | 9.68 | 112 | 93 |

Environment: Darwin 24.6.0 (arm64), Apple M2, 8 GiB, node v24.5.0, chrome 159.0.8154.58, 2026-12-18T19:03:13.223Z. interleaved A/B, 5 rounds x 1 run x 100 MB; before = 0f1058d + this branch bench harness (worktree), after = perf/1.5-ice-trickle uncommitted; commit field is base commit
