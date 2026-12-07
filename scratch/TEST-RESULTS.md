# Token Radar v5 — TEST RESULTS (scratch, pre-registered)

Run: 7 Dec 2026. Pools asserted: 128 value comps (95 dated), odds pool 383 (192 tokened / 191 pre-token).
Reproduction gates: curve CV 0.9178 / WF 0.9258 PASS; blend LOO 0.2037 / WF 0.2565 PASS.

## Value — log10 RMSE (ship: beat curve on CV and WF by >0.01)

| Model | CV | Walk-fwd | LOO | Holdout | Miss LOO/WF | Ships? |
|---|---:|---:|---:|---:|---:|:---:|
| curve (incumbent) | 0.9178 | 0.9258 | 0.9152 | 1.1283 | x3.40 / x3.10 | no |
| house | 0.9958 | 1.0672 | 0.9958 | 1.3121 | x5.11 / x5.24 | no |
| V1 cat-slopes | 1.0037 | 0.9870 | 0.9897 | 1.0738 | x4.24 / x3.18 | no |
| V2 quadratic | 0.9264 | 0.9174 | 0.9219 | 1.1279 | x3.38 / x2.83 | no |
| V3 piecewise | 0.9295 | 0.9471 | 0.9235 | 1.1464 | x3.50 / x3.20 | no |
| V4 L1 median | 0.9127 | 0.9227 | 0.9100 | 1.0986 | x3.68 / x2.95 | no |
| V5 winsorized | 0.9178 | 0.9278 | 0.9151 | 1.1309 | x3.42 / x3.09 | no |
| V6a growth+g2 | 0.9563 | 1.3157 | 0.9439 | 1.2871 | x3.86 / x4.00 | no |
| V6b growth x TVL | 0.9191 | 0.9720 | 0.9171 | 1.1683 | x3.92 / x4.47 | no |
| V7 recency-wtd | 0.9186 | 0.9271 | 0.9164 | 1.1406 | x3.51 / x3.10 | no |
| V8 curve+catmult | 0.9230 | 0.9218 | 0.9226 | 1.1119 | x3.77 / x3.08 | no |
| P1 V1 shuffled cats | 1.0590 | 1.1007 | 1.0573 | 1.3285 | x4.54 / x3.86 | no |
| P2 V6a shuffled g | 0.9133 | 0.9482 | 0.9087 | 1.1266 | x3.74 / x3.32 | no |

## Odds — Brier (ship: beat blend on LOO and WF by >0.01)

| Model | LOO | Walk-fwd | CV | Holdout | Ships? |
|---|---:|---:|---:|---:|:---:|
| blend (incumbent) | 0.2037 | 0.2565 | 0.2037 | 0.2202 | no |
| base rate | 0.2513 | 0.3523 | 0.2513 | 0.2874 | no |
| table alone | 0.2094 | 0.2673 | 0.2096 | 0.2245 | no |
| logistic alone | 0.2160 | 0.2599 | 0.2161 | 0.2208 | no |
| hazard implied-ever | 0.2116 | 0.2870 | 0.2132 | 0.2212 | no |
| O1 hazard feature | 0.2005 | 0.2306 | 0.2027 | 0.2217 | no |
| O2 chains x age | 0.2039 | 0.2562 | 0.2039 | 0.2198 | no |
| O3 age x growth tbl | 0.2081 | 0.2572 | 0.2086 | 0.2214 | no |
| P3 O1 shuffled hz | 0.2038 | 0.2572 | 0.2039 | 0.2196 | no |

## O1 diagnostic (the closest call — does NOT ship)

O1 (hazard as a fifth logistic feature) wins 3 of 4 ways but fails the
pre-registered ship rule: LOO improves by only 0.0032 (needs >0.01) and it
loses the locked holdout by 0.0015 (0.2217 vs 0.2202, n=77).

Per-frac walk-forward Brier (blend → O1), all five fracs improve:
- frac 0.3 (n=269): 0.2716 → 0.2414
- frac 0.4 (n=230): 0.2565 → 0.2220
- frac 0.5 (n=192): 0.2515 → 0.2314
- frac 0.6 (n=154): 0.2660 → 0.2259
- frac 0.7 (n=115): 0.2342 → 0.2306
- median WF: 0.2565 → 0.2306 (gain 0.0259)

Pooled WF rows (960 row-fracs): mean squared-error difference O1 − blend =
-0.0276; O1 better on 332/960 rows. Placebo P3 (shuffled hazard) scores
LOO 0.2038 / WF 0.2572 — the blend's numbers — so the WF gain is the hazard
signal, not a fifth-feature artifact.

Why it still does not ship: the pre-registered rule (PRE-REG §2, the
lineage's rule since v3) requires BOTH blinds by >0.01, and LOO — the
largest-sample, lowest-variance estimate (n=383) — improves by only 0.0032.
The gain is concentrated in chronological splits, which is the mechanism
v4's research predicted (the hazard attacks the temporal structure behind
the WF degradation), but the rule was written with that mechanism in mind
and it still fails on LOO. Moving the goalposts now would be post-hoc.
The blend ships; O1's numbers stay in the four-way table and the Method
view as the headline near-miss.

## V4 L1 diagnostic (closest value call — does NOT ship)

L1 median fit wins all four ways (CV 0.9127 vs 0.9178, WF 0.9227 vs 0.9258,
LOO 0.9100 vs 0.9152, holdout 1.0986 vs 1.1283) but none of CV/WF/LOO by
more than the 0.01 margin, and it LOSES the median miss (x3.68 vs x3.40
LOO): it fits the tails better and the typical comp worse. Fails the ship
rule on margin. The curve ships unchanged.
