# Test Report — Rubik's Cube Solver (practice set)

Measured 2026-11-30 with the kit's own scorer
(`program/scorer/score.ts`, `MAKEFUN_OUTPUT_DIR` / `MAKEFUN_REFERENCE_DIR` /
`MAKEFUN_SCORES_DIR`), on the kit's practice set
(`practice/input/i001`–`i010`, reference `practice/reference/manifest.json`).
Solver run as `node main.ts` (Node v24.22.1 locally; grading runs Node 22).

## Score

| | Total score | Solved | Average moves |
|---|---|---|---|
| This solver | **649,343** | 10 / 10 | 19.7 |
| House baseline (two-phase 1.0.0) | 564,967 | 10 / 10 | 21.6 |

The solver beats the baseline by **84,376 points (+14.9%)**. A reward
requires strictly beating the baseline; this clears it with margin.

## Per-cube results

Par is the scramble length minus 2. Points per cube are
200 + 800 · min(1, par/moves)², times 100 in the scorer's total.

| Cube | Scramble | Par | Moves | Points | Solution |
|---|---|---|---|---|---|
| i001 | 16 | 14 | 18 | 683,951 | B2 U B2 L D R2 F2 B2 R2 L2 D2 B R2 B2 U2 D' F2 D2 |
| i002 | 17 | 15 | 20 | 650,000 | B L2 U2 B U' R2 D2 R' U' D2 R' F' B2 D' R2 L2 U' R2 U' D |
| i003 | 16 | 14 | 20 | 592,000 | D F2 R' B U2 R U' L2 U' F2 L B' F2 U2 B2 U D' B2 L2 U |
| i004 | 16 | 14 | 21 | 555,556 | U2 B' R2 L F' R' U' F2 D F' L B' U' D2 F2 R2 D2 R2 U F2 D |
| i005 | 18 | 16 | 19 | 767,313 | F' U F B2 L2 D' B2 D' B' D' R' F2 U D L2 F2 U2 B2 D' |
| i006 | 16 | 14 | 20 | 592,000 | U R2 L' F' R2 L' U' D2 R2 B2 D L R2 F2 D F2 D L2 F2 D' |
| i007 | 16 | 14 | 20 | 592,000 | R F L' U' R F' R' B U F2 U2 F' U' F2 U R2 F2 L2 U2 D' |
| i008 | 17 | 15 | 19 | 698,615 | F2 U R' U L' U2 L F2 B L' F D' F2 D R2 U' B2 R2 U2 |
| i009 | 18 | 16 | 20 | 712,000 | D B L' F2 B R F U R D B R U L2 U R2 F2 D L2 U' |
| i010 | 17 | 15 | 20 | 650,000 | B R' U2 F L2 D2 F2 D2 F2 U B' R' L2 U' R2 F2 U' B2 D F2 |

Every solution was verified by the kit scorer (`pass: true` for all 10)
and independently replayed through the kit's own `Cube` checker
(`program/scorer/checker/cube.mjs`): all 10 reach the solved state.

## Runtime, memory, size

- **Wall time, whole set: ~17.5 s** (local VM, 1.5 shared CPUs). The
  grading limit is 60 s for the set on 1 CPU — this leaves roughly a 3×
  margin. Table generation takes ~1.2 s of that; the rest is search.
- **Peak memory: ~117 MB RSS**, well under the 512 MB limit.
- **Repository size: 26,352 bytes total** (main.ts 22,927 + README 2,356 +
  LICENSE 1,069) — far under the 1 MiB limit. No lookup data is shipped;
  all tables are generated at run time.

## Determinism

The program was run twice on the same practice set; the two output trees
were byte-identical (`diff -r` clean). The search is limited by node
budgets only — it never reads the clock, randomness, or the environment to
steer the search — so the same input always produces the same output.

## How the numbers were reached

- First working version (fixed move order): 579,126, ~3.3 s — already
  above the baseline, but only by ~14k.
- Larger node budgets: 608,858, ~10.7 s.
- Best-first move ordering (both phases, heuristic-ordered): 662,198,
  ~24.6 s — the best score, but too close to the 60 s wall.
- Dropping the total-17 attempt (it never succeeded within budget on the
  practice set) and keeping the ordering: **649,343, ~17.5 s** — the
  shipped balance. The 16-move solution a bigger budget found for i001
  (+~128k points) was deliberately given up for the time margin.

## Known limits

- The solver is a Kociemba two-phase search, not an optimal solver: it
  finds 19–21 move solutions where the optimum is ≤ 18. Shorter solutions
  would need either much larger node budgets (too slow for the 60 s wall)
  or symmetry reduction in phase 1 (not implemented).
- If a hidden cube's two-phase length exceeds 22, the fallback searches
  to 24 moves with an 8M-node budget; that path was not exercised by the
  practice set.
