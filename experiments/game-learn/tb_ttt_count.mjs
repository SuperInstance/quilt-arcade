// TB3 — integer bit×action counting on arcade tic-tac-toe.
// Arcade tictactoe currently has no learner. Frozen eval vs random and center.

import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { QuiltEngine } from '../../engine/index.js';
import { buildSheet } from '../../games/tictactoe/sheet.mjs';
import { mulberry32 } from '../../shared/kit.mjs';
import { seal } from './lib/receipt.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const TRAIN = 240;
const EVAL = 80;

function boot() {
  const engine = new QuiltEngine('arcade-ttt-learn', { eager: true });
  engine.loadSheet(buildSheet());
  return engine;
}

async function get(engine, id) { return (await engine.get(id)).data; }

function bitsOf(grid, player) {
  const bits = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    const v = grid[r][c];
    bits.push(v === 'X' ? 1 : 0);
    bits.push(v === 'O' ? 1 : 0);
  }
  bits.push(player === 'X' ? 1 : 0);
  return bits;
}

function key(bits, action) {
  return bits.map((b, i) => b ? i : '').filter(Boolean).join(',') + '|a' + action;
}

function emptyLegal(grid) {
  const out = [];
  for (let i = 0; i < 9; i++) if (grid[Math.floor(i / 3)][i % 3] === '') out.push(i);
  return out;
}

function chooseCount(counts, grid, player, rng, explore) {
  const legal = emptyLegal(grid);
  if (explore && rng() < explore) return legal[Math.floor(rng() * legal.length)];
  const bits = bitsOf(grid, player);
  let best = legal[0], bestScore = -Infinity;
  for (const a of legal) {
    const c = counts[key(bits, a)] ?? { p: 0, n: 0 };
    const score = c.p - c.n;
    if (score > bestScore || (score === bestScore && a < best)) { best = a; bestScore = score; }
  }
  return best;
}

function chooseRandom(grid, rng) {
  const legal = emptyLegal(grid);
  return legal[Math.floor(rng() * legal.length)];
}

function chooseCenter(grid, rng) {
  const legal = emptyLegal(grid);
  if (legal.includes(4)) return 4;
  const corners = legal.filter((i) => [0, 2, 6, 8].includes(i));
  if (corners.length) return corners[Math.floor(rng() * corners.length)];
  return legal[Math.floor(rng() * legal.length)];
}

async function push(engine, action, player) {
  const r = Math.floor(action / 3), c = action % 3;
  const seq = (await get(engine, 'match.seq')) + 1;
  await engine.set('move.request', { r, c, player, seq });
  const verdict = await get(engine, 'rules.verdict');
  if (verdict?.seq === seq) return verdict;
  return (await engine.call('move.dispatch', { r, c, player, seq })).data;
}

async function play(engine, { seed, learner, opponent, counts, explore }) {
  await engine.call('new_game');
  const rng = mulberry32(seed);
  const log = [];
  let plies = 0;
  while ((await get(engine, 'phase.current')) === 'play' && plies < 9) {
    const player = await get(engine, 'turn.current');
    const grid = await get(engine, 'board.grid');
    let action;
    if (player === learner) {
      action = counts ? chooseCount(counts, grid, player, rng, explore) : chooseRandom(grid, rng);
      log.push({ bits: bitsOf(grid, player), action });
    } else if (opponent === 'center') action = chooseCenter(grid, rng);
    else action = chooseRandom(grid, rng);
    const v = await push(engine, action, player);
    if (!v?.ok) throw new Error('ttt illegal ' + JSON.stringify(v));
    plies++;
  }
  return { winner: await get(engine, 'winner.current'), log };
}

function credit(counts, log, winner, learner) {
  const s = winner === 'draw' || winner == null ? 0 : (winner === learner ? 1 : -1);
  if (s === 0) return counts;
  const next = { ...counts };
  for (const step of log) {
    const k = key(step.bits, step.action);
    const c = next[k] ?? { p: 0, n: 0 };
    next[k] = s > 0 ? { p: c.p + 1, n: c.n } : { p: c.p, n: c.n + 1 };
  }
  return next;
}

async function train() {
  const engine = boot();
  let counts = {};
  let wins = 0;
  for (let i = 0; i < TRAIN; i++) {
    const learner = i % 2 === 0 ? 'X' : 'O';
    const game = await play(engine, { seed: 50 + i, learner, opponent: 'random', counts, explore: 0.2 });
    if (game.winner === learner) wins++;
    counts = credit(counts, game.log, game.winner, learner);
  }
  return { counts, train_wins: wins, train_n: TRAIN, concepts: Object.keys(counts).length };
}

async function evaluate(counts, opponent) {
  const engine = boot();
  let wins = 0, losses = 0, draws = 0;
  let blankWins = 0;
  for (let i = 0; i < EVAL; i++) {
    const learner = i % 2 === 0 ? 'X' : 'O';
    const trained = await play(engine, { seed: 8000 + i, learner, opponent, counts, explore: 0 });
    if (trained.winner === learner) wins++;
    else if (trained.winner === 'draw' || trained.winner == null) draws++;
    else losses++;
    const blank = await play(engine, { seed: 8000 + i, learner, opponent, counts: null, explore: 1 });
    if (blank.winner === learner) blankWins++;
  }
  return { wins, losses, draws, n: EVAL, blank_wins: blankWins };
}

const trained = await train();
const vsRandom = await evaluate(trained.counts, 'random');
const vsCenter = await evaluate(trained.counts, 'center');

const body = {
  experiment: 'tb_ttt_count',
  train: { n: TRAIN, wins: trained.train_wins, concepts: trained.concepts },
  vs_random: vsRandom,
  vs_center: vsCenter,
  verdict: {
    beats_blank_vs_random: vsRandom.wins > vsRandom.blank_wins,
    beats_blank_vs_center: vsCenter.wins > vsCenter.blank_wins,
  },
};

const receipt = seal('tb_ttt_count', body);
mkdirSync(join(here, 'receipts'), { recursive: true });
writeFileSync(join(here, 'receipts', 'tb_ttt_count.json'), JSON.stringify(receipt, null, 2));
console.log(JSON.stringify(body, null, 2));
