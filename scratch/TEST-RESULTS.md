# v4 model test results (scratch run, 6 Dec 2026, snapshot 2026-11-14)

Ground truth reproduced exactly: curve 3.0247 + 0.5223·log10(TVL), CV 0.9178 / WF 0.9258,
LOO 0.9152, blind miss x3.40 LOO / x3.10 WF; house 0.9958 / 1.0672.
Blend Brier LOO 0.2037 / WF 0.2565 / CV 0.2037 / holdout 0.2202 (n=77).
Logistic beta -0.0519, +0.3272, +0.6927, -0.4853, -0.1040. All match v2/v3.

## Value (log10 RMSE; ship needs BOTH blinds by >0.01 AND >=3 of 4 ways)
- curve (incumbent): CV 0.9178 WF 0.9258 LOO 0.9152 holdout 1.1283 (n=19)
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
- growthLst (carried OLS): CV 0.9108 WF 0.9035 — wins WF by 0.022 but CV by only 0.007 (< margin) — FAILS the rule, as in v2
- catMult global median 0.2138 (published 0.214 — cross-check passes)
- boot SE: slope 0.0897, intercept 0.7055
- SHIPPED VALUE: curve (unchanged)

## Odds (Brier; ship needs BOTH blinds by >0.01 AND >=3 of 4 ways)
- blend (incumbent): LOO 0.2037 WF 0.2565 CV 0.2037 holdout 0.2202 (n=77)
- table: 0.2094 / 0.2673 / 0.2096 / 0.2245; logistic: 0.2160 / 0.2599 / 0.2161 / 0.2208; base: 0.2513 / 0.3523 / 0.2513 / 0.2874
- hazard implied-ever: LOO 0.2116 WF 0.2870 CV 0.2132 holdout 0.2212 — loses ALL FOUR — FAILS
- hazard cat-shrunk: LOO 0.2079 WF 0.2869 CV 0.2105 holdout 0.2212 — FAILS
- hazard placebo (shuffled ages): LOO 0.3030 WF 0.4112 CV 0.2724 holdout 0.4371 — fails, as a placebo must
- hazard shape (12m h12 by bucket): 0-180d 0.248 | 181-365d 0.090 | 366-730d 0.426 | 731-1100d 0.455 | 1101+d 0.175
  — LUMPY, NOT falling with age. The tagline story ("odds that fall with age") is not in this snapshot.
- hazards/day: 0.002425, 0.000227, 0.000269, 0.002766, 0.000527
- calibration G: folds improved 4/5 (0.3: 0.2716->0.3930 DISASTER; 0.4: 0.2565->0.2509; 0.5: 0.2515->0.2496; 0.6: 0.2660->0.2172; 0.7: 0.2342->0.2113)
  boot diff mean +0.02175 (calibration HURTS on average), 95% CI [-0.00414, +0.04749] includes 0 — NOT adopted
  placebo diff +0.16423 (hurts a lot, as a placebo must)
- SHIPPED ODDS: ever-framing blend (unchanged); hazard shown per row as a second reading.

## Consequences for the build
- No model ships changed. Bar 2 rests on the dashboard + honesty infrastructure, not a model win.
- The Method view must show: the four-way table for every challenger, the hazard shape, the dedup refutation,
  the calibration failure (including the 0.3-fold blow-up), and the carried v3 failures.
- No per-row decomposition beyond fitted x odds + farm waterfall (hazard/catmult did not ship).
- Runtime of the full test battery: ~13s (cap 30s).
