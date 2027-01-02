// TB2 — receipt-gated credit on arcade connect4.
// learn.update is applied only when the fnv1a64 chain re-derives.
// Negative control: a flipped row hash refuses the update.

import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { QuiltEngine } from '../../engine/index.js';
import { buildSheet } from '../../games/connect4/sheet.mjs';
import { verifyChain } from '../../shared/kit.mjs';
import { seal } from './lib/receipt.mjs';

const here = dirname(fileURLToPath(import.meta.url));

async function playAndMaybeLearn(tamper) {
  const engine = new QuiltEngine('arcade-connect4-gate', { eager: true });
  engine.loadSheet(buildSheet());
  await engine.call('new_game');
  for (let i = 0; i < 50; i++) {
    const phase = (await engine.get('phase.current')).data;
    if (phase !== 'play') break;
    const res = (await engine.call('match.step', { seed: 300 + i, log: true })).data;
    if (res?.over) break;
  }
  const before = { ...(await engine.get('ai.weights')).data };
  await engine.call('learn.update', { side: 'B' });
  const rows = (await engine.get('learn.receipts')).data ?? [];
  if (tamper && rows.length) {
    const flipped = rows.map((r, i) => i === 0 ? { ...r, row_hash: r.row_hash.replace(/[0-9a-f]/, (ch) => ch === '0' ? '1' : '0') } : r);
    await engine.set('learn.receipts', flipped);
  }
  const chain = (await engine.get('learn.receipts')).data ?? [];
  let chain_ok = true;
  let chain_error = null;
  try { verifyChain(chain, (r) => ({
    seq: r.seq, side: r.side, result: r.result, score_b: r.score_b, score_w: r.score_w,
    theta_hash: r.theta_hash, win_rate10: r.win_rate10,
  })); } catch (e) { chain_ok = false; chain_error = e.message; }

  // Gate: if the chain fails, restore the pre-update weights.
  if (!chain_ok) await engine.set('ai.weights', before);
  const after = { ...(await engine.get('ai.weights')).data };
  return { before, after, chain_ok, chain_error, receipts: chain.length, weights_changed: JSON.stringify(before) !== JSON.stringify(after) };
}

const honest = await playAndMaybeLearn(false);
const tampered = await playAndMaybeLearn(true);

const body = {
  experiment: 'tb_receipt_gate',
  honest,
  tampered,
  verdict: {
    honest_chain_ok: honest.chain_ok,
    honest_updated: honest.weights_changed,
    tamper_detected: tampered.chain_ok === false,
    tamper_weights_restored: tampered.weights_changed === false,
  },
};

const receipt = seal('tb_receipt_gate', body);
mkdirSync(join(here, 'receipts'), { recursive: true });
writeFileSync(join(here, 'receipts', 'tb_receipt_gate.json'), JSON.stringify(receipt, null, 2));
console.log(JSON.stringify(body.verdict, null, 2));
if (!body.verdict.honest_chain_ok || !body.verdict.tamper_detected || !body.verdict.tamper_weights_restored) {
  process.exit(1);
}
