# Test Report — Rubik's Cube Solver (practice set)

Measured 2026-11-30 with the kit's own scorer
(`program/scorer/score.ts`, `MAKEFUN_OUTPUT_DIR` / `MAKEFUN_REFERENCE_DIR` /
`MAKEFUN_SCORES_DIR`), on the kit's practice set
(`practice/input/i001`–`i010`, reference `practice/reference/manifest.json`).
Solver run as `node main.ts` (Node v24.22.1 locally; grading runs Node 22).

## Score

| Version | Total score | Solved | Average moves |
|---|---|---|---|
| Total 17 with a 1.4 million-node budget | **662,198** | 10 / 10 | 19.5 |
| Previous submission | 649,343 | 10 / 10 | 19.7 |
| House baseline (two-phase 1.0.0) | 564,967 | 10 / 10 | 21.6 |

The total-17 attempt reduced `i001` from 18 to 16 moves, increasing the
overall score by **12,855 points** over the previous submission.

## Per-cube results

Par is the scramble length minus 2. The scorer multiplies each cube's
`200 + 800 × min(1, par / moves)²` points by 1,000 for the table below.
The overall score is the rounded mean of the unrounded scaled scores.

| Cube | Scramble | Par | Moves | Points | Solution |
|---|---|---|---|---|---|
| i001 | 16 | 14 | 16 | 812,500 | B2 U B2 L D L2 U2 B L2 B2 D2 F2 B2 D' F2 D2 |
| i002 | 17 | 15 | 20 | 650,000 | B L2 U2 B U' R2 D2 R' U' D2 R' F' B2 D' R2 L2 U' R2 U' D |
| i003 | 16 | 14 | 20 | 592,000 | D F2 R' B U2 R U' L2 U' F2 L B' F2 U2 B2 U D' B2 L2 U |
| i004 | 16 | 14 | 21 | 555,556 | U2 B' R2 L F' R' U' F2 D F' L B' U' D2 F2 R2 D2 R2 U F2 D |
| i005 | 18 | 16 | 19 | 767,313 | F' U F B2 L2 D' B2 D' B' D' R' F2 U D L2 F2 U2 B2 D' |
| i006 | 16 | 14 | 20 | 592,000 | U R2 L' F' R2 L' U' D2 R2 B2 D L R2 F2 D F2 D L2 F2 D' |
| i007 | 16 | 14 | 20 | 592,000 | R F L' U' R F' R' B U F2 U2 F' U' F2 U R2 F2 L2 U2 D' |
| i008 | 17 | 15 | 19 | 698,615 | F2 U R' U L' U2 L F2 B L' F D' F2 D R2 U' B2 R2 U2 |
| i009 | 18 | 16 | 20 | 712,000 | D B L' F2 B R F U R D B R U L2 U R2 F2 D L2 U' |
| i010 | 17 | 15 | 20 | 650,000 | B R' U2 F L2 D2 F2 D2 F2 U B' R' L2 U' R2 F2 U' B2 D F2 |

The kit scorer verified all 10 solutions on each run.

## Runtime, memory, size

| Run | Whole-set wall time | Peak RSS |
|---|---:|---:|
| 1 | 40.056 s | 121.05 MiB (123,956 KiB) |
| 2 | 38.750 s | 121.15 MiB (124,060 KiB) |

Wall time includes Node startup, table generation, and solving all 10
cubes. Scoring ran afterward. The slower run finished 19.944 s below
the 60 s limit, and both runs stayed under the 512 MB memory limit.

`main.ts`, `README.md`, and `LICENSE` total 26,171 bytes. The solver
generates all lookup tables at run time.

## Determinism

The two practice runs produced byte-identical solution files and scorer
files (`diff -r` clean for both directory pairs). Fixed node counts bound
each search attempt.

## Total-17 budget

In earlier tests, a 1 million-node budget yielded 649,343 points. A
diagnostic run found `i001`'s 16-move solution at node 1,378,089 under the
total-17 limit. The 1.4 million-node budget is shared across both phases
of the total-17 attempt and applies to every cube.

## Known limits

- The practice solutions range from 16 to 21 moves. Each cube has a
  solution of at most its scramble length, which ranges from 16 to 18.
- After exhausting the attempts through total 22, the fallback searches
  up to 24 moves with an 8 million-node budget.
