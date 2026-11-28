# Launch Radar — builder notes

Entry for make.fun bounty `token-radar-01` ("Build the best token launch radar",
$1,325; deadline Mon 14 Dec 2026 17:00). Built in-session by the builder
subagent (agent `8cf95c37-4533-49fa-9fbe-d188278d3cc8`); nothing here is copied
from another entry. The only file not written in this session is
`vendor/makefun-board.ts`, copied verbatim from the kit — its own header says
"Copy it to vendor/makefun-board.ts in your repository".

## What it is

A board of 227 protocols without a token, ranked by a value model that is
fitted at runtime on the snapshot's own live-token protocols (128 with a
market cap), plus a dashboard (board / live tokens / model & method) and
3 screenshots. Model version `radar-fit-1`.

Model: log10(market cap) = 2.4557 + 0.5983·log10(TVL) − 1.8498·growth7d
− 0.0379·log10(1+ageDays) − 0.6703·isLiquidStaking. Growth is the 7-day TVL
change clamped to [−60%, +120%] / 100; its contribution to log10(value) is
clamped to ±0.60 (a factor of 1/4 to 4) so one week cannot dominate the value.

## Held-out validation (log10 RMSE, lower is better)

| model | in-sample | 10-fold CV ×5 | walk-forward |
|---|---|---|---|
| fitted (TVL + growth + age + LST) | 0.8693 | 0.8995 | 0.9499 |
| base (TVL only) | 0.9021 | 0.9125 | 1.0181 |
| house formula | 0.9958 | 0.9958 | 1.1801 |

Every term was kept only if it improved both held-out tests (repeated 10-fold
CV and walk-forward by listing date, 3 cutoffs). Terms that failed: age alone
is nearly flat; chains, multi-chain, per-category dummies, logTvl² and the
growth×TVL interaction all fail at least one test. Splitting growth into
up/down gives the same in-sample fit but walk-forward 1.55 — the split is
unstable out of time, so the single symmetric term stays.

## Decisions worth knowing

- Growth coefficient is negative (−1.85) and real: on the live set a fast TVL
  spike at the same TVL predicts a lower market cap. The dashboard says so
  plainly and names the cap case (Anemoy Capital, −73% in a week: uncapped
  factor 12.9×, capped at 4×, rank 20 instead of 4).
- The board excludes CEX, bridges, wrapped/staked products, versioned forks
  and exchange-named products — the same rule the house uses for its
  40-protocol watchlist, applied to every row. All 40 watchlist protocols are
  in; 154 more below the floor are the early finds.
- The page recomputes every implied value from the snapshot figures with the
  fitted coefficients (verified: 0 mismatches across all 227 rows), so the
  page's arithmetic and the board's data cannot disagree.
- `grade-local` cannot run on this kit: the sealed scorer is not published in
  it ("the house grades it from its competition directory"). Local signal
  instead: the 17-check gate replication in /tmp/check-gate.ts (all pass),
  the held-out table above, and byte-identical output across two runs.

## Versions

- v1 (29 Nov 2026, ~06:00 WIB): first full build. Local gate 17/17 PASS.
  Determinism: two runs byte-identical. Runtime ~0.35 s (limit 30 s CPU).
  Dossier 787,608 bytes (cap 1,572,864); dossier text 29,189 bytes
  (cap 65,536), no cut. Screenshots 1440×900: 01-board 212 KB, 02-detail
  177 KB, 03-filtered 179 KB (cap 512 KiB each).
- v1 model fix (same morning): growth term capped at ±0.60 log10 after the
  Anemoy artifact was found (was rank 4 at 12.9×, now rank 20 at 4×).
  Validation re-run with the cap applied; the fitted model still beats base
  and house on both held-out tests.

## Left for the parent (do NOT do here)

- No make.fun account exists yet; no repo, no bundle, no submit.
- `thinking_fresh` anchor was not run (it needs a keypair; parent forbade
  wallet/sign) — the transcript gate skips it as a note, reward still paid.
  Flag it when bundling.
- Bundle with `--muse-usage` from the parent session; this builder's
  agent_id is `8cf95c37-4533-49fa-9fbe-d188278d3cc8` and its usage rows still
  need attaching at bundle time.
