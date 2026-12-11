# Token Launch Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/tl-gu/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/tl-gu/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token launch radar dashboard built for the [make.fun token launch radar bounty](https://make.fun/bounty/token-radar-01) ($1,325 USDC).

Ranks 198 pre-token protocols from the DefiLlama snapshot (2026-11-14) by
implied launch value: what a token would be worth if it launched, times the
discounted odds that it ever does. Every one of the 758 snapshot protocols is
accounted for exactly once — 40 watchlist, 138 early finds below the $50M
floor, 20 above-floor parent-risk rows (off the house watchlist, odds halved),
416 already recording a token, 144 excluded as bridges, staking, exchanges or
wrapped products.

## Model

Both pieces are fitted on the snapshot itself at run time; nothing is
hardcoded by name.

- **Value if launches.** Log market cap on log TVL with a quadratic bend,
  fitted on the 128 live peers that already record a token. The bend is the
  size curve: the market-cap multiple of TVL falls fast for small protocols
  and slower for giants, so a flat multiple overvalues the head. Held out,
  the median miss is ×3.38 leave-one-out and ×3.50 walk-forward (three split
  dates averaged), against ×4.77 / ×4.72 for a flat multiple. Ranges come
  from empirical residual quantiles; leave-one-out coverage is 48% for the
  stated P25–P75 range and 79% for P10–P90.
- **Launch odds.** A current-status survival fit: for every dated protocol we
  know its age and whether it records a token yet. The timing curve is
  quadratic in log age — the record bends (token-first launches among the
  young, a middle-aged dip, a steep rise among the old) — with log TVL and
  7-day growth terms, fitted on protocols at least 30 days old. Repeated
  cross-validated Brier is 0.2178 against 0.2500 for the base rate and
  0.2254 for a straight logistic timing line. 3-year odds condition on no
  token yet; implied value discounts the whole timing curve at 12%/year
  instead of cutting it off at three years.
- **Farm verdicts.** Expected drop is capital × 11% × 3-year odds, minus
  $4 + 0.1% fees, over 2.75 hours; FARM at ≥ $2/hour net. Capital tiers run
  $100–$500 by TVL. Every row carries an 8-step farm plan. 28 FARM,
  159 MARGINAL, 11 SKIP at the stated assumptions; sliders re-price the
  board live.

Every term that was tried ships in the dashboard's evidence tables with its
held-out score, including a slug-hash noise control that must not help and
does not. A term stays only if it lowers both held-out misses (value) or
cross-validated Brier without breaking young-protocol odds (timing).

Head of the board: Steakhouse Financial $69.8M implied, Veda $50.8M,
Gauntlet $50.5M, USDD $40.6M, Sentora Curator $34.6M (parent risk).
Board total $1.49B. A protocol recording no token is not proof it has none.

## Run

```
node main.ts --input <snapshot.json>
```

Reads `--input` (default `/input/snapshot.json`), writes `board.json`,
`data.js`, `dashboard/`, `screenshots/` and `dossier.json` to
`MAKEFUN_OUTPUT_DIR` (default `/output`). Two runs on the same snapshot
produce byte-identical output. The dashboard recomputes every row from the
fitted coefficients in the browser and checks itself against `board.json`
to the dollar.

MIT licensed.
