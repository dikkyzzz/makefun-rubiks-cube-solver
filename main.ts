// Entry point: one program that answers every instance of a set.
//
// Each instance is a scrambled cube in /input/<id>/cube.txt; the answer is a move string that solves it, written to
// /output/<id>/solution.txt. The same cube is asked of a few whole-cube views and the shortest answer wins.
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Solver, NAMES } from './solver.mjs';
import { VIEWS, seeAs, unmapMoves } from './views.mjs';

const INPUT = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const VIEWS_PER_CUBE = 8;
const NODES_PER_VIEW = Number(process.env.SOLVER_NODES ?? 3000000);

const solver = new Solver().build();
const views = VIEWS.slice(0, VIEWS_PER_CUBE);

/** True when all nine facelets of every face agree. */
function isSolved(facelets) {
  for (let f = 0; f < 6; f++) {
    for (let k = 0; k < 9; k++) if (facelets[f * 9 + k] !== facelets[f * 9 + 4]) return false;
  }
  return true;
}

for (const id of readdirSync(INPUT).sort()) {
  const facelets = readFileSync(join(INPUT, id, 'cube.txt'), 'utf8').trim();

  let best = null;
  for (const view of views) {
    const found = solver.solve(seeAs(facelets, view), NODES_PER_VIEW);
    if (!found.moves || found.moves.length === 0) continue;
    const moves = Array.from(unmapMoves(found.moves, view));
    // Never ship an answer this program has not replayed on the cube it was asked about.
    if (!isSolved(solver.applyFaceletsToString(facelets, moves.map((m) => NAMES[m])))) continue;
    if (best === null || moves.length < best.length) best = moves;
  }

  const dir = join(OUTPUT, id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'solution.txt'), best ? `${best.map((m) => NAMES[m]).join(' ')}\n` : '\n');
}
