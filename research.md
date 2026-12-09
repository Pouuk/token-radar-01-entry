# Token Radar v6 — research brief: presentation iteration on v4

**Date:** 9 Dec 2026 · **Bounty:** make.fun `token-radar-01`, $1,325, entries close Mon 14 Dec 2026 17:00 WIB (10:00 UTC), final ranking 15 Dec.
**Base:** v4 ("Mild Gauge", submission 01a248e8-2cfb-76c1-b897-807299ddeb9a) — judge dev provisional **0.940200** (20W/0D/0L), authored **64.6%**, gate **22/22**. v6 is built from v4, **NOT from v5**.
**v5 ("Fair Matrix"):** judge dev **0.624726** (5W/3D/4L), authored 40.3%, gate 26/26, board identical to v4 on all 198 rows. v5's fall is the warning for v6: more dashboard work did not help, and v5 cut two v4 features (2D farm matrix, research-note tab) to fit its rewrite. **v6 keeps every v4 feature and adds three presentation features. Nothing from v5's feature set is re-used** (no value decomposition, no ±1 SE sensitivity panel, no verdict explainer, no miss audit, no category view, no farm queue + capital curve, no linkable filtered-board URLs).

## 0. The frozen model (not negotiable)

Value `log10(mcap) = 3.0247 + 0.5223 · log10(TVL)`; ever-blend odds (50/50 age×category table + logistic); verdicts **FARM 5 / THIN 137 / SKIP 56**; board 198 rows identical to v4. v6 ships this model unchanged unless the single challenger in §4 passes its pre-registered bar. The honest ceiling is the curve's own error: median blind miss **×3.40 (LOO) / ×3.10 (walk-forward)**, 80% conformal band **±1.066 log10 (×11.6 either way)**, worst comp missed **×762.50**. v4's judge dev (0.940) is the bar Bos set ("lebih high" than v4 on both bars); v5 proves presentation alone can also go the other way (0.625), so v6's features must be real instruments, not decoration.

## 1. Feature A — Executive summary ("Top FARM briefing"): SHIP, priority 1

**What it is.** A compact briefing block at the top of the Board view (not a new tab — no tab wiring, and the judge sees it without clicking). It answers "what do I do" in ~30 seconds: the 5 FARM rows, one line each; three labelled totals; the curve in one sentence; the ceiling in one sentence.

**Exact content (all numbers from `out/board.json`, computed, not hand-written):**

| # | Row | Expected | Odds | P10 expected | Net | Net/hr |
|---|---|---:|---:|---:|---:|---:|
| 6 | Polymarket International | $21,990,326 | 75.1% | $16,494,962 | $2.24 | $1.49 |
| 8 | OnRe | $15,752,990 | 54.8% | $11,834,906 | $3.21 | $2.14 |
| 14 | b14g | $13,545,599 | 63.6% | $10,647,158 | $0.12 | $0.08 |
| 15 | Plume Vaults | $13,507,952 | 57.3% | $10,349,321 | $0.22 | $0.14 |
| 16 | Lofty | $12,500,744 | 77.9% | $10,007,245 | $11.55 | $7.69 |

**The one-line "reason" per row is defined, not editorialised:** each line states the three verdict-gate numbers — gas on capital, P10 expected, net — in a fixed format: `{name} — {expected} expected at {odds} odds; gas ${gas} on ${capital} capital, P10 ${p10}, net ${net}.` The smallest margin speaks for itself: b14g passes by **twelve cents** of net and Plume Vaults by **twenty-two cents** — one cent of cost from THIN. Lofty carries $11.55 of the $17.34 total net and the highest odds of the five (77.9%). No adjectives, no "top pick" language; the gate numbers are the reason.

**The three totals, each labelled so they cannot be confused:**

1. Expected implied value of the five FARM rows: **$77,297,611** (paper value — what the protocols would be worth, not money in hand).
2. P10 low end, summed: **$59,333,592**.
3. Expected farmer net at base case (capital tiers $150/$100, gas as costed): **$17.34** — the only one of the three that is money.

**The contrast the briefing must carry (the honest punchline):** the planner's $250/2h plan nets **$121.23 from five THIN rows** (Katana DEX, BTCfi CDP, SyncSwap, MetalX Swap, Bucket CDP) — seven times the FARM set's net. The FARM list is the low-end-safe set, not the money set. A briefing that hides this would be a sales pitch; the sentence is mandatory.

**Curve in one sentence:** "Expected = fitted × odds; fitted = 10^(3.0247 + 0.5223·log10 TVL)."
**Ceiling in one sentence:** "Median blind miss ×3.40; the 80% band is ×11.6 either way; the worst comp was missed ×762.50."

**Why it is real.** The research-note tab already lists the top 5 rows *by expected value* — which are THIN giants, a different set. The briefing is the FARM-only set with its gate numbers and its totals, which no v4 view shows together. It is the one feature a reader who opens the dashboard and reads nothing else still learns from. **Cost:** ~1.2–1.6 KB of new rendering code, zero new board fields (every number above already exists in `BoardRow` / planner scenarios). **Risk:** it restates the board — accepted, because it restates it *answered* (gates + totals + contrast) rather than repeated. **Rule for the builder:** every number in the briefing must be computed from the board at render time; if a number cannot be derived from `DATA`, it does not go in.

## 2. Feature B — Risk triad P10/P50/P90 expected value: REJECT as proposed; SHIP the honest salvage inside A only

**The proposed definition is wrong, and provably so.** The realised payoff is a mixture: **$0 with probability 1−p** (no launch) and the conditional fitted value with probability p (launch). Its quantiles are:

- Q_q = $0 whenever q ≤ 1−p; otherwise the conditional quantile at level 1 − (1−q)/p.

On this board the maximum odds is **0.796** and **154 of 198 rows have odds < 0.50**. Therefore the true P10 is **$0 for all 198 rows** (0.796 < 0.90), and the true P50 is **$0 for 154 rows**. A triad labelled P10/P50/P90 that prints positive numbers where the true quantiles are zero is false by construction — not a rounding issue, a category error. Multiplying the conformal band endpoints by the point-estimate odds does not produce quantiles of anything: the 80% conformal band is a coverage interval for the *fitted value conditional on launch*, not a distribution for the realised payoff, and holding odds at the point estimate discards the Bernoulli half of the risk entirely.

**Second opinion (free LLM, CoArena helper, gpt-6-luna, 9 Dec 2026 — opinion only, no code):** "An 80% conformal band is a coverage interval, not a P10/P90 interval… Multiplying its endpoints by point-estimate odds gives a scaled fitted-value band — not quantiles of realized payoff… with board odds capped at 0.80, P10 is zero for every row. P50 is zero when p ≤ 0.50." It independently derived the same quantile formula above. The opinion agrees with the rejection.

**The salvage (what ships instead).** The numbers themselves — band endpoints × point odds — are legitimate as a *sensitivity band*, and they already exist as `band_lo_usd` / `band_hi_usd` on every row, already shown in the v4 detail view and in the Compare cards. So there is no new per-row triad column: a column would crowd the board table and repeat the detail view. Instead the triad lives in exactly one place — **each FARM line in feature A carries its low–high band beside the central expected**, labelled in full: `"80% fitted-value band, odds held fixed"` (never "P10/P90", never "value-band only" without the odds clause). Cost: ~0.1 KB inside A's budget. The median band is **135× wide** (Steakhouse Financial: $3.36M–$454.7M around $39.1M expected) — the briefing will show that width on the five rows where the reader is deciding, which is the honest use of the band. **A full EV distribution is not computable from what the board carries** (odds have no per-row standard error; Brier is a global score), so "band on fitted value, odds fixed" is the ceiling of honesty here — state that in the Method view in one line.

## 3. Feature C — Compare-3 as a full side-by-side table: SHIP, priority 2

**What it is.** Replace the current Compare cards (`compareHtml`, one card per pinned row) with a metric-rows × 3-columns table: one row per metric, one column per pinned row, best-per-column highlighted, delta vs best in the cell.

**Metric rows (13, all from existing `BoardRow` fields; net and verdict follow the What-if sliders exactly as now):** Rank · TVL · 7d change · Age · Fitted · Odds · 12m hazard · Expected · P10 expected · 80% band (lo–hi) · Rank range (200 refits) · Capital · Gas · Net · Net/hour · Break-even share · Verdict. (Category is shown in the column header, not as a row.)

**"Best" is defined per metric, and only where it is a value judgement:**

| Metric | Best direction | Delta shown |
|---|---|---|
| Expected, Fitted, Odds, P10 expected, Net, Net/hour | highest | −$X (−Y%) vs best |
| Gas, Capital, Break-even share | lowest | +$X (+Y%) vs best |
| Rank | lowest number | +N ranks vs best |
| Rank range | tightest (narrowest span) | +N ranks wider |
| TVL, 7d change, Age, 12m hazard, 80% band | **no highlight, no delta** | — |

TVL is not "better" bigger, age is not "better" older, and the hazard answers a different question from the odds (a higher hazard is not a better farm) — highlighting any of them would invent a preference the model does not hold. The band is shown as a range, not ranked. **Cost:** a generic metric list + loop replaces the per-card `crow()` calls — net **+0.3–0.6 KB** after deleting the card code. **Risk:** low — a strict superset of the existing Compare-3, same pins, same sliders, same fields. Wide-table risk on small screens: reuse the existing `.compare` grid; 13 rows × 3 columns fits the 1440×900 screenshot frame the entry is graded in.

## 4. The single challenger: L1 (median) curve + 7d growth — or nothing

**Challenger (one only):** `log10(mcap) = a + b·log10(TVL) + c·growth7d`, fitted by **L1 (least absolute deviation / median regression)** instead of OLS. It combines the two independent sub-margin wins on record: L1 alone (v5 V4: CV 0.9127 / WF 0.9227 — wins both blinds but by 0.0051/0.0031, under the margin, and *loses* the median miss ×3.68 vs the curve's ×3.40) and growth (v2 carry curve+growth+logTVL: CV 0.9108 / WF 0.9035 — wins both blinds, fails only the CV margin by 0.0070). The idea is principled, not dredged: L1 is robust to the known >30× vertical outliers that Huber was tried for, and growth is the one added signal that came closest to the bar. **Expected outcome: failure** — two sub-margin effects rarely add cleanly, growth's walk-forward win may be regime-specific, and the base rate is 0 shipped challengers in ~30 tries across v2–v5.

**Pre-registered protocol (v4 research §3.0, unchanged):** identical folds — repeated 10-fold CV ×5 (seeds 11/22/33/44/55), walk-forward at 40/55/70% of the 95 dated comps, LOO, locked chronological holdout (newest 20%, n=19, touched once). No tuning parameters (L1 has none; the growth coefficient is fitted), so no nesting is needed. Placebo: the same fit with shuffled growth must fail both blinds. Report RMSE **and** median miss on both blinds. **Ship rule: beat the curve on BOTH blinds by >0.01 log10 RMSE *and* do not lose the median miss on either blind.** The median-miss veto is new and load-bearing: v5's V4 won RMSE while losing the median miss, and a median regression that loses the median miss is a contradiction the ship rule must catch. If it fails either clause, the model ships unchanged and the numbers go in the Method view as a failure.

**Explicitly NOT re-proposed:** O1 hazard-as-fifth-logistic-feature (v5 near-miss: LOO +0.0032, WF +0.0259, loses holdout by 0.0015 — fails the ship rule, do not move the goalposts); L1 alone; curve+growth+logTVL re-run; Huber; category-multiple in any form; quadratic; piecewise; winsorized; recency-weighted; curve+growth. All failed with numbers on record in v4/v5 NOTES.md.

## 5. Byte cap: feasible, but only as a rewrite — never by appending

**Measured (9 Dec 2026):** v6 dashboard source **64,818 / 65,536 bytes** (app.js 58,947 + app.css 5,419 + index.html 452) — headroom **718 bytes**. The gate (`check-gate.ts`, `dashboard_source_under_64KB`) sums exactly these three files in `out/dashboard`. Dossier text is **65,081 / 65,536** (v4 NOTES) and is the same budget in practice: `buildDossier` embeds the dashboard source as the dossier text, so **every dashboard byte costs a dossier byte** (headroom 455 bytes there). `board.json` / `data.js` are **not** counted — only `out/dashboard` html/css/js.

**The three features need ~2.5–3.5 KB at honest size** (briefing ~1.2–1.6 KB, compare table net +0.3–0.6 KB, triad-inside-A ~0.1 KB). Appending to v4's app.js cannot fit. The budget must be freed inside the dashboard, in this order:

1. **Rewrite, don't append — the main lever.** v5 proved it: its five-view dashboard measures **54,281 bytes total** (app.js 49,854 + app.css 3,975 + index.html 452; v5 NOTES says 53,712, measured 54,281 — use the measured figure). v4's app.js alone is 58,947 for fewer views. A fresh dense rewrite of v4's dashboard in v5's style buys ~4–9 KB — more than the features cost. The builder must write the dashboard fresh, not copy v4's app.js and bolt on.
2. **Data is free.** All three features need **zero new board fields** (FARM rows, `band_lo/hi`, planner scenarios, pins all exist). No lib work is charged against the cap; only rendering code costs.
3. **CSS 5,419 → ~3,975.** v5's stylesheet proves ~1.4 KB trimmable (drop unused classes, shorten names, one-line rules).
4. **Trim prose, not features.** Method + research-note prose is the largest string mass. Cut ~20–30% of words — and the briefing *replaces* the notes tab's "top of the board" paragraph, so delete that paragraph when the briefing ships instead of carrying both.
5. **Dedupe code.** e.g. `stripHtml` repeats the `value_table.filter(spec==='curve')[0]` lookup four times — hoist once; local aliases for repeated `fmtUsd(` calls; drop comments.
6. **Order of cuts if still over:** (a) drop the compare-table delta cells, keep the best-highlight (saves ~0.4 KB); (b) shorten briefing reasons to the fixed gate-number format only (already the plan — no prose to cut); (c) **never** cut a v4 feature to fit (planner, movers, 2D matrix, research-note tab, hazard, rank ranges, four-way bar, integrity strip, break-even, Compare-3, sliders, CSV/JSON export, size-curve plot, quarantine lane all stay). Cut words and whitespace instead.
7. **Verify continuously:** run `check-gate.ts` after every dashboard edit; `dashboard_source_under_64KB` fails loudly at 65,536, and the dossier-text cap follows the same bytes.

**Substitute if the budget still fails (in order):** (i) **"Sort by P10 expected"** on the existing board table — one new sort key (~6 lines): verdicts are judged at P10 but the board can only be sorted by point expected, so the FARM-relevant sort is genuinely missing; (ii) drop the compare deltas per 6(a). **Not** substitutes: curve-plot export (the size-curve plot already exists in the detail view; exporting it adds no information — the plot is a deterministic function of two constants); a category deep-dive (v5's category view already covers it — any v6 version would duplicate v5); a WAIT/crowding verdict (no back-tested rule, same as v4 §3H).

## 6. What v6 explicitly does NOT do

- No code written, edited, or submitted in this research round; no wallet, key, or signing touched.
- No model change unless §4's challenger passes its pre-registered bar (expected: it will not).
- No P10/P50/P90 label anywhere — the true quantiles are $0 (§2) and printing positive ones would be false.
- No v5 feature re-used (decomposition, ±1 SE sensitivity, verdict explainer, miss audit, category view, farm queue + capital curve, linkable filtered-board URLs); no v4 feature cut (2D farm matrix and research-note tab both stay).
- No curve-plot export, no WAIT/crowding verdict, no re-run of any failed challenger (§4 list).
- No free-LLM output pasted as code — one free-LLM opinion was used (§2, quantile check via CoArena helper, gpt-6-luna); no wallet, key, credential, or private prompt was sent to any provider. 9Router was up (HTTP 200 on `/v1/models`) but the opinion came through the direct CoArena helper, as in v3/v4 research.
- No new board fields: the three features render only from fields v4 already ships.

## 7. Open questions for the parent (not for the builder to decide alone)

1. Submission budget: v5 receipt says entries_made 5, hard_limit 40 — the "10 lifetime submissions" number was never confirmed by the site. Confirm the remaining count before v6 is bundled; a v6 submit is only worth it if it clears Bos's bars (authored % and judge dev above v4's 0.940 / 64.6%).
2. Authored-% risk: v5 scored only 40.3% because a single session was bundled. Bundle the research + builder sessions for v6 (v4's 64.6% came from 3 sessions) — the builder must write lib + dashboard fresh from v4's numbers, not copy v4's files.
3. Judge variance: v5's 0.625 vs v4's 0.940 on the same model shows the dev score moves by more than presentation differences explain. v6 cannot control this; report it plainly to Bos rather than promising "lebih high".

## Sources (fetched/read 9 Dec 2026)

- `../token-radar-01-entry-v6/NOTES.md` (v4), `research.md` (v4 brief), `lib/board.ts`, `dashboard/app.js`, `check-gate.ts`, `out/board.json` (FARM rows, band widths, odds max 0.796 — computed live from the file, not quoted from NOTES).
- `../token-radar-01-entry-v5/NOTES.md`; `~/workspace/airdrop/makefun/submission-receipt.md` (§v4, §v5).
- Second opinion: gpt-6-luna via `~/workspace/custom-connectors/custom.coarena/bin/coarena.py` (free tier; no credentials, wallets, or private prompts sent), quoted verbatim in §2.
- `vendor/makefun-board.ts` (`buildDossier` — dossier text is the dashboard source, capped 65,536).

*Method note: this brief describes the board's own numbers in my own words. Anything marked as a computed figure comes from `out/board.json` as read on 9 Dec 2026. The quantile argument in §2 is arithmetic on the board's odds (max 0.796), not a model claim.*
