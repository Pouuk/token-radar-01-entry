# Token Radar v4 — NOTES

Entry for make.fun bounty `token-radar-01` ("Build the best token launch
radar", $1,325). Snapshot: DefiLlama protocol index, as_of 2026-11-14,
758 protocols, floor $50,000,000. Built 6 Dec 2026. **Not submitted** —
this folder is the hand-in, for Bos's review first.

## The short version

No challenger beat the shipped models. The value curve and the
ever-odds blend from v2/v3 ship unchanged, because every idea tested
this round failed the pre-registered bar (beat the incumbent on **both**
blinds — repeated 10-fold CV and walk-forward — by more than 0.01).
What is new in v4 is therefore not a better model but a better
instrument around the same model: a portfolio planner, a movers
section, a 2D farm matrix, a research-note tab, the 12-month hazard on
every row, bootstrap rank ranges, and the four-way validation bar
stated in the Method view before its results table. The honest ceiling
is the curve's own error (see §6).

## 1. What is new from scratch (authored lines)

Every line below was written fresh in this session by the Muse
builder. No v2/v3 file was copied or re-typed as the bulk of this
entry; formulas and field names were re-derived from the snapshot's
own facts, which is why the shipped numbers are identical to v2/v3's
— the same data, fitted the same way, gives the same fit.

| File(s) | Lines | What |
|---|---|---|
| `lib/num.ts` | 181 | numeric toolkit: OLS, weighted OLS, ridge, Huber IRLS, solver, folds helpers' math |
| `lib/snap.ts` | 214 | snapshot parse, ranking/exclusion rules as a named list, 6-lane ledger + audit |
| `lib/folds.ts` | 124 | shared fold machinery: repeated CV, walk-forward, LOO, locked holdout, nested pick |
| `lib/value.ts` | 786 | value comps, OLS specs, Huber, category-multiple, dedup, four-way harness, bootstrap bands |
| `lib/odds.ts` | 738 | odds pool, table + logistic, blend, hazard (interval-censored ML), calibration test |
| `lib/farm.ts` | 401 | gas/capital/hold tiers, 7-step plans, verdicts, greedy portfolio planner |
| `lib/board.ts` | 254 | board rows (incl. hazard_12m, rank_p10/p90), quarantine, planner scenarios |
| `lib/radar.ts` | 234 | assembles everything the dashboard renders; movers, ledger, validation payload |
| `main.ts` | 107 | entrypoint: parse, build, board gate, write board.json + data.js + dossier |
| `check-gate.ts` | 426 | 22 gate checks (see §7) |
| `dashboard/app.js` | 661 | fresh architecture: string-template rendering + event delegation (v3 used an el() DOM builder) |
| `dashboard/app.css` | 73 | dark board, green #3fbf7f expected values, amber THIN |
| `dashboard/index.html` | 15 | shell: main#board, data.js + app.js, no network URLs |
| `scratch/*.ts` | 95 | test runner + two diagnostics (cold-vs-warm logistic, per-fold WF comparison) |
| **Total fresh** | **4,309** | |

Not authored, and not counted above: `vendor/makefun-board.ts` (373
lines, copied verbatim from the kit starter as its header instructs),
`LICENSE` (23 lines), `research.md` (166 lines, the brief — read, not
overwritten). This NOTES.md is itself authored (289 lines).

**Counting method:** `wc -l` over every file in the entry folder,
split by whether the file was written fresh in this session or
copied/pre-existing. Authored share of the folder's code: 4,309 /
(4,309 + 562) = **88.5%**. That is a line count, not the submission
system's own authored-% computation — the transcript gate's count is
authoritative for the entry. What the count cannot show, and what
matters more: the dashboard is a different architecture from v3's
(string templates + delegation vs an el() DOM builder), the lib is a
different decomposition (separate folds/value/odds/farm modules with a
shared fold harness), and the Method view states the four-way bar
before its results. Nothing was gamed by renaming variables or
reordering files.

## 2. Blind-test table — value (log10 RMSE)

Folds (pre-registered, §3.0): repeated 10-fold CV ×5 (seeds
11/22/33/44/55), walk-forward at 40/55/70% of the 95 dated comps,
leave-one-out, and a locked chronological holdout (newest 20%, n=19)
touched once at the end. Standardisation inside each fold. "Beats
curve" counts the four ways a model beats the curve at all, any
margin — the ship rule needs more: both blinds by >0.01.

| Model | CV | Walk-fwd | LOO | Holdout | Beats curve |
|---|---:|---:|---:|---:|---:|
| **Size curve (shipped)** | **0.9178** | **0.9258** | **0.9152** | **1.1283** | — |
| House (×0.214 of TVL) | 0.9958 | 1.0672 | 0.9958 | 1.3121 | 0/4 |
| Huber curve (δ nested) | 0.9166 | 0.9305 | 0.9152 | 1.1221 | 0/4 |
| Huberised 3-signal ridge | 0.9235 | 0.9982 | 0.9237 | 1.1095 | 1/4 |
| Category-multiple k=3, no momentum | 0.9888 | 0.9307 | 0.9937 | 1.1092 | 1/4 |
| Category-multiple k=3, momentum | 0.9851 | 0.9329 | 0.9904 | 1.1233 | 0/4 |
| Category-multiple, nested k | 0.9578 | 0.9280 | 0.9633 | 1.1260 | 0/4 |
| One-per-ticker (127 comps) | 0.9177 | 0.9258 | 0.9151 | 1.1202 | 0/4 |
| One-per-ticker, earliest-listed | 0.9177 | 0.9258 | 0.9151 | 1.1202 | 0/4 |
| Random 127-comp control | 0.9178 | 0.9263 | 0.9152 | 1.1301 | 0/4 |
| Curve + growth + log TVL (v2 carry) | 0.9108 | 0.9035 | 0.9100 | 1.0867 | 2/4 |
| Curve + growth (v2 carry) | 0.9152 | 0.9155 | 0.9156 | 1.0940 | 2/4 |
| Curve + log TVL (v2 carry) | 0.9146 | 0.9130 | 0.9112 | 1.1242 | 1/4 |
| Full fitted (v2 carry) | 0.9181 | 1.1610 | 0.9178 | 1.0906 | 1/4 |
| No-growth (v2 carry) | 0.9212 | 1.0482 | 0.9182 | 1.1311 | 0/4 |
| Placebo: Huber on permuted caps | 1.0191 | 1.1062 | — | — | — |
| Placebo: cat-multiple, shuffled categories | 1.0071 | 0.9892 | — | — | — |

Blind miss (the factor a prediction is typically off by): curve
×3.40 LOO / ×3.10 walk-forward; house ×5.11 / ×5.24. Conformal 80%
band half-width ±1.066 log10, coverage 81%; per-category bands cover
84%. Bootstrap SEs: slope 0.0897, intercept 0.7055. **vs v3:** the
shipped curve is identical to v3's (same snapshot, same fit) — CV
0.9178 / WF 0.9258 in both. No value challenger beats it on both
blinds by >0.01. The closest call is curve + growth + log TVL, which
beats the curve on both blinds but by 0.0070 on CV — under the margin
— so it fails the rule exactly as it did in v2.

## 3. Blind-test table — odds (Brier)

Pool: 383 dated protocols, 50.1% tokened. Same four ways; holdout
n=77. "Beats blend" counts the ways a model beats the ever-blend by
more than 0.01.

| Model | CV | Walk-fwd | LOO | Holdout | Beats blend |
|---|---:|---:|---:|---:|---:|
| **Ever-blend (shipped)** | **0.2037** | **0.2565** | **0.2037** | **0.2202** | — |
| Age×category table alone | 0.2096 | 0.2673 | 0.2094 | 0.2245 | 0/4 |
| Logistic alone | 0.2161 | 0.2599 | 0.2160 | 0.2208 | 0/4 |
| Base rate (50.1%) | 0.2513 | 0.3523 | 0.2513 | 0.2874 | 0/4 |
| Hazard's implied ever-rate | 0.2132 | 0.2870 | 0.2116 | 0.2212 | 0/4 |
| Hazard, category-shrunk | 0.2105 | 0.2869 | 0.2079 | 0.2212 | 0/4 |
| Placebo: hazard, shuffled ages | 0.2724 | 0.4112 | 0.3030 | 0.4371 | — |

Calibration by fifths (LOO blend, mean predicted / observed):
0.235/0.237, 0.386/0.299, 0.484/0.487, 0.623/0.636, 0.768/0.844.
Nested calibration test: 4 of 5 outer folds improve (0.3: 0.2716→
0.3930 disaster; 0.4: 0.2565→0.2509; 0.5: 0.2515→0.2496; 0.6:
0.2660→0.2172; 0.7: 0.2342→0.2113) but the paired bootstrap mean is
+0.02175 (calibration hurts on average) and the 95% CI [−0.00414,
+0.04749] includes 0 — **not adopted**. Placebo calibrator on
shuffled OOF predictions: +0.16423 (hurts a lot, as a placebo must).
**vs v3:** the shipped blend is identical to v3's — LOO 0.2037 / WF
0.2565 in both. Carried v3 failures (not re-run, recorded as static
evidence): table shrink 2/10/20 (LOO 0.2042/0.2038/0.2043, WF
0.2556/0.2570/0.2574), blend weights 0.25/0.75 (0.2076/0.2598,
0.2043/0.2581), double-gate table (0.2055/0.2581), logistic + 10
category dummies (LOO 0.2005, WF 0.2660), 2-year odds (pool 227,
84.6% positive, 156 censored; LOO 0.1160 on its own pool, WF 0.5344
vs its base rate 0.1075).

## 4. What shipped, what failed, what was cut

**Shipped (the model):** the size curve
log10(mcap) = 3.0247 + 0.5223 · log10(TVL), and the ever-blend odds
(50/50 age×category table, shrink 5, clamp 5%…95% + logistic on log
TVL, log age, 7-day growth, log chains; L2 λ=1). Unchanged from v2/v3
because nothing beat them. Farm scenario unchanged: 10% airdrop pool,
farmer share 25×capital/TVL capped 5%, gas by cheapest chain,
$10/h time, 4% T-bill, capital tiers $50/$100/$150/$250, hold
30/45/60 days. Verdicts FARM 5 / THIN 137 / SKIP 56. Quarantine: the
6 largest by TVL (Sentora Curator, Steakhouse Financial, Gauntlet,
Veda, USDD, Nonce Capital).

**Shipped (the dashboard):** portfolio planner (budget + hours/week,
greedy by net-per-hour, skips SKIP rows and quarantined giants, every
left-out row names its reason; 4 stored scenarios cross-checked by
the gate); movers (7d TVL gainers/fallers); 2D farm matrix (expected
value × net); research-note tab (four-way results in words, the
hazard reading, what was cut, the limits); break-even airdrop share
per row; bootstrap rank ranges (rank_p10–rank_p90, 200 refits) in the
board and the detail view; hazard_12m column + hazard shape table;
four-way tables for every model + placebos + calibration failure +
carried v3 failures; integrity strip extended to 12 checks (planner
scenarios, movers, hazard column, rank ranges, four-way presence).
Kept from v3 and re-implemented from scratch: quarantine lane,
what-if sliders (capital $50–$1,000, pool share 5–20%, changed rows
marked `*`), Compare-3 pins, per-row odds formula, per-category
bands, CSV/JSON export, size-curve plot in the detail view, URL-hash
state. Green colour scheme kept (#3fbf7f expected figures/bars, logo
dot, Board tab, sliders; THIN pills amber).

**Failed (tested, not shipped):**
- **A. Hazard odds** — the 12-month hazard, interval-censored ML,
  piecewise-constant per bucket, pre-registered before looking.
  Implied-ever Brier LOO 0.2116 / WF 0.2870 vs blend 0.2037 / 0.2565;
  loses all four ways (0/4). Category-shrunk hazard also fails
  (0.2079 / 0.2869). Its shape is lumpy, not falling with age: 24.8%
  at 0–180d, 9.0% at 181–365d, 42.6% at 366–730d, 45.5% at
  731–1100d, 17.5% past 1100d. The tagline story ("odds that fall
  with age") is not in this snapshot. The hazard stays on the board
  as a second reading per row (see judgement call 2).
- **B. Huber robust value** — CV 0.9166 (a win of 0.0012, under the
  margin) and WF 0.9305, a loss. Huberised 3-signal ridge: CV 0.9235
  / WF 0.9982. Both fail.
- **C. Category-multiple value** — momentum ON CV 0.9851 / WF 0.9329,
  OFF CV 0.9888 / WF 0.9307, nested-k CV 0.9578 / WF 0.9280. Worse
  than the curve on CV despite a better in-sample fit (0.8400 vs
  0.9021) — overfit through the category medians. Global median
  0.2138 (published 0.214 — cross-check passes).
- **F. One-per-ticker comps** — the brief inferred ~36 duplicate
  tickers (128→92) from a tagline. The snapshot refutes it: all 128
  comps carry distinct symbols and distinct gecko_ids; exactly one
  case-insensitive collision exists (Beefy BIFI vs BiFi BIFI).
  One-per-ticker gives 127 comps, not 92, and the refit is identical
  to the curve to four decimals (CV 0.9177 / WF 0.9258). The random
  127-comp control also shows no beat (0.9178 / 0.9263).
- **G. Nested calibration by fifths** — 4/5 folds improve, but the
  paired bootstrap says it hurts on average (mean +0.02175, CI
  includes 0). Not adopted.

**Cut (never built):** a WAIT verdict / crowding flag — no
back-tested rule was found for either, and a verdict without a rule
would be decoration; the test is reported here instead. A dark theme
— the dashboard is already dark. Per-row decomposition beyond fitted
× odds + the farm waterfall — the hazard and the category-multiple
did not ship, so a decomposition into them would be fake. The
live-tokens table was dropped from the Ledger view to make room for
the planner (v3 NOTES.md's own instruction); the ledger's job is
accounting for all 758 protocols, and the six lanes already do that.

## 5. The two judgement calls

1. **The FARM net ≥ $0 extra condition (kept).** A FARM verdict
   requires net ≥ $0 at the point estimate, on top of the P10
   thresholds (gas ≤ half the capital, P10 expected ≥ $10M). This
   demotes exactly 10 rows from FARM to THIN in v4 — including all
   six quarantined giants (Steakhouse Financial, Sentora Curator,
   Veda, Gauntlet, USDD) plus Hive Protocol, Upshift, BitFi Basis,
   OpenTrade and DeFi Saver Asset Management. Without the rule the
   board would call the six largest protocols "farms" on P10 grounds
   while their point-estimate nets are negative (−$4.74 to −$28.58).
   The rule is a judgement call, not a fitted parameter: it says a
   farm must pay at the point estimate, not only survive the low end.
   It is stated in the Method view so a reader can see its cost.
2. **The hazard is shown, not used.** The hazard failed as a ranking
   model (0/4), but its reading — the lumpy age shape — is the most
   interesting descriptive fact this round produced, and it directly
   contradicts the tagline the brief started from. So every row shows
   its 12-month hazard beside the ever-odds, and the Method view
   carries the hazard shape table and the four-way loss. The risk is
   a reader mistaking the hazard for the ranking odds; the mitigation
   is the label ("12m hazard"), the detail view's paragraph explaining
   the two different questions, and the Method view stating the loss
   in the same section. If Bos prefers the hazard hidden entirely, it
   is one column and one table to remove.

(Also stated, not a judgement call: the planner's weekly hours are
`time_hours / weeks` — the plan's hours spread over the hold period;
the planner never offers a SKIP row or a quarantined giant.)

## 6. Honest ceiling

Bar 2 was "judge dev provisional above v3's 0.903325". v4 cannot
honestly claim that on the model: the shipped model is byte-for-byte
the same fit as v3's, and every challenger failed. If the judge's dev
score is mostly the model, v4 should score about the same as v3
(~0.90), not above it — the entry's gains are all in the instrument
(planner, hazard reading, four-way evidence, rank ranges, 12-check
integrity strip), which is what v3's polish also was, and v3's polish
did not raise the dev score (0.914 → 0.903). The realistic ceiling
for v4 is therefore **around v3's score, possibly a touch above it on
the strength of the planner and the hazard work, and no higher** —
unless the judge weights the dashboard and the evidence more than v3's
judge did. What would actually beat the ceiling: a model that wins
both blinds by >0.01 on a *different* signal the snapshot carries
(the growth signal came closest, 0.0070 short on CV), or a genuinely
new data source — the snapshot's listing dates bound the hazard test,
and its 128 comps bound the value fit. Neither is available inside
this entry's rules.

The planner also deserves one honest sentence: it maximises expected
net, so its top picks are THIN rows (Katana DEX net $27.05, BTCfi CDP
$25.98, SyncSwap $24.40…), not the five FARM rows — the FARM rows
have small nets ($0.12–$11.55) and only Lofty enters the plan at
$1,000/5h, OnRe at $2,500/10h. The planner and the verdicts pull in
different directions on purpose; a farmer who wants the low end
covered should read the FARM list, not the plan.

## 7. Build and gate receipts

- `node main.ts --input <snapshot> --output ./out` — 198 rows ranked
  (40 watchlist, 158 early), runtime ~14 s per run (cap 30 s).
- `node check-gate.ts` — **22/22 PASS**, including: dashboard source
  64,818 bytes (cap 65,536); dossier 847,464 bytes (cap 1,572,864);
  dossier text 65,081 bytes (cap 65,536); determinism (two runs
  byte-identical across 9 files); page arithmetic 0 mismatches across
  198 rows (worst relative error 0.0001%); planner scenarios match
  the board; movers match the board; quarantine is the 6 largest by
  TVL; bands contain every expected value; hazard + rank range on
  every row; four-way bar present (15 value models × 4 ways + hazard
  + blend).
- Screenshots (1440×900, each ≤512 KiB, rendered locally with
  chrome-headless-shell against `out/dashboard/`):
  `screenshots/01-board.png` (204,281 B), `screenshots/02-detail.png`
  (193,954 B, Steakhouse Financial), `screenshots/03-filtered.png`
  (187,086 B, verdict=FARM filter, 5 rows).
- Dossier: `out/dossier.json`, rebuilt by main.ts from `out/` and
  byte-identical to the gate's fresh rebuild.
- Submission budget: v2 + v3 used at least 2 of the 10 lifetime
  submissions — confirm the exact remaining count before bundling v4.
- `thinking_fresh` anchor was not run in v2/v3 (needs a keypair;
  parent forbade wallet/sign) — flag it when bundling, as v2/v3 NOTES
  did.
