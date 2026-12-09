# Token Radar v6 — NOTES

Entry for make.fun bounty `token-radar-01` ("Build the best token launch
radar", $1,325). Snapshot: DefiLlama protocol index, as_of 2026-11-14,
758 protocols, floor $50,000,000. Built 9 Dec 2026. **Not submitted** —
this folder is the hand-in, for Bos's review first.

## The short version

No challenger beat the shipped models — again. The value curve and the
ever-odds blend from v2/v3/v4 ship unchanged, because the one new idea
this round, an L1 (median-regression) curve with 7-day growth, failed
the pre-registered bar on both blinds (see §4). What is new in v6 is
therefore, again, not a better model but a better instrument around
the same model — and this time the instrument is deliberately
smaller than v4's and v5's: two features, both about reading the
board honestly. First, a Top FARM briefing at the top of the Board
view that states the five FARM rows in one line each, with three
separately labelled totals and the mandatory contrast that the
planner's $250/2h plan nets $121.23 from five THIN rows — about seven
times the FARM set's $17.34. Second, Compare-3 rebuilt as a full
17-metric table in which "best" is highlighted only where best is a
value judgement. A third idea, a P10/P50/P90 risk triad, was worked
through and **rejected before building**: the maths proves the triad
is wrong for this payoff (see §5), so the dashboard prints no low
quantile of the realised payoff anywhere, and every band it does show
is labelled in full as an "80% fitted-value band, odds held fixed".
The honest ceiling is the curve's own error (see §7).

## 1. What is new from scratch (authored lines)

Every line below was written fresh in this session by the Muse
builder. No v4/v5 file was copied or re-typed as the bulk of this
entry; formulas and field names were re-derived from the snapshot's
own facts, which is why the shipped numbers are identical to v4's —
the same data, fitted the same way, gives the same fit, and
`out/board.json` is byte-identical to v4's (0 differences on all 198
rows, verified by `cmp`).

| File(s) | Lines | What |
|---|---|---|
| `lib/num.ts` | 195 | numeric toolkit: OLS, weighted OLS, ridge, Huber IRLS, solver — plus `l1()` median regression via IRLS (new) |
| `lib/snap.ts` | 220 | snapshot parse, ranking/exclusion rules as a named list, 6-lane ledger + audit |
| `lib/folds.ts` | 124 | shared fold machinery: repeated CV, walk-forward, LOO, locked holdout, nested pick |
| `lib/value.ts` | 861 | value comps, OLS specs, Huber, category-multiple, dedup, four-way harness, bootstrap bands — plus the L1+growth challenger, its placebo, and the worst-LOO-miss field (new) |
| `lib/odds.ts` | 739 | odds pool, table + logistic, blend, hazard (interval-censored ML), calibration test |
| `lib/farm.ts` | 358 | gas/capital/hold tiers, 7-step plans, verdicts, greedy portfolio planner |
| `lib/board.ts` | 255 | board rows (incl. hazard_12m, rank_p10/p90), quarantine, planner scenarios |
| `lib/radar.ts` | 260 | assembles everything the dashboard renders; movers, ledger, validation payload — plus the challenger block and `worst_miss_loo` (new) |
| `main.ts` | 109 | entrypoint: parse, build, board gate, write board.json + data.js + dossier |
| `check-gate.ts` | 553 | 26 gate checks: the 22 v4 checks + 4 new v6 checks (see §8) |
| `dashboard/app.js` | 644 | dense rewrite: string-template rendering + event delegation; FARM briefing, 17-metric compare table, trimmed Method and research-note prose to fit the byte cap |
| `dashboard/app.css` | 72 | dark board, green #3fbf7f expected values, amber THIN; `.brief`/`.tots` briefing cards, `td.best` compare highlight |
| `dashboard/index.html` | 15 | shell: main#board, data.js + app.js, no network URLs |
| `scratch/run-tests.ts` | 62 | challenger test runner (reproduction gates + L1+growth + placebo) |
| `scratch/PRE-REG.md` | 90 | pre-registration, written before any test ran |
| `scratch/TEST-RESULTS.md` | 71 | test results: reproduction gates, challenger numbers, odds |
| **Total fresh** | **4,628** | |

Not authored, and not counted above: `vendor/makefun-board.ts` (373
lines, copied verbatim from the kit starter as its header instructs),
`LICENSE` (23 lines), `research.md` (117 lines, the brief — read, not
overwritten), `scratch/check-logit.ts` (14 lines) and
`scratch/cmp-wf.ts` (29 lines, both v4 diagnostics carried over
unrun). This NOTES.md is itself authored (386 lines).

**Counting method:** `wc -l` over every file in the entry folder,
split by whether the file was written fresh in this session or
copied/pre-existing. Authored share of the folder's code: 4,628 /
(4,628 + 556) = **89.3%**. That is a line count, not the submission
system's own authored-% computation — the transcript gate's count is
authoritative for the entry. What the count cannot show, and what
matters more: the dashboard is a dense rewrite (not a copy of v4's
661-line app.js — it is 644 lines in a different, compact style with
the briefing and compare table built in, and v4's card-based Compare
deleted outright), the lib carries a genuinely new fitter (`l1()`)
and a new challenger path, and the Method view carries the challenger
verdict and the band-honesty paragraph. Nothing was gamed by renaming
variables or reordering files.

## 2. Blind-test table — value (log10 RMSE)

Folds (pre-registered, §3.0 and `scratch/PRE-REG.md`): repeated
10-fold CV ×5 (seeds 11/22/33/44/55), walk-forward at 40/55/70% of
the 95 dated comps, leave-one-out, and a locked chronological
holdout (newest 20%, n=19) touched once at the end. Standardisation
inside each fold. "Beats curve" counts the four ways a model beats
the curve at all, any margin — the ship rule needs more: both blinds
by >0.01, plus the new v6 median-miss veto (do not lose the median
miss on either blind) and ≥3/4 ways.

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
| **L1 curve + 7d growth (v6 challenger)** | **0.9192** | **0.9262** | **0.9191** | **1.1344** | **0/4** |
| Placebo: Huber on permuted caps | 1.0191 | 1.1062 | — | — | — |
| Placebo: cat-multiple, shuffled categories | 1.0071 | 0.9892 | — | — | — |
| Placebo: L1+growth, shuffled growth | 0.9233 | 0.9237 | 0.9248 | 1.0907 | — |

Blind miss (the factor a prediction is typically off by): curve
×3.40 LOO / ×3.10 walk-forward; house ×5.11 / ×5.24. Conformal 80%
band half-width ±1.066 log10, coverage 81%; per-category bands cover
84%. Bootstrap SEs: slope 0.0897, intercept 0.7055. Worst comp
missed ×762.50 (LOO). **vs v4:** the shipped curve is identical to
v4's (same snapshot, same fit) — CV 0.9178 / WF 0.9258 in both, and
the board is byte-identical. No value challenger beats it on both
blinds by >0.01. The closest call is still curve + growth + log TVL,
which beats the curve on both blinds but by 0.0070 on CV — under the
margin — so it fails the rule exactly as it did in v2/v4.

## 3. Blind-test table — odds (Brier)

Pool: 383 dated protocols, 50.1% tokened. Same four ways; holdout
n=77. "Beats blend" counts the ways a model beats the ever-blend by
more than 0.01. Unchanged from v4 — no new odds challenger this
round; the odds work is the carried failure list below.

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
**vs v4:** the shipped blend is identical to v4's — LOO 0.2037 / WF
0.2565 in both.

## 4. The v6 challenger — L1 curve + 7d growth (failed, not shipped)

Pre-registered in `scratch/PRE-REG.md` **before any test ran**:
log10(mcap) = a + b·log10(TVL) + c·growth7d, fitted by median
regression (IRLS from an OLS start, weights 1/max(|r|, 1e-3), 50
rounds max, stop shift <1e-10), growth-contribution clamp ±0.60,
same folds as the curve, placebo = same fit with growth shuffled
(seed 4242). Ship rule: beat the curve on **both** blinds by >0.01
**and** do not lose the median miss on either blind (new veto)
**and** win ≥3/4 ways.

Full fit: log10(mcap) = 3.1097 + 0.5169·log10(TVL) +
0.1432·growth. CV **0.9192** / walk-forward **0.9262** / LOO 0.9191 /
holdout 1.1344; median miss ×3.78 LOO / ×2.86 walk-forward; wins
**0/4**. It **loses both blinds on RMSE** (CV +0.0014 worse, WF
+0.0004 worse) — fails clause 1 outright. The median-miss picture
is split: WF miss ×2.86 beats the curve's ×3.10, but LOO miss ×3.78
loses to the curve's ×3.40 — so it would also fail the veto. The
placebo (shuffled growth) scores CV 0.9233 / WF 0.9237 / LOO 0.9248
/ holdout 1.0907 — fails both blinds as a placebo must (its holdout
1.0907 beats the curve's 1.1283, but holdout is one 19-row slice,
not a ship-rule blind). **Conclusion recorded in the code and the
Method view: does not ship.** The two sub-margin wins did not add:
the growth coefficient under L1 (+0.14) is small and the intercept
moves up (3.11 vs 3.02). The `ShippedValue` type still carries an
`l1growth` kind with `predictShipped`/`refitShipped` support, so the
code stays correct if a future L1 challenger ever passes — the
shipped model itself is untouched.

## 5. What shipped, what failed, what was cut

**Shipped (the model):** the size curve
log10(mcap) = 3.0247 + 0.5223 · log10(TVL), and the ever-blend odds
(50/50 age×category table, shrink 5, clamp 5%…95% + logistic on log
TVL, log age, 7-day growth, log chains; L2 λ=1). Unchanged from
v2/v3/v4 because nothing beat them. Farm scenario unchanged: 10%
airdrop pool, farmer share 25×capital/TVL capped 5%, gas by cheapest
chain, $10/h time, 4% T-bill, capital tiers $50/$100/$150/$250, hold
30/45/60 days. Verdicts FARM 5 / THIN 137 / SKIP 56. Quarantine: the
6 largest by TVL (Sentora Curator, Steakhouse Financial, Gauntlet,
Veda, USDD, Nonce Capital).

**Shipped (the dashboard — the two v6 features):**

- **A. Top FARM briefing.** A compact block at the top of the Board
  view (not a new tab). Five FARM rows, one fixed-format line each:
  `{name} — {expected} expected at {odds} odds; gas ${gas} on
  ${capital} capital, P10 ${p10}, net ${net}.` No adjectives. Three
  separately labelled totals, all computed from the board at render
  time: expected implied value **$77,297,611** (paper value), P10
  summed **$59,333,592**, expected farmer net **$17.34** (the only
  one that is money). The mandatory contrast sentence: the planner's
  $250/2h plan nets **$121.23** from five THIN rows (Katana DEX,
  BTCFi CDP, SyncSwap, MetalX Swap, Bucket CDP) — ~7× the FARM net;
  FARM is the low-end-safe set, not the money set. One curve sentence
  (fitted = 10^(3.0247 + 0.5223·log10 TVL)) and one ceiling sentence
  (median blind miss ×3.40; 80% band ×11.6 either way; worst comp
  missed ×762.50). Each FARM line also shows its 80% fitted-value
  band with the full honest label. The five rows: Polymarket
  International ($21,990,326, 75.1%, P10 $16,494,962, net $2.24),
  OnRe ($15,752,990, 54.8%, P10 $11,834,906, net $3.21), b14g
  ($13,545,599, 63.6%, P10 $10,647,158, net $0.12), Plume Vaults
  ($13,507,952, 57.3%, P10 $10,349,321, net $0.22), Lofty
  ($12,500,744, 77.9%, P10 $10,007,245, net $11.55). Note b14g and
  Plume Vaults clear FARM on nets of $0.12 and $0.22 — the FARM bar
  is the P10 thresholds plus net ≥ $0, and $0.12 clears it.
- **C. Compare-3 as a full table.** 17 metric rows × up to 3 pinned
  columns (the old card code is deleted). Best-per-column is
  highlighted **only** where "best" is a value judgement: highest
  expected / fitted / odds / P10 / net / net-per-hour; lowest gas /
  capital / break-even share / rank; tightest rank range. TVL, 7d
  change, age, 12m hazard, the 80% band and the verdict carry **no**
  highlight and no delta. Every highlighted cell shows its delta vs
  best. Net and verdict follow the What-if sliders. One count
  discrepancy, stated plainly: the task brief said "13 metric rows"
  but `research.md` §3 lists 17 metrics, and all 17 are implemented
  as listed there (Rank, TVL, 7d change, Age, Fitted, Odds, 12m
  hazard, Expected, P10 expected, 80% band, Rank range, Capital,
  Gas, Net, Net/hour, Break-even share, Verdict).

**Kept from v4, re-implemented from scratch:** planner (4 scenarios,
greedy by net-per-hour), movers, 2D farm matrix, research-note tab
(trimmed ~25%, its "top of the board" paragraph deleted — the
briefing replaces it), hazard on every row, rank ranges, four-way
bar, integrity strip (12 checks), break-even, Compare-3 pins,
sliders, CSV/JSON export, size-curve plot, quarantine lane, URL-hash
state. Nothing from v4 was cut to fit the byte cap; the Method prose
was trimmed ~25% and the CSS tightened instead.

**Failed (tested, not shipped):** the L1+growth challenger (§4). The
carried v4 failures stand: hazard odds (0/4), Huber (CV win 0.0012,
WF loss), category-multiple (worse on both blinds despite better
in-sample fit), one-per-ticker (127, identical to the curve to four
decimals), nested calibration (4/5 folds improve, bootstrap says it
hurts on average).

**Rejected before building — the P10/P50/P90 triad.** The brief
proposed a P10/P50/P90 risk triad per row. It is provably wrong for
this payoff and was not built. The realised payoff is a mixture: $0
with probability 1−odds, the fitted value with probability odds. The
true P10 is $0 for **all 198 rows** (max board odds 0.796 < 0.90)
and the true P50 is $0 for the 154 rows with odds <0.50 — so a triad
would print $0, $0, $0 for most rows and a made-up middle for the
rest. A free-LLM second opinion (CoArena gpt-6-luna, 9 Dec 2026,
quoted in `research.md` §2) independently confirmed the quantile
maths. Salvaged instead: band endpoints × point odds, shown inside
the briefing as the P10 expected (fitted × odds at the band's low
end) with the honest band label. **No "P10/P50/P90" string and no P50
or P90 label appears anywhere in the dashboard sources** — verified
by the gate (check 25). The detail view keeps its lowercase
"p10–p90" bootstrap label, which is a fitted-value interval, not a
payoff quantile.

**Cut (never built):** every v5 feature, by design — value
decomposition, sensitivity ±1 SE, verdict explainer, miss audit,
category view, farm queue, linkable URLs. None of them is in v6.
A WAIT verdict / crowding flag was never built (no back-tested rule).
The live-tokens table stays out of the Ledger view (planner took its
place in v4).

## 6. The three judgement calls

1. **The FARM net ≥ $0 extra condition (kept from v4).** A FARM
   verdict requires net ≥ $0 at the point estimate, on top of the P10
   thresholds (gas ≤ half the capital, P10 expected ≥ $10M). This
   demotes exactly 10 rows from FARM to THIN — including all six
   quarantined giants plus Hive Protocol, Upshift, BitFi Basis,
   OpenTrade and DeFi Saver Asset Management. Without the rule the
   board would call the six largest protocols "farms" on P10 grounds
   while their point-estimate nets are negative (−$4.74 to −$28.58).
   The rule is a judgement call, not a fitted parameter: it says a
   farm must pay at the point estimate, not only survive the low end.
2. **The hazard is shown, not used (kept from v4).** The hazard
   failed as a ranking model (0/4), but its lumpy age shape (24.8%
   at 0–180d, 9.0% at 181–365d, 42.6% at 366–730d, 45.5% at
   731–1100d, 17.5% past 1100d) directly contradicts the tagline the
   brief started from. Every row shows its 12-month hazard beside
   the ever-odds, and the Method view carries the hazard shape table
   and the four-way loss.
3. **The briefing names the FARM set's weakness (new in v6).** The
   contrast sentence is mandatory, not decorative: the five FARM rows
   net $17.34 between them while five THIN rows net $121.23 in the
   planner. A briefing that printed only the FARM totals would be a
   sales pitch — $77M of "expected value" that is paper, against
   $17.34 of money. The sentence stays even though it makes the
   entry's own verdicts look weak, because the verdicts are a
   low-end guard, not a money ranking, and the dashboard should say
   so where the reader first looks.

(Also stated, not a judgement call: the planner's weekly hours are
`time_hours / weeks`; the planner never offers a SKIP row or a
quarantined giant. Spelling: the board's protocol name is "BTCFi
CDP" — `research.md` writes "BTCfi CDP"; the board spelling is used
everywhere in the dashboard and the gate.)

## 7. Honest ceiling

Bar 2 was "judge dev provisional above v4's 0.940200". v6 cannot
honestly claim that on the model: the shipped model is byte-for-byte
the same fit as v4's, the board is byte-identical, and the one new
challenger failed. If the judge's dev score is mostly the model, v6
should score about the same as v4 (~0.94) — and the v5 lesson cuts
the other way: v5 scored **0.624726** on the same model with more
features than v6, so presentation alone can move the score down a
long way, and there is no guarantee the briefing and the compare
table move it up. The realistic ceiling for v6 is therefore
**around v4's score, possibly a touch above it on the strength of
the briefing's honesty and the compare table, and no higher** —
unless the judge weights the dashboard and the evidence more than
v4's judge did. What would actually beat the ceiling: a model that
wins both blinds by >0.01 on a *different* signal the snapshot
carries (the growth signal came closest, 0.0070 short on CV), or a
genuinely new data source — the snapshot's listing dates bound the
hazard test, and its 128 comps bound the value fit. Neither is
available inside this entry's rules.

The planner also deserves one honest sentence, carried from v4
because it is still true: it maximises expected net, so its top
picks are THIN rows (Katana DEX net $27.05, BTCFi CDP $25.98,
SyncSwap $24.40…), not the five FARM rows — the FARM rows have
small nets ($0.12–$11.55) and only Lofty enters the plan at
$1,000/5h, OnRe at $2,500/10h. The planner and the verdicts pull in
different directions on purpose; a farmer who wants the low end
covered should read the FARM briefing at the top of the board, not
the plan. That sentence is now also printed on the board itself, in
the briefing.

## 8. Build and gate receipts

- `node main.ts --input <snapshot> --output ./out` — 198 rows ranked
  (40 watchlist, 158 early), runtime ~11 s per run (cap 30 s).
- `node check-gate.ts` — **26/26 PASS**, including: dashboard source
  **65,495 bytes (cap 65,536 — 41 bytes of headroom)**; dossier
  857,657 bytes (cap 1,572,864); dossier text **65,533 bytes (cap
  65,536 — 3 bytes of headroom)**; determinism (two runs
  byte-identical across 9 files); page arithmetic 0 mismatches across
  198 rows (worst relative error 0.0001%); planner scenarios match
  the board; movers match the board; quarantine is the 6 largest by
  TVL; bands contain every expected value; hazard + rank range on
  every row; four-way bar present (16 value models × 4 ways + hazard
  + blend); briefing totals recompute (FARM $77,297,611 / $59,333,592
  / $17.34; planner $250/2h $121.23 from 5 THIN rows); compare table
  17 metrics with correct best directions (sample triple bests:
  expected Polymarket International, rank 6, P10 Polymarket
  International, capital $100, net OnRe, gas $0.40); honest band
  label present with no P10/P50/P90 triad in the dashboard; challenger
  four-way present with ships=false per the pre-reg recompute.
- Board cross-check: `out/board.json` is **byte-identical to v4's**
  (`cmp` clean) — 0 differences on all 198 rows.
- Screenshots (1440×900, each ≤512 KiB, rendered locally with the
  VM's chromium against `out/dashboard/`):
  `screenshots/01-board.png` (199,571 B, board view — briefing at
  top), `screenshots/02-detail.png` (193,361 B, Steakhouse Financial),
  `screenshots/03-filtered.png` (199,679 B, verdict=FARM filter).
  Rendering note: this build's chromium refuses its one-shot
  `--screenshot` mode (exits 0 instantly, no file) and requires its
  Hatch WebGL domain-policy switches to start at all; the shots were
  taken through the Chrome DevTools Protocol instead (browser held
  open on `--remote-debugging-port`, screenshots captured per view
  with a 1440×900 metrics override). The policy file used was a
  two-line contract (`hatch-webgl-allowed-domains-v1` + one domain),
  kept at `/tmp/webgl-policy.txt` — it is a local render aid, not
  part of the entry.
- Dossier: `out/dossier.json`, rebuilt by main.ts from `out/` and
  byte-identical to the gate's fresh rebuild.
- Submission budget: v1–v5 used 5 of the 40 entry slots — confirm
  the exact remaining count before bundling v6.
- `thinking_fresh` anchor was not run (needs a keypair; parent
  forbade wallet/sign) — flag it when bundling, as v2–v5 NOTES did.
- Tight margins, stated plainly: dashboard source has 41 bytes of
  headroom and dossier text has 3 bytes. Both pass deterministically
  (the same build reproduces the same bytes), but any future edit
  that adds a word to the dashboard or the dossier text must take
  bytes from somewhere else first.
