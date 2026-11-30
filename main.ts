// Entry point: one program that answers every instance of a set.
//
// Each instance is a scrambled cube in /input/<id>/cube.txt; the answer is a move string that solves it, written to
// /output/<id>/solution.txt. The search spends a fixed node budget and never reads the clock, so two runs of the
// same set write the same bytes.
//
// The budget is spent in two rounds: a first look at every cube, then a deeper look at the cubes whose answers are
// longest, where a saved move is worth most.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Solver, NAMES } from './solver.mjs';

const INPUT = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/** Nodes the whole set may spend, and the share of them the first round takes. Deterministic, never the clock. */
const NODES_TOTAL = Number(process.env.SOLVER_NODES ?? 420000000);
const FIRST_ROUND_SHARE = 0.4;

const solver = new Solver().build();
const ids = readdirSync(INPUT).sort();
const cubes = ids.map((id) => ({ id, facelets: readFileSync(join(INPUT, id, 'cube.txt'), 'utf8').trim() }));

const perCubeFirst = Math.floor((NODES_TOTAL * FIRST_ROUND_SHARE) / cubes.length);
const answers = new Map();
let spent = 0;
for (const cube of cubes) {
  const r = solver.solve(cube.facelets, perCubeFirst);
  spent += r.nodes;
  answers.set(cube.id, r.moves);
}

// Second round: the longest answers first, each with the same deeper budget until the set's nodes run out.
const ranked = [...cubes].sort((a, b) => {
  const la = answers.get(a.id)?.length ?? 99;
  const lb = answers.get(b.id)?.length ?? 99;
  return lb - la || (a.id < b.id ? -1 : 1);
});
let deeper = Math.floor((NODES_TOTAL - spent) / Math.max(1, Math.ceil(ranked.length / 2)));
for (const cube of ranked) {
  if (spent + deeper > NODES_TOTAL) break;
  const r = solver.solve(cube.facelets, deeper);
  spent += r.nodes;
  const had = answers.get(cube.id);
  if (r.moves && (had === null || r.moves.length < had.length)) answers.set(cube.id, r.moves);
}

for (const cube of cubes) {
  const moves = answers.get(cube.id);
  const answer = moves ? Array.from(moves, (m) => NAMES[m]).join(' ') : '';
  mkdirSync(join(OUTPUT, cube.id), { recursive: true });
  writeFileSync(join(OUTPUT, cube.id, 'solution.txt'), answer + '\n');
}
