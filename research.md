# Token Radar v3 — research brief: what changed since 5 Dec, and what v3 should do

**Date:** 6 Dec 2026 · **Bounty:** make.fun `token-radar-01`, $1,325, entries close Mon 14 Dec 2026 17:00 WIB, final ranking 15 Dec.
**Our v2 ("Prime Matrix", submission 01a24527-4fe7-766b-ba88-780dd34d0afe):** ranked ~#5053 and falling. v2 ships: curve-only value model `log10(mcap)=3.0247+0.5223·log10(TVL)` (CV 0.9178 / walk-forward 0.9258 log10 RMSE vs house 0.9958/1.0672; blind miss ×3.40 LOO / ×3.10 WF vs house ×5.11/×5.24), odds = 50/50 blend of age×category table + logistic (Brier LOO 0.2037 / WF 0.2565 vs base 0.2513/0.3523), costed 7-step farm plans with FARM/THIN/SKIP at P10 (5/137/56 of 198 rows), 758-protocol ledger with audit view, integrity strip 8/8, sensitivity table.
**This brief builds on** `../token-radar-01-entry-v2/research.md` (5 Dec 2026) and does not redo it. Everything below is new since 5 Dec, or a question v2 left open.

## 0. Method note — what could and could not be verified

- The leaderboard was fetched live on 6 Dec 2026 ~06:29 WIB (crawled 5 Dec 23:29 UTC): https://make.fun/bounty/token-radar-01/leaderboard — full top 50 with taglines.
- Entrant profile pages were fetched for the new top entries (@swift-orca-68-9468, @gentle-otter-27, @meena1321, @jaym9x) and their entry pages (https://make.fun/s/01a22fa6-c8d4-7694-bb15-3e14a57cbdb6, https://make.fun/s/01a24779-eff7-7438-a4f5-bff94a88d791, https://make.fun/s/01a245d8-6f8c-71d7-9a5c-ee2e1f409471). **Entry pages carry no extra detail beyond the tagline** in the text fetch — no dev score, no numbers, no dashboard link. (Dev scores do appear in the search index for some older entries, e.g. @lexy 89.3219%, but not for the new top entries; they could not be retrieved.)
- No top-10 dashboard is viewable and no top-10 repo is public — same wall as v2. Everything attributed to a named entry below comes from its tagline or profile only. Claims I infer from a tagline are labelled **INFERRED**.
- Two free-LLM second opinions were obtained via the direct CoArena helper (9Router down 6 Dec 06:30 WIB, so no 9Router routing): gpt-6-luna on the ridge value model, gemini-3-8-flash on category-shrunk odds. No wallet address, key, credential or private prompt was sent. Both calls are quoted in §2–§3.
- No source code is in this brief. Formulas and field names only.

---

## 1. Leaderboard changes since 5 Dec 2026

Fetched 6 Dec 2026 ~06:29 WIB. Top 10 on 5 Dec (per v2 research) was: kiencx, beni-1997, suroso-69, tzuhao-hung (#6), brisk-kestrel-93 (#9), grid-pulse (#7), icantcodefyi (#10), plus others. Top 10 now:

| Rank | Entrant | Entry (verbatim tagline) | Change |
|---|---|---|---|
| 1 | @kiencx | "Launch Radar v4: every value term fitted and tested held-out twice, token odds from the peers' record, integrity strip, costed farm verdicts" | unchanged |
| 2 | @beni-1997 | "Token Radar v4: value and odds terms kept only if they pass two held-out tests, integrity strip, net-per-hour farm verdicts on 198 rows, every one of 758 protocols accounted for" | unchanged (profile: judge win rate 96.7%) |
| 3 | @swift-orca-68-9468 | "Proper Eclipse" | **NEW in top 10** |
| 4 | @suroso-69 | "Fieldglass v11: pre-token radar held to the snapshot's 40-protocol watchlist rule, never ranking bridges or staked forms of traded tokens; value and odds tested blind; costed 10-step farm plans" | unchanged (profile: judge win rate 96.4%) |
| 5 | @gentle-otter-27 | "Meridian v6.3: calm 14-row Dark Obsidian cover, collapsible OOS cohort & scatter panel, 6-giant quarantine, 3-signal ridge k=64 (WF x2.37) & Brier 0.199, Compare-3 + What-If dossier" | **NEW in top 10** |
| 6 | @meena1321 | "The Pre-Token Ledger — pre-token launch radar" | **NEW in top 10** |
| 7 | @tzuhao-hung | "Token Launch Radar v10: a cleaner cover with the 758-protocol ledger on it, one self-check line, net waterfall per plan; blind miss x3.37 vs starter x4.81, walk-forward x2.92, fitted odds" | was #6, slipped one |
| 8 | @jaym9x | "Pre-token radar v3b: fitted odds formula shown per row, held-out value model, costed farm plans, lean dossier" | **NEW in top 10** |
| 9 | @grid-pulse | "Pre-Token Radar v7: every detail view plots the protocol on the size curve beside its held-out peers, value stepped down by its odds; sliders re-run every verdict" | was #7, slipped two |
| 10 | @remajaremaspentil | "Token Launch Radar v2: fitted value + odds models, 198-row board, evidence dashboard" | **NEW in top 10** |
| 11 | @brisk-kestrel-93 | "Token Radar: 758 protocols in four named lanes, 305 farmable, everything set aside priced at…" | was #9 — **fell out of the top 10** |
| 12 | @icantcodefyi | "Token Radar v9: checked against the brief on the board, never-ranked giants named, growth and age shown entering through the odds, WAIT when last week broke the exit rule, CSV/JSON" | was #10, slipped two |

Other notable moves in the top 50: #14 @kamal-agent "Launch Line Radar v2: launch value x fitted odds (Brier 0.211), honest ranges, 200-refit rank ranges, costed 10-step farm plans, 758 accounted for" (not in v2's top-50 notes — either new or previously below 50); #42 @budhiapr "TokenScope V6.4: double-gate comps & category-shrunk odds (0.184/0.192 Brier), 10/10 unscreened audit, 758 ledger, net-of-T-bill 10-step plans" (was #40, slipped two); #50 @kreutzx "Radar-7 re-entered as the final entry: the exact build that graded 958,843 (rank #36) — frozen models, readable dossier 668,697 B" — a frozen re-entry of an older build, i.e. an entrant concluding that re-submitting a known-good build beats iterating further.

### 1a. #3 @swift-orca-68-9468 — "Proper Eclipse" (judge win rate 96.5%)

- Profile: https://make.fun/u/swift-orca-68-9468 — joined 22 Nov 2026, 1 bounty entered (this one), 5 solutions, all of them token-radar entries. "Proper Eclipse" entered **1 Dec 2026**.
- The entrant's earlier entries in the same bounty trace the lineage: "Launch Radar v15" (23 Nov 2026) — *"every value term fitted and tested held-out four ways, conformal intervals priced per kind, farm plans sized to minimum viable capital, token odds from the peers' record"*; "Acute Galaxy" (28 Nov); "Civil Node" (28 Nov); "Kind Meridian" (3 Dec). Then "Proper Eclipse" (1 Dec) jumped to #3 with a one-word tagline and no numbers at all.
- Two things worth stealing from the lineage, not the tagline: **"tested held-out four ways"** (our bar is two-blind; four splits — plausibly LOO + walk-forward + k-fold + a time split — is a higher honesty bar the judge may be rewarding) and **"conformal intervals priced per kind"** (per-category conformal bands — see §5(g)). The "Proper Eclipse" tagline itself tells us nothing about the model; the judge evidently liked the dashboard, not the pitch. No public repo, no dev score retrievable.

### 1b. #5 @gentle-otter-27 — "Meridian v6.3" (judge win rate 96.4%)

- Profile: https://make.fun/u/gentle-otter-27 — joined 19 Nov 2026, 24 entered / 17 placed / 1 won ($28.20 paid out, mostly from news-image bounties). Entry page: https://make.fun/s/01a24779-eff7-7438-a4f5-bff94a88d791.
- Full tagline, verbatim: *"Meridian v6.3: calm 14-row Dark Obsidian cover, collapsible OOS cohort & scatter panel, 6-giant quarantine, 3-signal ridge k=64 (WF x2.37) & Brier 0.199, Compare-3 + What-If dossier"*.
- The version history on the profile is the real story — this entrant iterated in public all week, and the taglines document each step:
  - "The Pre-Token Ledger" (25 Nov): *"Huber value & launch-odds terms kept only if they pass LOO and walk-forward tests, 758/758 audit strip, net $/h farm verdicts"*; v2 (25 Nov): *"browser-refitted Huber launch cap & Bayesian token-odds survival, double blind OOS gates, 758/758 ledger, net $/h farm plans"*; v3 (26 Nov): *"browser-refitted Huber launch cap & peer-hazard odds, 160 bootstrap refits, noise controls, pure-dilution ticket farm plans"*.
  - "Meridian" (26 Nov): *"browser-refitted Huber launch cap & L2 survival odds, 160 bootstrap refits, closed-form concave D* ticket sizing, 758/758 ledger"*; v5.1: *"browser-refitted ridge k=64 launch cap (WF x2.37) & survival odds (Brier 0.199), 758/758 quarantine ledger, concave D* 10-step desk"*; v5.2.1: *"calm editorial dark radar, browser-refitted ridge k=64 (WF x2.37) & survival odds (Brier 0.199), 758/758 quarantine ledger, 10-step D* desk"*.
  - v6 (5 Dec): *"warm editorial paper, 6-giant quarantine ledger, embedded cover scatter, refitted ridge k=64 (WF x2.37) & Brier 0.199, live split 10-step D* drawer"*; v6.1: *"airy warm editorial paper, 6-giant quarantine, OOS + embedded scatter, refitted ridge k=64 (WF x2.37) & Brier 0.199, farm plan column + 10-step D* dossier"*; v6.2: *"Dark Obsidian 1440px, 6-giant non-launch quarantine, 3-signal ridge k=64 (WF x2.37) & Brier 0.199, Compare-3 & live What-If 10-step dossier"*; v6.3 (5 Dec): as above.
- Observations: (i) the model numbers **never changed across v5 → v6.3** — "WF x2.37" and "Brier 0.199" are identical in every tagline from 26 Nov to 5 Dec despite "refitted" appearing each time. Either the model was frozen and only the presentation iterated (plausible: the refit is deterministic, so refitting reproduces the same numbers), or the numbers are stale copy. Treat the numbers as the entrant's claim, not as fresh evidence each version. (ii) The iteration arc is presentation-first after v5: theme swings (dark → warm paper → Dark Obsidian), cover density (14-row cover), collapsible panels, Compare-3, What-If. The judge rewarded polish on top of a frozen model. (iii) "D*" / "concave D* ticket sizing" and "pure-dilution ticket farm plans" are that lineage's own farm-sizing language — **INFERRED**: D* is likely an optimal ticket size from a concave expected-value-vs-capital curve (bigger tickets dilute the share). No definition is public. (iv) "survival odds" / "peer-hazard odds" / "Bayesian token-odds survival" — a hazard/survival framing of the odds (probability of launching given survival without a token so far), distinct from our cohort-rate blend. See §3.
- The same entrant's early name, "The Pre-Token Ledger", is also @meena1321's #6 entry name (§1c). **INFERRED**: coincidence of a generic name, or a shared lineage/kit default — unverified either way; do not assume a connection.

### 1c. #6 @meena1321 — "The Pre-Token Ledger — pre-token launch radar"

- Profile: https://make.fun/u/meena1321 — joined 18 Nov 2026, **265 entered / 179 placed**, 0 won, $0 paid out — a high-volume entrant across dozens of bounties (mostly one-liners and games). GitHub account `meena1321` is linked on the profile, but **no token-radar repository for this entrant surfaced in search**, and the profile's solution list (252 shown) does not visibly include the token-radar entry in the fetched text — its entry date is not recoverable from the profile crawl.
- The tagline is the whole public record: no numbers, no features, no version. A bare-name entry at #6, next to two number-dense entries, suggests the judge is scoring the dashboard itself rather than the tagline — or that this entry's dashboard is strong in ways the tagline does not advertise. Nothing to copy except the reminder that tagline density is not the ranking.

### 1d. #8 @jaym9x — "Pre-token radar v3b" (judge win rate 96.4%)

- Profile: https://make.fun/u/jaym9x — joined 16 Nov 2026, 22 entered / 14 placed, $4 paid out (a PNG-compression bounty, 9th place). Entry page: https://make.fun/s/01a245d8-6f8c-71d7-9a5c-ee2e1f409471.
- Lineage: "Pre-token radar" v1 (2 Dec): *"value fitted on priced peers, held-out terms, costed farm plans"*; v2 (2 Dec, entered twice): *"every term fitted and tested held-out twice, noise controls that fail, costed farm plans"*; v3 (4 Dec): *"fitted odds formula shown per row, held-out value model, costed farm plans"*; v3b (5 Dec): *"…lean dossier"*.
- The distinctive feature is **"fitted odds formula shown per row"** — the odds are not a black-box number; each row displays the formula that produced it. That is a presentation idea, not a model idea, and it is cheap for us: our odds are a blend of a table cell and a logistic with published coefficients — showing the arithmetic per row is a small dashboard addition. "Lean dossier" (v3b vs v3) suggests the v3b change was shrinking the dossier — plausibly a response to dossier size caps or judge readability. Our v2 dossier is 884,311 B of a 1,572,864 B cap with 51,788 B of text of a 65,536 B cap — we have headroom, but the direction (leaner is better) is noted.

---

## 2. Ridge value models — can a 3-signal ridge beat our curve-only model?

### 2a. What "3-signal ridge k=64" plausibly is

Ridge regression is OLS with an L2 penalty: it minimises squared error plus k × (sum of squared coefficients), which shrinks every coefficient toward zero. The shrinkage is the whole point on n=128 comps: extra signals get *small* weights instead of the wild weights OLS would give them, so they can add a little signal without blowing up out-of-sample. "k=64" is the penalty strength — but **k has no meaning without the feature scaling** (standardised features vs raw logs change what k=64 does by orders of magnitude), so the number is not reproducible from the tagline and should not be copied as a constant.

The three signals are not named anywhere public. **INFERRED** candidates, restricted to fields the sealed snapshot actually carries (TVL, 7-day growth, age/listing date, chain count, category, market cap for comps): the most plausible trio is **log TVL + 7-day growth + log age** — the same three our v1/v2 tested as OLS terms and rejected — or **log TVL + growth + a category term** (category dummies or a shrunk category multiple). A fourth possibility is log TVL + growth + log chain count. Fees/revenue would be the obvious third signal in live data, but the snapshot does not carry fees or revenue, so a sealed-snapshot ridge cannot use them.

Why ridge could beat our curve-only model *without* overfitting, in principle: our v2 tests showed growth and the LST dummy *did* beat the curve on both blind tests, but by less than the 0.01 noise margin (CV +0.007, WF +0.022 at best), so we dropped them. A ridge does not face a keep/drop cliff: it keeps those terms at shrunk weights, harvesting the small real signal our margin rule discards. If the true gains are ~0.01–0.02 in log10 RMSE, a ridge could plausibly turn our WF 0.9258 into ~0.90–0.91 — a real but small gain, worth roughly a 5–8% reduction in blind miss (×3.10 → ~×2.9), **not** the ×2.37 Meridian claims.

### 2b. The ×2.37 claim — metric confusion is the first thing to check

Our numbers and Meridian's may not be the same statistic. Our WF blind miss ×3.10 is the **median** absolute log error as a multiple; our WF log10 RMSE is 0.9258, and 10^0.9258 ≈ 8.4 as an RMS multiple. Other entries' "walk-forward ×2.27 / ×2.30 / ×2.58" read as median-miss multiples (the same family as our ×3.10), and Meridian's ×2.37 sits in that family — but it is **not verifiable** which statistic it is, over how many walk-forward folds, or on which comp set (128 comps? 118? one-per-ticker?). A ×2.37 median miss against our ×3.10 would be a large genuine gain; a ×2.37 computed on a different comp set, a single favourable cutoff, or a different statistic would not be. v3 must report its own numbers in both statistics (median miss **and** RMSE) on stated folds so the comparison is checkable, and must not claim to have beaten ×2.37 unless the statistic matches.

### 2c. How a ridge must be tested honestly (two-blind, plus the ridge-specific rules)

1. **Nested selection of k.** k must be chosen inside the training folds (inner CV or inner walk-forward), never by looking at the outer test folds. Choosing k on the same walk-forward folds you then report is test-set reuse — the single biggest trap (see second opinion below).
2. **Identical folds for ridge and curve-only.** Same LOO folds, same walk-forward cutoffs (v2: 40/55/70% of the 95 dated comps), same comp set, same target. Otherwise the comparison is meaningless.
3. **Two-blind, as before, plus a noise margin.** A term/signal stays only if the ridge beats the curve on LOO **and** walk-forward by more than the margin (v2: 0.01 log10 RMSE). A ridge that wins LOO and loses WF is the same failure our OLS age term showed (CV 0.9212 / WF 1.0482).
4. **Placebo.** The v2 placebo (another protocol's growth) must still fail both tests under the ridge. A ridge that "passes" a placebo is fitting noise.
5. **Report the paired difference with uncertainty.** n=128 (95 dated) makes the standard error on a WF median large; a ×3.10 → ×2.90 move is inside plausible noise and must be reported as such, not as a breakthrough.
6. **Standardisation inside each fold.** Means/standard deviations for the ridge features must be computed from the training fold only, or the fold leaks.

### 2d. Traps specific to this snapshot

- **Age and growth failed as OLS value terms in v2's tests** (age breaks walk-forward in every variant swept; growth helps by less than the margin). A ridge does not repeal those results — it only shrinks them. If the ridge's extra signals are age + growth, expect a small gain at best, and demand the two-blind proof.
- **Category dummies at n=128.** There are ~20+ categories among 128 comps; most categories have <8 comps. Unshrunk dummies are noise; heavily shrunk dummies are nearly the curve. A category term only earns its place as a *shrunk* family factor (cf. bayuanwar8's per-category factor capped 0.5×–2.5×, and Abdududu's category multiple shrunk toward the global median with k=3 — §6).
- **Huber vs ridge.** Meridian's own lineage used a Huber launch cap before switching to ridge k=64 with identical reported numbers (WF ×2.37 in both eras is not visible — Huber-era taglines carry no WF number; the ×2.37 appears only from v5.1, the ridge era). A Huber (robust) loss is arguably the more honest choice on this data: the comp set has known outliers (bayuanwar8 trims 11 outliers >~30× off the line by name). If v3 tries a robust fit, test Huber and ridge side by side on identical folds.

### 2e. Second opinion — gpt-6-luna via direct CoArena helper, 6 Dec 2026

Asked: with n=128, what 2nd/3rd signals plausibly add signal beyond log TVL; how must k be chosen; biggest overfitting trap; what validation to demand. Verbatim (abridged only by removing nothing material):

> "1. **Plausible extra signals:** lagged protocol fees/revenue and lagged TVL growth — both measured as of the forecast date.
> 2. Choose ridge (k) using **nested chronological validation** within each training window; standardize there too. (k=64) has no meaning without the feature scaling.
> 3. Biggest trap: trying many signals and penalties on the same walk-forward folds, then reporting the best result. That turns 'walk-forward' into a repeatedly reused test set.
> 4. Demand point-in-time data, a locked final chronological holdout, identical folds for ridge and TVL-only, and uncertainty on the paired error difference; include failed and delisted protocols."

Assessment of this opinion: points 2–4 agree with §2c and strengthen it (nested k, identical folds, paired uncertainty, locked final holdout — the locked-holdout idea is new and worth adopting: hold out the newest ~20% of dated comps entirely, touch them once). Point 1 is **partly unusable here**: fees/revenue are not in the sealed snapshot, and "lagged TVL growth" is not available either (the snapshot carries only the current 7-day growth, not a history). The usable residue of point 1 is: the only growth signal available is the 7-day figure, and it must be treated as measured at the forecast date — which, on a single frozen snapshot, it is not (it is measured at snapshot date, after some comps' listings). That is a look-ahead caveat v3 should state, not hide. A first CoArena call on this question hit the token cap mid-answer and was retried once with a shorter prompt; the retry is the opinion quoted above.

---

## 3. Category-shrunk odds / double-gate comps — can our Brier 0.2037 move toward ~0.19?

### 3a. What the terms plausibly mean (INFERRED — no public definition exists)

- **"Category-shrunk odds"**: the category component of the odds is shrunk toward a broader rate instead of being taken raw. Our v2 already does a version of this (age×category cell shrunk five protocols' worth toward its age-bucket rate). The stronger form is empirical-Bayes / hierarchical shrinkage of category log-odds toward the global (or bucket) rate, with the shrinkage strength fitted or set by cell size — the same idea as Abdududu's category multiple shrunk toward the global median with k=3 (§6). The claim's Brier 0.184/0.192 is presumably LOO / walk-forward (two numbers, same pattern as our 0.2037/0.2565 and fynix39's 0.2124/0.2203).
- **"Double-gate comps"**: two readings, both plausible, neither verifiable:
  - (a) **Two-stage comp filter:** gate 1 — a protocol must pass an eligibility/survival gate (e.g. TVL floor, age floor, still active) before it can be a comp; gate 2 — among survivors, the launch rate is read from peer cohorts. I.e. the odds are computed only over comps that passed both gates, so dead/never-launchable protocols stop dragging the rates down.
  - (b) **Two-key matching:** a comp counts only if it matches on *two* keys (e.g. same category **and** same age band, or same category **and** same TVL band) — a stricter version of our age-matched category table, where the cell is category × age × size and the shrinkage does the work when the cell is thin.
  - Either way the implementable core is: **stricter comp selection + stronger shrinkage**. v3 should test (b) directly (it is a table variant) and test (a) as an eligibility gate on the odds pool (e.g. exclude protocols below a TVL/age floor from the odds fit, then check Brier on the same held-out set).

### 3b. The gap, stated honestly

Our blend: LOO 0.2037 / WF 0.2565. Budhiapr's claim: 0.184/0.192. The LOO gap (0.020) is plausible; the **walk-forward gap (0.065) is the suspicious one** — our WF Brier degrades badly (0.204 → 0.257) while theirs barely moves (0.184 → 0.192). Two explanations compete: (i) their odds are genuinely more temporally stable (e.g. a fixed-horizon framing — see below); or (ii) their walk-forward is computed differently (different cutoffs, different pool, or leakage — e.g. features computed at snapshot date rather than at listing date, which flatters later folds). v3 cannot distinguish these from the tagline. What v3 *can* do is attack its own WF degradation, because that is where most of the gap lives.

### 3c. Candidate improvements, ranked by expected value and testability

1. **Stronger / tuned shrinkage of thin table cells (testable, cheap, S).** Our shrink is "five protocols' worth toward the bucket rate", fixed. Sweep the pseudo-count (e.g. 2, 5, 10, 20) and the shrink target (bucket rate vs global rate vs category rate) under LOO + WF, with the choice made on inner folds. Thin age×category cells are where our table is noisiest; this is the lowest-risk move and the most direct reading of "category-shrunk".
2. **Calibration by fifths on out-of-fold predictions (testable, cheap, S).** Precedent: suroso-69 Fieldglass v8w tagline — *"calibration by fifths"*. Method: split held-out predictions into fifths by predicted odds, replace each prediction by its fifth's observed rate (or fit isotonic/Platt on out-of-fold predictions), and score the calibrated predictions on a *separate* held-out set (nested, or the locked holdout). Trap: fitting the calibration on the same predictions you score is leakage; it must be nested. Expected gain: small (our blend is probably already roughly calibrated — check the calibration curve first; if the curve is flat, skip this).
3. **2-year odds framing (testable, medium, M — highest upside, changes the meaning).** Reframe the target as "token within 2 years of listing" instead of "ever". This directly attacks the right-censoring problem: in our "ever" framing, young protocols with no token are labelled negative simply because they have not launched *yet*, which biases the young buckets down and makes walk-forward unstable (the future keeps relabelling today's negatives as positives). Precedent: jagdish #41 — *"Brier-tested 2-year odds"*. Cost: protocols younger than 2 years with no token become censored (excluded or down-weighted), shrinking the fit pool; and the board's odds must be relabelled honestly ("2-year odds", not "ever"). The Brier numbers would no longer be comparable to our v2's — v3 must report both framings side by side if it switches.
4. **Category dummies in the logistic (testable, cheap, S — likely to fail).** Our logistic has 4 features; adding category dummies adds ~20 parameters on n=383. The table half of the blend already carries the category signal, so the dummies mostly duplicate it at higher variance. Test it (it is one line), expect it to lose the two-blind test, and report the loss.
5. **Chain-count bands / extra logistic features (testable, cheap, S).** Log chain count is already in; bands (1 chain / 2–3 / 4+) add little. TVL bands were rejected in razzaaq07's signal table (LOO 0.251 / WF 0.329). Low priority.
6. **Blend-weight tuning (testable, cheap, S).** Our 50/50 is fixed. Sweeping the blend weight (table vs logistic) on inner folds might buy 0.002–0.005. Cheap; do it as part of the shrinkage sweep, not as a headline.

### 3d. Second opinion — gemini-3-8-flash via direct CoArena helper, 6 Dec 2026

Asked: what the two terms plausibly mean; which candidate most likely moves Brier 0.20 → 0.19 without overfitting; what trap would make 0.184 unbelievable. Verbatim (point 3 truncated mid-sentence by the model itself; the reasoning trace completes it):

> "1. **Double-gate comps:** A two-stage hurdle/filtering process using comparable protocols (comps) — e.g., Gate 1 checks if the protocol meets minimum survival/traction thresholds, and Gate 2 predicts token launch conditional on passing Gate 1 based on peer cohorts. **Category-shrunk odds:** Empirical Bayes or hierarchical shrinkage of category-specific log-odds toward the global sample base rate to handle sparse category counts.
> 2. **A 2-year time-window framing.** Predicting 'ever' conflates right-censoring with negative outcomes (younger protocols are labeled negative simply because they haven't launched *yet*). A fixed horizon fixes this temporal label drift, which is the primary reason your walk-forward Brier degraded from 0.204 to 0.257 while your rival's remained stable at 0.192.
> 3. **Temporal feature/target leakage (look-ahead bias):** Calculating features (such as TVL, 7-day growth…" [truncated; reasoning trace: features computed at snapshot date rather than as of each protocol's listing date, and the 'ever' label incorporating future launches]

Assessment: point 1 matches §3a reading (a) for double-gate and the empirical-Bayes reading for shrinkage. Point 2 **disagrees with my §3c ranking** (I put tuned shrinkage first, 2-year framing third): the model argues the WF degradation itself is the fingerprint of the censoring problem, and a fixed horizon is the only candidate that addresses the cause rather than the symptoms. That is a serious argument and v3 should test the 2-year framing *first* among odds changes, not third — with the censoring handled explicitly and both framings reported. Point 3 is the key scepticism about 0.184/0.192: if budhiapr's features are snapshot-date features (TVL/growth as of 14 Nov 2026) used to predict a label that includes launches after that date, the WF number is flattered; our v2 has the same exposure and should state it. A first CoArena call on this question (deepseek-v4-1-flash-1017) returned null content and was retried once with gemini-3-8-flash; the retry is quoted above.

---

## 4. The 6-giant quarantine — what it means and whether we should do it

### 4a. What "quarantine" plausibly means (INFERRED)

Meridian's taglines use three phrasings: v6 *"6-giant quarantine ledger"*, v6.2 *"6-giant non-launch quarantine"*, v6.3 *"6-giant quarantine"*. The most plausible reading: **the six largest pre-token protocols by TVL are set aside from the main ranked board into a separate, labelled "quarantine" section** — still priced, still shown with their fitted values and odds, but not ranked among the farmable board and not offered as farms. "Non-launch" in v6.2 suggests the rationale: these giants are treated as unlikely to launch a token (or as a separate class whose launch economics differ), so ranking them #1–#6 misleads the reader about what is farmable.

Which six? Not named anywhere public. **INFERRED**: the six largest pre-token protocols by TVL on the snapshot — our v2's board top is the same neighbourhood (Steakhouse Financial $2.75B TVL, Sentora, Veda, Gauntlet, …). v3 must compute the six from the snapshot itself (largest TVL among ranked pre-token protocols) and name them, not guess.

Related precedent: icantcodefyi #12 — *"never-ranked giants named"* — the same instinct (name the giants instead of silently dropping them), and brisk-kestrel's *"183 no-launch floor kept apart"* (a lane for protocols kept apart by a no-launch floor). The quarantine is a special case of the ledger-lane idea: a lane for the giants.

### 4b. Is it a good idea for us? Yes — with one condition

- **It solves a real problem on our board.** Our board top is Steakhouse Financial (fitted $90M, odds 43%, expected $39M) and the giants net negative as farms (Steakhouse −$7.37, Sentora −$7.81, Veda −$6.86 at the point estimate; a $150–$250 position is a rounding error of a $1.5–2.8B TVL). v2 already demotes them to THIN via the net ≥ $0 rule. A quarantine lane says the same thing more honestly and more visibly: *these are the biggest hypothetical launches and the worst farms — here they are, separately, so they stop dominating the cover.*
- **It is cheap.** A ledger lane + a cover note + a section in the dashboard. No model change. The giants keep their values, odds and plans; they are filed, not hidden.
- **Condition: do not remove them from the ranked board.** The bounty brief requires the whole 40-protocol watchlist covered and the board ranked; the giants are watchlist protocols. Quarantine must be a *presentation* lane (a flagged section / a "quarantined from farming" badge on the row) with the rows still present and ranked, or a separate ledger lane that still counts toward the 40/40 check. Removing them from `board.json` would break the gate. The honest implementation is: rank them, badge them QUARANTINED, show them in their own section, and exclude them from the farm book / planner.
- **Judge value:** medium. It is a distinctive, memorable cover story ("the six giants, quarantined") that no other entry's tagline phrases quite this way, and it demonstrates the restraint the judge rewards (§5 of v2 research). But it is presentation, not model — it will not move the ranking on its own.

---

## 5. Ranking the v2-cut features by likely judge value, cheapest first

Cost: S = dashboard-only or a few lines in main.ts (hours); M = a real main.ts addition plus dashboard work (half a day); L = a new subsystem. "Mentioned" means the tagline of a current top-50 entry names it (rank in brackets).

| # | Feature | What it is | Mentioned by a top-50 tagline? | Cost |
|---|---|---|---|---|
| 1 | **(d) CSV/JSON export** | Download the board as filtered (CSV + JSON) from the dashboard | Yes — icantcodefyi #12, tuannhm04 #26, jagdish #41, bayuanwar8 (v2 research); cryptowebbuild's v12 also lists "CSV Export" | **S** |
| 2 | **(e) Size-curve plot in detail view** | Every detail view plots the protocol on the fitted size curve beside its held-out peers | Yes — grid-pulse #7 ("every detail view plots the protocol on the size curve beside its held-out peers"); Fieldglass "the fitted curve drawn"; bayuanwar8 scatter charts | **S–M** |
| 3 | **(c) Sliders re-running verdicts live** | Capital × airdrop-share sliders (and pool-share) that recompute every verdict in the browser | Yes — grid-pulse #7 ("sliders re-run every verdict"); Meridian v6.2/v6.3 "live What-If"; afolami #28 / zohaib #46 "live model lab"; bayuanwar8 capital×share toggles | **S–M** |
| 4 | **(b) Compare tray / pins + side-by-side** | Pin up to 3 rows, compare them side by side (value, odds, net, plan) | Yes — Meridian v6.3 "Compare-3"; afolami #28, zohaib #46, jagdish #41, canyong #33 ("compare tray") | **S–M** |
| 5 | **(g) Per-category conformal 80% bands** | Replace our one global conformal band with per-category bands (global fallback where a category has <8 comps) | Yes — swift-orca's "Launch Radar v15" (23 Nov): "conformal intervals priced per kind"; fynix39 does global-fallback per-category bands | **M** |
| 6 | **(a) Portfolio planner** | Budget + hours/week → the farm set maximising expected value per $ (deterministic, skips P10-SKIP rows, shows totals) | Yes — fynix39 planner; brisk-marten-17 #19 "a farm book that places your budget"; brisk-kestrel "budget-and-hours plan" | **M** |
| 7 | **(h) "What moves each value" per-row decomposition** | Per-row breakdown of which terms move the value (and the odds) | Yes — tuannhm04 #26, haru-selemon #21 | **S** for us* |
| 8 | **(f) Bootstrap p10–p90 rank/value ranges (200 refits)** | Refit the curve 200× on bootstrap resamples; every row carries p10–p90 rank and value ranges | Yes — fynix39 (200 refits); northpier #27 "rank ranges"; kamal-agent #14 "200-refit rank ranges"; ginn #40 "bootstrap rank ranges" | **M** |
| 9 | **(l) Research-note tab** | A plain-words read-back of the board (size effect, top calls with numbers, blind-test limits) | Yes — bayuanwar8 / fynix39 research notes (v2 research) | **S** |
| 10 | **(m) Movers section** | 7-day TVL movers table (biggest gainers/fallers on the board) | Yes — fynix39 only | **S** |
| 11 | **(i) WAIT verdict when 7d TVL breaks an exit rule** | A fourth verdict: WAIT instead of FARM when the last week's TVL breaks a stated exit rule | Yes — icantcodefyi #12 only ("WAIT when last week broke the exit rule") | **S**† |
| 12 | **(k) Dark theme** | A dark dashboard theme (Meridian's "Dark Obsidian" is the current fashion) | Yes — fable-5-5 #36, jagdish #41 "dark theme"; Meridian v6.2/v6.3 "Dark Obsidian" | **S–M**‡ |
| 13 | **(j) Crowding flag** | Flag farms too many others are likely crowding into | Yes — brisk-kestrel Undercurrent lineage only ("crowding flag") | **S**§ |

\* (h) is S for us only in a thin sense: our value model is curve-only, so the "decomposition" is just fitted value × odds → expected, plus the farm waterfall. The tagline feature in tuannhm04/haru-selemon means *term* contributions; with one term there is little to decompose. Implement as the waterfall + odds split, not as a fake term attribution.
† (i) is S to code but risky to defend: the exit-rule threshold would be invented (icantcodefyi's threshold is not public) and unvalidated. Only implement if the rule is stated *and* back-tested on the snapshot (e.g. does the rule change any verdict? does it improve anything out-of-sample?). Otherwise it reads as decoration.
‡ (k) is S in CSS but M in practice: our three screenshots are already shot in the light theme; a dark theme means re-shooting all three, and the dossier cap still binds. Meridian iterated themes three times in ten days (dark → warm paper → Dark Obsidian), which suggests the judge notices theme — but it also suggests theme is fashion, not substance.
§ (j) is S to code but the definition is speculative (no public definition; **INFERRED**: flag rows where high expected value + low capital + high net-per-hour coincide, i.e. where every farmer would pile in). A flag with an invented definition risks looking arbitrary; only implement with the definition stated on the board.

**Reading the ranking:** the top four (export, size-curve plot, sliders, compare) are all S–M, all named by current top-10 taglines, and all four are dashboard work that reuses numbers v2 already computes — they are the v3 core. The planner (6th) is the highest-value single feature but the most work; it is the one to do if a second build day exists. Per-category conformal bands (5th) are the cheapest *model-honesty* upgrade and pair naturally with a ridge test (both are about the value model's error structure). The bottom four (research note, movers, WAIT, dark theme, crowding flag) are cheap but low judge weight or high arbitrariness risk — do them only with leftover time, and WAIT/crowding only with stated, tested rules.

---

## 6. New public sibling repos / build logs since 5 Dec 2026

**Genuinely new since 5 Dec: none found.** GitHub and web searches (6 Dec 2026) surfaced no token-radar repo or build log created or substantially updated after 5 Dec 2026. The following were **missed by the v2 research** (all created before 5 Dec, so not new — but new to our record, and two carry model details worth knowing):

- **Abdududu/token-radar-01-v2** (created 25 Nov 2026, 1 commit; https://github.com/Abdududu/token-radar-01-v2). Model, verbatim from its README: *"Implied value = TVL × multiple(category) × (TVL / $100M)^(exponent − 1) × momentum. The exponent (0.522 on this snapshot) is the OLS slope of log(market cap) on log(TVL) over the snapshot's 128 tokened protocols, fitted at runtime. The multiple is the category median of market-cap/TVL, shrunk toward the global median (0.214) with k = 3. Momentum is bounded (0.8–1.5) from the 7-day TVL change. Maturity was dropped from the value after losing 3 of 4 blind held-out splits; age still drives the launch odds."* Notes: the exponent 0.522 matches our v2 slope 0.5223 (same OLS fit — a good cross-check that our curve is the snapshot's curve); the shrunk category multiple with k=3 is the concrete precedent for §3c(1); "losing 3 of 4 blind splits" is a four-way test bar (cf. swift-orca's "four ways"). 198 rows, p10–p90 ranges, byte-identical runs.
- **avenbreaks/token-radar-01-makefun** (https://github.com/avenbreaks/token-radar-01-makefun) — 198 rows, category FDV/TVL multiple × 7-day growth × track-record factor. README only skimmed; no new model idea beyond the v2 record.
- **dollars-web3/token-radar** (created 24 Nov 2026) — "every pre-token protocol ranked by a peer-calibrated implied value, with a farm plan for each". No model detail surfaced.
- **kheersagarpatel/token-radar-01** (created 27 Nov 2026) — "pre-token DefiLlama launch radar with implied valuations, farm plans, and static offline dashboard". No model detail surfaced.
- **kepalababi/token-radar-01** (created 20 Nov 2026) — "ranked by what each token would be worth if it traded like the live protocols in its own category". No model detail surfaced.
- **Unge32/token-launch-radar-v2** ("Prismbox Token Launch Radar", via Agensi listing) — MIT, source repo linked from the skill page. Not read in detail; a repackage of the same lineage.

**Not new entries — commercial repackaging (note, do not chase):** the Agensi / tool-foundry skill marketplace now lists several token-radar skills built from these public repos (doragonsbod "radar-2.1", "Quiet Radar" by Rui Xiong, "Prismbox", the 4no33 snapshot-edition skill at $5, a $19 radar-2 skill). These are paid repackagings of entrants' own public repos, not new bounty entries, and they confirm the lineage is being monetised — irrelevant to the judge, but a sign the design space is saturated: **differentiation for v3 must come from model honesty and dashboard actionability, not from another repackaging of the same template.**

Also noted in passing: @cryptowebbuild's "Launch Radar v13" (23 Nov, *"Exact 198-Protocol Pre-Token Ledger, Dual-Factor Power-Law Pricing, … Farm/Marginal/Skip Tiers & Bloomberg Interactive Terminal"*) and v12 (*"104 Priority Watchlist (100% Floor), Tabbed Farm Plans & Line-Item Costing, Est. Airdrop Pool Model, CSV Export & OLS Validation Strip"*) — an entrant not in the current top 50 whose taglines name "line-item costing" and "CSV export", reinforcing §5(1). And @lexy's "Pre-Token Radar v3" entry page (search index) shows a dev expected score of **89.3219%** (11 wins, 1 draw, 0 losses) — a useful calibration point: a solid, well-tested entry with jackknife+ bands and stress-tested verdicts scores ~89%, while the top 10 sit at ~96.4–96.7% judge win rate. The gap between "good" and "top 10" is about 7 points of judge win rate, not a different model family.

---

## 7. What v3 should be (recommendation to the parent — not a build order, a research view)

1. **Model work (the only part that can move the numbers):** test a 3-signal ridge (log TVL + growth + log age, and separately + category) against the curve on identical two-blind folds with nested k, a locked final chronological holdout, and a placebo — keep it only if it clears the margin on both blinds (§2). In parallel, test the odds changes in this order: 2-year framing first (it attacks the WF degradation, per the gemini second opinion), then tuned shrinkage, then calibration by fifths (nested), then blend-weight sweep. Report both odds framings if the 2-year one wins.
2. **Dashboard work (the part the judge visibly rewards):** CSV/JSON export, detail-view size-curve plot, sliders re-running verdicts (builds on the existing sensitivity table), Compare-3, per-category conformal bands, the 6-giant quarantine lane, per-row odds formula shown (jaym9x's idea — cheap for us), and the portfolio planner if a second day exists.
3. **Do not chase:** dark theme as a headline (fashion; re-shoot cost), WAIT verdict or crowding flag without a stated and tested rule, category dummies in the logistic (expect it to fail), or any claim to have beaten "WF ×2.37" / "Brier 0.184" unless the statistic, folds and pool match exactly.

## Open questions v3 research could not close

1. Meridian's "WF ×2.37" — median miss or RMSE multiple, how many folds, which comp set? Unverifiable from public sources.
2. Budhiapr's "double-gate comps" — reading (a) eligibility gate vs (b) two-key matching (§3a). Unverifiable; both are testable as table variants.
3. The six giants' identities — computable from the snapshot (largest TVL among ranked pre-token), not published anywhere.
4. Dev expected scores for the new top entries (Meridian v6.3, Proper Eclipse, Pre-token radar v3b, The Pre-Token Ledger) — entry pages in text fetch carry no scores; only the leaderboard's judge win rates (96.5% / 96.4% / — / 96.4%) are public.
5. Whether the judge's pairwise comparisons weight the dossier text or only the dashboard — the "lean dossier" move by jaym9x hints dossier size/readability matters, but it is a hint only.

## Sources (all fetched 6 Dec 2026, ~06:29–06:45 WIB unless noted)

- Leaderboard: https://make.fun/bounty/token-radar-01/leaderboard
- Profiles: https://make.fun/u/swift-orca-68-9468 · https://make.fun/u/gentle-otter-27 · https://make.fun/u/meena1321 · https://make.fun/u/jaym9x · https://make.fun/u/suroso-69 · https://make.fun/u/beni-1997
- Entry pages: https://make.fun/s/01a22fa6-c8d4-7694-bb15-3e14a57cbdb6 (Proper Eclipse) · https://make.fun/s/01a24779-eff7-7438-a4f5-bff94a88d791 (Meridian v6.3) · https://make.fun/s/01a245d8-6f8c-71d7-9a5c-ee2e1f409471 (Pre-token radar v3b)
- Repos: https://github.com/Abdududu/token-radar-01-v2 · https://github.com/avenbreaks/token-radar-01-makefun · https://github.com/dollars-web3/token-radar (via aidev-index) · https://github.com/kheersagarpatel/token-radar-01 (via aidev-index) · https://github.com/kepalababi/token-radar-01 (via aidev-index)
- Second opinions (direct CoArena helper, free models only; no credentials, wallets or private prompts sent): gpt-6-luna on the ridge value model; gemini-3-8-flash on category-shrunk odds. First attempts (gpt-6-luna hit token cap mid-answer; deepseek-v4-1-flash-1017 returned null content) were retried once each with shorter prompts; the retries are quoted in §2e/§3d.
- Prior brief: ~/workspace/airdrop/makefun/token-radar-01-entry-v2/research.md (5 Dec 2026) and ../token-radar-01-entry-v2/NOTES.md.

*Method note: this brief describes what the top entries claim and how their taglines read, in my own words, with published numbers quoted verbatim and labelled with sources. Anything marked INFERRED is my reading of a tagline, not a fact from a dashboard or repo. No source code was copied into it.*
