# Token Radar v5 — research brief: what v5 must do differently

**Date:** 7 Dec 2026 · **Bounty:** make.fun `token-radar-01`, $1,325, entries close Mon 14 Dec 2026 17:00 WIB (10:00 UTC), final ranking 15 Dec.
**Our v4 ("Mild Gauge", submission 01a248e8-2cfb-76c1-b897-807299ddeb9a):** SCORED 6 Dec — judge dev provisional **0.940200** (20W/0D/0L), authored **64.6%** (2789/4311). **Our v3 ("Hopeful Quill"):** judge dev 0.903325, authored 31.2%. **Our v2 ("Prime Matrix"):** judge dev 0.914351, authored 74.2%, rank ~#5063.
**Bos's bar for v5 ("lebih high" on both):** authored **≥70%** and judge dev **> 0.940**. This brief builds on `../token-radar-01-entry-v4/research.md` and `../token-radar-01-entry-v4/NOTES.md` and does not redo them.

## 0. What v4 proved, restated as v5's constraints

- **Shipped models (unchanged since v2):** value `log10(mcap) = 3.0247 + 0.5223 · log10(TVL)`, CV 0.9178 / WF 0.9258 log10 RMSE, blind miss ×3.40 LOO / ×3.10 WF; odds = 50/50 blend of age×category table (shrink 5) + logistic (log TVL, log age, growth, log chains), Brier LOO 0.2037 / WF 0.2565. Verdicts FARM 5 / THIN 137 / SKIP 56.
- **Failed challengers — do NOT re-propose as new:** Huber robust value (CV 0.9166 / WF 0.9305), Huberised 3-signal ridge (0.9235 / 0.9982), category-multiple value momentum ON/OFF/nested-k (best CV 0.9578 / WF 0.9280), one-per-ticker comps (128 comps are distinct symbols/gecko_ids; 127-comp refit identical to the curve), hazard odds as implied-ever (LOO 0.2116 / WF 0.2870 vs blend 0.2037 / 0.2565), nested calibration by fifths (hurts on average, +0.02175, CI includes 0), curve+growth+logTVL (beats both blinds but by 0.0070 on CV — under the 0.01 margin).
- **Pools, verified against the snapshot by counting (7 Dec):** value comps are `mcap_usd > 0` (n=128; the other 16 of 144 mcap-carrying rows have mcap exactly 0), dated comps n=95; odds pool is dated protocols passing the house exclusion rules (n=383: 192 tokened by gecko/symbol, 191 pre-token). The v5 harness must assert these counts before trusting any result.
- **Dashboard caps that bind v5:** dashboard source 64,818/65,536 bytes in v4; dossier text 65,081/65,536. v5's new sections must displace old ones — the 2D farm matrix and the separate research-note tab go; their content folds into Method. Target: dashboard source ≤ 62,000 bytes so the judge reads it whole.
- **Judge criteria order (sealed prompt):** 1) working radar (coverage, stated implied value, screenshots agree with code), 2) value model from the snapshot's own figures, 3) concrete farm plans with costs and times, 4) sortable/filterable page with a detail view per protocol, 5) looks made. v5's new work must serve 2 and 3 first — the model is the binding constraint (v4 NOTES §6), and v3's polish did not raise the dev score.

## 1. Leaderboard since v4 — top 50 unchanged in shape, one new #1

Fetched 7 Dec 2026 ~18:52 WIB (page crawled 11:48 UTC): the top 50 still opens with @teman-rehanja #1 ("Token Radar v2: Huber size-curve value + peer odds (AUC .84/.80), bootstrap rank ranges, pro-rata farm economics") and @kiencx #2 ("Launch Radar v4"). New tagline detail worth noting: #1 names **Huber size-curve value** — the Huber fit v4 tested and rejected (CV 0.9166 / WF 0.9305, fails both blinds by the margin rule). Our entry must not copy a tagline claim our own tests refute; the Method view states our Huber numbers instead. No new entrant profile pages were fetched — no new top-10 entry to profile beyond taglines. Our entries do not appear in the top 50 (v2 ~#5063).

## 2. Pre-registered model challengers for v5 (test protocol §2.0, full list in scratch/PRE-REG.md)

Value (ship rule: beat the curve on BOTH CV and WF by >0.01 log10 RMSE):
- **V1. Category slopes** — per-category slope shrunk toward the global slope, shrinkage k nested from {5, 15, 50}. Untested: v4 tested category *multiples* (intercept shifts), never slopes.
- **V2. Quadratic curve** — log10(mcap) = a + b·x + c·x², x = log10(TVL). Tests whether the size curve bends.
- **V3. Piecewise linear** — one breakpoint in log10(TVL), nested from {7.0, 7.5, 8.0, 8.5}.
- **V4. Median (L1) fit** — IRLS L1 line, intercept + slope. Different loss from Huber; Huber failed, L1 is the remaining robust loss.
- **V5. Winsorized OLS** — clip log10(mcap) residuals at ±k SD and refit, k nested from {2.0, 2.5, 3.0}.
- **V6. Growth interactions** — (a) curve + g + g², (b) curve + g·(x − mean x), where g is clipped 7d growth. The plain growth term came closest (0.0070 short on CV); an interaction is the remaining growth shape.
- **V7. Recency-weighted OLS** — weights exp(−age/τ), τ nested from {365, 730, 1460} days.
- **V8. Curve + category-multiple ensemble** — log-space blend with weight nested from {0.25, 0.5, 0.75}. The multiple alone lost; a blend may still win, tested honestly.

Odds (ship rule: beat the blend's Brier on BOTH LOO and WF by >0.01):
- **O1. Hazard as a logistic feature** — add the fitted 12-month hazard to the logistic's inputs. The hazard failed *as* the odds; as a fifth signal it is a different test.
- **O2. Chains × age interaction** — logistic + log-chains × log-age term.
- **O3. Age × growth-sign table** — table cells by age bucket × growth sign (gainer/faller) instead of age × category, shrink 5.

NOT re-tested: ridge, 2-year odds, tuned shrinkage 2/10/20, blend-weight sweeps, double-gate table, category dummies in logistic, nested calibration, Huber, category-multiple alone, one-per-ticker. All failed with numbers on record.

### 2.0 Test protocol (identical to v4 §3.0)

Repeated 10-fold CV ×5 (seeds 11/22/33/44/55), walk-forward at 40/55/70% of the 95 dated comps (value) and 30/40/50/60/70% of the 383 dated protocols (odds), LOO, locked chronological holdout (newest 20%, touched once). Standardisation inside each fold. Nested parameters chosen by inner 5-fold CV (seed 7) on the training folds only, ties to the last (most conservative) candidate. Placebo: the same construction on a permuted signal must fail both blinds. Report median miss AND RMSE for value; Brier LOO AND WF for odds.

## 3. Dashboard ideas for v5 (ranked — these support the authored bulk and criteria 2–4)

| # | Feature | Cost | Notes |
|---|---|---|---|
| 1 | **Category view** — per-category fitted line (slope/intercept/count/median multiple) + category filter on the board | M | The home of V1 if it ships; honest evidence either way (shared curve vs category medians). |
| 2 | **Verdict explainer** — per-row, in the detail view: which of the three gates passed/failed (P10 expected ≥ $10M, gas ≤ half capital, net ≥ $0) with the numbers | S | Serves criterion 3 directly; new code, cheap. |
| 3 | **Sensitivity panel** — expected value under slope ±1 SE and intercept ±1 SE (bootstrap SEs: slope 0.0897, intercept 0.7055), as a range + bar in the detail view | S | Shows which rows survive model uncertainty; new computation + UI. |
| 4 | **Miss audit** — the 10 comps the curve missed worst (|residual|), fitted vs actual, in Method | S | Honesty evidence the judge rewards; the "what the model gets wrong" table. |
| 5 | **Value decomposition** — detail view: curve value → × odds → expected → farm waterfall (gas, time, T-bill → net) with break-even share | M | v4 had the waterfall only as plan text; v5 makes it a visual breakdown. Real only if a new term ships — otherwise it decomposes the shipped terms (curve × odds + waterfall), labelled as such. |
| 6 | **Cover top calls** — top 5 rows with one-line reasons on the board header | S | Presentation; cheap. |
| 7 | **Farm queue / capital curve** — cumulative capital vs cumulative net along the planner's greedy order (chart + table) | M | Extends the planner; build only if the byte budget allows after 1–6. |

**Dropped from v4 to make room:** 2D farm matrix, separate research-note tab (folded into Method). Kept: planner, movers, hazard column, bootstrap ranges, four-way bar, 12-check integrity strip (extended), break-even, Compare-3, sliders, CSV/JSON export, size-curve plot, quarantine lane.

**Authored-% arithmetic:** v4 was 64.6% authored. For v5 to reach 70%+, the majority of lines must be written fresh in this session: the new model code (V1–V8, O1–O3), the new dashboard views, and a rewritten lib/main/gate. No v4 file may be copied or re-typed as the bulk of the entry. Formulas and field names may be re-derived (same snapshot's facts). **Do not game this by renaming variables or reordering files.**

## 4. Second opinions (free stack; no wallets, keys, credentials or private prompts sent)

**Routing note:** 9Router was down again (curl to `http://localhost:20128/v1/models` returned nothing, same as 6 Dec), so opinions came via the direct CoArena helper. 100milionseek direct call failed (Cloudflare block on the Python client).

### 4a. gpt-6-luna on category slopes (clean completion)

Asked: n=128, 36 categories, biggest 15, smallest 1–2 — would shrunk per-category slopes plausibly beat the global slope on both blinds by >0.01 RMSE, and what is the single biggest trap? Verbatim (truncated at the end by the token cap; the reasoning trace completes it):

> "With 128 comps across 36 categories, many category slopes will be almost entirely determined by the global slope after shrinkage; any gain depends on genuine, stable slope differences in the better-represented categories. A >0.01 RMSE improvement is possible, but the summary statistics don't establish it—especially for walk-forward, where category composition or relationships may shift. **Biggest trap:** choosing the shrinkage strength or fitting category slopes using validation/f[olds]"

Reasoning trace: "…the biggest trap… revolves around tuning and shrinkage when fitting category slopes outside of folds… estimating category-wise slopes from sparse comparisons… might introduce leakage… With only 36 categories, relying on just 1-2 comparisons for slope identification is problematic… verdict leans towards 'maybe,' but further investigation is essential."

**Assessment:** agrees with the nested-selection rule in §2.0; "maybe, unlikely to exceed 0.01 robustly" is the honest prior for V1. The test decides.

### 4b. gemini-3-8-flash on quadratic + L1 (truncated, unusable)

Asked the same shape for ideas V2 (quadratic) and V4 (L1). The reply arrived as a bare "### Idea A: Quadratic Term…" header with no body — the model's output was cut before any content. A retry was not spent: the opinions are advisory only, and both ideas are cheap to test directly under §2.0. Recorded here so the gap is visible, not hidden.

## 5. What NOT to chase

- Any v4 failed challenger re-proposed as new (see §0).
- Copying the #1 tagline's Huber claim — our own Huber test failed both blinds; the Method view states our numbers.
- A frozen v4 re-entry. v4's dev score (0.940) is strong, but Bos's bar is "lebih high" on both bars, and a frozen copy would score ~0 authored.
- Dark theme as a headline; WAIT/crowding without a back-tested rule; any claim to have beaten a rival's WF number unless statistic, folds and pool match exactly.
- Chasing the tagline, not the dashboard: the judge scores the dashboard.

## 6. Open questions v5 research could not close

1. Why did v4's judge dev provisional (0.940200) rise above v2's (0.914351) and v3's (0.903325)? If the dev score is model-dominated, v5 needs a model win; if it rewards the instrument, v5's new views are the lever. Unanswerable from public data — v5 attacks both.
2. Whether the judge's pairwise comparisons weight the dossier text or only the dashboard — jaym9x's "lean dossier" hint, carried from v3 research.
3. Remaining submission budget: v1–v4 used 4 of the 10 lifetime submissions. A v5 submit would be the 5th — confirm with the parent before bundling.
4. `thinking_fresh` anchor was not run in v2/v3/v4 (needs a keypair; parent forbade wallet/sign) — flag it when bundling, as v2–v4 NOTES did.

## Sources (all fetched 7 Dec 2026, ~18:52 WIB unless noted)

- Bounty page (still open, escrow $1,325, ends Mon 14 Dec 2026 10:00 UTC): https://make.fun/bounty/token-radar-01
- Leaderboard (top 50): https://make.fun/bounty/token-radar-01/leaderboard — top 2: @teman-rehanja, @kiencx (same as 6 Dec).
- Second opinions (free models only; no credentials, wallets or private prompts sent): gpt-6-luna via direct CoArena helper on category slopes (§4a, clean); gemini-3-8-flash parallel attempt on quadratic + L1 (§4b, truncated, unusable). 100milionseek direct call failed (Cloudflare). 9Router down at check time.
- Prior briefs: ~/workspace/airdrop/makefun/token-radar-01-entry-v4/research.md and ../token-radar-01-entry-v4/NOTES.md.

*Method note: this brief describes what the top entries claim and how their taglines read, in my own words, with published numbers quoted verbatim and labelled with sources. Anything marked INFERRED is my reading of a tagline, not a fact from a dashboard or repo. No source code is in this brief — formulas and field names only.*
