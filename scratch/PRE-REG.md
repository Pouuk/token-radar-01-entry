# Token Radar v5 — PRE-REG (written before any challenger result was seen)

**Date:** 7 Dec 2026. Every challenger below is tested under §2.0 of research.md.
Nothing ships unless it beats the incumbent on BOTH blinds by more than the margin.
A challenger that wins one blind only is a loss. A failed test is reported in
NOTES.md with its numbers — it is not re-run with a changed design.

## 0. Pools (asserted by the harness before any fit)

- Value comps: `mcap_usd > 0` → n=128. Dated comps: comps with `listed_at` → n=95.
- Odds pool: `listed_at` non-null AND passes the house exclusion rules
  (category / versioned name / wrapped word / exchange prefix) → n=383,
  of which 192 tokened (gecko_id or symbol non-null) and 191 pre-token.
- Age: whole days from `listed_at` to `as_of` 2026-11-14; unknown age → 365 stand-in.
- Growth: change_7d clamped to [-60, +120] as a fraction (0 when null).

## 1. Folds (identical for every model)

- Repeated 10-fold CV ×5, seeds 11/22/33/44/55 (mulberry32 shuffle).
- Walk-forward value: fractions 0.4 / 0.55 / 0.7 of the 95 dated comps, oldest first.
- Walk-forward odds: fractions 0.3 / 0.4 / 0.5 / 0.6 / 0.7 of the 383 dated protocols.
- LOO over the full pool. Locked holdout: newest 20% of dated rows, touched once.
- Standardisation inside each fold (means/SDs from the training fold only).
- Nested parameters: inner 5-fold CV (seed 7) on the training fold only;
  ties go to the LAST (most conservative) candidate.

## 2. Ship rule

- Value: beat the curve's CV **and** walk-forward log10 RMSE by > 0.01.
- Odds: beat the blend's LOO **and** walk-forward Brier by > 0.01.
- Incumbents: curve CV 0.9178 / WF 0.9258; blend Brier LOO 0.2037 / WF 0.2565.
- Reproduction gate: the harness must reproduce the curve (CV 0.9178 / WF 0.9258)
  and the blend (LOO 0.2037 / WF 0.2565) to 4 decimals before any challenger
  result is trusted. If it cannot, the folds differ and nothing is decided.

## 3. Value challengers

- V1. Category slopes: per-category OLS slope shrunk toward the global slope,
  slope_c = (n_c * slope_c + k * slope_global) / (n_c + k), k nested {5, 15, 50};
  intercept refit per category at the shrunk slope. Categories with n_c < 3
  take the global slope outright.
- V2. Quadratic curve: y = a + b*x + c*x^2, x = log10(TVL). Plain OLS, no tuning.
- V3. Piecewise linear: one breakpoint in x = log10(TVL), nested {7.0, 7.5, 8.0, 8.5};
  two segments, continuous at the break.
- V4. Median (L1) fit: IRLS with weights 1 / max(|r|, 0.05), intercept + slope,
  50 rounds max, start from OLS.
- V5. Winsorized OLS: clip y-residuals at ±k SD and refit once, k nested {2.0, 2.5, 3.0}.
- V6. Growth interactions: (a) curve + g + g^2; (b) curve + g*(x - mean x),
  g = clipped growth fraction. Plain OLS on the design, no tuning.
- V7. Recency-weighted OLS: weights exp(-age / tau) on dated comps,
  tau nested {365, 730, 1460} days.
- V8. Curve + category-multiple ensemble: prediction in log space,
  w * curve + (1 - w) * catmult, w nested {0.25, 0.5, 0.75}; catmult is the
  v4 formula (category median mcap/TVL shrunk k=3 toward global 0.214,
  momentum OFF — the momentum variant already failed).

## 4. Odds challengers

- O1. Hazard as a logistic feature: the 12-month hazard (fitted as in v4:
  piecewise-constant per age bucket by current-status ML) added as a fifth
  input to the blend's logistic.
- O2. Chains × age interaction: logistic + log-chains * log-age term.
- O3. Age × growth-sign table: table cells by age bucket × growth sign
  (gainer if change_7d > 0, faller otherwise, null counts as faller),
  shrink 5, blended 50/50 with the same logistic as the incumbent.

## 5. Placebos (must fail both blinds, or the win is not real)

- P1. V1 with shuffled category labels.
- P2. V6 with shuffled growth values.
- P3. O1 with shuffled hazard values.

## 6. What ships if nothing beats the incumbents

The v2/v3/v4 models ship unchanged (curve + ever-blend), and v5's gains are
the dashboard instruments in research.md §3 (category view, verdict explainer,
sensitivity panel, miss audit, value decomposition, top calls). The NOTES.md
must then state the honest ceiling exactly as v4's did: the dev score is
unlikely to rise on the model, and the new views are the lever.
