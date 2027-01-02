// Rerun: seq 0 7 | xargs -P 4 -I@ node connect4_full_protocol.mjs @ 100 500000 13
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ARCADE = process.env.ARCADE ?? new URL('../../../', import.meta.url).pathname;
const { boot, playGame, features, resultFor, THETA0 } = await import(join(ARCADE, 'experiments/game-learn/lib/connect4.mjs'));
const OFF = Number(process.argv[2]), N = Number(process.argv[3]), HBASE = Number(process.argv[4]);

const here = dirname(fileURLToPath(import.meta.url));
const GENS = 40;
const GAMES = 12;
const ALPHA = 0.1;
const STEP = Number(process.argv[5] ?? 13);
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
      const game = await playGame(engine, { seed: 1000 + OFF * 100000 + gen * 17 + g, learnerSide, choose, logMoves: true });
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
  for (let i = 0; i < N; i++) {
    const learnerSide = i % 2 === 0 ? 'B' : 'W';
    const choose = async ({ engine, grid, player }) => {
      if (kind === 'theta0') return pickLinear(engine, grid, player, THETA0);
      if (kind === 'linear') return pickLinear(engine, grid, player, model.theta);
      return pickConj(engine, grid, player, model.counts);
    };
    const game = await playGame(engine, { seed: HBASE + i * STEP, learnerSide, choose, logMoves: false });
    const s = resultFor(game.winner, learnerSide);
    if (s > 0) wins++; else if (s < 0) losses++; else draws++;
  }
  return { wins, losses, draws, n: N };
}

const linear = await train('linear');
const conj = await train('conj');
console.log(JSON.stringify({ off: OFF, hbase: HBASE, n: N, theta0: await heldOut('theta0'), linear: await heldOut('linear', linear), conj: await heldOut('conj', conj) }));
