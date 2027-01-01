# quilt-arcade game-learn

CPU experiments for turn-based and real-time learning on the arcade sheets.
Each runner writes an fnv1a64 receipt under `receipts/`.

```bash
node tb_connect4_conjunction.mjs
node tb_receipt_gate.mjs
node tb_ttt_count.mjs
node rt_pong_learn.mjs
```

Pong physics in `lib/pong.mjs` rematches arcade seed 7: 5241 ticks, left 7, right 3.

These runs are local measurements. They are not published arcade results.

`followups/` holds the larger repeat runs quoted in `FINDINGS.md`, with their raw results.
