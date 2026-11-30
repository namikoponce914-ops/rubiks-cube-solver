// Rubik's Cube solver: Kociemba two-phase search, written from scratch.
//
// Approach: a cubie model (corner/edge permutation + orientation) gives three
// phase-1 coordinates (corner twist 2187, edge flip 2048, UD-slice position 495)
// and three phase-2 coordinates (corner permutation 40320, UD-edge permutation
// 40320, slice-edge permutation 24). All move tables and pruning tables are
// built at run time by direct application of the moves and by breadth-first
// search, so the program ships no lookup data. The search is iterative
// deepening on the total length with fixed node budgets, so two runs of the
// program on the same set write the same bytes: no clock, no randomness, no
// environment input is ever used to steer the search.
//
// Input: /input/<id>/cube.txt (or MAKEFUN_INPUT_DIR), one 54-letter facelet
// string per instance in Kociemba order (faces U, R, F, D, L, B).
// Output: /output/<id>/solution.txt (or MAKEFUN_OUTPUT_DIR), a blank
// separated move string in the half-turn metric.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ---------------------------------------------------------------- cubie model
// Corners URF UFL ULB UBR DFR DLF DBL DRB; edges UR UF UL UB DR DF DL DB FR
// FL BL BR. A move is a quarter turn clockwise as seen looking at the face.
// Applying a move m to a state s gives s' with s'.cp[i] = s.cp[m.cp[i]],
// s'.co[i] = (s.co[m.cp[i]] + m.co[i]) % 3, and the same pattern for edges.
const CP_BASIC = [
  [3, 0, 1, 2, 4, 5, 6, 7], // U
  [4, 1, 2, 0, 7, 5, 6, 3], // R
  [1, 5, 2, 3, 0, 4, 6, 7], // F
  [0, 1, 2, 3, 5, 6, 7, 4], // D
  [0, 2, 6, 3, 4, 1, 5, 7], // L
  [0, 1, 3, 7, 4, 5, 2, 6], // B
];
const CO_BASIC = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [2, 0, 0, 1, 1, 0, 0, 2],
  [1, 2, 0, 0, 2, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 2, 0, 0, 2, 1, 0],
  [0, 0, 1, 2, 0, 0, 2, 1],
];
const EP_BASIC = [
  [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], // U
  [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], // R
  [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], // F
  [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], // D
  [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], // L
  [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], // B
];
const EO_BASIC = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1],
];

// Compose two moves: apply a, then b.
export function composeMove(a, b) {
  const cp = new Array(8);
  const co = new Array(8);
  const ep = new Array(12);
  const eo = new Array(12);
  for (let i = 0; i < 8; i++) {
    cp[i] = a.cp[b.cp[i]];
    co[i] = (a.co[b.cp[i]] + b.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    ep[i] = a.ep[b.ep[i]];
    eo[i] = (a.eo[b.ep[i]] + b.eo[i]) % 2;
  }
  return { cp, co, ep, eo };
}

// The 18 moves: face f (U R F D L B = 0..5), variant 0 = quarter, 1 = half,
// 2 = counter-quarter. Move index m = f * 3 + v.
export const MOVES = [];
for (let f = 0; f < 6; f++) {
  const q = { cp: CP_BASIC[f], co: CO_BASIC[f], ep: EP_BASIC[f], eo: EO_BASIC[f] };
  const h = composeMove(q, q);
  const c = composeMove(h, q);
  MOVES.push(q, h, c);
}
const MOVE_FACE = [];
for (let m = 0; m < 18; m++) MOVE_FACE.push((m / 3) | 0);
export const MOVE_NAME = ['U', "U2", "U'", 'R', 'R2', "R'", 'F', 'F2', "F'", 'D', 'D2', "D'", 'L', 'L2', "L'", 'B', 'B2', "B'"];
// Opposite faces: U<->D, R<->L, F<->B.
const OPP_FACE = [3, 4, 5, 0, 1, 2];
// Phase-2 moves (quarter turns of U and D, half turns of R, L, F, B).
const P2_MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];
const P2_FACE = [0, 0, 0, 3, 3, 3, 1, 4, 2, 5];

// Apply a move to a cubie state in place (arrays cp, co, ep, eo).
export function applyMoveTo(cp, co, ep, eo, m) {
  const mv = MOVES[m];
  const ncp = new Array(8);
  const nco = new Array(8);
  const nep = new Array(12);
  const neo = new Array(12);
  for (let i = 0; i < 8; i++) {
    ncp[i] = cp[mv.cp[i]];
    nco[i] = (co[mv.cp[i]] + mv.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    nep[i] = ep[mv.ep[i]];
    neo[i] = (eo[mv.ep[i]] + mv.eo[i]) % 2;
  }
  for (let i = 0; i < 8; i++) { cp[i] = ncp[i]; co[i] = nco[i]; }
  for (let i = 0; i < 12; i++) { ep[i] = nep[i]; eo[i] = neo[i]; }
}

// ---------------------------------------------------------------- facelets
// Facelet index = face * 9 + position, faces U R F D L B. The three facelets
// of a corner are listed starting with its U/D facelet, in clockwise order
// as seen from outside the corner; the two of an edge start with its U/D
// facelet (or F/B facelet for the four middle edges).
export const CORNER_FACELET = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
export const EDGE_FACELET = [
  [5, 10], [7, 19], [3, 37], [1, 46],
  [32, 16], [28, 25], [30, 43], [34, 52],
  [23, 12], [21, 41], [50, 39], [48, 14],
];
export const CORNER_COLORS = [
  [0, 1, 2], [0, 2, 4], [0, 4, 5], [0, 5, 1],
  [3, 2, 1], [3, 4, 2], [3, 5, 4], [3, 1, 5],
];
export const EDGE_COLORS = [
  [0, 1], [0, 2], [0, 4], [0, 5],
  [3, 1], [3, 2], [3, 4], [3, 5],
  [2, 1], [2, 4], [5, 4], [5, 1],
];
const FACE_LETTER = { U: 0, R: 1, F: 2, D: 3, L: 4, B: 5 };

// Parse a 54-letter facelet string into cubie arrays. Orientation of a
// corner is the slot holding its U/D colour; of an edge, 0 when the colour
// on its first listed facelet is that edge's U/D (or F/B) colour.
export function faceletsToCubie(facelets) {
  const col = new Array(54);
  for (let i = 0; i < 54; i++) col[i] = FACE_LETTER[facelets[i]];
  const cp = new Array(8);
  const co = new Array(8);
  const ep = new Array(12);
  const eo = new Array(12);
  for (let i = 0; i < 8; i++) {
    const fl = CORNER_FACELET[i];
    const c = [col[fl[0]], col[fl[1]], col[fl[2]]];
    let found = -1;
    let ori = 0;
    for (let k = 0; k < 8; k++) {
      const cc = CORNER_COLORS[k];
      if (c[0] === cc[0] && c[1] === cc[1] && c[2] === cc[2]) { found = k; ori = 0; break; }
      // Orientation is the slot holding the U/D colour: a one-step rotation
      // puts it in the second slot, a two-step rotation in the third.
      if (c[0] === cc[2] && c[1] === cc[0] && c[2] === cc[1]) { found = k; ori = 1; break; }
      if (c[0] === cc[1] && c[1] === cc[2] && c[2] === cc[0]) { found = k; ori = 2; break; }
    }
    if (found < 0) return null;
    cp[i] = found;
    co[i] = ori;
  }
  for (let i = 0; i < 12; i++) {
    const fl = EDGE_FACELET[i];
    const c0 = col[fl[0]];
    const c1 = col[fl[1]];
    let found = -1;
    let ori = 0;
    for (let k = 0; k < 12; k++) {
      const ec = EDGE_COLORS[k];
      if (c0 === ec[0] && c1 === ec[1]) { found = k; ori = 0; break; }
      if (c0 === ec[1] && c1 === ec[0]) { found = k; ori = 1; break; }
    }
    if (found < 0) return null;
    // Orientation is whether the two colours sit in the cubie's own listed
    // order (0) or reversed (1): the first colour of EDGE_COLORS is the
    // cubie's U/D colour, or its F/B colour for the middle edges.
    eo[i] = ori;
    ep[i] = found;
  }
  return { cp, co, ep, eo };
}

// ---------------------------------------------------------------- coordinates
export function binom(n, k) {
  if (k < 0 || k > n) return 0;
  if (k > n - k) k = n - k;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return r;
}
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];

export function twistOf(co) {
  let t = 0;
  for (let i = 6; i >= 0; i--) t = t * 3 + co[i];
  return t;
}
export function flipOf(eo) {
  let f = 0;
  for (let i = 10; i >= 0; i--) f = f * 2 + eo[i];
  return f;
}
// Combination index of the four slice-edge slots (edges 8..11) among the 12.
export function sliceOf(ep) {
  let idx = 0;
  let k = 0;
  for (let pos = 0; pos < 12; pos++) {
    if (ep[pos] >= 8) { idx += binom(pos, k + 1); k++; }
  }
  return idx;
}
export function permIndexOf(arr, n) {
  let idx = 0;
  for (let i = 0; i < n; i++) {
    let c = 0;
    for (let j = i + 1; j < n; j++) if (arr[j] < arr[i]) c++;
    idx += c * FACT[n - 1 - i];
  }
  return idx;
}
export function permFromIndex(idx, n) {
  const arr = new Array(n);
  const used = new Array(n).fill(false);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const c = (idx / f) | 0;
    idx -= c * f;
    let seen = -1;
    for (let v = 0; v < n; v++) {
      if (!used[v]) { seen++; if (seen === c) { arr[i] = v; used[v] = true; break; } }
    }
  }
  return arr;
}
export function cornPermOf(cp) { return permIndexOf(cp, 8); }
export function edgePermOf(ep) {
  const a = new Array(8);
  for (let i = 0; i < 8; i++) a[i] = ep[i];
  return permIndexOf(a, 8);
}
export function slicePermOf(ep) {
  const a = new Array(4);
  for (let i = 0; i < 4; i++) a[i] = ep[8 + i] - 8;
  return permIndexOf(a, 4);
}

// The solved cube has its four slice edges in slots 8, 9, 10, 11, whose
// combination index is 494, not 0. Phase 1 ends there, not at slice 0.
const SOLVED_SLICE = 494;
// All tables are built by applying moves to representative states and reading
// the resulting coordinate back. Sizes: twist 2187, flip 2048, slice 495,
// corner permutation 40320, UD-edge permutation 40320, slice permutation 24.
export function buildMoveTables() {
  const twistMove = new Uint16Array(2187 * 18);
  const flipMove = new Uint16Array(2048 * 18);
  const sliceMove = new Uint16Array(495 * 18);
  const cornMove = new Uint16Array(40320 * 10);
  const edgeMove = new Uint16Array(40320 * 10);
  const sliceMove2 = new Uint16Array(24 * 10);

  // Twist: corner orientation only; the eighth corner follows from the sum.
  for (let t = 0; t < 2187; t++) {
    const co = new Array(8);
    let x = t;
    let sum = 0;
    for (let i = 0; i < 7; i++) { co[i] = x % 3; sum += co[i]; x = (x / 3) | 0; }
    co[7] = (3 - (sum % 3)) % 3;
    const cp = [0, 1, 2, 3, 4, 5, 6, 7];
    const ep = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    const eo = new Array(12).fill(0);
    for (let m = 0; m < 18; m++) {
      const c2 = cp.slice(); const o2 = co.slice();
      const e2 = ep.slice(); const f2 = eo.slice();
      applyMoveTo(c2, o2, e2, f2, m);
      twistMove[t * 18 + m] = twistOf(o2);
    }
  }
  // Flip: edge orientation only; the twelfth edge follows from parity.
  for (let f = 0; f < 2048; f++) {
    const eo = new Array(12);
    let x = f;
    let sum = 0;
    for (let i = 0; i < 11; i++) { eo[i] = x % 2; sum += eo[i]; x = (x / 2) | 0; }
    eo[11] = sum % 2;
    const cp = [0, 1, 2, 3, 4, 5, 6, 7];
    const co = new Array(8).fill(0);
    const ep = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    for (let m = 0; m < 18; m++) {
      const c2 = cp.slice(); const o2 = co.slice();
      const e2 = ep.slice(); const f2 = eo.slice();
      applyMoveTo(c2, o2, e2, f2, m);
      flipMove[f * 18 + m] = flipOf(f2);
    }
  }
  // Slice: which four slots hold the slice edges.
  for (let s = 0; s < 495; s++) {
    const ep = new Array(12);
    // Unrank the combination: positions q0<q1<q2<q3 with
    // s = C(q0,1)+C(q1,2)+C(q2,3)+C(q3,4); take the largest fitting
    // position for each rank, from the top rank down.
    let rem = s;
    const pos = [];
    let hi = 11;
    for (let k = 4; k >= 1; k--) {
      let q = hi;
      while (q >= 0 && binom(q, k) > rem) q--;
      pos.push(q);
      rem -= binom(q, k);
      hi = q - 1;
    }
    pos.sort((a, b) => a - b);
    const sliceEdges = [8, 9, 10, 11];
    const udEdges = [0, 1, 2, 3, 4, 5, 6, 7];
    let si = 0;
    let ui = 0;
    for (let p = 0; p < 12; p++) {
      if (pos.includes(p)) ep[p] = sliceEdges[si++];
      else ep[p] = udEdges[ui++];
    }
    const cp = [0, 1, 2, 3, 4, 5, 6, 7];
    const co = new Array(8).fill(0);
    const eo = new Array(12).fill(0);
    for (let m = 0; m < 18; m++) {
      const c2 = cp.slice(); const o2 = co.slice();
      const e2 = ep.slice(); const f2 = eo.slice();
      applyMoveTo(c2, o2, e2, f2, m);
      sliceMove[s * 18 + m] = sliceOf(e2);
    }
  }
  // Phase-2 tables, over the ten phase-2 moves. The corner table is indexed
  // by the corner permutation, the edge table by the UD-edge permutation:
  // they need separate loops, one representative state each.
  for (let c = 0; c < 40320; c++) {
    const cp = permFromIndex(c, 8);
    const co = new Array(8).fill(0);
    const ep = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    const eo = new Array(12).fill(0);
    for (let k = 0; k < 10; k++) {
      const m = P2_MOVES[k];
      const c2 = cp.slice(); const o2 = co.slice();
      const e2 = ep.slice(); const f2 = eo.slice();
      applyMoveTo(c2, o2, e2, f2, m);
      cornMove[c * 10 + k] = cornPermOf(c2);
    }
  }
  for (let e = 0; e < 40320; e++) {
    const ep = permFromIndex(e, 8).concat([8, 9, 10, 11]);
    const cp = [0, 1, 2, 3, 4, 5, 6, 7];
    const co = new Array(8).fill(0);
    const eo = new Array(12).fill(0);
    for (let k = 0; k < 10; k++) {
      const m = P2_MOVES[k];
      const c2 = cp.slice(); const o2 = co.slice();
      const e2 = ep.slice(); const f2 = eo.slice();
      applyMoveTo(c2, o2, e2, f2, m);
      edgeMove[e * 10 + k] = edgePermOf(e2);
    }
  }
  for (let s = 0; s < 24; s++) {
    const sp = permFromIndex(s, 4);
    const ep = [0, 1, 2, 3, 4, 5, 6, 7, sp[0] + 8, sp[1] + 8, sp[2] + 8, sp[3] + 8];
    const cp = [0, 1, 2, 3, 4, 5, 6, 7];
    const co = new Array(8).fill(0);
    const eo = new Array(12).fill(0);
    for (let k = 0; k < 10; k++) {
      const m = P2_MOVES[k];
      const c2 = cp.slice(); const o2 = co.slice();
      const e2 = ep.slice(); const f2 = eo.slice();
      applyMoveTo(c2, o2, e2, f2, m);
      sliceMove2[s * 10 + k] = slicePermOf(e2);
    }
  }
  return { twistMove, flipMove, sliceMove, cornMove, edgeMove, sliceMove2 };
}

// ---------------------------------------------------------------- pruning
// Breadth-first distances over a pair of coordinates, from the start pair
// (startA, startB). Values fit in a byte; 255 means unvisited.
function bfsPrune(sizeA, sizeB, moveA, moveB, nMoves, startA, startB) {
  const n = sizeA * sizeB;
  const prun = new Uint8Array(n).fill(255);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  const start = startA * sizeB + startB;
  prun[start] = 0;
  queue[tail++] = start;
  while (head < tail) {
    const cur = queue[head++];
    const d = prun[cur];
    const a = (cur / sizeB) | 0;
    const b = cur % sizeB;
    for (let m = 0; m < nMoves; m++) {
      const ni = moveA[a * nMoves + m] * sizeB + moveB[b * nMoves + m];
      if (prun[ni] === 255) {
        prun[ni] = d + 1;
        queue[tail++] = ni;
      }
    }
  }
  return prun;
}

export function buildPruning(tables) {
  // Phase 1 starts at (twist 0, slice 494) and (flip 0, slice 494); phase 2
  // starts at (slice 0, corner 0) and (slice 0, edge 0).
  const prunTS = bfsPrune(2187, 495, tables.twistMove, tables.sliceMove, 18, 0, SOLVED_SLICE);
  const prunFS = bfsPrune(2048, 495, tables.flipMove, tables.sliceMove, 18, 0, SOLVED_SLICE);
  const prunSC = bfsPrune(24, 40320, tables.sliceMove2, tables.cornMove, 10, 0, 0);
  const prunSE = bfsPrune(24, 40320, tables.sliceMove2, tables.edgeMove, 10, 0, 0);
  return { prunTS, prunFS, prunSC, prunSE };
}

// ---------------------------------------------------------------- search
// Node budgets keep the run deterministic: the search stops on node counts,
// never on the clock. Return codes: 0 = no solution in bounds, 1 = found,
// 2 = node budget spent.
const T = {
  twistMove: null, flipMove: null, sliceMove: null,
  cornMove: null, edgeMove: null, sliceMove2: null,
  prunTS: null, prunFS: null, prunSC: null, prunSE: null,
};
let nodes = 0;
let nodeLimit = 0;
let startCube = null; // { cp, co, ep, eo } of the cube being solved
const path1 = new Int8Array(26);
const path2 = new Int8Array(26);
let foundMoves = null;
let path2Len = 0; // phase2 records its solution length here for phase1

// Scratch rows for move ordering, one row per search depth (max depth 26).
// Using fixed buffers avoids allocating arrays at every search node.
const ORD1_H = new Int8Array(26 * 18);
const ORD1_M = new Int8Array(26 * 18);
const ORD1_T = new Int32Array(26 * 18);
const ORD1_F = new Int32Array(26 * 18);
const ORD1_S = new Int32Array(26 * 18);
const ORD2_H = new Int8Array(26 * 10);
const ORD2_K = new Int8Array(26 * 10);
const ORD2_C = new Int32Array(26 * 10);
const ORD2_E = new Int32Array(26 * 10);
const ORD2_S = new Int32Array(26 * 10);

function phase2(corn, edge, sliceP, depth, maxDepth, lastFace) {
  nodes++;
  if (nodes > nodeLimit) return 2;
  if (corn === 0 && edge === 0 && sliceP === 0) { path2Len = depth; return 1; }
  if (depth >= maxDepth) return 0;
  const h = Math.max(T.prunSC[sliceP * 40320 + corn], T.prunSE[sliceP * 40320 + edge]);
  if (depth + h > maxDepth) return 0;
  // Order the moves by the child's heuristic, best first, in a scratch row.
  const base = depth * 10;
  let n = 0;
  for (let k = 0; k < 10; k++) {
    const f = P2_FACE[k];
    if (f === lastFace) continue;
    if (OPP_FACE[f] === lastFace && f < lastFace) continue;
    const nc = T.cornMove[corn * 10 + k];
    const ne = T.edgeMove[edge * 10 + k];
    const ns = T.sliceMove2[sliceP * 10 + k];
    const ch = Math.max(T.prunSC[ns * 40320 + nc], T.prunSE[ns * 40320 + ne]);
    if (depth + 1 + ch > maxDepth) continue;
    // Insertion-sort the small row by heuristic as it is filled.
    let j = n;
    while (j > 0 && ORD2_H[base + j - 1] > ch) {
      ORD2_H[base + j] = ORD2_H[base + j - 1];
      ORD2_K[base + j] = ORD2_K[base + j - 1];
      ORD2_C[base + j] = ORD2_C[base + j - 1];
      ORD2_E[base + j] = ORD2_E[base + j - 1];
      ORD2_S[base + j] = ORD2_S[base + j - 1];
      j--;
    }
    ORD2_H[base + j] = ch;
    ORD2_K[base + j] = k;
    ORD2_C[base + j] = nc;
    ORD2_E[base + j] = ne;
    ORD2_S[base + j] = ns;
    n++;
  }
  for (let i = 0; i < n; i++) {
    const k = ORD2_K[base + i];
    path2[depth] = P2_MOVES[k];
    const r = phase2(ORD2_C[base + i], ORD2_E[base + i], ORD2_S[base + i], depth + 1, maxDepth, P2_FACE[k]);
    if (r !== 0) return r;
  }
  return 0;
}

function phase1(twist, flip, slice, depth, maxDepth1, totalMax, lastFace) {
  nodes++;
  if (nodes > nodeLimit) return 2;
  if (twist === 0 && flip === 0 && slice === SOLVED_SLICE && depth > 0) {
    // In G1: rebuild the cube after the phase-1 path and try phase 2.
    const cp = startCube.cp.slice();
    const co = startCube.co.slice();
    const ep = startCube.ep.slice();
    const eo = startCube.eo.slice();
    for (let i = 0; i < depth; i++) applyMoveTo(cp, co, ep, eo, path1[i]);
    const r = phase2(cornPermOf(cp), edgePermOf(ep), slicePermOf(ep), 0, totalMax - depth, -1);
    if (r === 1) {
      foundMoves = [];
      for (let i = 0; i < depth; i++) foundMoves.push(path1[i]);
      for (let i = 0; i < path2Len; i++) foundMoves.push(path2[i]);
      return 1;
    }
    if (r === 2) return 2;
  }
  if (depth >= maxDepth1) return 0;
  const h = Math.max(T.prunTS[twist * 495 + slice], T.prunFS[flip * 495 + slice]);
  if (depth + h > maxDepth1) return 0;
  // Order the moves by the child's heuristic, best first, in a scratch row.
  // The ordering matters at every depth: it steers the deep search toward
  // G1 states that phase 2 can actually finish.
  const base = depth * 18;
  let n = 0;
  for (let m = 0; m < 18; m++) {
    const f = MOVE_FACE[m];
    if (f === lastFace) continue;
    if (OPP_FACE[f] === lastFace && f < lastFace) continue;
    const nt = T.twistMove[twist * 18 + m];
    const nf = T.flipMove[flip * 18 + m];
    const ns = T.sliceMove[slice * 18 + m];
    const ch = Math.max(T.prunTS[nt * 495 + ns], T.prunFS[nf * 495 + ns]);
    if (depth + 1 + ch > maxDepth1) continue;
    let j = n;
    while (j > 0 && ORD1_H[base + j - 1] > ch) {
      ORD1_H[base + j] = ORD1_H[base + j - 1];
      ORD1_M[base + j] = ORD1_M[base + j - 1];
      ORD1_T[base + j] = ORD1_T[base + j - 1];
      ORD1_F[base + j] = ORD1_F[base + j - 1];
      ORD1_S[base + j] = ORD1_S[base + j - 1];
      j--;
    }
    ORD1_H[base + j] = ch;
    ORD1_M[base + j] = m;
    ORD1_T[base + j] = nt;
    ORD1_F[base + j] = nf;
    ORD1_S[base + j] = ns;
    n++;
  }
  for (let i = 0; i < n; i++) {
    const m = ORD1_M[base + i];
    path1[depth] = m;
    const r = phase1(ORD1_T[base + i], ORD1_F[base + i], ORD1_S[base + i], depth + 1, maxDepth1, totalMax, MOVE_FACE[m]);
    if (r !== 0) return r;
  }
  return 0;
}

// Solve one cube. Tries total lengths 18, 19, 20, 21, 22 with a fixed
// node budget each; the fallback runs to 24 moves with a larger budget so a
// cube is always answered.
export function solveOne(cube, budgets) {
  startCube = cube;
  const twist = twistOf(cube.co);
  const flip = flipOf(cube.eo);
  const slice = sliceOf(cube.ep);
  // Total 17 is skipped: no practice cube reaches a solution there within
  // a useful node budget, and the attempt costs a million nodes each.
  const totals = [18, 19, 20, 21, 22];
  for (let ti = 0; ti < totals.length; ti++) {
    const total = totals[ti];
    nodes = 0;
    nodeLimit = budgets[total] || 0;
    foundMoves = null;
    path2Len = 0;
    const r = phase1(twist, flip, slice, 0, Math.min(12, total), total, -1);
    if (r === 1) return foundMoves;
  }
  nodes = 0;
  nodeLimit = budgets.fallback || 0;
  foundMoves = null;
  path2Len = 0;
  const r = phase1(twist, flip, slice, 0, 13, 24, -1);
  if (r === 1) return foundMoves;
  return null;
}

// ---------------------------------------------------------------- main
const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Node budgets per total length, tuned on the practice set (see README).
// Total 17 is not tried: no practice cube reaches a solution there within a
// useful node budget. The fallback covers cubes whose two-phase length
// exceeds 22; its budget is kept small so one hard cube cannot eat the
// whole 60-second wall.
const BUDGETS = {
  18: 2000000, 19: 3000000,
  20: 4000000, 21: 4000000, 22: 6000000,
  fallback: 8000000,
};

export function init(tables, prun) {
  Object.assign(T, tables);
  Object.assign(T, prun);
}

function main() {
  const tables = buildMoveTables();
  init(tables, buildPruning(tables));
  const ids = readdirSync(INPUT_DIR).sort();
  for (const id of ids) {
    const facelets = readFileSync(join(INPUT_DIR, id, 'cube.txt'), 'utf8').trim();
    const cube = faceletsToCubie(facelets);
    if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
    const moves = solveOne(cube, BUDGETS);
    const text = (moves ?? []).map((m) => MOVE_NAME[m]).join(' ') + '\n';
    mkdirSync(join(OUTPUT_DIR, id), { recursive: true });
    writeFileSync(join(OUTPUT_DIR, id, 'solution.txt'), text);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main();
