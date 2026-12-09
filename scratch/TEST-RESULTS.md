# v6 model test results (scratch run, 9 Dec 2026, snapshot 2026-11-14)

Ground truth reproduced exactly: curve 3.0247 + 0.5223·log10(TVL), CV 0.9178 / WF 0.9258,
LOO 0.9152, holdout 1.1283, blind miss x3.40 LOO / x3.10 WF; house 0.9958 / 1.0672.
Blend Brier LOO 0.2037 / WF 0.2565 / CV 0.2037 / holdout 0.2202 (n=77).
Logistic beta -0.0519, +0.3272, +0.6927, -0.4853, -0.1040. All match v2/v3/v4.
The whole v4 battery reproduces: Huber 0.9166 / 0.9305, catmult 0.9888 / 0.9307,
dedup-127 0.9177 / 0.9258, hazard implied-ever 0.2116 / 0.2870, calibration
boot diff mean +0.02175 CI [-0.00414, +0.04749] (not adopted). Total run 10.6s.

## Value (log10 RMSE; ship needs BOTH blinds by >0.01 AND >=3 of 4 ways)
- curve (incumbent): CV 0.9178 WF 0.9258 LOO 0.9152 holdout 1.1283 (n=19)
- fitted: CV 0.9181 WF 1.1610 — FAILS
- growth: CV 0.9152 WF 0.9155 — FAILS (wins both blinds, under the margin)
- growthLst: CV 0.9108 WF 0.9035 — FAILS (wins both blinds, CV by only 0.0070)
- lst: CV 0.9146 WF 0.9130 — FAILS
- noGrowth: CV 0.9212 WF 1.0482 — FAILS
- house: CV 0.9958 WF 1.0672 — FAILS
- huber: CV 0.9166 (+0.0012, under margin) WF 0.9305 (LOSES) LOO 0.9152 holdout 1.1221 — FAILS
- huber-ridge: CV 0.9235 WF 0.9982 — FAILS
- catmult-mom: CV 0.9851 WF 0.9329 (in-sample 0.8400 — overfit via category medians) — FAILS
- catmult: CV 0.9888 WF 0.9307 — FAILS
- catmult-nested-k: CV 0.9578 WF 0.9280 — FAILS
- dedup-127: CV 0.9177 WF 0.9258 — identical to curve; premise refuted (127 comps, not 92)
- dedup-127-earliest: same as dedup-127
- dedup-127-random (control): CV 0.9178 WF 0.9263 — no beat, as a control must
- placebo huber: CV 1.0191 WF 1.1062 — fails, as a placebo must
- placebo catmult: CV 1.0071 WF 0.9892 — fails, as a placebo must
- boot SE: slope 0.0897, intercept 0.7055
- SHIPPED VALUE: curve (unchanged)

## v6 challenger: L1 curve + 7d growth (pre-registered, scratch/PRE-REG.md)
- Full-fit beta: intercept 3.1097, slope 0.5169, growth 0.1432
  (growth contribution clamped to +/-0.60 log10, as in the OLS growth specs).
- Challenger: CV 0.9192 WF 0.9262 LOO 0.9191 holdout 1.1344 (n=19),
  median miss LOO x3.78 / WF x2.86, wins vs curve 0/4.
- vs curve: LOSES both blinds on RMSE (CV +0.0014 worse, WF +0.0004
  worse) — fails clause 1 of the ship rule outright. The median-miss
  picture is split: WF miss x2.86 BEATS the curve's x3.10, but LOO miss
  x3.78 LOSES to the curve's x3.40 — so it would also fail the veto.
- Placebo (shuffled growth, seed 4242): CV 0.9233 WF 0.9237 LOO 0.9248
  holdout 1.0907 — fails both blinds, as a placebo must. (Its holdout
  1.0907 beats the curve's 1.1283, but holdout is one 19-row slice and
  is not a blind in the ship rule; the two blinds both fail.)
- SHIPPED: NO. The curve ships unchanged, as the pre-reg expected.
  The two sub-margin effects did not add: L1 alone won both blinds
  (v5 V4: 0.9127 / 0.9227) and OLS growth won both blinds (0.9108 /
  0.9035), but L1 + growth together lose both. The growth coefficient
  under L1 (+0.14) is small and the median fit moves the intercept up
  (3.11 vs 3.02), which costs RMSE on both blinds.

## Odds (Brier; ship needs BOTH blinds by >0.01 AND >=3 of 4 ways)
- blend (incumbent): LOO 0.2037 WF 0.2565 CV 0.2037 holdout 0.2202 (n=77)
- table: 0.2094 / 0.2673 / 0.2096 / 0.2245; logistic: 0.2160 / 0.2599 / 0.2161 / 0.2208; base: 0.2513 / 0.3523 / 0.2513 / 0.2874
- hazard implied-ever: LOO 0.2116 WF 0.2870 CV 0.2132 holdout 0.2212 — loses ALL FOUR — FAILS
- hazard cat-shrunk: LOO 0.2079 WF 0.2869 CV 0.2105 holdout 0.2212 — FAILS
- hazard placebo (shuffled ages): LOO 0.3030 WF 0.4112 CV 0.2724 holdout 0.4371 — fails, as a placebo must
- hazard shape (12m h12 by bucket): 0-180d 0.248 | 181-365d 0.090 | 366-730d 0.426 | 731-1100d 0.455 | 1101+d 0.175
  — LUMPY, NOT falling with age.
- hazards/day: 0.002425, 0.000227, 0.000269, 0.002766, 0.000527
- calibration G: folds improved 4/5 (0.3: 0.2716->0.3930 DISASTER; 0.4: 0.2565->0.2509; 0.5: 0.2515->0.2496; 0.6: 0.2660->0.2172; 0.7: 0.2342->0.2113)
  boot diff mean +0.02175 (calibration HURTS on average), 95% CI [-0.00414, +0.04749] includes 0 — NOT adopted
  placebo diff +0.16423 (hurts a lot, as a placebo must)
- SHIPPED ODDS: ever-framing blend (unchanged); hazard shown per row as a second reading.

## Consequences for the build
- No model ships changed. The board is v4's board; the briefing totals
  recompute from it (expected $77,297,611; P10 $59,333,592; net $17.34)
  and the planner $250/2h takes the same 5 THIN rows for $121.23.
- The challenger's four-way row, its placebo and its ship decision go
  in the Method view as a failure, per the pre-reg.
