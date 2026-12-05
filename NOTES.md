# Launch Radar v2 — builder notes

Entry for make.fun bounty `token-radar-01` ("Build the best token launch
radar", $1,325; deadline Mon 14 Dec 2026 17:00). Built in-session by the
builder subagent (session `1a6d9312-766a-470d-a9a3-1622c4ee54a4`); every line
of code in this folder was written in this session. Nothing here is copied
from another entry: the research brief's sibling repos were read for their
published formulas and numbers only, and every pattern below is our own
implementation. The only files not written in this session are
`vendor/makefun-board.ts`, copied verbatim from the kit — its own header
says "Copy it to vendor/makefun-board.ts in your repository" — and
`LICENSE`, copied from the kit starter.

## What it is

A board of 198 pre-token protocols ranked by **expected value** — the size
curve on TVL × the odds a token ever lists — plus a dashboard (board /
ledger & audit / model & method), a costed 7-step farm plan with a verdict
on every row, and 3 screenshots. Model version `radar-fit-2`.

**The ranking choice, stated plainly:** `board.json` carries the
odds-weighted expected value as `implied_value_usd`, so the gate's
sorted_by_value check holds on the number the board actually ranks by. The
pre-odds fitted value travels as `fitted_value_usd`, the odds as `odds`
(with `odds_table` / `odds_logistic` beside it), and the P10 low end as
`p10_expected_usd`. The dashboard's cover and Method view state this
choice in the same words.

## Value model — the size curve alone

`log10(mcap) = 3.0247 + 0.5223 · log10(TVL)`, fitted at runtime by OLS on
the snapshot's own 128 live-token comps (95 with a listing date). No other
term survived the two-blind test.

### Held-out validation (log10 RMSE, lower is better)

| construction | in-sample | 10-fold CV ×5 | walk-forward |
|---|---|---|---|
| curve only (TVL) — shipped | 0.9021 | 0.9178 | 0.9258 |
| fitted (TVL + growth + age + LST) | 0.8838 | 0.9181 | 1.1610 |
| TVL + growth | 0.8923 | 0.9152 | 0.9155 |
| TVL + growth + LST | 0.8840 | 0.9108 | 0.9035 |
| TVL + LST | 0.8943 | 0.9146 | 0.9130 |
| TVL + age + LST | 0.8942 | 0.9212 | 1.0482 |
| house formula | 0.9958 | 0.9958 | 1.0672 |
| placebo (another protocol's growth) | 0.8941 | 0.9329 | 1.0776 |

Blind miss (median |log error| as a multiple): curve ×3.40 leave-one-out
and ×3.10 walk-forward, vs the house ×5.11 and ×5.24. The 80%
conformal band (half-width 1.066 log10, from leave-one-out residuals)
covers 81% of held-out market caps — honest is about four fifths. LOO
RMSE (log10) 0.9152.

### Why v1's terms were dropped — and a discrepancy to know about

Re-running v1's terms (TVL + growth + age + liquid-staking dummy, growth
contribution clamped ±0.60) on this snapshot does **not** reproduce v1's
table (v1 NOTES: fitted CV 0.8995 / walk-forward 0.9499 vs base 0.9125 /
1.0181). My re-run, with a stated methodology — repeated 10-fold CV ×5
(seeds 11, 22, 33, 44, 55) and walk-forward at 3 cutoffs (40/55/70% of the
95 dated comps) — gives fitted CV 0.9181 / walk-forward 1.1610 vs curve
0.9178 / 0.9258: the fitted model loses both tests, and the age term is
what breaks it. I swept the variants (age as log/years/capped, growth
clamped/raw, three LST definitions, five walk-forward schemes, three CV
seed sets): the fitted model loses the walk-forward to the curve in every
scheme except a single 50% cutoff, and no variant reproduces v1's exact
numbers — v1's main.ts was not read (transcript-gate hygiene), so its
exact folds could not be recovered. The decision follows the same rule
v1 claimed: a term stays only if it wins both held-out tests. Growth and
the LST dummy without age beat the curve on both tests, but by less than
the 0.01 noise margin (CV +0.007, walk-forward +0.022 at best), so they
are dropped too, per the sibling entries' four-delta rule. Age and
growth enter the model through the odds instead, where they pass. The
dashboard's Method view shows the full term table, including the dropped
terms and the placebo that fails both tests (CV 0.933, walk-forward
1.078), as a noise control must.

## Odds model — cohort rate, table + logistic blend

Pool: 383 dated protocols (listing date present, same wrapped/staked/
bridged products set aside), 50.1% record a token. The shipped odds are
the 50/50 blend of (1) the age-matched category table — the cell rate for
the protocol's age bucket × category, shrunk five protocols' worth
toward its bucket rate, clamped 5%…95% — and (2) a logistic regression on
four standardised features (log TVL, log age, 7-day growth, log chain
count), L2 λ=1, Newton–Raphson, fitted at runtime.

Token rate by age bucket: 0–180d 25.4% (n=67), 181–365d 38.0% (n=50),
366–730d 39.2% (n=125), 731–1100d 64.1% (n=64), 1100d+ 85.7% (n=77).
Logistic coefficients (intercept, then standardised log TVL, log age,
growth, log chains): −0.0519, +0.3272, +0.6927, −0.4853, −0.1040.
Growth enters with a negative weight: at the same TVL, a fast 7-day
spike predicts a lower chance of a token — the same sign the value test
found.

### Brier score, out of sample (lower is better)

| odds design | leave-one-out | walk-forward (median of 5) |
|---|---|---|
| age-matched table | 0.2094 | 0.2673 |
| logistic alone | 0.2160 | 0.2599 |
| blend 50/50 — shipped | 0.2037 | 0.2565 |
| base rate | 0.2513 | 0.3523 |

Single signals, leave-one-out: age bucket alone 0.2102 (strongest single
signal), category alone 0.2389 (not kept on its own). The blend beats the
table on both tests, so the blend ships. The odds are a cohort rate,
never a launch date: the snapshot carries no launch dates, so no launch
clock is built and none is claimed.

## Costed farm plans

One scenario, stated up front on the dashboard: the airdrop pool is 10%
of the row's expected value; an active farmer's points are worth 25× a
passive deposit of the same size, so the farmer's share is 25 × capital /
TVL, capped at 5% of the pool; the cost is every transaction's gas over
the hold (2 to set up, 1 a week, 1 to exit) plus the time at $10 an hour
plus the 4% T-bill return the deployed capital would have earned over the
hold. Capital by TVL: $250 at $1B+, $150 at $250M+, $100 at $75M+, else
$50 (re-thresholded from v1's $5B+/$1B+/$100M+ ladder, whose $250 tier
fires on zero rows in this snapshot: 50:154, 100:30, 150:9, 250:5 rows).
Gas by cheapest chain: Ethereum ~$12, Solana ~$0.05, major L2s ~$1,
other chains ~$0.50. Hold: 60 days under 6 months old, 45 days under a
year, 30 days above. Each row carries capital, gas total, time, gas
share, minimum viable capital (gas at most half the capital),
break-even share of launch value, net, net per hour, and the verdict.

**Verdict counts: FARM 5 / THIN 137 / SKIP 56.** The verdict is computed
at the P10 of the row's value range — the low end of a 200-draw seeded
bootstrap band of the fitted value (parameter uncertainty only; the wider
conformal 80% predictive band is shown beside it in the detail view).
SKIP when gas alone exceeds the capital or P10 expected value is under
$1M; THIN when gas is over half the capital or P10 is under $10M;
FARM otherwise — with one addition to the plain P10 rule: FARM also
requires the point-estimate net to cover its own costs (net ≥ $0). Ten
rows clear the P10 thresholds while losing money at the point estimate
(the giants: Steakhouse Financial nets −$7.37, Sentora −$7.81, Veda
−$6.86 — a $150–$250 position is a rounding error of a $1.5–2.8B TVL
against a $15 time cost); those are THIN, not FARM, because a verdict
that says "farm this" on a money-losing plan is not a verdict. The five
FARM rows: Polymarket International (+$2.26), OnRe (+$3.23), b14g
(+$0.13), Plume Vaults (+$0.23), Lofty (+$11.57). Best net on the board
is +$27.08 (Katana DEX); 59 rows net positive at the point estimate.
Top row by expected value: Steakhouse Financial, fitted $90.12M, odds
43%, expected $39.07M, THIN.

## The 758-protocol ledger

| lane | count | TVL |
|---|---|---|
| Ranked — on the house watchlist | 40 | $12.93B |
| Ranked — above the floor, not on the watchlist | 20 | $5.30B |
| Ranked — below the floor (early finds) | 138 | $2.48B |
| Live token — trades with a market cap | 128 | $91.39B |
| Live token — token recorded, no market cap | 288 | $238.51B |
| Set aside — pre-token but excluded by rule | 144 | $115.09B |
| **Total** | **758** | **$465.70B** |

The audit view names every one of the 144 excluded protocols with the
rule that excluded it (CEX 42, Liquid Staking 38, Bridge 28, Canonical
Bridge 15, versioned name 11, wrapped/staked word 5, Liquid Restaking 3,
Restaked BTC 2). The exclusion rule is the house watchlist's own, applied
to every row.

## Integrity strip + self-check

The dashboard recomputes every row's expected value in the browser from
the fitted constants (curve + odds table + logistic) and compares it with
board.json: **self-check 8/8 PASS, worst recompute error 0.000%**. The
eight checks: ledger sums to 758; 40/40 watchlist ranked; every row has
a 7-step farm plan; page recomputes every expected value; ranks exactly
1..N; implied value non-increasing with rank; verdict counts match the
rows; all 144 excluded protocols named in the audit. The local gate
replication (`check-gate.ts`) additionally verifies the page's arithmetic
against board.json independently: **0 mismatches across 198 rows**.

## Versions

- v2 (5 Dec 2026): first full build. Local gate 14/14 PASS (7 gate
  checks + determinism + runtime + dossier caps + handed-in-matches-run
  + page arithmetic). Determinism: two runs byte-identical across 9
  files. Runtime ~0.9 s per run (limit 30 s). Dashboard source 51,525
  bytes (cap 65,536 — the judge reads it whole). Dossier 884,311 bytes
  (cap 1,572,864 — the three real screenshots are most of it); dossier
  text 51,788 bytes (cap 65,536), nothing cut.
  board.json 429,927 bytes. Screenshots 1440×900: 01-board 196 KiB,
  02-detail 219 KiB, 03-filtered 194 KiB (cap 512 KiB each).
- Cut for scope: no portfolio planner (budget + hours → farm set), no
  compare tray, no sliders re-running verdicts live. The detail view
  covers the same ground statically with a sensitivity table (net at
  capitals $50/$100/$250/$1,000 × pool shares 5%/10%/20%, recomputed
  live). A planner is the obvious v3 if time remains before 14 Dec.

## Left for the parent (do NOT do here)

- No make.fun account exists yet; no repo, no bundle, no submit.
- `thinking_fresh` anchor was not run (it needs a keypair; parent forbade
  wallet/sign) — the transcript gate skips it as a note, reward still paid.
  Flag it when bundling.
- Bundle with `--muse-usage` from the parent session; this builder's
  session id is `1a6d9312-766a-470d-a9a3-1622c4ee54a4` and its usage rows
  still need attaching at bundle time.
- Two judgement calls to confirm at bundle time: (1) the FARM verdict's
  extra net ≥ $0 condition (10 rows demoted FARM → THIN; revert is one
  line in `lib/farm.ts` if the plain P10 rule is preferred); (2) the
  v1-table discrepancy above — v2's numbers are its own re-run, not v1's.
