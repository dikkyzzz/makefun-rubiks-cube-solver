// Whole-cube orientations: the same cube seen with a different face on top.
//
// A two-phase search answers differently depending on which axis its phase 1 works on, so a
// short entry asks a few of these views and keeps the shortest answer that survives a check.
import { faceletPos } from './solver.mjs';

const NORMALS = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
const FACES = 'URFDLB';

const mul = (a, b) => a.map((row) => b[0].map((_, j) => row[0] * b[0][j] + row[1] * b[1][j] + row[2] * b[2][j]));
const apply = (m, p) => [
  m[0][0] * p[0] + m[0][1] * p[1] + m[0][2] * p[2],
  m[1][0] * p[0] + m[1][1] * p[1] + m[1][2] * p[2],
  m[2][0] * p[0] + m[2][1] * p[1] + m[2][2] * p[2],
];
const transpose = (m) => [0, 1, 2].map((i) => [0, 1, 2].map((j) => m[j][i]));
const RX = [[1, 0, 0], [0, 0, -1], [0, 1, 0]];
const RY = [[0, 0, 1], [0, 1, 0], [-1, 0, 0]];
const RZ = [[0, -1, 0], [1, 0, 0], [0, 0, 1]];

/** The 24 proper rotations of the cube, as integer matrices. */
function rotationGroup() {
  const key = (m) => m.flat().join(',');
  const seen = new Map([[key([[1, 0, 0], [0, 1, 0], [0, 0, 1]]), [[1, 0, 0], [0, 1, 0], [0, 0, 1]]]]);
  const queue = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]]];
  while (queue.length) {
    const m = queue.pop();
    for (const g of [RX, RY, RZ]) {
      const p = mul(g, m);
      if (!seen.has(key(p))) {
        seen.set(key(p), p);
        queue.push(p);
      }
    }
  }
  return [...seen.values()];
}

const faceOf = (n) => NORMALS.findIndex((m) => m[0] === n[0] && m[1] === n[1] && m[2] === n[2]);

function buildView(m) {
  const slot = new Map();
  for (let f = 0; f < 6; f++) {
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const p = faceletPos(f, r, c);
        slot.set(`${f}|${p[0]},${p[1]},${p[2]}`, f * 9 + r * 3 + c);
      }
    }
  }
  const rho = new Uint8Array(54);
  for (let f = 0; f < 6; f++) {
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const p = apply(m, faceletPos(f, r, c));
        rho[f * 9 + r * 3 + c] = slot.get(`${faceOf(apply(m, NORMALS[f]))}|${p[0]},${p[1]},${p[2]}`);
      }
    }
  }
  const colour = new Uint8Array(6);
  for (let c = 0; c < 6; c++) colour[c] = faceOf(apply(m, NORMALS[c]));
  const mt = transpose(m);
  const faceMap = new Uint8Array(6);
  for (let f = 0; f < 6; f++) faceMap[f] = faceOf(apply(mt, NORMALS[f]));
  return { rho, colour, faceMap };
}

export const VIEWS = rotationGroup().map(buildView);

/** The cube's facelets as this view names its faces. */
export function seeAs(facelets, view) {
  const out = new Array(54);
  for (let i = 0; i < 54; i++) out[view.rho[i]] = FACES[view.colour[FACES.indexOf(facelets[i])]];
  return out.join('');
}

/** A move on the view's face, read back on the real cube's face. */
export function unmapMoves(moves, view) {
  return moves.map((m) => view.faceMap[(m / 3) | 0] * 3 + (m % 3));
}
