// Radar v6 — everything the dashboard renders, built once from the snapshot.
//
// The board, the 758-protocol ledger, the fitted models with their
// four-way validation (including the v6 L1+growth challenger and its
// ship decision), the farm scenario, the planner scenarios, the
// movers, and the hazard. The page reads this from data.js and never
// regenerates a number the board already states — the integrity strip
// recomputes from these same constants and compares. Rewritten for v6;
// the payload shape is v4's plus the challenger block.

import { buildBoard, buildContext, type BoardRow, type BuildContext } from './board.ts';
import { ledgerOf, isPreToken, type Ledger, type Snap } from './snap.ts';
import { compsOf } from './value.ts';
import { AGE_BUCKETS } from './odds.ts';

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

export const MODEL_VERSION = 'radar-fit-6';

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  /** The shipped value model, as data (curve coefficients, or the category-multiple model). */
  value_model: BuildContext['value']['shippedModel'];
  shipped_value: string;
  shipped_value_note: string;
  curve: { intercept: number; slope: number };
  boot_slope_se: number;
  boot_intercept_se: number;
  odds: {
    use_blend: boolean;
    shipped: string;
    shipped_note: string;
    global_rate: number;
    bucket_labels: string[];
    bucket_rates: number[];
    bucket_n: number[];
    cells: [number, string, number, number][];
    logistic_beta: number[];
    logistic_means: number[];
    logistic_sds: number[];
    hazards_per_day: number[];
    hazard_shape: { bucket: string; age_mid: number; h12: number }[];
    calibrator: { cuts: number[]; rates: number[] } | null;
  };
  validation: {
    value_comps: number;
    value_dated: number;
    value_table: { spec: string; label: string; in_sample: number; cv: number; walk_forward: number; loo: number; holdout: number; holdout_n: number; miss_loo: number; miss_wf: number; wins: number }[];
    placebo_huber: { spec: string; label: string; cv: number; walk_forward: number };
    placebo_catmult: { spec: string; label: string; cv: number; walk_forward: number };
    blind_miss: { loo: { curve: number; house: number }; walk_forward: { curve: number; house: number } };
    worst_miss_loo: number;
    loo_rmse_log10: number;
    conformal_half_width_log10: number;
    conformal_coverage: number;
    category_bands: { category: string; n: number; half_width_log10: number; coverage: number; own_band: boolean }[];
    category_band_coverage: number;
    dedup: { full: number; high_tvl: number; earliest: number };
    catmult_global_med: number;
    /** v6 challenger: L1 curve + 7d growth, four ways, placebo, ship decision. */
    challenger: { spec: string; label: string; in_sample: number; cv: number; walk_forward: number; loo: number; holdout: number; holdout_n: number; miss_loo: number; miss_wf: number; wins: number; beta: number[] };
    challenger_placebo: { spec: string; label: string; cv: number; walk_forward: number; loo: number; holdout: number };
    challenger_ships: boolean;
    challenger_note: string;
    odds_pool: number;
    odds_token_rate: number;
    odds_table_brier: { loo: number; walk_forward: number; cv: number; holdout: number; holdout_n: number };
    odds_logistic_brier: { loo: number; walk_forward: number; cv: number; holdout: number; holdout_n: number };
    odds_blend_brier: { loo: number; walk_forward: number; cv: number; holdout: number; holdout_n: number };
    odds_base_brier: { loo: number; walk_forward: number; cv: number; holdout: number; holdout_n: number };
    odds_age_only_brier_loo: number;
    odds_category_only_brier_loo: number;
    hazard_four_way: { loo: number; walk_forward: number; cv: number; holdout: number; holdout_n: number };
    hazard_placebo: { loo: number; walk_forward: number; cv: number; holdout: number };
    hazard_cat_shrunk: { loo: number; walk_forward: number; cv: number; holdout: number };
    hazard_wins_vs_blend: number;
    hazard_ships: boolean;
    hazard_note: string;
    calibration_test: {
      folds: { frac: number; raw: number; calibrated: number; n: number }[];
      folds_improved: number;
      boot_diff_mean: number;
      boot_ci_lo: number;
      boot_ci_hi: number;
      adopted: boolean;
      placebo_diff: number;
      note: string;
    };
    odds_calibration: { fifth: number; mean_pred: number; observed: number; n: number }[];
    carried_failures: { name: string; loo: number; walk_forward: number; note: string }[];
    two_year: { pool: number; token_rate: number; censored: number };
  };
  farm_scenario: typeof FARM_SCENARIO;
  ledger: Ledger;
  verdict_counts: { FARM: number; THIN: number; SKIP: number };
  watchlist_size: number;
  board_size: number;
  early_size: number;
  /** The six quarantined giants, largest TVL first. */
  quarantine: { slug: string; name: string; tvl_usd: number; rank: number; net_usd: number }[];
  /** The fitted curve's comps, for the detail view's size-curve plot: [tvl, mcap, category]. */
  curve_comps: [number, number, string][];
  /** The week's biggest TVL movers among the board rows: [slug, name, change_7d]. */
  movers: { gainers: [string, string, number][]; fallers: [string, string, number][] };
  planner_scenarios: BuildContext['plannerScenarios'];
  rows: BoardRow[];
}

function fourWay(b: { loo: number; walkForward: number; cv: number; holdout: number; holdoutN: number }): { loo: number; walk_forward: number; cv: number; holdout: number; holdout_n: number } {
  return { loo: b.loo, walk_forward: b.walkForward, cv: b.cv, holdout: b.holdout, holdout_n: b.holdoutN };
}

/** Build the board and everything the dashboard shows, from one snapshot. */
export function buildRadar(snap: Snap): { board: BoardRow[]; radar: RadarData; ctx: BuildContext } {
  const ctx = buildContext(snap);
  const board = buildBoard(snap, ctx);
  const ledger = ledgerOf(snap);
  const verdictCounts = { FARM: 0, THIN: 0, SKIP: 0 };
  for (const r of board) verdictCounts[r.verdict]++;
  const v = ctx.value;
  const o = ctx.odds;
  const quarantine = board
    .filter((r) => r.quarantined)
    .sort((a, b) => b.tvl_usd - a.tvl_usd)
    .map((r) => ({ slug: r.slug, name: r.name, tvl_usd: r.tvl_usd, rank: r.rank, net_usd: r.net_usd }));
  const withChange = board.filter((r) => r.change_7d !== null).sort((a, b) => (b.change_7d ?? 0) - (a.change_7d ?? 0));
  const movers = {
    gainers: withChange.slice(0, 5).map((r) => [r.slug, r.name, r.change_7d ?? 0] as [string, string, number]),
    fallers: withChange.slice(-5).reverse().map((r) => [r.slug, r.name, r.change_7d ?? 0] as [string, string, number]),
  };
  const radar: RadarData = {
    as_of: snap.asOf,
    source: snap.source,
    floor_usd: snap.floor,
    model_version: MODEL_VERSION,
    value_model: v.shippedModel,
    shipped_value: v.shipped,
    shipped_value_note: v.shippedNote,
    curve: { intercept: v.curveIntercept, slope: v.curveSlope },
    boot_slope_se: v.bootSlopeSe,
    boot_intercept_se: v.bootInterceptSe,
    odds: {
      use_blend: o.useBlend,
      shipped: o.shipped,
      shipped_note: o.shippedNote,
      global_rate: ctx.oddsModel.table.globalRate,
      bucket_labels: AGE_BUCKETS.map(([lo, hi]) => (hi === Number.POSITIVE_INFINITY ? `${lo}+d` : `${lo}–${hi}d`)),
      bucket_rates: o.bucketRates,
      bucket_n: o.bucketN,
      cells: ctx.oddsModel.table.cells,
      logistic_beta: o.logisticBeta,
      logistic_means: o.logisticMeans,
      logistic_sds: o.logisticSds,
      hazards_per_day: o.hazard.hazardsPerDay,
      hazard_shape: o.hazard.shape,
      calibrator: o.calibrator,
    },
    validation: {
      value_comps: v.comps,
      value_dated: v.datedComps,
      value_table: v.table.map((t) => ({
        spec: t.spec,
        label: t.label,
        in_sample: t.scores.inSample,
        cv: t.scores.cv,
        walk_forward: t.scores.walkForward,
        loo: t.scores.loo,
        holdout: t.scores.holdout,
        holdout_n: t.scores.holdoutN,
        miss_loo: t.scores.missLoo,
        miss_wf: t.scores.missWf,
        wins: t.winsVsIncumbent,
      })),
      placebo_huber: { spec: v.placeboHuber.spec, label: v.placeboHuber.label, cv: v.placeboHuber.scores.cv, walk_forward: v.placeboHuber.scores.walkForward },
      placebo_catmult: { spec: v.placeboCatMult.spec, label: v.placeboCatMult.label, cv: v.placeboCatMult.scores.cv, walk_forward: v.placeboCatMult.scores.walkForward },
      blind_miss: v.blindMiss,
      worst_miss_loo: v.worstMissLoo,
      loo_rmse_log10: v.looRmseLog10,
      conformal_half_width_log10: v.conformalHalfWidthLog10,
      conformal_coverage: v.conformalCoverage,
      category_bands: v.categoryBands.map((b) => ({ category: b.category, n: b.n, half_width_log10: b.halfWidthLog10, coverage: b.coverage, own_band: b.ownBand })),
      category_band_coverage: v.categoryBandCoverage,
      dedup: v.dedup,
      catmult_global_med: v.catMultGlobalMed,
      challenger: {
        spec: v.challenger.spec,
        label: v.challenger.label,
        in_sample: v.challenger.scores.inSample,
        cv: v.challenger.scores.cv,
        walk_forward: v.challenger.scores.walkForward,
        loo: v.challenger.scores.loo,
        holdout: v.challenger.scores.holdout,
        holdout_n: v.challenger.scores.holdoutN,
        miss_loo: v.challenger.scores.missLoo,
        miss_wf: v.challenger.scores.missWf,
        wins: v.challenger.winsVsIncumbent,
        beta: v.challenger.beta,
      },
      challenger_placebo: { spec: v.challengerPlacebo.spec, label: v.challengerPlacebo.label, cv: v.challengerPlacebo.scores.cv, walk_forward: v.challengerPlacebo.scores.walkForward, loo: v.challengerPlacebo.scores.loo, holdout: v.challengerPlacebo.scores.holdout },
      challenger_ships: v.challengerShips,
      challenger_note: v.challengerNote,
      odds_pool: o.pool,
      odds_token_rate: o.tokenRate,
      odds_table_brier: fourWay(o.tableBrier),
      odds_logistic_brier: fourWay(o.logisticBrier),
      odds_blend_brier: fourWay(o.blendBrier),
      odds_base_brier: fourWay(o.baseBrier),
      odds_age_only_brier_loo: o.ageOnlyBrierLoo,
      odds_category_only_brier_loo: o.categoryOnlyBrierLoo,
      hazard_four_way: fourWay(o.hazard.fourWay),
      hazard_placebo: { loo: o.hazard.placebo.loo, walk_forward: o.hazard.placebo.walkForward, cv: o.hazard.placebo.cv, holdout: o.hazard.placebo.holdout },
      hazard_cat_shrunk: { loo: o.hazard.catShrunk.loo, walk_forward: o.hazard.catShrunk.walkForward, cv: o.hazard.catShrunk.cv, holdout: o.hazard.catShrunk.holdout },
      hazard_wins_vs_blend: o.hazard.winsVsBlend,
      hazard_ships: o.hazard.ships,
      hazard_note: o.hazard.note,
      calibration_test: {
        folds: o.calibrationTest.folds,
        folds_improved: o.calibrationTest.foldsImproved,
        boot_diff_mean: o.calibrationTest.bootDiffMean,
        boot_ci_lo: o.calibrationTest.bootCiLo,
        boot_ci_hi: o.calibrationTest.bootCiHi,
        adopted: o.calibrationTest.adopted,
        placebo_diff: o.calibrationTest.placeboDiff,
        note: o.calibrationTest.note,
      },
      odds_calibration: o.calibration.map((c) => ({ fifth: c.fifth, mean_pred: c.meanPred, observed: c.observed, n: c.n })),
      carried_failures: o.carriedFailures,
      two_year: o.twoYear,
    },
    farm_scenario: FARM_SCENARIO,
    ledger,
    verdict_counts: verdictCounts,
    watchlist_size: snap.watchlist.length,
    board_size: board.length,
    early_size: board.filter((r) => !r.watchlist).length,
    quarantine,
    curve_comps: compsOf(snap).map((c) => [c.tvl, Math.pow(10, c.y), c.category ?? 'Other'] as [number, number, string]),
    movers,
    planner_scenarios: ctx.plannerScenarios,
    rows: board,
  };
  return { board, radar, ctx };
}

/** The dashboard's dataset as one script: no fetch, no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
