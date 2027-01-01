// TB1 — conjunction counts vs linear perceptron on arcade connect4.
// Same features, same frozen generation-1 opponent, held-out games.
// Integer win/loss counts, dianoia-style, without editing dianoia.

import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  boot, playGame, features, resultFor, THETA0,
} from './lib/connect4.mjs';
import { seal } from './lib/receipt.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const GENS = 16;
const GAMES = 8;
const EVAL = 40;
const ALPHA = 0.1;
const KEYS = ['win', 'mine3', 'theirs3', 'center', 'giveAway'];
const CONJ = [
  ['win', 'center'],
  ['mine3', 'center'],
  ['theirs3', 'giveAway'],
  ['mine3', 'theirs3'],
  ['center', 'giveAway'],
];

function conjKey(a, b) { return a + '*' + b; }

function linearScore(theta, f) {
  let s = 0;
  for (const k of KEYS) s += (theta[k] ?? 0) * (f[k] ?? 0);
  return s;
}

function conjScore(counts, f) {
  let s = 0;
  for (const k of KEYS) {
    const c = counts[k] ?? { p: 0, n: 0 };
    s += (c.p - c.n) * (f[k] ?? 0);
  }
  for (const [a, b] of CONJ) {
    const key = conjKey(a, b);
    const c = counts[key] ?? { p: 0, n: 0 };
    s += (c.p - c.n) * ((f[a] ?? 0) * (f[b] ?? 0));
  }
  return s;
}

async function pickLinear(engine, grid, player, theta, seed) {
  const scored = [];
  for (let c = 0; c < 7; c++) {
    const out = await features(engine, grid, c, player);
    if (!out) continue;
    scored.push({ c, f: out.f, score: linearScore(theta, out.f) });
  }
  scored.sort((a, b) => b.score - a.score || a.c - b.c);
  return scored[0];
}

async function pickConj(engine, grid, player, counts) {
  const scored = [];
  for (let c = 0; c < 7; c++) {
    const out = await features(engine, grid, c, player);
    if (!out) continue;
    scored.push({ c, f: out.f, score: conjScore(counts, out.f) });
  }
  scored.sort((a, b) => b.score - a.score || a.c - b.c);
  return scored[0];
}

function updateLinear(theta, moves, s) {
  const next = { ...theta };
  for (const m of moves) {
    for (const k of KEYS) {
      next[k] = Math.max(-8, Math.min(8, next[k] + ALPHA * s * (m.f[k] ?? 0)));
    }
  }
  return next;
}

function updateConj(counts, moves, s) {
  if (s === 0) return counts;
  const next = { ...counts };
  const bump = (key, active) => {
    if (!active) return;
    const c = next[key] ?? { p: 0, n: 0 };
    next[key] = s > 0 ? { p: c.p + 1, n: c.n } : { p: c.p, n: c.n + 1 };
  };
  for (const m of moves) {
    for (const k of KEYS) bump(k, (m.f[k] ?? 0) !== 0);
    for (const [a, b] of CONJ) bump(conjKey(a, b), (m.f[a] ?? 0) !== 0 && (m.f[b] ?? 0) !== 0);
  }
  return next;
}

async function train(kind) {
  const engine = boot();
  let theta = { ...THETA0 };
  let counts = {};
  const curve = [];
  for (let gen = 1; gen <= GENS; gen++) {
    let wins = 0, losses = 0, draws = 0;
    for (let g = 0; g < GAMES; g++) {
      const learnerSide = g % 2 === 0 ? 'B' : 'W';
      const choose = async ({ engine, grid, player }) => {
        if (kind === 'linear') return pickLinear(engine, grid, player, theta);
        return pickConj(engine, grid, player, counts);
      };
      const game = await playGame(engine, { seed: 1000 + gen * 17 + g, learnerSide, choose, logMoves: true });
      const s = resultFor(game.winner, learnerSide);
      if (s > 0) wins++; else if (s < 0) losses++; else draws++;
      if (kind === 'linear') theta = updateLinear(theta, game.moves, s);
      else counts = updateConj(counts, game.moves, s);
    }
    curve.push({ gen, wins, losses, draws, win_rate: Math.round(100 * wins / GAMES) });
  }
  return { theta, counts, curve };
}

async function heldOut(kind, model) {
  const engine = boot();
  let wins = 0, losses = 0, draws = 0;
  for (let i = 0; i < EVAL; i++) {
    const learnerSide = i % 2 === 0 ? 'B' : 'W';
    const choose = async ({ engine, grid, player }) => {
      if (kind === 'theta0') return pickLinear(engine, grid, player, THETA0);
      if (kind === 'linear') return pickLinear(engine, grid, player, model.theta);
      return pickConj(engine, grid, player, model.counts);
    };
    const game = await playGame(engine, { seed: 9000 + i * 13, learnerSide, choose, logMoves: false });
    const s = resultFor(game.winner, learnerSide);
    if (s > 0) wins++; else if (s < 0) losses++; else draws++;
  }
  return { wins, losses, draws, n: EVAL, win_rate: wins / EVAL };
}

async function shuffledControl() {
  // Negative control: conjunction learner trained on flipped outcomes.
  const engine = boot();
  let counts = {};
  for (let gen = 1; gen <= GENS; gen++) {
    for (let g = 0; g < GAMES; g++) {
      const learnerSide = g % 2 === 0 ? 'B' : 'W';
      const choose = async ({ engine, grid, player }) => pickConj(engine, grid, player, counts);
      const game = await playGame(engine, { seed: 3000 + gen * 17 + g, learnerSide, choose, logMoves: true });
      const s = -resultFor(game.winner, learnerSide);
      counts = updateConj(counts, game.moves, s);
    }
  }
  return heldOut('conj', { counts });
}

const t0 = Date.now();
const linear = await train('linear');
const conj = await train('conj');
const eval0 = await heldOut('theta0');
const evalL = await heldOut('linear', linear);
const evalC = await heldOut('conj', conj);
const evalShuf = await shuffledControl();

const body = {
  experiment: 'tb_connect4_conjunction',
  protocol: { gens: GENS, games: GAMES, eval: EVAL, alpha: ALPHA, opponent: 'frozen theta0' },
  theta0_heldout: eval0,
  linear_heldout: evalL,
  conj_heldout: evalC,
  shuffled_conj_heldout: evalShuf,
  linear_curve: linear.curve,
  conj_curve: conj.curve,
  linear_theta: linear.theta,
  conj_counts: conj.counts,
  verdict: {
    conj_beats_theta0: evalC.wins > eval0.wins,
    conj_beats_linear: evalC.wins > evalL.wins,
    shuffled_not_above_theta0: evalShuf.wins <= eval0.wins,
  },
};

// Timing stays outside the sealed body so a rerun gives the same tip.
const wall_ms = Date.now() - t0;
const receipt = { ...seal('tb_connect4_conjunction', body), wall_ms };
mkdirSync(join(here, 'receipts'), { recursive: true });
writeFileSync(join(here, 'receipts', 'tb_connect4_conjunction.json'), JSON.stringify(receipt, null, 2));
console.log(JSON.stringify({
  theta0: eval0, linear: evalL, conj: evalC, shuffled: evalShuf, verdict: body.verdict, wall_ms,
}, null, 2));
