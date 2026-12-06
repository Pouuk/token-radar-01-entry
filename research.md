# Token Radar v4 — research brief: what v4 must do differently

**Date:** 6 Dec 2026 · **Bounty:** make.fun `token-radar-01`, $1,325, entries close Mon 14 Dec 2026 17:00 WIB (10:00 UTC), final ranking 15 Dec.
**Our v3 ("Hopeful Quill", submission 01a248b6-2cda-7143-b62e-e3db9857fa83):** SCORED 6 Dec — judge dev provisional **0.903325** (12W/0D/0L), authored only **31.2%** (1148/3677 lines). **Our v2 ("Prime Matrix"):** judge dev 0.914351, authored 74.2%, rank ~#5053.
**This brief builds on** `../token-radar-01-entry-v3/research.md` (6 Dec 06:29 WIB) and `../token-radar-01-entry-v3/NOTES.md`, and does not redo them. Everything below is new since v3, or a question v3 left open.

## 0. The two bars v4 must clear (Bos: "klo submit lagi berarti harus lebih high")

1. **Authored % well above 30% (target 60%+).** v3 scored 31.2% because its code was re-implemented from v2's — the gate counts genuinely new lines, and re-typing v2/v3's structure does not count. **v4 must be written from scratch:** new `main.ts`, new `lib/*`, new dashboard source. Formulas and field names may be re-derived (they are the same snapshot's facts), but no v2/v3 file may be copied or re-typed as the bulk of the entry. Consequence for scope: v4 needs *enough genuinely new code* to reach 60%+ authored — the new model code (Huber, category-multiple, hazard odds), the portfolio planner, the bootstrap ranges, and the new dashboard sections are the authored bulk. Rebuilding v3's dashboard verbatim would both fail the bar and waste the build.
2. **Judge dev provisional above v3's 0.903325.** Note the warning inside v3's own score: **v3's dev score (0.903325) is LOWER than v2's (0.914351)** despite the quarantine lane, sliders, Compare-3, per-row odds formulas and per-category bands. Both are 12W/0D/0L, so the score is an expected/provisional figure, not a raw win rate — but the direction is plain: **v3's dashboard polish did not raise the dev score; the unchanged model is the binding constraint.** v4 cannot clear bar 2 with presentation alone. It needs a REAL new model idea that passes the two-blind test — which is why §3 ranks model ideas first and dashboard ideas second.

**Submission budget (open question for the parent):** the bounty allows at most 5 submissions a day and 10 in all; the last submission before the deadline is the final entry. v2 and v3 have used at least 2 of the 10. Confirm the remaining count before v4 is bundled — a v4 submit is only worth it if it clears both bars; a failed v4 should not burn a slot on a re-submitted v3.

## 1. Leaderboard changes since 6 Dec 06:29 WIB — NONE

Fetched 6 Dec 2026 ~07:26 WIB (page crawled 00:26 UTC): https://make.fun/bounty/token-radar-01/leaderboard — **the top 50 is byte-identical to the 06:29 WIB fetch: same ranks, same entrants, same taglines, no new entries, no rank moves.** The bounty page confirms it is still open: $1,325 escrowed, ends Mon 14 Dec 2026 10:00 UTC, 10 places paid (1st $1,000, 2nd–5th $50, 6th–10th $25).

Because nothing changed, **no new entrant profile pages were fetched** — there is no new top-10 entry to profile. Our v3 ("Hopeful Quill") does not appear in the top 50, and its live rank is not retrievable from the public leaderboard (v2 was ~#5053; v3's rank is unknown and unknowable from here).

### 1a. New angles found in the UNCHANGED top 50 (taglines v3 research did not mine)

These taglines were in the top 50 on 6 Dec 06:29 WIB but v3's research did not draw ideas from them. All readings below are **INFERRED** from taglines, not facts from dashboards or repos.

- **#18 @your-majesty — "Pre-Token Radar v6: launch odds given no token so far…"** — the odds are *conditional on having survived tokenless to the current age*. This is the hazard/survival framing, distinct from our "ever" cohort rate. Same family as Meridian's "survival odds / peer-hazard odds" and **#19 @behzad-khanlar — "launch odds that fall with age"**: in a hazard framing, an old protocol that still has no token is *less* likely to launch next, even though the ever-rate rises with age (our table: 1100d+ 85.7%). These two taglines are the strongest public signal that a hazard framing is a live, judge-rewarded idea. See §3, idea A — the top-ranked new model idea.
- **#33 @canyong — "Aether Launch Radar v4: x2.27 walk-forward value & peer-record odds (200 refits, s.e., 2/2 placebos rejected)…"** — a walk-forward median miss of ×2.27, *lower* than Meridian's ×2.37, with standard errors reported and 2/2 placebos rejected. Two rival WF claims now sit below our ×3.10, and canyong's is the more credible of the two (it reports s.e. and placebo rejections). Still unverifiable which statistic/folds/comp set — do not claim to beat it unless the statistic matches.
- **#47 @quick-lark-12 — "TICKERLESS: …priced from the 92 that trade…"** and **#38 @hazel-harbor-63 — "one-per-ticker comps fit tested blind"** — a *one-per-ticker* comp set of 92, not our 128. **INFERRED**: our 128 live-token comps contain ~36 duplicate tickers (multiple protocol rows per traded token); deduplicating to one comp per ticker changes the fit. Genuinely untested in our lineage. See §3, idea F.
- **#27 @northpier-research — "…2D farm matrix"** — a two-dimensional farm view, plausibly expected-value × net (or value × odds) as a matrix/scatter. Presentation only, cheap, not in v3. See §4.
- **#36 @fable-5-5 — "…costed per-row farm plans with the airdrop share at which each farms…"** — a per-row break-even airdrop share. v3 already computes break-even share of launch value in `farm.ts` (per v3 NOTES) but does not surface it as a cover/column figure. Surfacing it is presentation, not new model work.
- **#25 @fikril07 — "…full price graded LOO x2.99 and walk-forward x4.10…"** — an entrant reporting *worse* numbers than ours (LOO ×2.99 vs our ×3.40 is better; WF ×4.10 vs our ×3.10 is worse) and still ranked #25. Honest numbers do not by themselves sink a rank — but they also show the judge is not ranking on the WF number alone.
- **#22 @brisk-marten-17 — "…a farm book that places your budget…"** — third top-50 tagline naming a budget-placing farm book (with fynix39's planner and brisk-kestrel's "budget-and-hours plan"). The portfolio planner remains the most-named unshipped feature. See §4.
- **#50 @kreutzx — frozen re-entry of an older build ("the exact build that graded 958,843 (rank #36)")** — an entrant concluding that re-submitting a known-good frozen build beats iterating further. A warning for us in the other direction: our v3 is *not* a known-good frozen build (dev 0.903 < v2's 0.914), so a frozen v3 re-entry is not the kreutzx play.

## 2. What v3 proved, restated as v4's starting constraints

- **Shipped models (unchanged since v2):** value `log10(mcap) = 3.0247 + 0.5223 · log10(TVL)`, CV 0.9178 / WF 0.9258 log10 RMSE, blind miss ×3.40 LOO / ×3.10 WF; odds = 50/50 blend of age×category table (shrink 5) + logistic (log TVL, log age, growth, log chains), Brier LOO 0.2037 / WF 0.2565. Every challenger in v3 lost both blinds.
- **Failed challengers — do NOT re-propose as new:** 3-signal ridge (CV 0.9249 / WF 0.9998), 2-year odds (LOO 0.1160 on a different pool / WF 0.5344 — collapses), tuned table shrinkage pseudo-counts 2/10/20, blend-weight sweeps (0.25/0.75, 0.75/0.25), double-gate table, category dummies in the logistic (wins LOO 0.2005, loses WF 0.2660). All recorded in v3 NOTES.md with numbers.
- **Dashboard caps that bind v4:** dashboard source 65,265/65,536 bytes in v3; dossier text 65,528/65,536 bytes. v3 NOTES.md's own instruction stands: **make room for the portfolio planner by dropping the live-tokens table from the Ledger view.** Any new dashboard section must name what it displaces.
- **The 2-year odds failure is the most important negative result for v4's odds work** (see §3A): a fixed-horizon reframing collapsed on walk-forward (0.5344, far worse than its own base rate 0.1075 on that pool) because the censoring depends on age, which is also what the walk-forward splits on. Any new odds framing must be designed to survive exactly that failure mode, and must be pre-registered to report both framings side by side.

## 3. Ranked list of genuinely untested ideas (model ideas first)

Cost: S = a few lines + dashboard text; M = a real `lib/*` addition + dashboard work; L = a new subsystem. "Test protocol" for every model idea is §3.0 — no exceptions.

### 3.0 The test protocol (applies to A, B, F and any other model idea)

1. **Identical folds:** repeated 10-fold CV ×5 (seeds 11/22/33/44/55) and walk-forward at 40/55/70% of the 95 dated comps — the same folds v2/v3 used, so numbers compare.
2. **Nested selection:** any tuning parameter (Huber delta, ridge k, shrinkage k, hazard window, comp-set rule) is chosen inside the training folds only (inner CV / inner walk-forward), never on the outer test folds.
3. **Placebo:** the same construction with a permuted/noise signal must fail both blinds, or the win is not real.
4. **Locked holdout:** the newest 20% of dated comps (n=19) is touched once, at the end, and reported as-is even if it disagrees with the blinds.
5. **Noise margin:** a challenger ships only if it beats the incumbent on **both** blinds by more than **0.01 log10 RMSE** (value) or **0.01 Brier** (odds). A one-blind win is a loss (the category-dummies precedent).
6. **Report both statistics:** median miss **and** RMSE for value; Brier LOO **and** WF for odds — never one number, never a cross-pool comparison. A new odds framing reports the old framing's numbers alongside, on the same pool, or it reports nothing comparable.
7. **Standardisation inside each fold** (means/SDs from the training fold only).

### A. Hazard / conditional launch odds — "odds given no token so far" (M, rank #1)

- **What it is:** replace (or supplement) the "ever" odds with a discrete-time hazard: the probability a protocol launches a token *in the next window* (e.g. next 12 months) *given it has survived tokenless to its current age*. Fit from the dated comps: for each age band, the hazard is launches in the band divided by protocols alive-and-tokenless entering the band. The board odds become the conditional hazard (or a cumulative hazard over a stated horizon), honestly relabelled — never presented as "ever" odds.
- **Why it is the top idea:** it is the only untested idea that attacks the walk-forward Brier degradation (0.204 → 0.257) at its cause — the "ever" label relabels today's negatives as tomorrow's positives — *without* repeating the 2-year framing's mistake: the hazard keeps every protocol in the pool (no censoring-by-exclusion), and the target is a forward-looking conditional probability, not a relabelled ever-outcome. It is also the idea three top-50 taglines point at (#18 your-majesty, #19 behzad-khanlar "odds that fall with age", Meridian's "survival odds / peer-hazard odds"). A hazard that falls with age would also explain a visible board fact our ever-odds hide: the oldest tokenless giants look "likely" at 85.7% ever-rate while their next-year launch chance may be small.
- **Test protocol:** fit the hazard on the same 383 dated protocols; score Brier on the *forward* target (launched within the next 12 months of the protocol's snapshot age — constructible from listing dates + token dates already in the snapshot) under LOO + walk-forward, with the ever-blend as the baseline on the *same* target where comparable, and report both framings side by side. Pre-register the window (12 months) before looking at results. Placebo: hazard with shuffled ages must fail. **Kill condition:** if the hazard's WF Brier does not beat the ever-blend's WF Brier (0.2565) on a comparable target by >0.01, it does not ship — and the 2-year collapse is the prior that it may not.
- **Risk:** this is the highest-upside and highest-risk idea. The 2-year framing failed on exactly the age/censoring interaction a hazard also touches. The builder must not ship a hazard that only wins LOO.

### B. Huber robust value fit (S, rank #2)

- **What it is:** fit `log10(mcap)` on `log10(TVL)` (and, only if the protocol demands it, the Huberised ridge) with a Huber loss instead of OLS, so the known outliers (some >30× off the line; bayuanwar8 trims 11 by name) stop dragging the curve. Meridian's own lineage used a Huber launch cap before switching to ridge k=64.
- **Test protocol (§3.0):** Huber vs ridge vs curve on identical folds; Huber's delta chosen by inner CV only. Report median miss and RMSE. **Expectation from the second opinion (§5):** plausible but not reliable — Huber helps only if the extremes are noisy vertical outliers, not genuine protocols, and it may *worsen* RMSE because RMSE penalises the genuine extremes Huber underpredicts. A small gain (CV/WF ~0.90–0.91) is the realistic ceiling; a ×2.37-style jump is not.
- **Why rank #2:** cheapest honest model test left, directly motivated by a known property of the comp set (outliers), and a Huber win would be a *real* new value model — the thing bar 2 needs.

### C. Abdududu-style category-multiple value model (S–M, rank #3)

- **What it is (verbatim formula from the public repo Abdududu/token-radar-01-v2, README):** `implied value = TVL × category median(mcap/TVL) shrunk toward the global median (0.214) with k=3 × (TVL/$100M)^(exponent−1) × bounded momentum (0.8–1.5 from 7d growth)`, where the exponent (0.522 on this snapshot) is the OLS slope of log(mcap) on log(TVL) over the 128 comps. Note the exponent 0.522 matches our slope 0.5223 — a cross-check that our curve is the snapshot's curve. Abdududu's own note: "Maturity was dropped from the value after losing 3 of 4 blind held-out splits" — the four-way bar (§3, idea D) in action.
- **Test protocol (§3.0):** the category-multiple model vs curve-only on identical folds; the shrinkage k=3 and the momentum bounds are tuning parameters, so they must be nested (sweep k ∈ {1,3,5,10} and momentum bounds inside training folds, or pre-register k=3/bounds 0.8–1.5 exactly as published and report that as the test). The momentum term carries the same sign risk as growth (negative weight in our logistic; growth helped value by less than the margin) — test the model with momentum ON and OFF as two pre-registered variants. **Kill condition:** loses either blind by any amount, or wins by less than the 0.01 margin.
- **Why rank #3:** the only published, fully-specified rival value formula with its own blind-test record; it is the concrete form of "category term" that v3's ridge test did not try (the ridge used log age, not a shrunk category multiple).

### D. Four-way held-out validation bar (S, rank #4 — honesty upgrade, not a model)

- **What it is:** raise the Method view's bar from "tested held-out twice" to "tested held-out four ways": LOO + walk-forward + k-fold + a time split (the fourth split being the locked chronological holdout, newest 20% of dated comps, now reported as a *fourth blind test* rather than a one-touch check). Precedent: swift-orca's "Launch Radar v15" — "every value term fitted and tested held-out four ways" — and Abdududu's "losing 3 of 4 blind splits".
- **Why it matters:** v3's own locked holdout was *mixed* (ridge won RMSE 1.0832 vs curve 1.1283, lost blind miss ×5.35 vs ×4.07 on n=19) and was reported as noise. A four-way bar makes that disagreement structural: a challenger must win 3 of 4 (or all 4) to ship, and the Method view shows all four numbers for the shipped model and every challenger. It costs almost nothing (the folds already exist) and it is the honesty upgrade the top-3 lineage advertises.
- **Design rule:** the four ways and the win rule (e.g. win ≥3 of 4 by more than the margin, with the locked holdout counting) must be stated in the Method view *before* the results table, not fitted to the results.

### E. Bootstrap p10–p90 rank/value ranges, 200 refits (M, rank #5)

- **What it is:** refit the value curve (and the odds, if cheap) 200× on bootstrap resamples of the comps; every row carries p10–p90 fitted-value and rank ranges in `board.json` and in the detail view. Precedent: fynix39 (200 refits), kamal-agent #14 ("200-refit rank ranges"), northpier #27, ginn #40 ("bootstrap rank ranges"), canyong #33 ("200 refits, s.e.").
- **Why rank #5, not higher:** it is honest uncertainty quantification the judge visibly rewards (four top-50 taglines), but it does not move the point estimates or the dev score by itself — it is evidence *around* the model, like v3's per-category bands. Cost is M because 200 refits must run inside the 30 s runtime limit and the ranges must fit `board.json` without breaking the gate's byte caps.
- **Design rule:** bootstrap resamples must respect the comp structure (resample comps, not rows); report the bootstrap standard error of the slope/intercept alongside the ranges, as canyong does ("200 refits, s.e.").

### F. One-per-ticker comp set (S, rank #6)

- **What it is:** refit the curve on 92 comps — one per traded ticker — instead of 128 rows, and test whether the deduplicated fit beats the 128-comp fit on identical folds. Precedent: quick-lark-12 #47 ("priced from the 92 that trade"), hazel-harbor-63 #38 ("one-per-ticker comps fit tested blind").
- **Test protocol (§3.0):** the dedup rule must be stated before the test (e.g. keep the highest-TVL row per ticker, or the earliest-listed; the choice is itself a tuning decision, so pre-register one and report the other as a sensitivity). **INFERRED risk:** if the 36 extra rows are mostly same-ticker duplicates with different TVLs, dedup removes real information and the fit may worsen; if they are near-duplicates, dedup removes double-counting and the fit may improve. Either outcome is reportable — a *failed* dedup test is still a Method-view result, but it does not move bar 2.
- **Why rank #6:** cheap, genuinely untested, and it directly questions a load-bearing assumption (n=128) that every one of our numbers rests on.

### G. Nested calibration by fifths on out-of-fold odds predictions (S, rank #7)

- **What it is:** split held-out odds predictions into fifths by predicted odds and replace each prediction by its fifth's observed rate (or fit Platt/isotonic on out-of-fold predictions only), scoring the calibrated predictions on a *separate* held-out set — never the same predictions. Precedent: suroso-69 Fieldglass "calibration by fifths".
- **Why rank #7, low:** our blend is already roughly calibrated (fifths 0.235/0.237, 0.386/0.299, 0.484/0.487, 0.623/0.636, 0.768/0.844), and the second opinion (§5) says the expected gain is marginal at n=383 — the visible miscalibration is in the 2nd fifth (overconfident) and 5th fifth (underconfident), each on ~77 protocols, i.e. inside noise. Test it only as a pre-registered sensitivity with paired bootstrap CIs on the Brier difference; adopt only if the out-of-sample gain is consistent across outer folds. **Trap (per the second opinion):** computing the fifths or choosing the calibration method on predictions that overlap the evaluation set, or pooling OOF predictions that include the outer test fold.

### H. WAIT verdict / crowding flag (rank #8 — recommend AGAINST unless back-tested)

- **What it is:** a fourth verdict (WAIT instead of FARM) when the last week's TVL breaks a stated exit rule (icantcodefyi #12 is the only top-50 precedent), and/or a crowding flag on rows where high expected value + low capital + high net-per-hour coincide (brisk-kestrel lineage only; definition **INFERRED**, never published).
- **Recommendation: do not ship either unless the builder can state the rule AND back-test it on the snapshot** — e.g. does the WAIT rule change any verdict, and does it improve anything out-of-sample? An invented threshold with no back-test reads as decoration, and the judge has already seen both ideas in other entries. If a rule is tested and changes nothing, report that in the Method view and drop the feature. Cost S to code, high arbitrariness risk — the worst ratio on this list.

## 4. Dashboard ideas (ranked — these support bar 1's authored bulk, not bar 2)

| # | Feature | Cost | Notes for the builder |
|---|---|---|---|
| 1 | **Portfolio planner** (budget + hours/week → farm set) | M | v3 CUT it for the 65,536-byte dashboard cap; v3 NOTES.md's instruction stands — **drop the live-tokens table from the Ledger view to make room**. Design: greedy selection by net-per-hour under the budget and hours caps, skipping P10-SKIP rows, showing totals (capital deployed, expected net, hours used) and the rows it leaves out with the reason. At the base case the FARM set is only 5 rows, so the planner must be honest about that — it mostly restates the board at small budgets and only becomes interesting at larger budgets/hours (use the What-if sliders' $1,000/20% case as the demo). Three top-50 taglines name a budget-placing farm book. |
| 2 | **Movers section** (7-day TVL movers) | S | Biggest gainers/fallers on the board by 7d TVL change. Cheap (the field already exists), low judge weight (fynix39 only), but it is genuinely new dashboard code that counts toward authored %. |
| 3 | **Research-note tab** (plain-words read-back) | S | A short plain-words note: the size effect in one paragraph, the top calls with numbers, the blind-test limits. v3 NOTES.md says the Method view already carries the plain-words read-back — so this must *add* something (e.g. the four-way results in words, the hazard reading) or it is duplication. |
| 4 | **Per-row "what moves each value" decomposition** | S | With a curve-only value model the decomposition is fitted × odds → expected, plus the farm waterfall — v3 research already flagged this as thin. It becomes a *real* feature only if idea C (category multiple) or A (hazard) ships, because then there are terms to decompose. Build it after the model decision, not before. |
| 5 | **2D farm matrix** (northpier #27) | S | Expected value × net (or value × odds) as a matrix/scatter in the board view. **INFERRED** reading of the tagline; cheap, visual, new code. |
| 6 | **Break-even airdrop share per row, surfaced** | S | v3 already computes it; surface it as a column/cover figure (fable-5-5 #36 precedent). Presentation only. |

**Authored-% arithmetic the builder must plan for:** v3 was 31.2% authored (1148/3677 lines) because most of its code restated v2. For v4 to reach 60%+, the *majority of lines* must be new: the planner, movers, research-note, 2D matrix, bootstrap ranges, hazard/Huber/category-multiple model code, and a rewritten dashboard together must outweigh any carried-over structure. The builder should count authored lines as it goes and say plainly in NOTES.md what was rewritten vs derived. **Do not game this by renaming variables or reordering files** — the gate counts real authorship, and Bos's bar is "genuinely NEW work".

## 5. Second opinions (free stack; no wallets, keys, credentials or private prompts sent)

**Routing note:** 9Router was down again (curl to `http://localhost:20128/v1/models` returned nothing, same as 6 Dec 06:30 WIB), so both opinions came via the direct CoArena helper — the same fallback v3 research used. First attempts hit the token cap mid-answer twice (reasoning tokens consumed the budget); the retries below are the opinions quoted.

### 5a. gpt-6-luna on Huber vs ridge vs curve (retry, clean completion)

Asked: with n=128, curve CV 0.918 / WF 0.926, ridge lost both blinds, outliers >30× off the line — would Huber plausibly beat OLS curve-only on identical folds, and what is the single biggest trap? Verbatim:

> "- Yes—Huber could plausibly beat curve-only OLS if the extreme residuals are influential, but it's not guaranteed; compare on the same folds.
> - Biggest trap: choosing Huber's settings or the winning model from those same 128-point CV results, then treating that score as unbiased.
> - Use nested CV (or a genuinely untouched test set); with this sample size, apparent gains may just be noise."

The first attempt (longer prompt, 600-token cap) gave three overlapping bullets, truncated mid-sentence on the trap; the retry is the opinion quoted above. **Assessment:** agrees with §3B's ranking and with §3.0's nested-selection rule; the "apparent gains may just be noise" point reinforces the 0.01 margin and the locked holdout. Note the model did *not* claim Huber fixes high-leverage TVL points — only vertical outliers — which bounds the expected gain (first attempt, verbatim: "Huber can help if the >30× deviations are noisy or contaminated *vertical* outliers; it limits their influence on the fitted curve. It won't fix high-leverage TVL points… Huber may fit the bulk better but underpredict genuine extremes that RMSE heavily penalizes").

### 5b. deepseek-v4.1-flash-free (100milionseek) on nested calibration by fifths

Asked: odds Brier 0.204 LOO / 0.257 WF, n=383, calibration fifths roughly calibrated — design nested calibration-by-fifths with zero leakage; worth doing; biggest trap? Verbatim (final bullet truncated mid-sentence by the token cap; the reasoning trace completes it — tail-bin calibration overfitting at n=383 and temporal drift):

> "- **Q1:** Outer split first (ideally temporal: train past → held-out future). Inside the training portion only, generate out-of-fold predictions via inner CV/walk-forward, fit the calibrator (Platt/isotonic/binned) on those OOF predictions, freeze it, then apply once to the held-out predictions and score. Repeat across outer folds; never let held-out predictions influence calibrator fit or method selection.
> - **Q2:** Marginally worth testing, not automatically adopting: overall calibration is close, but fifth 2 looks overconfident (0.386 vs 0.299) and fifth 5 underconfident (0.768 vs 0.844). Compare Brier/log-loss with paired bootstrap CIs; adopt only if out-of-sample gains are consistent, especially near decision thresholds or in the top fifth.
> - **Q3:** The biggest trap is subtle leakage—fitting or choosing the calibration method on predictions that overlap the evaluation set, or pooling OOF predictions that include the outer test fold. With n=383, tail-bin calibration and"

A parallel gemini-3-8-flash attempt on the same question also hit the token cap (reasoning tokens 860/896); its surviving fragment corroborates the deepseek opinion — its reasoning trace notes the Brier gap is "temporal regime shifts / non-stationarity, not" a calibration problem, and questions the utility "given the small dataset size (n=383)" and "high variance and potential overfitting of the calibrator". **Assessment:** both opinions converge — nested calibration is testable but low-yield, and the WF degradation is a *temporal* problem, not a calibration problem. That convergence is itself evidence for ranking the hazard framing (§3A) above calibration (§3G): the hazard attacks the temporal structure; calibration polishes numbers that are already roughly calibrated.

## 6. What NOT to chase

- **Any v3 failed challenger re-proposed as new** (ridge, 2-year odds, tuned shrinkage 2/10/20, blend-weight sweeps, double-gate table, category dummies in logistic). They failed both blinds with numbers on record; re-running them without a changed design is wheel-spinning.
- **Dark theme as a headline.** Fashion, re-shoot cost on all three screenshots, dossier cap still binds (v3 NOTES.md).
- **WAIT / crowding without a stated, back-tested rule** (§3H).
- **Any claim to have beaten "WF ×2.37" (Meridian), "×2.27" (canyong) or "Brier 0.184/0.192" (budhiapr)** unless the statistic, folds and pool match exactly. Our WF median miss is ×3.10 on stated folds; a rival's number on an unstated statistic/fold set/comp set is not a comparable number.
- **A frozen v3 re-entry** (the kreutzx play). v3's dev score (0.903) is below v2's (0.914); re-entering it frozen concedes bar 2.
- **Chasing the tagline, not the dashboard.** @meena1321 sits at #6 with a one-line tagline and no numbers — the judge scores the dashboard. v4's effort goes into the model and the dashboard, not the pitch.

## 7. Open questions v4 research could not close

1. Why did v3's judge dev provisional (0.903325) fall *below* v2's (0.914351) despite strictly more dashboard work? Is the dev score model-dominated, or is it noise in the provisional figure? This decides how much of v4's effort belongs in the model vs the dashboard — and v4 cannot answer it from public data.
2. The hazard framing's exact definition (§3A): next-12-months hazard vs cumulative hazard over a stated horizon; and whether the board odds should *be* the hazard or carry both ever-odds and hazard side by side. The builder must choose and state it before testing.
3. One-per-ticker dedup rule (§3F): keep highest-TVL row per ticker, or earliest-listed? Pre-register one.
4. Meridian's "WF ×2.37" and canyong's "×2.27" — median miss or RMSE multiple, how many folds, which comp set (128 or 92)? Unverifiable from public sources.
5. Budhiapr's "double-gate comps" — eligibility gate vs two-key matching (v3 research §3a). Unverifiable; both are table variants, but v3 already tested the double-gate table and it failed both blinds (0.2055/0.2581).
6. Remaining submission budget: v2 + v3 have used at least 2 of the 10 lifetime submissions. Confirm the exact count before bundling v4.
7. Whether the judge's pairwise comparisons weight the dossier text or only the dashboard — jaym9x's "lean dossier" move hints readability matters, but it is a hint only (carried from v3 research).

## Sources (all fetched 6 Dec 2026, ~07:26–07:45 WIB unless noted)

- Bounty page (still open, escrow $1,325, ends Mon 14 Dec 2026 10:00 UTC): https://make.fun/bounty/token-radar-01
- Leaderboard (top 50, identical to the 06:29 WIB fetch): https://make.fun/bounty/token-radar-01/leaderboard
- Public repo with the category-multiple formula: https://github.com/Abdududu/token-radar-01-v2 (created 25 Nov 2026; formula quoted verbatim in §3C)
- Web search 6 Dec 2026: no token-radar repo or build log created or substantially updated after 5 Dec 2026 surfaced (hits were Billsmokes/Token-radar 14 Nov, fynix39/token-radar 18 Nov, veldopratama7-sudo/token-radar-20261127 27 Nov, razzaaq07/token-radar 25 Nov — all already in the lineage record)
- Second opinions (free models only; no credentials, wallets or private prompts sent): gpt-6-luna via direct CoArena helper on Huber vs ridge (retry quoted in §5a; first attempt hit the token cap); deepseek-v4.1-flash-free via 100milionseek helper on nested calibration (§5b; gemini-3-8-flash parallel attempt hit the token cap, fragment + reasoning trace quoted). 9Router down at check time (curl to http://localhost:20128/v1/models returned nothing).
- Prior briefs: ~/workspace/airdrop/makefun/token-radar-01-entry-v3/research.md and ../token-radar-01-entry-v3/NOTES.md; ../token-radar-01-entry-v2/NOTES.md.

*Method note: this brief describes what the top entries claim and how their taglines read, in my own words, with published numbers quoted verbatim and labelled with sources. Anything marked INFERRED is my reading of a tagline, not a fact from a dashboard or repo. No source code is in this brief — formulas and field names only.*
