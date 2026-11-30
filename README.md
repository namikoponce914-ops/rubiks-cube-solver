# Rubik's Cube Solver

A from-scratch Kociemba two-phase solver for the make.fun bounty
**"Build the best Rubik's Cube solver"** (`rubiks-cube-solver-01-run-20261129`).

## Run

```sh
node /bot/main.ts
```

No install step, no network, no dependencies — only Node's built-in `fs`
and `path` modules. Runs under Node 22 (type stripping; the file is plain
JavaScript in a `.ts` file, no type syntax).

- Input: `/input/<id>/cube.txt` — one 54-letter facelet string per cube,
  Kociemba order, faces U, R, F, D, L, B.
- Output: `/output/<id>/solution.txt` — blank-separated moves in the
  half-turn metric (`U`, `U2`, `U'` each count as one move). The program
  creates the `/output/<id>/` directories itself.

For local testing the input/output directories can be overridden with the
`MAKEFUN_INPUT_DIR` / `MAKEFUN_OUTPUT_DIR` environment variables (the same
convention the kit's scorer uses). The search itself never reads the clock,
randomness, or the environment: node budgets alone limit it, so two runs on
the same set write byte-identical output.

## How it works

A cubie model (corner/edge permutation + orientation) is projected onto
Kociemba's coordinates:

- Phase 1: corner twist (2,187), edge flip (2,048), UD-slice position (495).
  Phase 1 ends in subgroup G1: twist 0, flip 0, and the four slice edges in
  their home slots (combination index 494).
- Phase 2: corner permutation (40,320), UD-edge permutation (40,320),
  slice-edge permutation (24), using only U/D quarter turns and R/L/F/B
  half turns.

All move tables and all four pruning tables are built at run time by
applying the moves to representative states and by breadth-first search, so
the repository ships no lookup data. The search is iterative deepening on
the total length (18 → 22 moves, then a fallback to 24) with a fixed node
budget per length. At every node the moves are tried best-first, ordered by
the child's pruning-table heuristic, using fixed scratch buffers so no
arrays are allocated inside the search.

## Results

Practice set: **649,343 / 1,000,000** (baseline two-phase 1.0.0: 564,967).
All 10 cubes solved, average 19.7 moves. Full numbers in `TEST_REPORT.md`.

## Files

- `main.ts` — the whole solver (single file, ~23 KB)
- `LICENSE` — MIT
- `README.md` — this file
- `TEST_REPORT.md` — practice-set results and how they were measured
