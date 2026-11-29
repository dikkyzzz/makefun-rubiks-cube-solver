// Entry point: one program that answers every instance of a set.
//
// Each instance is a scrambled cube in /input/<id>/cube.txt; the answer is a move string that solves it, written to
// /output/<id>/solution.txt. The search spends a fixed node budget per cube and never reads the clock, so two runs of
// the same set write the same bytes.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Solver, NAMES } from './solver.mjs';

const INPUT = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/** Nodes each cube may spend. Deterministic: the same budget is the same search, run after run. */
const NODES_PER_CUBE = Number(process.env.SOLVER_NODES ?? 30000000);

const solver = new Solver().build();
const ids = readdirSync(INPUT).sort();

for (const id of ids) {
  const facelets = readFileSync(join(INPUT, id, 'cube.txt'), 'utf8').trim();
  const { moves } = solver.solve(facelets, NODES_PER_CUBE);
  const answer = moves === null ? '' : Array.from(moves, (m) => NAMES[m]).join(' ');
  mkdirSync(join(OUTPUT, id), { recursive: true });
  writeFileSync(join(OUTPUT, id, 'solution.txt'), answer + '\n');
}
