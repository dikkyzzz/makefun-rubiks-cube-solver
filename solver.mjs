// A two-phase Rubik's cube solver: Kociemba's algorithm with its own search driver.
//
// The cube is the standard cubie model: eight corners (permutation + twist), twelve edges (permutation + flip).
// Phase 1 brings the cube into the subgroup <U, D, R2, F2, L2, B2> by iterative deepening over three coordinates
// (corner twist, edge flip, the set of slots holding the four slice edges) with two pruning tables over them.
// Phase 2 finishes inside that subgroup over the corner permutation, the permutation of the eight U/D edges and the
// permutation of the four slice edges, with two pruning tables of its own.
//
// The driver differs from the reference driver in the kit: after a phase-1 solution it does not simply walk on. It
// keeps its best total and restarts each round with the tighter bound, so a shorter solution found late is not lost,
// and it spends a fixed node budget (never the clock), which keeps two runs byte for byte equal.

const FACES = 'URFDLB';

// ---------------------------------------------------------------- geometry: the 54 facelets of the net

const NORMALS = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];

/** Cube coordinates of facelet (face f, row r, column c): x to R, y to U, z to F, each -1, 0 or 1. */
function faceletPos(f, r, c) {
  switch (FACES[f]) {
    case 'U': return [c - 1, 1, r - 1];
    case 'R': return [1, 1 - r, 1 - c];
    case 'F': return [c - 1, 1 - r, 1];
    case 'D': return [c - 1, -1, 1 - r];
    case 'L': return [-1, 1 - r, c - 1];
    default: return [1 - c, 1 - r, -1];
  }
}

/** A quarter turn about an axis: sign +1 is +90 degrees by the right-hand rule. */
function rotate(p, axis, sign) {
  const [x, y, z] = p;
  if (axis === 0) return sign > 0 ? [x, -z, y] : [x, z, -y];
  if (axis === 1) return sign > 0 ? [z, y, -x] : [-z, y, x];
  return sign > 0 ? [-y, x, z] : [y, -x, z];
}

/** The face turn as a permutation of the 54 facelets: sticker i moves to facelet perm[i]. */
function faceTurn(f) {
  const n = NORMALS[f];
  const axis = n[0] !== 0 ? 0 : n[1] !== 0 ? 1 : 2;
  // Clockwise as seen from outside is -90 degrees about the outward normal.
  const sign = -Math.sign(n[axis]);
  // A sticker is its position on the surface together with the face it lies on: both turn with the face.
  const key = (normal, p) => `${normal[0]},${normal[1]},${normal[2]}|${p[0]},${p[1]},${p[2]}`;
  const at = new Map();
  for (let i = 0; i < 54; i++) at.set(key(NORMALS[(i / 9) | 0], faceletPos((i / 9) | 0, ((i % 9) / 3) | 0, i % 3)), i);
  const perm = new Uint8Array(54);
  for (let i = 0; i < 54; i++) {
    const f0 = (i / 9) | 0;
    const p0 = faceletPos(f0, ((i % 9) / 3) | 0, i % 3);
    // Only the stickers on the turning layer move: those whose position lies on the face's plane.
    if (p0[0] * n[0] + p0[1] * n[1] + p0[2] * n[2] !== 1) {
      perm[i] = i;
      continue;
    }
    const p = rotate(p0, axis, sign);
    const q = rotate(NORMALS[f0], axis, sign);
    perm[i] = at.get(key(q, p));
  }
  return perm;
}

// ---------------------------------------------------------------- cubies

const CORNER_FACELET = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const EDGE_FACELET = [
  [5, 10], [7, 19], [3, 37], [1, 46],
  [32, 16], [28, 25], [30, 43], [34, 52],
  [23, 12], [21, 41], [50, 39], [48, 14],
];

const CORNER_COLORS = [[0, 1, 2], [0, 2, 4], [0, 4, 5], [0, 5, 1], [3, 2, 1], [3, 4, 2], [3, 5, 4], [3, 1, 5]];
const EDGE_COLORS = [[0, 1], [0, 2], [0, 4], [0, 5], [3, 1], [3, 2], [3, 4], [3, 5], [2, 1], [2, 4], [5, 4], [5, 1]];

const CORNER_OF = new Map();
CORNER_COLORS.forEach((c, k) => CORNER_OF.set([...c].sort((a, b) => a - b).join(','), k));
const EDGE_OF = new Map();
EDGE_COLORS.forEach((e, k) => EDGE_OF.set([...e].sort((a, b) => a - b).join(','), k));

const SOLVED = new Uint8Array(54);
for (let i = 0; i < 54; i++) SOLVED[i] = (i / 9) | 0;

/** The cubies of a facelet string (a face index a facelet: 0 U, 1 R, 2 F, 3 D, 4 L, 5 B). */
function parse(colors) {
  const cp = new Uint8Array(8);
  const co = new Uint8Array(8);
  const ep = new Uint8Array(12);
  const eo = new Uint8Array(12);
  for (let k = 0; k < 8; k++) {
    const [a, b, c] = CORNER_FACELET[k];
    const ca = colors[a];
    const cb = colors[b];
    const cc = colors[c];
    const cubie = CORNER_OF.get([ca, cb, cc].sort((x, y) => x - y).join(','));
    if (cubie === undefined) return null;
    cp[k] = cubie;
    co[k] = ca === 0 || ca === 3 ? 0 : cb === 0 || cb === 3 ? 1 : 2;
  }
  for (let k = 0; k < 12; k++) {
    const [a, b] = EDGE_FACELET[k];
    const ca = colors[a];
    const cb = colors[b];
    const cubie = EDGE_OF.get([ca, cb].sort((x, y) => x - y).join(','));
    if (cubie === undefined) return null;
    ep[k] = cubie;
    eo[k] = EDGE_COLORS[cubie][0] === ca ? 0 : 1;
  }
  return { cp, co, ep, eo };
}

/** The facelet string of a cubie state. */
function faceletsOf(cube) {
  const out = new Uint8Array(54);
  for (let f = 0; f < 6; f++) out[9 * f + 4] = f; // the centres never move
  for (let k = 0; k < 8; k++) {
    const cubie = cube.cp[k];
    const ori = cube.co[k];
    // Colour n of the cubie sits at facelet (n + ori) % 3 of the slot.
    const colors = CORNER_COLORS[cubie];
    for (let j = 0; j < 3; j++) out[CORNER_FACELET[k][(j + ori) % 3]] = colors[j];
  }
  for (let k = 0; k < 12; k++) {
    const cubie = cube.ep[k];
    const colors = EDGE_COLORS[cubie];
    if (cube.eo[k] === 0) {
      out[EDGE_FACELET[k][0]] = colors[0];
      out[EDGE_FACELET[k][1]] = colors[1];
    } else {
      out[EDGE_FACELET[k][0]] = colors[1];
      out[EDGE_FACELET[k][1]] = colors[0];
    }
  }
  return out;
}

// ---------------------------------------------------------------- the 18 moves

const NAMES = [];
for (let f = 0; f < 6; f++) for (let p = 0; p < 3; p++) NAMES.push(FACES[f] + (p === 0 ? '' : p === 1 ? '2' : "'"));

/** The 18 moves as cubie states, each the solved cube turned once. */
function basicMoves() {
  const moves = [];
  for (let f = 0; f < 6; f++) {
    const perm = faceTurn(f);
    const inv = new Uint8Array(54);
    for (let i = 0; i < 54; i++) inv[perm[i]] = i;
    let state = SOLVED;
    for (let p = 0; p < 3; p++) {
      const next = new Uint8Array(54);
      for (let i = 0; i < 54; i++) next[i] = state[inv[i]];
      state = next;
      moves.push(parse(state));
    }
  }
  return moves;
}

// ---------------------------------------------------------------- coordinates

const N_TWIST = 2187;
const N_FLIP = 2048;
const N_SLICE = 495;
const N_CP = 40320;
const N_EP = 40320;
const N_SP = 24;

const POW3 = [1, 3, 9, 27, 81, 243, 729];
const POW2 = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024];
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];

const twistOf = (co) => {
  let v = 0;
  for (let i = 0; i < 7; i++) v += co[i] * POW3[i];
  return v;
};
const flipOf = (eo) => {
  let v = 0;
  for (let i = 0; i < 11; i++) v += eo[i] * POW2[i];
  return v;
};

/** Slot masks of the four slice edges, ranked so a mask is its index; the solved mask is index 0. */
const SLICE_MASK = new Int32Array(N_SLICE);
const SLICE_INDEX = new Int16Array(4096).fill(-1);
{
  const masks = [];
  for (let mask = 0; mask < 4096; mask++) {
    let bits = 0;
    for (let i = 0; i < 12; i++) if (mask & (1 << i)) bits++;
    if (bits === 4) masks.push(mask);
  }
  // The four slice edges belong in slots 8..11 when phase 1 is done, so that mask takes index 0.
  const solvedMask = 0b1111 << 8;
  const at = masks.indexOf(solvedMask);
  for (let k = 0; k < masks.length; k++) {
    const idx = (k - at + masks.length) % masks.length;
    SLICE_MASK[idx] = masks[k];
    SLICE_INDEX[masks[k]] = idx;
  }
}
const sliceMaskOf = (ep) => {
  let mask = 0;
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) mask |= 1 << i;
  return mask;
};

/** Lehmer index of a permutation of 0..n-1 held in a[from..from+n-1] as values offset by `base`. */
function permIndex(a, from, n, base) {
  let idx = 0;
  for (let i = 0; i < n; i++) {
    let smaller = 0;
    for (let j = i + 1; j < n; j++) if (a[from + j] - base < a[from + i] - base) smaller++;
    idx += smaller * FACT[n - 1 - i];
  }
  return idx;
}
function permDecode(idx, n, base, out, from) {
  const pool = [];
  for (let i = 0; i < n; i++) pool.push(i + base);
  let rest = idx;
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const k = (rest / f) | 0;
    rest -= k * f;
    out[from + i] = pool[k];
    pool.splice(k, 1);
  }
}

// ---------------------------------------------------------------- tables

export class Solver {
  constructor() {
    this.built = false;
  }

  /** Builds the move and pruning tables once; about a second and a half. */
  build() {
    if (this.built) return this;
    const moves = basicMoves();
    const mcp = moves.map((m) => m.cp);
    const mco = moves.map((m) => m.co);
    const mep = moves.map((m) => m.ep);
    const meo = moves.map((m) => m.eo);

    // Phase 1 tables: twist, flip and slice over the 18 moves.
    const twistMove = new Uint16Array(N_TWIST * 18);
    const co = new Uint8Array(8);
    for (let i = 0; i < N_TWIST; i++) {
      let v = i;
      let parity = 0;
      for (let k = 0; k < 7; k++) {
        co[k] = v % 3;
        v = (v / 3) | 0;
        parity += co[k];
      }
      co[7] = (3 - (parity % 3)) % 3;
      for (let m = 0; m < 18; m++) {
        const mc = mcp[m];
        const mo = mco[m];
        let out = 0;
        for (let k = 0; k < 7; k++) out += ((co[mc[k]] + mo[k]) % 3) * POW3[k];
        twistMove[i * 18 + m] = out;
      }
    }
    const flipMove = new Uint16Array(N_FLIP * 18);
    const eo = new Uint8Array(12);
    for (let i = 0; i < N_FLIP; i++) {
      let v = i;
      let parity = 0;
      for (let k = 0; k < 11; k++) {
        eo[k] = v % 2;
        v = (v / 2) | 0;
        parity += eo[k];
      }
      eo[11] = parity % 2;
      for (let m = 0; m < 18; m++) {
        const me = mep[m];
        const mo = meo[m];
        let out = 0;
        for (let k = 0; k < 11; k++) out += ((eo[me[k]] + mo[k]) % 2) * POW2[k];
        flipMove[i * 18 + m] = out;
      }
    }
    const sliceMove = new Uint16Array(N_SLICE * 18);
    for (let i = 0; i < N_SLICE; i++) {
      const mask = SLICE_MASK[i];
      for (let m = 0; m < 18; m++) {
        const me = mep[m];
        let out = 0;
        for (let k = 0; k < 12; k++) if (mask & (1 << me[k])) out |= 1 << k;
        sliceMove[i * 18 + m] = SLICE_INDEX[out];
      }
    }

    // Phase 2 tables: corner permutation, the eight U/D edges' permutation and the slice order, over the ten moves.
    const MOVES2 = new Uint8Array([0, 1, 2, 4, 7, 9, 10, 11, 13, 16]);
    const cpMove = new Uint16Array(N_CP * 10);
    const epMove = new Uint16Array(N_EP * 10);
    const spMove = new Uint8Array(N_SP * 10);
    const tmp = new Uint8Array(12);
    for (let i = 0; i < N_CP; i++) {
      permDecode(i, 8, 0, tmp, 0);
      for (let k = 0; k < 10; k++) {
        const mc = mcp[MOVES2[k]];
        // compose: the cube after the move holds at slot j the cubie of slot mc[j]
        const q = new Uint8Array(8);
        for (let j = 0; j < 8; j++) q[j] = tmp[mc[j]];
        cpMove[i * 10 + k] = permIndex(q, 0, 8, 0);
      }
    }
    for (let i = 0; i < N_EP; i++) {
      permDecode(i, 8, 0, tmp, 0);
      for (let k = 0; k < 10; k++) {
        const me = mep[MOVES2[k]];
        const q = new Uint8Array(8);
        for (let j = 0; j < 8; j++) q[j] = tmp[me[j]];
        epMove[i * 10 + k] = permIndex(q, 0, 8, 0);
      }
    }
    for (let i = 0; i < N_SP; i++) {
      permDecode(i, 4, 8, tmp, 0);
      for (let k = 0; k < 10; k++) {
        const me = mep[MOVES2[k]];
        const q = new Uint8Array(4);
        for (let j = 0; j < 4; j++) q[j] = tmp[me[8 + j] - 8];
        spMove[i * 10 + k] = permIndex(q, 0, 4, 0);
      }
    }

    this.mcp = mcp;
    this.mco = mco;
    this.mep = mep;
    this.meo = meo;
    this.twistMove = twistMove;
    this.flipMove = flipMove;
    this.sliceMove = sliceMove;
    this.cpMove = cpMove;
    this.epMove = epMove;
    this.spMove = spMove;
    this.MOVES2 = MOVES2;

    // Pruning tables, filled by breadth-first search from the solved state.
    this.pTwistSlice = this.bfs(N_TWIST * N_SLICE, 18, (i, m) => {
      const s = i % N_SLICE;
      const t = (i / N_SLICE) | 0;
      return twistMove[t * 18 + m] * N_SLICE + sliceMove[s * 18 + m];
    });
    this.pFlipSlice = this.bfs(N_FLIP * N_SLICE, 18, (i, m) => {
      const s = i % N_SLICE;
      const f = (i / N_SLICE) | 0;
      return flipMove[f * 18 + m] * N_SLICE + sliceMove[s * 18 + m];
    });
    this.pCpSp = this.bfs(N_CP * N_SP, 10, (i, m) => {
      const s = i % N_SP;
      const c = (i / N_SP) | 0;
      return cpMove[c * 10 + m] * N_SP + spMove[s * 10 + m];
    });
    this.pEpSp = this.bfs(N_EP * N_SP, 10, (i, m) => {
      const s = i % N_SP;
      const e = (i / N_SP) | 0;
      return epMove[e * 10 + m] * N_SP + spMove[s * 10 + m];
    });

    // Move ordering: no face twice running, opposite faces only U then D, R then L, F then B.
    this.NEXT1 = [];
    for (let last = 0; last < 7; last++) {
      const out = [];
      for (let f = 0; f < 6; f++) {
        if (last !== 6 && (f === last || f === last - 3)) continue;
        for (let p = 0; p < 3; p++) out.push(f * 3 + p);
      }
      this.NEXT1.push(Uint8Array.from(out));
    }
    // Phase 2's ten moves by their position in this list; NEXT2 holds positions, so a table column is a position.
    this.NEXT2 = [];
    for (let last = 0; last < 7; last++) {
      const out = [];
      for (let k = 0; k < MOVES2.length; k++) {
        const f = (MOVES2[k] / 3) | 0;
        if (last !== 6 && (f === last || f === last - 3)) continue;
        out.push(k);
      }
      this.NEXT2.push(Uint8Array.from(out));
    }
    this.IN2 = new Uint8Array(18);
    for (const m of MOVES2) this.IN2[m] = 1;

    this.built = true;
    return this;
  }

  /** Distances from the solved state over `size` states, by breadth-first search in layers. */
  bfs(size, moveCount, next) {
    const table = new Uint8Array(size).fill(255);
    table[0] = 0;
    let frontier = new Int32Array(1);
    frontier[0] = 0;
    let depth = 0;
    let done = 1;
    const moves = [];
    for (let m = 0; m < moveCount; m++) moves.push(m);
    while (frontier.length > 0 && done < size) {
      const nexts = [];
      const seen = new Set();
      for (let i = 0; i < frontier.length; i++) {
        const state = frontier[i];
        for (const m of moves) {
          const j = next(state, m);
          if (table[j] === 255) {
            table[j] = depth + 1;
            done++;
            nexts.push(j);
          }
        }
      }
      frontier = Int32Array.from(nexts);
      depth++;
      if (depth > 30) break;
    }
    return table;
  }

  /** The facelet string after `moveNames` (e.g. ["R","U'","F2"]) applied to `faceletsStr`; used by the self-tests. */
  applyFaceletsToString(faceletsStr, moveNames) {
    this.build();
    const colors = new Uint8Array(54);
    for (let i = 0; i < 54; i++) colors[i] = FACES.indexOf(faceletsStr[i]);
    let cube = parse(colors);
    for (const name of moveNames) {
      const m = NAMES.indexOf(name);
      if (m < 0) throw new Error('no move ' + name);
      const mc = this.mcp[m];
      const mo = this.mco[m];
      const me = this.mep[m];
      const eoM = this.meo[m];
      const cp = new Uint8Array(8);
      const co = new Uint8Array(8);
      const ep = new Uint8Array(12);
      const eo = new Uint8Array(12);
      for (let k = 0; k < 8; k++) {
        cp[k] = cube.cp[mc[k]];
        co[k] = (cube.co[mc[k]] + mo[k]) % 3;
      }
      for (let k = 0; k < 12; k++) {
        ep[k] = cube.ep[me[k]];
        eo[k] = (cube.eo[me[k]] + eoM[k]) % 2;
      }
      cube = { cp, co, ep, eo };
    }
    const out = faceletsOf(cube);
    let str = '';
    for (let i = 0; i < 54; i++) str += FACES[out[i]];
    return str;
  }

  /** The shortest two-phase solution this driver finds inside `budget` nodes. */
  solve(facelets, budget = 4e6) {
    this.build();
    const colors = new Uint8Array(54);
    for (let i = 0; i < 54; i++) {
      const f = FACES.indexOf(facelets[i]);
      if (f < 0) return { moves: null, nodes: 0 };
      colors[i] = f;
    }
    const start = parse(colors);
    if (start === null) return { moves: null, nodes: 0 };
    const { twistMove, flipMove, sliceMove, cpMove, epMove, spMove, MOVES2, NEXT1, NEXT2, IN2 } = this;
    const pTwistSlice = this.pTwistSlice;
    const pFlipSlice = this.pFlipSlice;
    const pCpSp = this.pCpSp;
    const pEpSp = this.pEpSp;
    const mcp = this.mcp;
    const mco = this.mco;
    const mep = this.mep;
    const meo = this.meo;

    const twist0 = twistOf(start.co);
    const flip0 = flipOf(start.eo);
    const slice0 = SLICE_INDEX[sliceMaskOf(start.ep)];
    const path = new Uint8Array(32);
    let spent = 0;
    let stop = false;
    let best = null;
    let bestLen = 32;
    let bound = 23;

    const h1 = (t, f, s) => Math.max(pTwistSlice[t * N_SLICE + s], pFlipSlice[f * N_SLICE + s]);
    const h2 = (c, e, s) => Math.max(pCpSp[c * N_SP + s], pEpSp[e * N_SP + s]);

    // Phase-2 search from the coordinates a phase-1 path leaves, with an exact depth limit.
    function phase2(depth, togo, c, e, s, last) {
      spent++;
      if (spent > budget) {
        stop = true;
        return false;
      }
      const h = h2(c, e, s);
      if (h > togo) return false;
      if (togo === 0) return h === 0;
      const next = NEXT2[last];
      for (let j = 0; j < next.length; j++) {
        const k = next[j];
        const m = MOVES2[k];
        path[depth] = m;
        if (phase2(depth + 1, togo - 1, cpMove[c * 10 + k], epMove[e * 10 + k], spMove[s * 10 + k], (m / 3) | 0)) return true;
        if (stop) return false;
      }
      return false;
    }

    const leafA = { cp: new Uint8Array(8), co: new Uint8Array(8), ep: new Uint8Array(12), eo: new Uint8Array(12) };
    const leafB = { cp: new Uint8Array(8), co: new Uint8Array(8), ep: new Uint8Array(12), eo: new Uint8Array(12) };

    /** Called at each phase-1 solution: looks for a phase-2 finish that beats the current best. */
    function atPhase1(d1) {
      let from = leafA;
      let to = leafB;
      from.cp.set(start.cp);
      from.co.set(start.co);
      from.ep.set(start.ep);
      from.eo.set(start.eo);
      for (let i = 0; i < d1; i++) {
        const m = path[i];
        const mc = mcp[m];
        const mo = mco[m];
        const me = mep[m];
        const eoM = meo[m];
        for (let k = 0; k < 8; k++) {
          to.cp[k] = from.cp[mc[k]];
          to.co[k] = (from.co[mc[k]] + mo[k]) % 3;
        }
        for (let k = 0; k < 12; k++) {
          to.ep[k] = from.ep[me[k]];
          to.eo[k] = (from.eo[me[k]] + eoM[k]) % 2;
        }
        const swap = from;
        from = to;
        to = swap;
      }
      const c0 = permIndex(from.cp, 0, 8, 0);
      const e0 = permIndex(from.ep, 0, 8, 0);
      const s0 = permIndex(from.ep, 8, 4, 8);
      const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
      const room = bestLen - d1 - 1;
      const hmin = h2(c0, e0, s0);
      for (let d2 = hmin; d2 <= room && d2 <= 24; d2++) {
        if (phase2(d1, d2, c0, e0, s0, last)) {
          bestLen = d1 + d2;
          best = path.slice(0, bestLen);
          return false;
        }
        if (stop) return false;
      }
      return false;
    }

    function phase1(depth, togo, t, f, s, last) {
      spent++;
      if (spent > budget) {
        stop = true;
        return false;
      }
      const h = h1(t, f, s);
      if (h > togo) return false;
      if (togo === 0) {
        if (h === 0 && (depth === 0 || !IN2[path[depth - 1]])) return atPhase1(depth);
        return false;
      }
      const next = NEXT1[last];
      for (let k = 0; k < next.length; k++) {
        const m = next[k];
        path[depth] = m;
        if (phase1(depth + 1, togo - 1, twistMove[t * 18 + m], flipMove[f * 18 + m], sliceMove[s * 18 + m], (m / 3) | 0)) return true;
        if (stop) return false;
      }
      return false;
    }

    // One pass over the phase-1 depths, shallowest first. At every phase-1 solution the phase-2 search asks for the
    // shortest finish that still beats the best total so far, so each phase-1 path is settled at its own minimum and a
    // pass never has to be repeated for a tighter bound. If a pass ends with no answer at all (a cube whose phase-1
    // depths are wide), the next pass accepts a longer total, so an answer is always found while budget remains.
    const maxD1 = 14;
    const bounds = [23, 27, 31];
    for (let pass = 0; pass < bounds.length && best === null && !stop; pass++) {
      bound = bounds[pass];
      bestLen = bound;
      for (let d1 = h1(twist0, flip0, slice0); d1 <= Math.min(maxD1, bound - 2) && !stop; d1++) {
        phase1(0, d1, twist0, flip0, slice0, 6);
      }
    }
    return { moves: best, nodes: spent };
  }
}

export { NAMES, FACES, SOLVED, faceTurn, faceletPos, rotate, parse, faceletsOf, EDGE_FACELET, CORNER_FACELET };
