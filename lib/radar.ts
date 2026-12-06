// Everything the dashboard renders, built once from the snapshot: the
// board, the live-token set, the 758-protocol ledger, the fitted models
// with their validation, and the farm scenario. The page reads this from
// data.js and never regenerates a number the board already states — the
// integrity strip recomputes from these same constants and compares.

import { buildBoard, buildContext, type BoardRow, type BuildContext } from './board.ts';
import { buildLedger, isPreToken, type Ledger, type Snapshot } from './snapshot.ts';
import { valueComps } from './value.ts';
import { AGE_BUCKETS } from './odds.ts';

/** A live-token protocol, shown at the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** The farm scenario, stated once so the page and the board agree on it. */
export const FARM_SCENARIO = {
  pool_share: 0.1,
  points_multiple: 25,
  points_cap: 0.05,
  time_rate_usd_per_hour: 10,
  tbill_rate: 0.04,
  p10_skip_usd: 1_000_000,
  p10_thin_usd: 10_000_000,
};

/** Everything the dashboard needs, as one object. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  curve: { intercept: number; slope: number };
  odds: {
    use_blend: boolean;
    global_rate: number;
    bucket_labels: string[];
    bucket_rates: number[];
    bucket_n: number[];
    cells: [number, string, number, number][];
    logistic_beta: number[];
    logistic_means: number[];
    logistic_sds: number[];
  };
  validation: {
    value_comps: number;
    value_dated: number;
    value_table: { spec: string; label: string; in_sample: number; cv: number; walk_forward: number }[];
    placebo: { spec: string; label: string; in_sample: number; cv: number; walk_forward: number };
    ridge: { spec: string; label: string; in_sample: number; cv: number; walk_forward: number };
    ridge_placebo: { spec: string; label: string; in_sample: number; cv: number; walk_forward: number };
    holdout: { n: number; ridge_rmse: number; ridge_miss: number; curve_rmse: number; curve_miss: number; ridge_k: number };
    blind_miss: { loo: { curve: number; house: number }; walk_forward: { curve: number; house: number } };
    loo_rmse_log10: number;
    conformal_half_width_log10: number;
    conformal_coverage: number;
    category_bands: { category: string; n: number; half_width_log10: number; coverage: number; own_band: boolean }[];
    category_band_coverage: number;
    odds_pool: number;
    odds_token_rate: number;
    odds_table_brier: { loo: number; walk_forward: number };
    odds_logistic_brier: { loo: number; walk_forward: number };
    odds_blend_brier: { loo: number; walk_forward: number };
    odds_base_brier: { loo: number; walk_forward: number };
    odds_age_only_brier_loo: number;
    odds_category_only_brier_loo: number;
    odds_experiments: { name: string; loo: number; walk_forward: number; note: string }[];
    odds_calibration: { fifth: number; mean_pred: number; observed: number; n: number }[];
    two_year: { pool: number; token_rate: number; censored: number };
  };
  farm_scenario: typeof FARM_SCENARIO;
  ledger: Ledger;
  verdict_counts: { FARM: number; THIN: number; SKIP: number };
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  /** The six quarantined giants, largest TVL first. */
  quarantine: { slug: string; name: string; tvl_usd: number; rank: number; net_usd: number }[];
  /** The fitted curve's comps, for the detail view's size-curve plot: [tvl, mcap, category]. */
  curve_comps: [number, number, string][];
  rows: BoardRow[];
  live: LiveRow[];
}

export const MODEL_VERSION = 'radar-fit-3';
const LIVE_ROWS = 24;

export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** Build the board and everything the dashboard shows, from one snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData; ctx: BuildContext } {
  const ctx = buildContext(snapshot);
  const board = buildBoard(snapshot, ctx);
  const live = liveRows(snapshot);
  const ledger = buildLedger(snapshot);
  const verdictCounts = { FARM: 0, THIN: 0, SKIP: 0 };
  for (const r of board) verdictCounts[r.verdict]++;
  const v = ctx.value;
  const o = ctx.odds;
  const quarantine = board
    .filter((r) => r.quarantined)
    .sort((a, b) => b.tvl_usd - a.tvl_usd)
    .map((r) => ({ slug: r.slug, name: r.name, tvl_usd: r.tvl_usd, rank: r.rank, net_usd: r.net_usd }));
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    curve: { intercept: v.curveIntercept, slope: v.curveSlope },
    odds: {
      use_blend: o.useBlend,
      global_rate: ctx.oddsModel.table.globalRate,
      bucket_labels: AGE_BUCKETS.map(([lo, hi]) => (hi === Number.POSITIVE_INFINITY ? `${lo}+d` : `${lo}–${hi}d`)),
      bucket_rates: o.bucketRates,
      bucket_n: o.bucketN,
      cells: ctx.oddsModel.table.cells,
      logistic_beta: o.logisticBeta,
      logistic_means: o.logisticMeans,
      logistic_sds: o.logisticSds,
    },
    validation: {
      value_comps: v.comps,
      value_dated: v.datedComps,
      value_table: v.table.map((t) => ({ spec: t.spec, label: t.label, in_sample: t.inSample, cv: t.cv, walk_forward: t.walkForward })),
      placebo: { spec: v.placebo.spec, label: v.placebo.label, in_sample: v.placebo.inSample, cv: v.placebo.cv, walk_forward: v.placebo.walkForward },
      ridge: { spec: v.ridge.spec, label: v.ridge.label, in_sample: v.ridge.inSample, cv: v.ridge.cv, walk_forward: v.ridge.walkForward },
      ridge_placebo: { spec: v.ridgePlacebo.spec, label: v.ridgePlacebo.label, in_sample: v.ridgePlacebo.inSample, cv: v.ridgePlacebo.cv, walk_forward: v.ridgePlacebo.walkForward },
      holdout: {
        n: v.holdout.n,
        ridge_rmse: v.holdout.ridgeRmse,
        ridge_miss: v.holdout.ridgeMiss,
        curve_rmse: v.holdout.curveRmse,
        curve_miss: v.holdout.curveMiss,
        ridge_k: v.holdout.ridgeK,
      },
      blind_miss: {
        loo: v.blindMiss.loo,
        walk_forward: v.blindMiss.walkForward,
      },
      loo_rmse_log10: v.looRmseLog10,
      conformal_half_width_log10: v.conformalHalfWidthLog10,
      conformal_coverage: v.conformalCoverage,
      category_bands: v.categoryBands.map((b) => ({ category: b.category, n: b.n, half_width_log10: b.halfWidthLog10, coverage: b.coverage, own_band: b.ownBand })),
      category_band_coverage: v.categoryBandCoverage,
      odds_pool: o.pool,
      odds_token_rate: o.tokenRate,
      odds_table_brier: { loo: o.tableBrier.loo, walk_forward: o.tableBrier.walkForward },
      odds_logistic_brier: { loo: o.logisticBrier.loo, walk_forward: o.logisticBrier.walkForward },
      odds_blend_brier: { loo: o.blendBrier.loo, walk_forward: o.blendBrier.walkForward },
      odds_base_brier: { loo: o.baseBrier.loo, walk_forward: o.baseBrier.walkForward },
      odds_age_only_brier_loo: o.ageOnlyBrierLoo,
      odds_category_only_brier_loo: o.categoryOnlyBrierLoo,
      odds_experiments: o.experiments.map((e) => ({ name: e.name, loo: e.loo, walk_forward: e.walkForward, note: e.note })),
      odds_calibration: o.calibration.map((c) => ({ fifth: c.fifth, mean_pred: c.meanPred, observed: c.observed, n: c.n })),
      two_year: { pool: o.twoYear.pool, token_rate: o.twoYear.tokenRate, censored: o.twoYear.censored },
    },
    farm_scenario: FARM_SCENARIO,
    ledger,
    verdict_counts: verdictCounts,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: board.filter((r) => !r.watchlist).length,
    live_size: live.length,
    quarantine,
    curve_comps: valueComps(snapshot).map((c) => [c.tvl_usd, Math.pow(10, c.y), c.category ?? 'Other'] as [number, number, string]),
    rows: board,
    live,
  };
  return { board, radar, ctx };
}

/** The dashboard's dataset as one script: no fetch, no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
