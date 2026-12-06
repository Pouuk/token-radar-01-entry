# v4 model tests — PRE-REGISTRATION (written 6 Dec 2026, before any v4 test run)

Every rule below was fixed before the first v4 number was computed. A test
that changes its rule after seeing its result is not a test.

## Folds (identical to v2/v3, so numbers compare)
- Value: repeated 10-fold CV x5, seeds 11/22/33/44/55; walk-forward at
  40/55/70% of the 95 dated comps (oldest first by listing date).
- Odds: leave-one-out; walk-forward at 30/40/50/60/70% of the 383 dated
  protocols (oldest first, i.e. age descending), median of the 5 folds.
- Locked holdout: newest 20% by listing date, touched once at the end.
  Value n=19 (of 95 dated comps); odds n=77 (of 383 pool rows).
- Standardisation inside each fold (training fold only). Nested selection
  inside training folds only (inner 5-fold CV, seed 7).

## Ship rule (both must hold)
1. The challenger beats the incumbent on BOTH blinds by more than the
   noise margin: >0.01 log10 RMSE (value) or >0.01 Brier (odds).
2. Four-way bar: the challenger wins >=3 of 4 ways (CV, walk-forward,
   LOO, locked holdout) by more than the margin.
A one-blind win is a loss. A failed test is reported, not hidden.

## A. Hazard / conditional launch odds (12-month window, PRE-REGISTERED)
- Hazard: piecewise-constant per age bucket (5 buckets, same edges as the
  odds table), fit by maximum likelihood on the interval-censored
  likelihood: a tokened protocol launched somewhere in (0, age]; a
  tokenless one is right-censored at its age. No launch dates exist in
  the snapshot (only listing dates), so no launch date is invented.
- Primary: bucket-only hazard. Secondary: bucket x category hazard,
  shrunk toward the bucket hazard with pseudo-count 5.
- Board quantity if it shipped: h12(a) = 1 - S(a+365)/S(a), the chance of
  launching in the next 12 months given tokenless at age a.
- Scored quantity: the hazard's implied ever-rate 1 - S(a), scored on
  held-out ever labels (LOO + WF) against the blend. The hazard and the
  blend are scored on the SAME pool and target, or not at all.
- Placebo: shuffled ages must fail both blinds.
- Ship rule: implied-ever Brier beats the blend on LOO and WF by >0.01.
- Also reported: the hazard shape h12 by bucket — does it fall with age?

## B. Huber robust value fit
- Curve-only features (log TVL + intercept), Huber loss, IRLS.
- Delta grid {0.5, 0.75, 1.0, 1.5} log10 units, chosen by inner 5-fold CV.
- Placebo: permuted market caps (y shuffled) must fail both blinds.
- Ship rule: beats the curve on CV and WF by >0.01 log10 RMSE.
- Secondary (reported, same rule): Huberised 3-signal ridge.

## C. Category-multiple value model (Abdududu formula, as published)
- implied = TVL x category-median(mcap/TVL) shrunk toward the global
  median with k=3 x (TVL/$100M)^(exponent-1) x bounded momentum 0.8-1.5.
- Pre-registered exactly as published: k=3; exponent = OLS slope on the
  TRAINING comps of the fold; global median = median(mcap/TVL) on the
  TRAINING comps; category median on the TRAINING comps; shrinkage
  (n*med_cat + k*med_global)/(n+k); momentum = clamp(1+g, 0.8, 1.5) with
  g = 7-day growth fraction clamped [-0.6, +1.2].
- Two pre-registered variants: momentum ON and momentum OFF.
- Sensitivity (reported, not the ship decision): nested k sweep {1,3,5,10}.
- Placebo: shuffled category labels must fail both blinds.
- Ship rule: a pre-registered variant beats the curve on CV and WF by >0.01.

## D. Four-way bar
- The Method view states the four ways and the win rule BEFORE the
  results table. The locked holdout counts as the fourth way.

## F. One-per-ticker comp set
- Primary dedup rule (PRE-REGISTERED): keep the highest-TVL row per
  ticker (symbol). Sensitivity: keep the earliest-listed row per ticker.
- AMENDMENT (6 Dec, after first data check, before the ship decision):
  the brief inferred ~36 duplicate tickers (128 -> 92) from a tagline.
  The snapshot refutes it: all 128 comps carry distinct symbols and
  distinct gecko_ids; case-insensitively there is exactly ONE collision
  (Beefy BIFI vs BiFi BIFI — two different protocols). One-per-ticker
  therefore gives 127 comps, not 92, and the rival "92" figure is not
  reproducible from the sealed snapshot (no natural exclusion gives 92;
  closest is 94 excluding the wrapped/staked/bridge/CEX categories).
  The rule stands as pre-registered; only the count changes, and the
  test now reports 127 vs 128 with the negative control a random
  127-comp subset.
- Paired scoring: folds defined on the 128 comps (same seeds/cutoffs);
  the dedup model trains on the deduped training subset; both models are
  scored on the SAME held-out comps of the fold.
- Negative control: a random 127-comp subset refit must not beat the
  128-comp curve.
- Ship rule: beats the 128-comp curve on CV and WF by >0.01.

## G. Nested calibration by fifths (odds)
- Outer: the 5 walk-forward folds. Inner: 10-fold CV on the training
  part only, producing out-of-fold predictions; the fifths calibrator
  (fifth's observed rate) is fit on those OOF predictions, frozen, then
  applied once to the outer test fold.
- Adopt only if: the calibrated Brier beats the uncalibrated Brier on
  >=4 of the 5 outer folds AND the paired bootstrap CI (2000 resamples,
  seed 20261206) on the pooled Brier difference excludes 0.
- Placebo: calibrator fit on shuffled OOF predictions must not improve.

## What is NOT re-tested
v3's failed challengers (3-signal ridge, 2-year odds, shrinkage
pseudo-counts 2/10/20, blend-weight sweeps, double-gate table, category
dummies in the logistic) — no changed design, no re-run. Their numbers
are carried from v3 NOTES.md as the record.
