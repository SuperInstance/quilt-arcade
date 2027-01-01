// Connect Four reference + arcade engine driver for external learners.

import { QuiltEngine } from '../../../engine/index.js';
import { buildSheet } from '../../../games/connect4/sheet.mjs';
import { mulberry32 } from '../../../shared/kit.mjs';

export const THETA0 = { win: 6, mine3: 0, theirs3: 0, center: 0.4, giveAway: 0 };
export const COLS = 'ABCDEFG';

const AXES = [[0, 1], [1, 0], [1, 1], [1, -1]];

export function emptyGrid() {
  return Array.from({ length: 6 }, () => Array(7).fill(''));
}

export function dropRow(grid, c) {
  for (let r = 5; r >= 0; r--) if (grid[r][c] === '') return r;
  return -1;
}

export function winLine(grid, r, c, p) {
  for (const [dr, dc] of AXES) {
    let n = 1;
    for (const s of [1, -1]) {
      let rr = r + s * dr, cc = c + s * dc;
      while (rr >= 0 && rr < 6 && cc >= 0 && cc < 7 && grid[rr][cc] === p) {
        n++; rr += s * dr; cc += s * dc;
      }
    }
    if (n >= 4) return true;
  }
  return false;
}

export function boot() {
  const engine = new QuiltEngine('arcade-connect4-learn', { eager: true });
  engine.loadSheet(buildSheet());
  return engine;
}

export async function get(engine, id) {
  return (await engine.get(id)).data;
}

export async function features(engine, grid, c, player) {
  return (await engine.call('ai.features', { grid, c, player, seq: 'learn' })).data;
}

export async function push(engine, c, player) {
  const seq = (await get(engine, 'match.seq')) + 1;
  await engine.set('move.request', { c, player, seq });
  const verdict = await get(engine, 'rules.verdict');
  if (verdict?.seq === seq) return verdict;
  return (await engine.call('move.dispatch', { c, player, seq })).data;
}

export async function playGame(engine, { seed, learnerSide, choose, logMoves }) {
  await engine.call('new_game');
  const rng = mulberry32(seed);
  const moves = [];
  let plies = 0;
  while ((await get(engine, 'phase.current')) === 'play' && plies < 42) {
    const side = await get(engine, 'turn.current');
    const grid = await get(engine, 'board.grid');
    if (side === learnerSide) {
      const pick = await choose({ engine, grid, player: side, seed: 1 + Math.floor(rng() * 1e9) });
      const verdict = await push(engine, pick.c, side);
      if (!verdict?.ok) throw new Error('learner illegal: ' + JSON.stringify(verdict));
      if (logMoves) moves.push(pick);
    } else {
      const step = (await engine.call('match.step', {
        weights: THETA0,
        seed: 1 + Math.floor(rng() * 1e9),
        log: false,
      })).data;
      if (!step?.ok && !step?.over) throw new Error('baseline refused: ' + JSON.stringify(step));
    }
    plies++;
  }
  return {
    winner: await get(engine, 'winner.current'),
    plies,
    moves,
    score_b: await get(engine, 'score.b'),
    score_w: await get(engine, 'score.w'),
  };
}

export function resultFor(winner, side) {
  if (winner === 'draw' || winner == null) return 0;
  return winner === side ? 1 : -1;
}
