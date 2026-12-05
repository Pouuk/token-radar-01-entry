# Token Radar v2 — research brief: what the top 10 actually do

**Date:** 5 Dec 2026 · **Bounty:** make.fun `token-radar-01`, $1,325, deadline Mon 14 Dec 2026 17:00 WIB, final ranking 15 Dec.
**Our v1 ("Fluent Obelisk"):** ~#6637 and falling. Board 227 protocols; fitted value model (log10 mcap from TVL + 7d growth + age + liquid-staking dummy; CV RMSE 0.8995 vs house 0.9958); dashboard with board / live tokens / model & method.

## Summary — the three things the top 10 all have that we lack

1. **Costed farm plans with a verdict per row.** Not just steps: every row carries a dollar cost (capital + gas over the hold), a time budget, a net after costs (and, in the best entries, after a 4% T-bill opportunity cost), a net-per-hour, a break-even airdrop share, and a verdict — **FARM / THIN / SKIP** (or WORTH IT / MARGINAL / SKIP, plus WAIT in one entry). The verdict is computed at the **P10 (low end) of the value range**, not the point estimate. Crucially, most rows are SKIP: one top entry has only 12 of 198 rows clearing costs. The judge visibly rewards entries that say "don't farm this" most of the time.
2. **A token-odds model that steps the value down.** `expected value = implied value × launch odds`. Odds are a **cohort rate** — the share of protocols like this one that already have a token — fitted as a blend of an empirical age×category table and a logistic regression (features: log TVL, log age, 7d growth, log chain count), validated out-of-sample by **Brier score** (shipped blends score ~0.21 vs 0.25 base rate). Age and growth enter the model **through the odds, not through the value curve** — because both fail the two-blind test as value terms (see below).
3. **A 758-protocol ledger.** The board ranks only 193–289 rows, but the dashboard accounts for **all 758** protocols in the snapshot in named lanes, with counts (and TVL sums) per lane, plus a dedicated audit / "set aside" view that lists **every** excluded protocol with the rule that excluded it. The best entries put the ledger on the cover.

Two meta-patterns cut across all three: **everything is tested blind twice** (leave-one-out AND walk-forward; a term is kept only if it wins both, with a noise margin, and a placebo/noise control that must fail), and **the dashboard proves itself** (an integrity strip / self-check that recomputes numbers in the browser, one model file run by both `main.ts` and the page, byte-identical deterministic output).

## How this brief was researched — read first

**What I could NOT access:** no top-10 dashboard could be opened live. The entries' repos are private on make.fun (the entry pages show only the tagline and the dev score), the entrants' public GitHub accounts either have no token-radar repo (kiencx, suroso-69/f00m) or none linked, and the hosted `makefun.gg` dashboard URLs are not discoverable via search — no exact dashboard URL for any top-10 entry surfaced. **So nothing below is copied from a top-10 dashboard's code or pixels.**

**What the brief IS built on (all public, all verified 5 Dec 2026):**
- The full leaderboard taglines for ranks 1–50 (each tagline is the entrant's own summary of what the entry does — dense, and consistent across independent entries).
- Entry pages on make.fun with dev scores / judge win rates (kiencx 96.6767% dev expected score, 20 wins / 0 losses; beni-1997 96.7%; suroso-69 96.4%; brisk-kestrel-93 96.4%).
- Public GitHub repos of **sibling entries from the same design lineage** (same kit, same snapshot, same conventions — several of these entrants iterated through v1–v11 and their READMEs document the exact formulas, numbers and display patterns the taglines only hint at): `fynix39/token-radar` (radar-9, 289 rows), `razzaaq07/token-radar` (radar-3, 198 rows), `Billsmokes/Token-radar` (radar-2, 213 rows), `bayuanwar8/token-radar` (radar-4, 226 rows), `kacky000/launch-radar` ("Fathom", 193 rows), `4no33/token-radar` (radar-2, 198 rows), `veldopratama7-sudo/token-radar-20261127` ("Token Horizon", 197 rows), `JasonShenn/token-launch-radar`.
- The dev.to build log "Patient Index" (198 rows, radar-2) and the agensi.io skill pages for the radar-2 lineage.
- The bounty brief itself: board.json ≥100 rows, whole watchlist covered, each row with implied value AND a farm plan; dashboard with board, detail view per protocol, filter; 3 screenshots; judge compares dashboards pairwise, ranking by win rate.

**Confidence rule used throughout:** numbers/formulas quoted with a source repo name are verbatim from that repo's README. Claims attributed to a named top-10 entry (kiencx, beni-1997, suroso-69, tzuhao-hung, brisk-kestrel-93, etc.) come from its leaderboard tagline or entry page only, and are labelled as such. Where a top-10 tagline is truncated or ambiguous, I say so rather than filling it in.

---

## (a) Costed farm plans / farm verdicts

### The canonical plan shape (shared by nearly every entry)

Step counts vary by entry — 6 steps (fynix39 radar-9), 7 steps (razzaaq07, Billsmokes, 4no33, kacky000 Fathom), 8 steps (bayuanwar8 radar-4), 10 steps (suroso-69 Fieldglass v11; also budhiapr #40 "net-of-T-bill 10-step plans"), 11 steps (your-majesty #15), 3–12 steps (Patient Index) — but the **7-step template below is the common ancestor** (razzaaq07 / Billsmokes READMEs, quoted in substance):

1. **Fresh wallet, seed phrase offline** — under $3 gas, 5 minutes.
2. **The category's main action** — supply, provide liquidity, bridge, stake, deposit margin, mint, buy cover (verb depends on the protocol's category) — with **capital by TVL tier: $50 / $100 / $150 / $250** and **gas priced by the main chain: Ethereum ~$12, Solana ~$0.05, major L2s ~$1, others ~$0.50**.
3. **A second, different qualifying action** for the same protocol (borrow against the supply, swap in the pool, claim and restake rewards, close and reopen the hedge…), so the wallet shows more than a single deposit. (In some lineages this is a smaller position on the protocol's second chain, or its free points/quests tasks.)
4. **One qualifying action each week** — about $2 gas, 10 minutes a week.
5. **Hold for 30–60 days by age**, so the activity spans more than one snapshot.
6. **Check the protocol's own points page; claim only from the link it publishes, never pay to claim.**
7. **Keep a farm log** of the wallet, dates and transactions.

Variations that the top entries add on top of this template:
- **fynix39 radar-9 (6 steps):** steps are derived from each protocol's own record (category, chains, TVL, age); **gas figures are fitted to the chain**; cost is **netted to the dollar = capital + every transaction's gas over the hold (2 to set up, 1 a week, 1 to exit)**.
- **bayuanwar8 radar-4 (8 steps):** steps are **mechanism-aware** — the weekly action, the hold reason and the risk are written **per category** (curator, RWA, basis, restaking, lending, DEX, yield, bridge, staking, perps, prediction, stable, insurance, chain, payment), not one boilerplate for all rows.
- **brisk-kestrel-93 lineage ("Undercurrent"):** "11 costed category playbooks" and "deposit-sized farm plans" — one playbook per category, sized by deposit tier.
- **kacky000 Fathom:** `farmOf()` writes seven steps, each with a dollar cost and a time, and **picks the cheapest of the protocol's main chains** for gas.
- **tzuhao-hung #6:** "net waterfall per plan" — the plan's detail view shows the value cascading down step by step (implied → expected → after fees → net). Exact waterfall line items not visible from the tagline (see open questions).

### What a costed row displays (fields to implement)

From fynix39 radar-9 + razzaaq07 radar-3 + bayuanwar8 radar-4, a costed row carries all of:

| Field | Definition (as the top entries define it) |
|---|---|
| `capital` | Deposit tier from TVL: $50 / $100 / $150 / $250 (per-row; larger TVL → larger tier) |
| `gas_total` | Sum of gas over the whole hold: 2 setup tx + 1/week + 1 exit tx, each priced by the protocol's main chain |
| `time_hours` | Explicit time budget in hours (setup + weekly actions + exit; razzaaq07 scenario uses **2 hours at $10/hour** as the time cost) |
| `gas_share` | Gas as a share of the capital |
| `min_capital` | **Minimum viable capital** — the smallest deposit at which gas is at most half the capital (fynix39) |
| `implied / expected / P10 per $1 of farm cost` | The row's implied value, odds-weighted expected value, and P10 value, each divided by total farm cost — screening ratios, explicitly "never promised returns: no airdrop yield is invented anywhere" (fynix39) |
| `value per hour` | Expected value per hour of farm time (fynix39); razzaaq07 reports net $/hour, e.g. best farm metalx-swap **+$24.19 net, $12.09/hour** |
| `break_even_share` | **The fraction of the launch a farmer would need to capture to cover the farm's net cost** (fynix39); brisk-kestrel lineage calls this "break-even per protocol" |
| `net` | Expected drop value minus fees (and, where applied, minus T-bill — see below) |
| `verdict` | FARM / THIN / SKIP (see rules below) |

### The cost scenario — stated, not hidden

The entries state one scenario up front and note that **the verdict changes if the scenario changes** (razzaaq07). The most fully specified one (razzaaq07 radar-3):

- **Airdrop pool = 10% of the implied value.**
- **An active farmer's points are worth 25× a passive deposit of the same size.**
- **Cost = 8 transactions at the main chain's gas + 2 hours at $10/hour.**

bayuanwar8 radar-4 instead nets at **$1,000 capital and a 10% airdrop share**, and the dashboard **recomputes verdicts live at other capitals ($1K / $10K / $100K) and airdrop shares (5% / 10% / 20%)**, with a **sensitivity table of the net at every size and share** in the detail view. (grid-pulse #7 goes further: "sliders re-run every verdict".)

**T-bill comparison (the opportunity-cost line):** several top entries net the farm against a risk-free alternative — bayuanwar8: "slice minus fees **minus the 4% T-bill**"; sunny-fox #28: "plans sized per protocol, **net after costs and T-bills**"; budhiapr #40: "net-of-T-bill 10-step plans"; canyong #30: "unified T-bill net". Implementation: subtract ~4% annualised T-bill return on the deployed capital over the hold period from the expected net before taking the verdict. This is the single most repeated "extra" cost term beyond gas.

### How the verdict is computed

**fynix39 radar-9 rule (netted at the P10 of the row's value range — the low end of the band, not the point estimate):**
- **SKIP** if gas alone exceeds the capital, OR the P10 launch is under **$1M implied**.
- **THIN** if gas is over half the capital, OR the P10 launch is under **$10M implied**.
- Otherwise **FARM**.
- Result on the snapshot: **farm 61 / thin 166 / skip 62** (of 289 rows).

**razzaaq07 radar-3 rule (scenario above):** verdicts **WORTH IT / MARGINAL / SKIP**; only **12 of 198 rows clear their costs (2 WORTH IT, 10 MARGINAL, 186 SKIP)**. The board's top is not the best farm: **Steakhouse Financial nets −$20.49** (its $2.75B TVL means a $150 position is a rounding error of its implied value), while the best farm by net is **metalx-swap (+$24.19, $12.09/hour)**.

**bayuanwar8 radar-4 rule:** FARM / THIN / SKIP at $1,000 capital, 10% share: **188 farm / 26 thin / 5 skip** (of 219 rows at that capital — note how verdict mix depends on the capital tier chosen; at small capital most rows fail, at $1,000 most pass).

**beni-1997 #2 (from tagline):** "net-per-hour farm verdicts on 198 rows" — the verdict is expressed as net $/hour, i.e. the ranking metric for farming is value per hour, not value per dollar.

**icantcodefyi #10 (from tagline):** adds a fourth verdict, **WAIT — "when last week broke the exit rule"**: if the protocol's 7-day TVL change breaks a stated exit rule (last week negative / momentum broken), the verdict is WAIT rather than FARM, even if the economics clear. This is the only top-10 entry whose verdict has a time/momentum gate; the exact exit-rule threshold is not visible from the tagline.

**brisk-marten-17 #19 (from tagline):** "costed plans netted of expected loss" — the net subtracts an expected-loss term (probability-weighted downside), not just fees.

**northpier-research #24 (from tagline):** "deposit-tier farm plans" + "2D farm matrix" — plans are presented per deposit tier, and a two-dimensional matrix (presumably capital tier × airdrop share, or capital × horizon) shows the verdict across the grid.

### Board vs detail view

- **Board:** verdict badge per row (FARM/THIN/SKIP), plus net and/or net-per-hour as sortable columns. bayuanwar8's board shows "an implied-value band on every row and farm verdicts that recompute live at other capitals/shares".
- **Detail view:** the full plan (all steps with per-step cost and time), the waterfall/net breakdown, the sensitivity table (net at every capital × share), the break-even share, min viable capital, and the per-$1 / per-hour ratios. fynix39: detail view also shows the row's implied, expected and P10 values per $1 of farm cost and per hour.
- **Portfolio planner / farm book (a separate view, not per-row):** fynix39's planner takes a **capital budget + hours/week available** and picks the set of farms that **maximises expected value per dollar of farm cost**, skipping rows the P10 verdict marks SKIP, showing total capital, total weekly time, total expected value and P10 economics; the choice is deterministic (same budget → same plan). brisk-marten-17 #19 calls the same thing "a farm book that places your budget"; brisk-kestrel's Undercurrent lineage has a "budget-and-hours plan" plus a "crowding flag" (a flag for farms too many others are likely crowding into).
- **Dashboard rule (razzaaq07):** "The dashboard shows the plan exactly as `board.json` states it, never regenerated, so the page and the board cannot disagree." (kacky000 Fathom does the opposite by design — one shared model file, see §4 — but the point is the same: page and board must provably agree.)

### Worked example rows (real numbers from the public repos)

1. **metalx-swap (razzaaq07 radar-3):** best farm by net — **+$24.19 net, $12.09/hour** under the 10%-pool / 25×-points / 8-tx + 2h-@$10 scenario. Verdict WORTH IT.
2. **Steakhouse Financial (razzaaq07 radar-3):** board #1 by implied value ($14.1M in that model's scaling) but **nets −$20.49** — verdict SKIP-equivalent, because $150 of capital against $2.75B TVL captures a negligible share.
3. **Steakhouse Financial (bayuanwar8 radar-4):** board #1 at **$104.2M implied** (different model scaling — see §b on why implied values differ across entries); at $1,000 capital / 10% share it is one of the 188 FARM rows. Same protocol, opposite farm verdict at a different capital tier — which is exactly why the capital-tier sensitivity table exists.

---

## (b) Token-odds model

### What is modelled

The modelled quantity is a **cohort rate, not a launch date**: the share of protocols *like this one* that already have a token. fynix39 states it explicitly: "The odds are a cohort rate — the share of protocols like this one that already have a token — **never a launch date: the snapshot has no launch dates, so no launch clock is built and none is claimed.**"

Framings used across entries (all consistent with a cohort rate, differing only in words):
- **"Odds a token ever lists"** — europa-nova #31: `launch value × odds a token ever lists × own-token share` (the third factor, own-token share, adjusts for the protocol's own token vs wrapped/staked forms).
- **"2-year odds"** — jagdish #41: "Brier-tested 2-year odds" (probability of a token within 2 years, scored by Brier).
- **"Launch odds given no token so far"** — your-majesty #15.
- **"Launch odds that fall with age"** — behzad-khanlar #16 (note: this contradicts the fitted age gradient in fynix39/razzaaq07, where the token rate *rises* with age — see the age table below; the "falls with age" framing is that entry's own claim, likely modelling hazard of *ever* launching conditional on not having launched yet, i.e. survival-style odds. Treat as an open modelling choice, not settled fact.)
- **"Token odds from the peers' record"** — kiencx #1's tagline; canyong #30: "peer-record odds".

### Features that enter the odds

Two designs dominate, both fitted on the **532 dated protocols** in the snapshot (those with a listing date, excluding exchanges and versioned pools; **262 already have a token, global rate 49%** — fynix39):

**Design 1 — empirical table, age-matched (razzaaq07 radar-3, shipped):**
`odds = mean(age-bucket token rate, category token rate read among protocols of the same age band)`, shrunk toward the band's own rate when the cell is small, clamped to **5%…95%**.
- Why age-matched: "A young category must not drag an old protocol down — Risk Curators launch only 13% of the time overall, but among 1–2-year-old Risk Curators the rate is 21%, and the age band itself is 36%, so **Steakhouse Financial (543 days, Risk Curators) carries 29% odds**, not 13% and not 85%."
- Key empirical fact the table encodes: **TVL looks predictive alone (the biggest protocols launch most often) but adds nothing once age is known — the size gradient is the age gradient.**

**Design 2 — 50/50 blend of table + logistic regression (fynix39 radar-9, shipped):**
- Half 1: the protocol's **category-and-age cell rate, shrunk toward its age bucket's rate (five protocols' worth)** so a thin cell cannot swing the board on one protocol.
- Half 2: a **logistic regression on four standardised features — log TVL, log age in days, 7-day growth, log chain count — L2 λ=1, fitted by Newton-Raphson**. Published coefficients: **intercept −0.07; weights +0.20 log TVL, +0.63 log age, −0.28 growth, +0.07 log chains.**
- The blend was adopted because it beats the table on three out-of-sample splits on both metrics; the logistic alone loses leave-one-out to the table and is overconfident on newer protocols.
- **kacky000 Fathom** uses the logistic alone: features **TVL, years on record with no token, 7-day TVL growth**, scored by five-fold Brier.

**Age gradient (fynix39, empirical table):** token rate rises with age — **0–180 days 26%, 180–365 days 37%, 365–730 days 36%, 730–1100 days 56%, over 1100 days 81%**. Within a bucket it varies by category: **young Risk Curators launch at 14%, old Lending protocols at 88%.**

### Fitting / validation the top entries show

- **Brier score is the headline odds metric everywhere.** Base rate Brier is **0.250** (leave-one-out) / 0.326 (walk-forward) in razzaaq07's scoring.
  - razzaaq07 age-matched table: **LOO Brier 0.211, walk-forward 0.286** (vs base 0.250 / 0.326). Full signal table (LOO / walk-forward): age bucket 0.213/0.287 kept (strongest single signal); category rate 0.245/0.345 not kept; age-matched category **0.211/0.286 kept**; chain count 0.255/0.316 rejected; TVL band 0.251/0.329 rejected.
  - fynix39 blend: **LOO Brier 0.2124 / log loss 0.6154; time-split Brier 0.2203 / log loss 0.6320; 5-fold CV Brier 0.2127 / log loss 0.6175** — beats the empirical table (0.2163/0.2850/0.2180) and the logistic alone (0.2229/0.2686/0.2221) on all three splits. LOO refits both components per fold (532 folds); the time split fits on the older half by listing date and tests the newer half; 5-fold CV uses seed 20261126.
  - Other published Brier numbers: **TokenScope V6.4 (budhiapr #40): 0.184/0.192** ("double-gate comps & category-shrunk odds"); **jonikemod: 0.203 vs 0.250 base** ("odds cross-fitted, Brier 0.203 vs 0.250 base").
  - **AUC** is quoted instead by two entries: yesterdaygo "token odds CV **AUC 0.727**"; hazel-orca-41 Meridian "launch odds (**AUC 0.757**)".
- **Held-out tests are always twofold, and terms must pass both:** leave-one-out over all comps AND a chronological walk-forward (fit on older half by listing date, test newer half; fynix39 runs five cutoffs at 30/40/50/60/70% of dated comps and takes the median of the five folds' medians). fynix39's two-blind term test adds a **0.01 noise margin** and tests each term in **both framings** (removing it from the full model, and adding it alone to the curve-only model) — a term is kept only when **all four deltas clear the margin**.
- **Placebo / noise control must FAIL:** razzaaq07's control is "growth of another protocol" — it *improves* leave-one-out (1.137 vs 1.202 baseline) but fails walk-forward (1.210) and is rejected, with the explanation that every protocol's week moves with the market. canyong #30: "**2/2 placebos rejected**". your-majesty #15: "every term (and a noise control) tested blind twice". haru-selemon #18 / tuannhm04 #23: "every term and a placebo tested held-out".
- **Calibration display:** fynix39 shows the blend table (above) and the age-bucket rates; razzaaq07 prints the P25–P75 range honesty check (51% of real market caps fall inside it leave-one-out, 52% walk-forward — "honest is about one half").

### How odds change the displayed value

- **Ranking is by odds-weighted (expected) value, not raw implied value.** Formulas as published:
  - fynix39: `expected = implied × launch_odds` (and the board is ordered by expected value).
  - kacky000 Fathom: `implied value = launch value × launch odds`.
  - razzaaq07: `implied = fitted × growth × maturity × odds` (odds multiplied in directly).
  - grid-pulse #7: "value stepped down by its odds".
  - griffin #37: "launch price × fitted token odds".
  - europa-nova #31: `launch value × odds a token ever lists × own-token share`.
- The detail view shows the **decomposition**: implied value, odds, and expected value as separate numbers, so a reader can see how much of a row's rank comes from size vs likelihood. (razzaaq07's board top: Polymarket International $17.6M implied, $320M TVL, **78% launch odds** — the odds are printed on the row.)
- **Value-model terms that FAILED and were dropped — this is the most important finding for our v1:** in both fynix39 and razzaaq07, **7-day growth, age/maturity, chain count and the category effect all fail the two-blind test as value terms and are removed from the value model**. fynix39: "maturity helps leave-one-out by 0.070 when removed from the full model but hurts walk-forward by 0.018, the effect hurts both tests outright, growth clears neither test by more than the margin, and the chain term changes nothing — so the board prices on the fitted curve alone." razzaaq07's term table (median absolute log error, LOO / walk-forward): size curve **1.202 / 1.024 kept**; +growth 1.208/1.171 not kept (hurts both); +age 1.215/1.006 not kept (helps walk-forward, hurts LOO); +chain count 1.247/1.026 not kept; +category ridge-16 1.226/0.942 not kept; +category ridge-64 1.168/1.020 not kept (walk-forward gain within noise). **Age and growth enter the model through the odds, not through a multiplier the blind test rejected** (fynix39). Our v1's value model (log10 mcap from TVL + 7d growth + age + liquid-staking dummy) is exactly the construction the top entries tested and rejected — we need to run the same two-blind test on our terms and be prepared to drop growth/age/dummy from value and move them into odds.
- **For reference, the surviving value curves** (all log-log OLS fitted on the snapshot's own traded comps, on every run — never hardcoded):
  - fynix39 radar-9: `log(mcap) = 6.96 + 0.52 × log(TVL)`, R² 0.19, n=128 comps.
  - razzaaq07 radar-3: `fitted = exp(7.9295 + 0.4617 × ln(TVL))`, R² 0.144, n=118.
  - bayuanwar8 radar-4: `log10(mcap) = 7.187 + 0.514 × log10(TVL / $100M)`, n=108 after a robust two-pass trim that sets aside 11 outliers >~30× off the line (Rain, xDAI Stake Bridge, Concentrator, Bitway Earn, Aave V2, Mantle Bridge, Gravity Bridge, Kava Lend, Obol, BiFi, FlokiFi Locker — listed by name in the Research note, not hidden). Plus a per-category family factor (shrunk mean log-residual off the curve, capped 0.5×–2.5×), TVL carried two weeks ahead at its 7-day rate, seasoning 0.70× at launch to 1.15× at 18 months, and a watchlist sibling of a traded token halved.
  - Note the **implied values differ wildly across entries for the same protocol** (Steakhouse Financial: $14.1M razzaaq07, $104.2M bayuanwar8, $313.9M Patient Index radar-2, $520.7M Billsmokes) because some quote implied value *before* odds and some *after*, and because multiples vs fitted curves differ. Our brief should state which one our board ranks by. The judge seems to reward the *validation story* (blind miss numbers) more than any particular level.
- **Blind-miss numbers the top entries print on the cover** (median absolute log error, expressed as a multiple ×):
  - tzuhao-hung #6: **blind miss ×3.37 vs starter ×4.81, walk-forward ×2.92**.
  - fynix39: LOO median |log error| 1.35 (**×3.8**), 33% within 2× — vs flat per-category median 1.63 (×5.1), 20%; random-half split 1.31, 30% within 2×; walk-forward 1.13, 32% within 2×. Curve-form contest: log-log line 2.66 vs quadratic 2.69 vs per-category median 3.34 (sum of the two medians).
  - bayuanwar8: LOO **×3.15 vs ×5.22** flat multiple, 47.1% of real caps within 3× vs 33.6%; time split (fit 36 pre-2024, test 80 newer) ×3.53 vs ×5.24.
  - fikril07 #22: "full price graded **LOO ×2.99 and walk-forward ×4.10**".
  - canyong #30: "**×2.27 walk-forward** value … (200 refits, s.e. …)".
  - fable-5-5 #33: "walk-forward **×2.58**".
  - jagdish #41: "fitted value (**×2.34 held-out vs ×5.00 flat**)".
  - brisk-kestrel Undercurrent lineage: "walk-forward **×2.30 vs ×4.77 flat**".
  - Also quoted: chadmcclure368-max "Ridge-96 … Judge win rate 94.5%"; hazel-orca Meridian v4 "2-test CV on valuation (**LOO 2.96× / WF 2.15×**)".
- **Uncertainty ranges per row:** every row carries a **conformal 80% interval** priced per category from LOO residuals (80th percentile of |log error|, finite-sample corrected; global percentile where a category has <8 comps) — fynix39, blind coverage **82% on 128 held-out comps** vs the 80% target; RWA sharpest (half-width 0.88, 89% coverage), Canonical Bridge weakest (50% on 8 comps, even with the widest half-width). Plus **bootstrap rank/value ranges**: the curve refit **200 times** on bootstrap resamples (seeded, byte-identical); every row carries its **p10–p90 rank range and p10–p90 implied-value range**. razzaaq07 instead prints a P25–P75 range (×0.32 to ×3.82 of the point value).

---

## (c) 758-protocol ledger

### The accounting identity

Snapshot: **758 protocols** (DefiLlama, 2026-11-14). **342 record no token**; of those, the **watchlist is 40** (TVL ≥ $50M, no token). The board ranks only the rankable subset (193–289 rows depending on the entry's exclusion rules). The ledger accounts for the rest. Three published breakdowns:

**fynix39 radar-9 (289 ranked):**
| Lane | Count |
|---|---|
| Ranked | 289 |
| Live-token (already trade) | 416 |
| Excluded — exchanges | 42 |
| Excluded — versioned pools | 11 |
| **Total** | **758** |

"The audit section lists every one of the 53 excluded protocols with its reason, so all 342 pre-token protocols are accounted for."

**razzaaq07 radar-3 (198 ranked):**
| Lane | Count |
|---|---|
| Ranked · watchlist | 40 |
| Ranked · early, below the floor | 158 |
| Pre-token · excluded as wrapped / staked / bridged / CEX | 144 |
| Token trades · priced comp | 118 |
| Token recorded · no usable cap or out | 298 |
| **Total** | **758** |

Excluded pre-token split: CEX 42, wrapped category 86, versioned 11, wrapped word 5. Live-token not in the comps: CEX 14, versioned 67, wrapped category 64, no usable cap 153.

**kacky000 Fathom (193 ranked):** `ledgerOf()` puts each of the 758 in exactly one of **ten groups**: 193 ranked (40 watchlist, 134 below its floor, **19 above it** — i.e. pre-token protocols above the $50M floor that are rankable but not on the house watchlist, a subtlety worth naming), 119 already trade and become comparables, the rest set aside for a stated reason.

**Billsmokes radar-2 (213 ranked):** 758 → 342 no token → 40 watchlist → 213 rows; **37 removed below the floor**: exchanges 15, versioned pools of another protocol 9, products whose own name says they are a wrapped or staked derivative 12, one exchange-branded protocol.

**brisk-kestrel-93 #9 (from tagline):** "758 protocols in **four named lanes, 305 farmable**, everything set aside priced at…" — four named lanes (names not visible from the truncated tagline) and a **305 farmable** count, i.e. that entry's ledger distinguishes a *farmable* lane larger than its ranked board. Its earlier "Undercurrent" lineage says "758/758 filed in lanes, **183 no-launch floor kept apart**" — a lane for protocols kept apart by a no-launch floor (too small / too new to rank). The truncated "everything set aside priced at…" most plausibly means every set-aside protocol is still shown with the value it *would* have (priced at its implied value / at cost / at zero) — **not verified; see open questions.**

**Why the exclusion rule matters (the story every top entry tells):** the first run of the Patient Index ranked **binance-staked-eth #1** — a staked-ETH product whose token already trades in wrapped form. The fix is a product rule applied *before* ranking: no Bridge / Canonical Bridge / Cross Chain Bridge / Liquid Staking / Liquid Restaking / Restaked BTC / CEX category; no versioned pool name; no wrapped / staked / staking word; no exchange-prefixed name. suroso-69 #4's tagline leads with exactly this: "held to the snapshot's 40-protocol watchlist rule, **never ranking bridges or staked forms of traded tokens**". icantcodefyi #10: "**never-ranked giants named**" — the big excluded names are listed by name on the board rather than silently dropped.

### How the ledger is displayed

- **Cover strip (tzuhao-hung #6):** "a cleaner cover with the **758-protocol ledger on it**" — the ledger counts sit on the cover/hero of the dashboard, not buried in a tab.
- **Dedicated audit / "set aside" view:** fynix39's dashboard has "an audit of every protocol the board does not rank"; bayuanwar8 has a "**Set aside tab** that lists every excluded protocol with the rule that excluded it". The set-aside list is per-protocol (name + rule), not just a count.
- **Integrity-strip check:** the strip verifies the coverage totals sum to 758 and that all 40 watchlist protocols are ranked (fynix39).
- **Live-token lane shown at market value:** the already-traded protocols get their own view ("live-token tab at market value" — razzaaq07; "416 live tokens separated" — hazel-orca Meridian v4), so the reader can see the comps the curve was fitted on.
- **Per-lane TVL sums:** the task brief for this research asked for TVL sums per lane; **no public source I found publishes per-lane TVL sums** — counts are universal, TVL sums per lane are not shown in any README I read. (Board totals are published instead, e.g. razzaaq07 "Total implied across the board: $537.9M. The smallest row carries $0.35M implied.")
- **Rank-count reconciliation:** the board's row count is always derived, never asserted: 40 watchlist + N early = total; e.g. 40 + 158 = 198; 40 + 134 + 19 = 193; 40 + 249 = 289.

---

## What the judge seems to reward (inferred from what the top entries emphasise)

The bounty page states the grading plainly: "The house AI judge compares the dashboards two at a time (judge win rate in millionths, higher wins)" and "Graded on the server only". The leaderboard taglines are, in effect, each entrant's pitch to that pairwise judge. The features repeated across the top 50 — i.e. what the judge keeps picking — are:

1. **Honesty under testing, shown not claimed.** Every term fitted *and* tested held-out twice; a placebo/noise control that fails; the printed range checked against reality (51–52% inside P25–P75; 82% inside the 80% conformal band); blind-miss multiples vs the flat starter (×3.37 vs ×4.81, ×2.27–×2.99 vs ×4.77–×5.24). The judge rewards entries that *show their miss*.
2. **Restraint in farm verdicts.** Saying SKIP for the large majority of rows (186/198, 62/289) and showing *why* (gas > capital, P10 < $1M). Entries that farm everything read as unserious.
3. **Completeness of accounting.** All 758 filed, all 40 watchlist ranked, every exclusion named with its rule. Gaps the judge can spot (a missing watchlist protocol, an unexplained exclusion) are punished.
4. **Self-verification on the page.** Integrity strip / self-check line / cover self-check (7/7, 9/9, 10/10 checks), the model recomputed in the browser and compared against board.json, one model file run by both main.ts and the page, byte-identical deterministic output ("run twice, byte-identical"). The judge rewards dashboards that *cannot disagree with themselves*.
5. **Actionability.** Costed plans, net-per-hour, break-even share, a portfolio planner that turns the board into a budget + hours plan, deposit-tier/sensitivity views. A board you can act on beats a board you can only read.
6. **The cover as a summary.** tzuhao-hung #6's "cleaner cover with the 758-protocol ledger on it, one self-check line" suggests the judge's first impression comes from the cover: ledger + one self-check line + the headline validation numbers.

## Other shared patterns our v1 lacks (implement if cheap)

- **Integrity strip / KPI strip / self-check line:** a strip at the top recomputing a sample of implied values in the browser from the fitted constants with PASS/FAIL + worst error, plus checks (coverage sums to 758; all 40 watchlist ranked; every row's farm plan has N steps). Variants: "cover self-check" (northpier #24), "one self-check line" (tzuhao #6), "9-check self-test" (europa-nova #31), "7/7 live self-checks" (jagdish #41), "self-test 9/9" (yesterdaygo), "10/10 unscreened audit" (budhiapr #40), "live integrity strip" (lucky-badger #39).
- **Detail-view size-curve plot:** grid-pulse #7 — "every detail view plots the protocol on the size curve beside its held-out peers"; Fieldglass v8w — "the fitted curve drawn"; bayuanwar8 — "both scatter charts" in the Method tab.
- **Sliders / model lab that re-run verdicts:** grid-pulse #7 "sliders re-run every verdict"; Patient Index "model sandbox with sliders"; afolami #25 / zohaib #44 "live model lab"; bayuanwar8 capital ($1K/$10K/$100K) × share (5%/10%/20%) toggles.
- **Compare tray / pins + side-by-side:** afolami #25, zohaib #44, jagdish #41, canyong #30 ("compare tray & 10-step farm desk").
- **CSV / JSON export of the board as filtered:** icantcodefyi #10, tuannhm04 #23, jagdish #41, bayuanwar8.
- **"What moves each value" per row:** tuannhm04 #23, haru-selemon #18 — a per-row decomposition of which terms move the value.
- **Rank ranges:** bootstrap p10–p90 rank range per row (fynix39, northpier #24 "rank ranges").
- **Movers section:** fynix39 has a movers section (7-day TVL movers).
- **Research note tab:** bayuanwar8 / fynix39 — a plain-words read-back of the board (size effect, top three calls with numbers, family premiums, blind test with limits).
- **Determinism:** "run it twice, byte-identical output" (razzaaq07, bayuanwar8, Patient Index 20/20 local tests, kit check 13/0); fynix39: "The program runs twice in the grader and both runs must write the same bytes."
- **Dark / night theme:** fable-5-5 #33, jagdish #41 (minor, but repeatedly mentioned).
- **Brief-compliance checklist on the board:** icantcodefyi #10 "checked against the brief on the board"; brisk-marten-17 #19 "the brief's criteria checked live".

---

## Gaps vs our v1 ("Fluent Obelisk")

| Area | Our v1 (per task context) | Top-10 standard |
|---|---|---|
| Farm plans | Plans exist (per brief requirement) but **not costed**: no per-step $/time, no gas-by-chain, no net, no net-per-hour, no T-bill, no break-even share, no min viable capital, no verdict | 6–11 steps, every step costed + timed, net after fees and T-bill, verdict FARM/THIN/SKIP at P10, mostly SKIP |
| Odds | **None** — value model only | Cohort-rate odds (table or table+logistic blend), Brier ~0.21 vs 0.25 base, odds printed per row, ranking by expected = implied × odds |
| Value terms | log10 mcap from TVL + 7d growth + age + liquid-staking dummy (CV RMSE 0.8995 vs house 0.9958) | Growth, age, chain count, category effect **all fail the two-blind test and are dropped from value**; curve-only pricing (log-log OLS on traded comps); growth/age enter **via odds only**. Our growth+age+dummy terms need the same two-blind test, and we should expect to drop them from value |
| Ledger | Not present (board 227 rows, no accounting of the other ~531) | All 758 in named lanes with counts; audit view naming every excluded protocol + rule; ledger on the cover; 40/40 watchlist check |
| Self-verification | Not present | Integrity strip / self-check line recomputing in-browser; one model file run by main.ts and the page; byte-identical determinism |
| Interactivity | Board / live tokens / model & method views | Sliders re-running verdicts, compare tray, CSV/JSON export, detail-view size-curve plot with held-out peers, portfolio planner (budget + hours → farm set), sensitivity table per row |
| Validation display | CV RMSE only | Blind miss multiples (LOO + walk-forward, vs flat starter), per-category errors, conformal coverage, bootstrap p10–p90 rank/value ranges, placebo that fails |

**Suggested build order for v2 (cheapest wins first):** (1) two-blind test on our value terms, drop what fails, keep curve-only; (2) odds model (age-matched category table is the simplest shipped design — one table, Brier 0.211) and rank by expected value; (3) cost the existing farm plans (gas-by-chain + time + net + P10 verdict) — reuses our current plans; (4) 758 ledger (counts + audit view + cover strip); (5) integrity strip + CSV export; (6) sliders / compare tray / portfolio planner if time remains before 14 Dec (decision ideally by Thu 10 Dec per the standing plan).

---

## Open questions / things I could not verify

1. **No top-10 dashboard was viewable.** kiencx #1, beni-1997 #2, suroso-69 #4, tzuhao-hung #6, brisk-kestrel-93 #9: repos private on make.fun; no public GitHub repo found for any of them (kiencx's GitHub has no token-radar repo; suroso-69's GitHub `f00m` has only a `tokenairdrop` fork); no `makefun.gg` dashboard URL surfaced in search. Everything attributed to them above comes from their leaderboard taglines / entry pages only.
2. **brisk-kestrel-93's four lane names and the "305 farmable" definition** are not visible (tagline truncated at "everything set aside priced at…"). The lane names, what counts as "farmable", and what set-aside protocols are "priced at" are all unverified.
3. **tzuhao-hung #6's "net waterfall per plan" line items** — the waterfall's exact stages (implied → ? → ? → net) are not published anywhere I could reach. The shape is inferred from the name + sibling entries.
4. **suroso-69 Fieldglass v11's 10-step plan contents and its "40-protocol watchlist rule" enforcement detail** — only the tagline is visible ("held to the snapshot's 40-protocol watchlist rule, never ranking bridges or staked forms of traded tokens; value and odds tested blind; costed 10-step farm plans"). Earlier Fieldglass versions (v5, v8w, v9b) add "failing controls", "calibration by fifths", "the fitted curve drawn" — also tagline-only.
5. **kiencx #1's exact formulas** — only the tagline ("every value term fitted and tested held-out twice, token odds from the peers' record, integrity strip, costed farm verdicts") plus the entry page (dev expected score 96.6767%, 90% interval 95.5228–97.8305%, 20 wins / 0 losses, submitted 19 Nov, 1,774 lines, authored coverage 68%, build cost $206 in 21h 41m). No model coefficients, no Brier, no verdict counts.
6. **beni-1997 #2's net-per-hour formula** — only the tagline ("net-per-hour farm verdicts on 198 rows, every one of 758 protocols accounted for") plus judge win rate 96.7%. The per-hour denominator (hours of what — setup only, or setup + weekly + exit?) is not visible.
7. **Per-lane TVL sums** — no public source publishes TVL summed per ledger lane; only counts. If v2 wants TVL per lane, compute it from the snapshot ourselves.
8. **Whether each top entry ranks by implied or by expected (odds-weighted) value** varies and is not always stated; fynix39 / razzaaq07 / kacky000 rank by the odds-weighted figure, bayuanwar8's board top ($104.2M Steakhouse) reads as pre-odds implied. State the choice explicitly in v2.
9. **"Launch odds that fall with age" (behzad-khanlar #16)** contradicts the fitted age gradient (token rate rises with age: 26% → 81%). Possibly a survival/hazard framing (odds of *ever* launching given no token *so far*). Unresolved — do not copy either claim without testing it on the snapshot.
10. **Gas price assumptions per chain in dollars** are published only in the radar-2 lineage (ETH ~$12, SOL ~$0.05, major L2s ~$1, others ~$0.50); fynix39 says gas is "fitted to the chain" without publishing the fitted figures in its README. Our v2 should state its own gas table explicitly.
11. **Our own v1's rank (~#6637)** could not be verified from the leaderboard fetch (the fetched page lists only the top 50); taken from the task context as given.

## Sources (all fetched 5 Dec 2026)

- Leaderboard: https://make.fun/bounty/token-radar-01/leaderboard
- Bounty brief: https://make.fun/bounty/token-radar-01
- Entry pages: https://make.fun/s/01a1f6cf-e85d-73ab-8bcd-5e50015f053a (kiencx), https://make.fun/s/01a21153-6ca1-75a7-bbe7-f8b182704b96 (beni-1997), https://make.fun/s/01a23303-df2c-73d6-ae60-c59b8b4fa48a (suroso-69)
- Profiles: https://make.fun/u/kiencx, https://make.fun/u/beni-1997, https://make.fun/u/suroso-69, https://make.fun/u/tzuhao-hung, https://make.fun/u/brisk-kestrel-93
- Public repos (READMEs read in full): https://github.com/fynix39/token-radar (radar-9), https://github.com/razzaaq07/token-radar (radar-3), https://github.com/Billsmokes/Token-radar (radar-2), https://github.com/bayuanwar8/token-radar (radar-4), https://github.com/kacky000/launch-radar (Fathom), https://github.com/4no33/token-radar (radar-2), https://github.com/veldopratama7-sudo/token-radar-20261127 (Token Horizon), https://github.com/JasonShenn/token-launch-radar
- Build log: https://dev.to/juseng111/i-asked-an-ai-agent-to-rank-198-tokenless-protocols-and-it-caught-its-own-mistake-4gfb (Patient Index)
- Skill pages: https://tool-foundry-io.lovable.app/skills/pre-token-radar-snapshot-edition, https://www.agensi.io/skills/token-radar-live-pre-token-protocol-rankings-with-farm-plans, https://www.agensi.io/skills/token-radar-pre-token-protocol-ranker-radar-2-model
- Cluster index: https://whitespace.autogeny.ai/cluster/token-dashboard-farming

*Note on method: this brief describes what the top entries do and how it is presented, in my own words, with their published field names, numbers and formulas. No source code was copied into it. The sibling public repos listed above are independent entries' own published work; v2 must implement its own original versions of these patterns, not copy their code.*
