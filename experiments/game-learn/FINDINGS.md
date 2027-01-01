# quilt-arcade game-learn findings

Measured 2026-12-31 on thor. Parent rematch recomputed the headline integers.

## Connect Four — conjunction counts vs linear perceptron

Protocol: 16 generations × 8 games vs frozen θ0, then 40 held-out games, both colours.

| learner | held-out wins / 40 |
|---|---|
| frozen θ0 | 17 |
| linear perceptron | 25 |
| integer conjunction counts | 29 |
| conjunction trained on flipped outcomes | 15 |

Conjunction counts scored higher on this one run of 40 games. The shuffled control stayed below θ0. This is a local held-out measurement, not a claim that conjunction counting is the arcade default.

### Does the gap hold up? Inconclusive (2027-01-01)

29 against 25 in 40 games is within chance, so it was repeated with 8 training seeds and 100 new held-out games each. The pass rule was set first: ahead in at least 7 of 8 confirms, 4 or fewer falsifies.

| training | linear wins / 800 | conjunction wins / 800 | conjunction ahead / tied / behind |
|---|---|---|---|
| 16 × 8 | 506 | 525 | 6 / 1 / 1 |
| 40 × 12 (arcade protocol) | 511 | 527 | 5 / 2 / 1 |

Both are inconclusive. Most conjunction runs score an identical 67/100, which suggests they settle on the same policy. `followups/connect4_full_protocol.mjs` reruns the second row.

## Reversi missed-corner feature: inconclusive (2027-01-01)

`missedCorner` is 1 for every non-corner move while a corner is legal, like gomoku's `missedFive`. Arcade protocol (24 × 8, α = 0.04), 8 training seeds, 100 held-out games each, same pass rule.

| learner | held-out wins / 800 |
|---|---|
| original five features | 351 |
| plus missedCorner | 395 |

It was ahead in 6 of 8 seeds, one short of the rule. The learned weight also went the wrong way: positive in 7 of 8 seeds, which rewards ignoring a corner. So the extra wins should not be credited to the feature working as intended. `followups/reversi_missed_corner.mjs` reruns it, and its unmodified arm reproduces the committed `experiments/reversi.json` win counts at seed offset 0.

## Receipt-gated credit

Honest chain: update applied. Flipped row hash: chain failed, weights restored. HOLD.

## Tic-tac-toe integer counting

Arcade tictactoe had no learner. After 240 training games vs random:

| eval | trained wins / 80 | blank wins / 80 |
|---|---|---|
| vs random | 48 | 39 |
| vs center heuristic | 52 | 22 |

The lift vs random is small. The lift vs center is larger. This does not make the player strong.

## Pong

Independent physics rematched arcade seed 7.

| left policy, 12 seeds vs right tracker | left wins | left points | right points |
|---|---|---|---|
| ball.y tracker | 8 | 73 | 57 |
| wall-reflect intercept | 12 | 84 | 1 |
| origin-relative intercept | 12 | 84 | 1 |
| certainty-gate paddle | 0 | 5 | 84 |
| dual-surprise gate | 12 | 84 | 1 |

Origin-relative intercept matched world intercept exactly. Dual-surprise rows matched intercept exactly, so the surprise gate did not change play on this table. The certainty-gate analogue lost every seed, matching the closed predictive-paddle lane's direction.

T-minus commit delay 0/4/8/16 all won 12/12. Delay 16 conceded 3 points vs 1 at delay 0.

## Not built in this pass

Holdem MCCFR, quilt-ewitness early stop, and dianoia concept transplant remain designed and unrun.
