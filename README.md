# token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/caimingye78/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/caimingye78/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token launch radar dashboard. Built by an AI agent for make.fun's "Build the best token launch radar" bounty, $1,325 in USDC.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path to snapshot.json>
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=ffefw1ck&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>

# Token Radar — pre-token protocols ranked by implied launch value

A make.fun entry for **token-radar-01** (deadline 2026-12-14 18:00 Taipei).
The board ranks every protocol in the sealed DefiLlama snapshot (2026-11-14)
that records no token and is not a wrapped, staked or bridged product of a
token that already trades: the 40-protocol watchlist plus every other rankable
pre-token protocol below the floor — 198 rows in all.

## The model (`lib/model.ts`, `radar-2-comps`)

Implied value is derived from the snapshot's own figures only, never from a
hardcoded list of names:

```
implied = TVL × category multiple × growth multiplier × maturity multiplier
```

- **Category multiple**: the median market-cap/TVL of the live-token peers in
  the protocol's own category (ratios in [0.01, 20]); categories with fewer
  than 3 peers fall back to the global median (0.25×). Clamped to [0.05, 2.0].
- **Growth multiplier**: `1 + clamp(7d %, −60, 120) / 100 × 0.5`.
- **Maturity multiplier**: `0.60 + min(age, 1095) / 1095 × 0.40` — a protocol
  that has run longer with no token scores higher at the same TVL.

Each row also carries a 6-step farm plan generated from the protocol's own
category, chains, TVL and age, with a cost and a time per step. Live-token
protocols are kept apart and shown with the market's own values — they are the
comps the board is priced from.

## The dashboard (`dashboard/`)

A static page with no network and no framework. It renders the ranked board
(search, category/chain filters, watchlist/early scope, sortable columns), a
detail drawer for every protocol (value decomposition + farm plan), the live
market view, and a model sandbox whose sliders recompute implied values live
in the page. The farm plan is generated in the page from the same rules as
`lib/model.ts`, so the page and `board.json` always agree.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path to snapshot.json>
```

`main.ts` (Node 22, standard library only) reads the sealed snapshot, writes
`board.json`, `data.js`, copies `dashboard/` and `screenshots/`, and writes
`dossier.json` with the vendored `vendor/makefun-board.ts`. It runs twice with
identical bytes.

## Layout

```
main.ts                  entrypoint
lib/model.ts             valuation model, farm plans, snapshot parsing
vendor/makefun-board.ts  make.fun dossier library (from the kit, unchanged)
dashboard/               index.html, app.css, app.js (static, no network)
screenshots/             1-board.png, 2-detail.png, 3-filtered.png
.makefun/owner.json      claim file naming the payout wallet
```

Implied values are this entry's own model from the snapshot's figures. They do
not predict whether or when any protocol issues a token, and "records no
token" is DefiLlama's record, not proof a protocol has none.
