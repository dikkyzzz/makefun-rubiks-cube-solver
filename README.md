# Two-phase Rubik's cube solver

Answers a set of ten scrambled 3x3x3 cubes with a move string for each one, as short as the search can make it
inside a fixed node budget. Node 22, plain JavaScript, no dependencies.

    MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts

Each cube in `/input/<id>/cube.txt` gets `/output/<id>/solution.txt`: the solution in the half-turn metric, moves
separated by spaces.

## How it works

`solver.mjs` holds a cubie model (eight corners with permutation and twist, twelve edges with permutation and flip),
the 18 face turns, and Kociemba's two-phase algorithm:

- **Phase 1** brings the cube into `<U, D, R2, F2, L2, B2>` by iterative deepening over three coordinates — corner
  twist, edge flip, and the set of slots holding the four slice edges — pruned by two breadth-first tables over
  (twist, slice) and (flip, slice).
- **Phase 2** finishes inside that subgroup over the corner permutation, the U/D edges' permutation and the slice
  order, pruned by two tables over (corner permutation, slice order) and (edge permutation, slice order).

The driver differs from the reference implementation in the kit. It walks the phase-1 depths shallowest first and,
at every phase-1 solution, asks phase 2 for the shortest finish that still beats the best total so far; each
phase-1 path is therefore settled at its own minimum in one pass, and the bound tightens as better totals arrive.
The budget is counted in search nodes, never in wall-clock time, so two runs over the same set write the same bytes.
