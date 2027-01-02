// Rerun: seq 0 7 | xargs -P 4 -I@ node reversi_missed_corner.mjs @ 100
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
const A = process.env.ARCADE ?? new URL('../../../', import.meta.url).pathname;
const { QuiltEngine } = await import(join(A, 'engine/index.js'));
const { buildSheet } = await import(join(A, 'games/reversi/sheet.mjs'));
const { mulberry32 } = await import(join(A, 'shared/kit.mjs'));
const OFF = Number(process.argv[2]), N = Number(process.argv[3]);
const FIXED = { corner: 3, x: -1, edge: 1, mobility: -0.5, frontier: -0.2 };

function sheet(missed) {
  const s = buildSheet();
  if (!missed) return s;
  const cell = (id) => s.cells.find((c) => c.id === id);
  const w = cell('ai.weights'); w.value = { ...w.value, missedCorner: 0 };
  const ch = cell('ai.choose');
  const key = Object.keys(ch).find((k) => typeof ch[k] === 'string' && ch[k].includes('const scored = [];'));
  const before = ch[key];
  ch[key] = before
    .replace('const scored = [];', `const isC = (m) => (m.r === 0 || m.r === 7) && (m.c === 0 || m.c === 7);
const cornerOpen = legal.some(isC);
const scored = [];`)
    .replace('let s = 0; for', 'f.missedCorner = cornerOpen && !isC(m) ? 1 : 0;\n  let s = 0; for');
  if (ch[key].split('missedCorner').length !== 2 || !ch[key].includes('cornerOpen =')) throw new Error('patch failed');
  return s;
}

async function arm(missed) {
  const e = new QuiltEngine('e04', { eager: true });
  e.loadSheet(sheet(missed));
  const get = async (id) => (await e.get(id)).data;
  let open = 0, missedN = 0;
  async function play(side, seed, learn) {
    await e.call('new_game');
    const rng = mulberry32(seed);
    for (let p = 0; p < 120 && (await get('phase.current')) === 'play'; p++) {
      const mine = (await get('turn.current')) === side;
      await e.call('match.step', { weights: mine ? undefined : FIXED, seed: 1 + Math.floor(rng() * 1e9), log: mine && learn });
    }
    if (learn && missed) for (const f of await get('ai.move_log')) { if (f.missedCorner) missedN++; if (f.missedCorner || f.corner) open++; }
    return get('winner.current');
  }
  const curve = [];
  for (let gen = 1; gen <= 24; gen++) {
    let w = 0;
    for (let g = 0; g < 8; g++) {
      const side = g % 2 ? 'W' : 'B';
      await play(side, OFF * 1000000 + 1000 * gen + g, true);
      if ((await e.call('learn.update', { side })).data.result === 'W') w++;
    }
    curve.push(w);
  }
  let wins = 0, draws = 0;
  for (let i = 0; i < N; i++) {
    const side = i % 2 ? 'W' : 'B', win = await play(side, 770000000 + i * 13, false);
    if (win === side) wins++; else if (win === 'draw') draws++;
  }
  return { wins, draws, n: N, curve, theta: await get('ai.weights'), ...(missed ? { corner_open: open, corner_missed: missedN } : {}) };
}
const base = await arm(false), miss = await arm(true);
const out = { off: OFF, base, miss, diff: miss.wins - base.wins };
if (OFF === 0) out.harness_ok = JSON.stringify(base.curve) === JSON.stringify(
  JSON.parse(readFileSync(join(A, 'experiments/reversi.json'))).curve.map((c) => c.wins));
console.log(JSON.stringify(out));
