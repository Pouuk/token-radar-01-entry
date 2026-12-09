# v6 model tests — PRE-REGISTRATION (written 9 Dec 2026, before any v6 test run)

Every rule below was fixed before the first v6 number was computed. A test
that changes its rule after seeing its result is not a test. The v4
protocol (scratch/PRE-REG.md in the v4 folder) is carried over unchanged
except for the one new challenger and the new median-miss veto below.

## Folds (identical to v2/v3/v4, so numbers compare)
- Value: repeated 10-fold CV x5, seeds 11/22/33/44/55; walk-forward at
  40/55/70% of the 95 dated comps (oldest first by listing date).
- Odds: not re-tested in v6 — no odds challenger is proposed; the v4
  odds battery (blend, table, logistic, base, hazard, calibration) is
  re-run only as a reproduction gate, and must reproduce v4's numbers.
- Locked holdout: newest 20% by listing date, touched once at the end.
  Value n=19 (of 95 dated comps).
- Standardisation: none — the challenger has no tuning parameter and its
  design ([1, log10 TVL, growth]) needs none. Growth is the snapshot's
  7-day change clamped to [-60, +120]% as a fraction, the same growth()
  the OLS specs use.
- Growth-contribution clamp: as in the OLS growth specs, the growth
  term's contribution to a prediction is clamped to +/-0.60 log10.
  This is fixed here, before running, so the challenger is comparable
  to the OLS growth specs it is judged against.

## The single challenger: L1 (median) curve + 7d growth
- Model: log10(mcap) = a + b*log10(TVL) + c*growth7d, fitted by L1
  (least absolute deviation / median regression) via iteratively
  reweighted least squares from the OLS start: weights
  1/max(|residual|, 1e-3), 50 rounds max, stop when the largest
  coefficient shift is < 1e-10. No tuning parameter, so no nesting.
- Why it is the one try: it combines the two independent sub-margin
  wins on record — L1 alone (v5 V4: CV 0.9127 / WF 0.9227, wins both
  blinds but by 0.0051/0.0031, under the margin, and LOSES the median
  miss x3.68 vs the curve's x3.40) and growth (v2 carry curve+growth+
  logTVL: CV 0.9108 / WF 0.9035, wins both blinds, fails only the CV
  margin by 0.0070). L1 is robust to the known >30x vertical outliers;
  growth is the one added signal that came closest to the bar.
- Expected outcome: FAILURE. Two sub-margin effects rarely add cleanly,
  growth's walk-forward win may be regime-specific, and the base rate
  is 0 shipped challengers in ~30 tries across v2–v5.
- Placebo: the same L1 fit with growth shuffled across comps (seeded
  shuffle, seed 4242) must fail both blinds. A placebo that wins a
  blind voids the test.
- Also reported: median miss (x) on both blinds, LOO, holdout, and the
  fitted coefficients on the full comp set.

## Ship rule (ALL must hold)
1. The challenger beats the curve on BOTH blinds by more than the
   noise margin: >0.01 log10 RMSE on CV and on walk-forward.
2. Median-miss veto (NEW in v6, load-bearing): the challenger must NOT
   lose the median miss on either blind — median miss (x) on CV-blind
   and on WF-blind must be <= the curve's on the same blind. v5's V4
   won RMSE while losing the median miss; a median regression that
   loses the median miss is a contradiction the ship rule must catch.
   Note: the four-way harness reports median miss on LOO and WF, not
   CV. The veto is therefore applied on LOO miss and WF miss — the two
   median-miss numbers the harness computes — and stated that way in
   the results. A challenger that wins RMSE on CV/WF but loses either
   reported median miss still fails.
3. Four-way bar (carried from v4): wins >=3 of 4 ways (CV, WF, LOO,
   holdout) by more than the margin.
If any clause fails, the model ships unchanged (the curve) and the
numbers go in the Method view as a failure. No goalpost-moving.

## Explicitly NOT re-proposed (failed with numbers on record)
- O1 hazard-as-fifth-logistic-feature (v5 near-miss: LOO +0.0032,
  WF +0.0259, loses holdout by 0.0015 — fails the ship rule).
- L1 alone; curve+growth+logTVL re-run; Huber; category-multiple in
  any form; quadratic; piecewise; winsorized; recency-weighted;
  curve+growth. All failed; see v4/v5 NOTES.md.

## Reproduction gates (must pass before the challenger is believed)
- Curve: intercept 3.0247, slope 0.5223, CV 0.9178, WF 0.9258,
  LOO 0.9152, holdout 1.1283, blind miss x3.40 LOO / x3.10 WF.
- House: CV 0.9958 / WF 1.0672.
- Blend Brier: LOO 0.2037 / WF 0.2565 / CV 0.2037 / holdout 0.2202.
- Board: 198 rows, verdicts FARM 5 / THIN 137 / SKIP 56, identical
  to v4's board.json on every row (implied value, verdict, odds,
  fitted, hazard, rank, net, P10 expected).
- FARM totals for the briefing: expected $77,297,611; P10 $59,333,592;
  net $17.34. Planner $250/2h: 5 THIN rows, net $121.23.

## Consequences for the build
- If the challenger fails (expected): ship the curve unchanged, add
  its four-way row + placebo + ship decision to the Method view, and
  record the numbers in TEST-RESULTS.md and NOTES.md.
- If it passes (unexpected): it ships as the value model, the board
  changes, and the briefing/planner/gate numbers are recomputed from
  the new board — the v4 board cross-check then fails by design and
  NOTES.md must say so plainly.
