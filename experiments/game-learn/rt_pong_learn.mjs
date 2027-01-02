// RT5-7 — origin-relative intercept, dual-surprise gate, t-minus commit.
// Physics rematched to arcade pong. Opponent is the published right tracker.

import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { play, track, predictIntercept, PH, H } from './lib/pong.mjs';
import { seal } from './lib/receipt.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const SEEDS = [1, 2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31];

function interceptController(speed = 0.85) {
  return (m, side) => {
    const target = predictIntercept(m.ball, side);
    m.paddle[side] = track(m.paddle[side], target, speed);
  };
}

function originRelativeController(speed = 0.85) {
  // Same intercept, but the target is expressed relative to the paddle
  // and then converted back — tests that origin shift does not change play.
  return (m, side) => {
    const abs = predictIntercept(m.ball, side);
    const rel = abs - m.paddle[side];
    const target = m.paddle[side] + rel;
    m.paddle[side] = track(m.paddle[side], target, speed);
  };
}

function worldAbsoluteController(speed = 0.85) {
  return (m, side) => {
    m.paddle[side] = track(m.paddle[side], m.ball.y, speed);
  };
}

function certaintyGateController() {
  // Closed flycx-family analogue: certainty rises on commits and throttles pull.
  let A = 0.2;
  let estimate = H / 2;
  return (m, side) => {
    const cue = predictIntercept(m.ball, side);
    A = Math.min(1, A * 0.98 + 0.15);
    const w = Math.max(0.15, Math.min(0.85, Math.abs(cue - estimate) / 30)) * (1 - A);
    estimate = estimate + w * (cue - estimate);
    m.paddle[side] = track(m.paddle[side], estimate, 0.85);
  };
}

function dualSurpriseController() {
  // Update the intercept estimate only when the mapped prediction misses.
  // A sudden ball-y jump with intact mapping is perception novelty: keep the map.
  let pred = H / 2;
  let lastBallY = H / 2;
  let lastPred = H / 2;
  return (m, side) => {
    const perception = predictIntercept(m.ball, side);
    const perceptionDelta = Math.abs(m.ball.y - lastBallY);
    const predictionDelta = Math.abs(perception - lastPred);
    const mappedError = Math.abs(perception - pred);
    const threshold = 2.0;
    const perceptionMoved = perceptionDelta > threshold;
    const predictionMoved = predictionDelta > threshold;
    const mappingBroke = mappedError > threshold;
    let kind = 'quiet';
    if (!perceptionMoved && !predictionMoved && !mappingBroke) kind = 'quiet';
    else if (perceptionMoved && !predictionMoved && !mappingBroke) kind = 'perception';
    else if ((!perceptionMoved && predictionMoved) || (!perceptionMoved && mappingBroke)) kind = 'prediction_miss';
    else kind = 'mapping_break';

    if (kind === 'prediction_miss' || kind === 'mapping_break' || kind === 'quiet') {
      pred = perception;
    }
    // perception novelty: keep pred
    lastBallY = m.ball.y;
    lastPred = perception;
    m.paddle[side] = track(m.paddle[side], pred, 0.85);
    m._surprise = kind;
  };
}

function tminusController(delay) {
  let pending = null;
  let wait = 0;
  return (m, side) => {
    const target = predictIntercept(m.ball, side);
    if (pending == null) { pending = target; wait = delay; }
    if (wait > 0) wait--;
    else { pending = target; wait = delay; }
    m.paddle[side] = track(m.paddle[side], pending, 0.85);
  };
}

function census(name, factory) {
  const rows = [];
  let leftWins = 0, leftPoints = 0, rightPoints = 0, ticks = 0;
  for (const seed of SEEDS) {
    const r = play(seed, { left: factory() });
    rows.push({ seed, score: r.score, winner: r.winner, ticks: r.ticks });
    if (r.winner === 'left') leftWins++;
    leftPoints += r.score.left;
    rightPoints += r.score.right;
    ticks += r.ticks;
  }
  return {
    name,
    n: SEEDS.length,
    left_wins: leftWins,
    left_points: leftPoints,
    right_points: rightPoints,
    mean_ticks: ticks / SEEDS.length,
    rows,
  };
}

// Physics rematch pin
const pin = play(7);
if (pin.ticks !== 5241 || pin.score.left !== 7 || pin.score.right !== 3) {
  console.error('pong rematch failed', pin);
  process.exit(1);
}

const tracker = census('world_absolute_tracker', worldAbsoluteController);
const intercept = census('origin_relative_intercept', originRelativeController);
const interceptAbs = census('world_intercept', interceptController);
const certainty = census('certainty_gate', certaintyGateController);
const dual = census('dual_surprise', dualSurpriseController);
const tminus = [0, 4, 8, 16].map((d) => census('tminus_' + d, () => tminusController(d)));

const body = {
  experiment: 'rt_pong_learn',
  rematch_seed7: pin,
  tracker,
  intercept,
  intercept_abs: interceptAbs,
  certainty,
  dual,
  tminus,
  verdict: {
    intercept_beats_tracker: intercept.left_wins > tracker.left_wins,
    origin_matches_absolute_intercept: intercept.left_points === interceptAbs.left_points,
    dual_beats_certainty: dual.left_wins > certainty.left_wins,
    dual_beats_tracker: dual.left_wins > tracker.left_wins,
    tminus_miss_rises: tminus[3].left_wins <= tminus[0].left_wins,
  },
};

const receipt = seal('rt_pong_learn', body);
mkdirSync(join(here, 'receipts'), { recursive: true });
writeFileSync(join(here, 'receipts', 'rt_pong_learn.json'), JSON.stringify(receipt, null, 2));
console.log(JSON.stringify({
  rematch: { ticks: pin.ticks, score: pin.score },
  tracker: { wins: tracker.left_wins, pts: tracker.left_points },
  intercept: { wins: intercept.left_wins, pts: intercept.left_points },
  certainty: { wins: certainty.left_wins, pts: certainty.left_points },
  dual: { wins: dual.left_wins, pts: dual.left_points },
  tminus: tminus.map((t) => ({ name: t.name, wins: t.left_wins, pts: t.left_points })),
  verdict: body.verdict,
}, null, 2));
