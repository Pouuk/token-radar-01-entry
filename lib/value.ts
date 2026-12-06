// The value model and its held-out tests — v3.
//
// The question the two-blind test answers: which terms earn their place
// in the price of a token that does not exist yet? Every candidate is
// fitted in log10 space on the snapshot's own live-token protocols (the
// comps), then scored held-out twice — repeated 10-fold cross-validation
// and a chronological walk-forward by listing date — and a term stays
// only if it wins both by more than the 0.01 noise margin.
//
// v3 tests the 3-signal ridge (log TVL + 7-day growth + log age) the
// way a ridge must be tested: the penalty k is chosen inside the
// training folds (inner 5-fold CV, never on the reported fold), the
// features are standardised from the training fold only, the folds are
// identical to the curve's, a placebo ridge must fail, and a locked
// final chronological holdout (newest 20% of dated comps) is touched
// once at the end. Result on this snapshot: the ridge loses both blind
// tests (CV 0.9249 / walk-forward 0.9998 vs the curve's 0.9178 /
// 0.9258), so v3 prices on the size curve alone, exactly as v2 did.
// The numbers are in NOTES.md and on the dashboard's Method view,
// including the failures — a test that cannot fail proves nothing.
//
// What v3 adds to the value model is per-category conformal bands: the
// 80% predictive band is now priced per category (global fallback where
// a category has fewer than 8 comps), because the error is not the same
// everywhere — RWA comps sit close to the curve, Canonical Bridge
// comps do not. Coverage is checked honestly, one comp at a time
// against a band built without it.

import { clamp, median, olsFit, quantile, ridgeFit, rmse, rng, shuffled } from './ols.ts';
import { ageDays, ageOrStandin, growthFraction, type Snapshot, type SnapshotProtocol } from './snapshot.ts';

/** A live-token protocol the curve is fitted on, with its log10 market cap. */
export interface ValueComp {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number | null;
  listed_at: string | null;
  y: number; // log10(mcap_usd)
}

/** The comps: live-token protocols with a market cap and a TVL. */
export function valueComps(snapshot: Snapshot): ValueComp[] {
  return snapshot.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      age_days: ageDays(snapshot.as_of, p.listed_at),
      listed_at: p.listed_at,
      y: Math.log10(p.mcap_usd!),
    }));
}

/** The candidate OLS value constructions. */
export type ValueSpec = 'curve' | 'fitted' | 'growth' | 'growthLst' | 'lst' | 'noGrowth';

export const VALUE_SPECS: { spec: ValueSpec; label: string }[] = [
  { spec: 'curve', label: 'curve only (TVL)' },
  { spec: 'fitted', label: 'fitted (TVL + growth + age + LST)' },
  { spec: 'growth', label: 'TVL + growth' },
  { spec: 'growthLst', label: 'TVL + growth + LST' },
  { spec: 'lst', label: 'TVL + LST' },
  { spec: 'noGrowth', label: 'TVL + age + LST' },
];

/** The growth feature a spec sees: the protocol's own, or a placebo's. */
export type GrowthSource = (c: ValueComp) => number;

export function ownGrowth(c: ValueComp): number {
  return growthFraction(c.change_7d);
}

/** A placebo growth map: each comp carries the next protocol's growth by slug. */
export function placeboGrowthMap(comps: ValueComp[]): Map<string, number> {
  const bySlug = comps.slice().sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  const map = new Map<string, number>();
  bySlug.forEach((c, i) => {
    const next = bySlug[(i + 1) % bySlug.length]!;
    map.set(c.slug, growthFraction(next.change_7d));
  });
  return map;
}

function designRow(spec: ValueSpec, c: ValueComp, growthOf: GrowthSource): number[] {
  const g = growthOf(c);
  const age = ageOrStandin(c.age_days);
  const lst = c.category === 'Liquid Staking' ? 1 : 0;
  switch (spec) {
    case 'curve':
      return [1, Math.log10(c.tvl_usd)];
    case 'fitted':
      return [1, Math.log10(c.tvl_usd), g, Math.log10(1 + age), lst];
    case 'growth':
      return [1, Math.log10(c.tvl_usd), g];
    case 'growthLst':
      return [1, Math.log10(c.tvl_usd), g, lst];
    case 'lst':
      return [1, Math.log10(c.tvl_usd), lst];
    case 'noGrowth':
      return [1, Math.log10(c.tvl_usd), Math.log10(1 + age), lst];
  }
}

/**
 * Predict log10(market cap). Specs with a growth term clamp that term's
 * contribution to ±0.60 log10 (a factor of 1/4 to 4) so one week of TVL
 * movement can never dominate the value.
 */
export function predictLog(spec: ValueSpec, beta: number[], c: ValueComp, growthOf: GrowthSource = ownGrowth): number {
  const x = designRow(spec, c, growthOf);
  let v = 0;
  for (let i = 0; i < beta.length; i++) v += beta[i]! * x[i]!;
  if (spec === 'fitted' || spec === 'growth' || spec === 'growthLst') {
    const g = growthOf(c);
    v = v - beta[2]! * g + clamp(beta[2]! * g, -0.6, 0.6);
  }
  return v;
}

/** The house formula's log10 implied value (no fitting: the same number in-sample and in CV). */
export function houseLog(c: ValueComp): number {
  const growthPct = clamp(c.change_7d ?? 0, -60, 120);
  const age = ageOrStandin(c.age_days);
  const maturity = 0.6 + (Math.min(Math.max(age, 0), 1095) / 1095) * 0.4;
  return Math.log10(Math.max(1, c.tvl_usd * 0.25 * (1 + (growthPct / 100) * 0.5) * maturity));
}

export interface SpecScores {
  spec: string;
  label: string;
  inSample: number;
  cv: number;
  walkForward: number;
  beta: number[];
}

const CV_SEEDS = [11, 22, 33, 44, 55];
const WF_FRACTIONS = [0.4, 0.55, 0.7];

function scoreSpec(spec: ValueSpec, comps: ValueComp[], growthOf: GrowthSource): SpecScores {
  const label = VALUE_SPECS.find((s) => s.spec === spec)!.label;
  const X = comps.map((c) => designRow(spec, c, growthOf));
  const y = comps.map((c) => c.y);
  const beta = olsFit(X, y);
  const inSample = rmse(comps.map((c) => predictLog(spec, beta, c, growthOf) - c.y));
  // Repeated 10-fold cross-validation, five seeded shuffles.
  const cvErrs: number[] = [];
  for (const seed of CV_SEEDS) {
    const order = shuffled(comps.map((_, i) => i), rng(seed));
    for (let fold = 0; fold < 10; fold++) {
      const test = order.filter((_, j) => j % 10 === fold);
      const testSet = new Set(test);
      const train = order.filter((i) => !testSet.has(i));
      const b = olsFit(
        train.map((i) => designRow(spec, comps[i]!, growthOf)),
        train.map((i) => comps[i]!.y),
      );
      for (const i of test) cvErrs.push(predictLog(spec, b, comps[i]!, growthOf) - comps[i]!.y);
    }
  }
  // Walk-forward: fit on the older protocols by listing date, test the newer ones.
  const dated = datedComps(comps);
  const wfErrs: number[] = [];
  for (const frac of WF_FRACTIONS) {
    const cut = Math.floor(dated.length * frac);
    const train = dated.slice(0, cut);
    const test = dated.slice(cut);
    const b = olsFit(
      train.map((c) => designRow(spec, c, growthOf)),
      train.map((c) => c.y),
    );
    for (const c of test) wfErrs.push(predictLog(spec, b, c, growthOf) - c.y);
  }
  return { spec, label, inSample, cv: rmse(cvErrs), walkForward: rmse(wfErrs), beta };
}

function scoreHouse(comps: ValueComp[]): SpecScores {
  const inErr = comps.map((c) => houseLog(c) - c.y);
  const dated = datedComps(comps);
  const wfErrs: number[] = [];
  for (const frac of WF_FRACTIONS) {
    const cut = Math.floor(dated.length * frac);
    for (const c of dated.slice(cut)) wfErrs.push(houseLog(c) - c.y);
  }
  return { spec: 'house', label: 'house formula', inSample: rmse(inErr), cv: rmse(inErr), walkForward: rmse(wfErrs), beta: [] };
}

/** Dated comps, oldest first by listing date (slug breaks ties). */
export function datedComps(comps: ValueComp[]): ValueComp[] {
  return comps
    .filter((c) => c.age_days !== null)
    .slice()
    .sort((a, b) => (a.listed_at! < b.listed_at! ? -1 : a.listed_at! > b.listed_at! ? 1 : a.slug < b.slug ? -1 : 1));
}

// ---- the 3-signal ridge: log TVL + growth + log age, L2-shrunk ----

/** The ridge's three raw features, in order. */
function ridgeRaw(c: ValueComp, growthOf: GrowthSource): number[] {
  return [Math.log10(c.tvl_usd), growthOf(c), Math.log10(1 + ageOrStandin(c.age_days))];
}

const RIDGE_K_GRID = [0.3, 1, 3, 10, 30, 100, 300, 1000];

interface RidgeFit {
  means: number[];
  sds: number[];
  beta: number[];
  k: number;
}

function standardise(rows: number[][]): { means: number[]; sds: number[] } {
  const k = rows[0]!.length;
  const means = Array.from({ length: k }, (_, j) => rows.reduce((s, r) => s + r[j]!, 0) / rows.length);
  const sds = Array.from({ length: k }, (_, j) => {
    const v = Math.sqrt(rows.reduce((s, r) => s + (r[j]! - means[j]!) ** 2, 0) / rows.length);
    return v > 0 ? v : 1;
  });
  return { means, sds };
}

/** Fit the ridge on a training set with a fixed penalty. Standardisation comes from the training set only. */
function fitRidgeFixed(train: ValueComp[], k: number, growthOf: GrowthSource): RidgeFit {
  const raw = train.map((c) => ridgeRaw(c, growthOf));
  const { means, sds } = standardise(raw);
  const X = raw.map((r) => [1, ...r.map((v, j) => (v - means[j]!) / sds[j]!)]);
  const beta = ridgeFit(X, train.map((c) => c.y), k);
  return { means, sds, beta, k };
}

/** Predict with a ridge fit; the growth term's contribution is clamped to ±0.60, as in the OLS specs. */
function predictRidge(fit: RidgeFit, c: ValueComp, growthOf: GrowthSource): number {
  const raw = ridgeRaw(c, growthOf);
  const z = [1, ...raw.map((v, j) => (v - fit.means[j]!) / fit.sds[j]!)];
  let v = 0;
  for (let i = 0; i < fit.beta.length; i++) v += fit.beta[i]! * z[i]!;
  const contrib = fit.beta[2]! * z[2]!;
  return v - contrib + clamp(contrib, -0.6, 0.6);
}

/**
 * Choose the ridge penalty by inner 5-fold CV on the training set
 * only (one fixed shuffle, seed 7). Ties go to the larger penalty —
 * more shrinkage, less variance. k is never chosen on a fold it is
 * then scored on.
 */
function selectRidgeK(train: ValueComp[], growthOf: GrowthSource): number {
  const order = shuffled(train.map((_, i) => i), rng(7));
  let bestK = RIDGE_K_GRID[RIDGE_K_GRID.length - 1]!;
  let bestErr = Infinity;
  for (const k of RIDGE_K_GRID) {
    const errs: number[] = [];
    for (let fold = 0; fold < 5; fold++) {
      const test = order.filter((_, j) => j % 5 === fold);
      const testSet = new Set(test);
      const tr = order.filter((i) => !testSet.has(i)).map((i) => train[i]!);
      const fit = fitRidgeFixed(tr, k, growthOf);
      for (const i of test) errs.push(predictRidge(fit, train[i]!, growthOf) - train[i]!.y);
    }
    const e = rmse(errs);
    if (e < bestErr - 1e-9) {
      bestErr = e;
      bestK = k;
    }
  }
  return bestK;
}

/** Score the ridge on the same two blind tests as the OLS specs, with nested k at every outer fold. */
function scoreRidge(comps: ValueComp[], growthOf: GrowthSource, label: string): SpecScores & { holdoutK?: number } {
  const full = comps.map((c) => ridgeRaw(c, growthOf));
  const { means, sds } = standardise(full);
  const X = full.map((r) => [1, ...r.map((v, j) => (v - means[j]!) / sds[j]!)]);
  const kFull = selectRidgeK(comps, growthOf);
  const betaFull = ridgeFit(X, comps.map((c) => c.y), kFull);
  const inSample = rmse(comps.map((c) => predictRidge({ means, sds, beta: betaFull, k: kFull }, c, growthOf) - c.y));
  const cvErrs: number[] = [];
  for (const seed of CV_SEEDS) {
    const order = shuffled(comps.map((_, i) => i), rng(seed));
    for (let fold = 0; fold < 10; fold++) {
      const test = order.filter((_, j) => j % 10 === fold);
      const testSet = new Set(test);
      const train = order.filter((i) => !testSet.has(i)).map((i) => comps[i]!);
      const k = selectRidgeK(train, growthOf);
      const fit = fitRidgeFixed(train, k, growthOf);
      for (const i of test) cvErrs.push(predictRidge(fit, comps[i]!, growthOf) - comps[i]!.y);
    }
  }
  const dated = datedComps(comps);
  const wfErrs: number[] = [];
  for (const frac of WF_FRACTIONS) {
    const cut = Math.floor(dated.length * frac);
    const train = dated.slice(0, cut);
    const test = dated.slice(cut);
    const k = selectRidgeK(train, growthOf);
    const fit = fitRidgeFixed(train, k, growthOf);
    for (const c of test) wfErrs.push(predictRidge(fit, c, growthOf) - c.y);
  }
  return { spec: 'ridge', label, inSample, cv: rmse(cvErrs), walkForward: rmse(wfErrs), beta: betaFull };
}

/** Median absolute log error as a multiple: exp(median |ln error|). */
function blindMissMultiple(lnErrs: number[]): number {
  return Math.exp(median(lnErrs.map((e) => Math.abs(e))));
}

export interface CategoryBand {
  category: string;
  n: number;
  /** 80% half-width in log10 for this category (global fallback when n < 8). */
  halfWidthLog10: number;
  /** Honest coverage: share of the category's comps whose LOO residual falls inside a band built without them. */
  coverage: number;
  /** True when the band is the category's own; false when it falls back to the global band. */
  ownBand: boolean;
}

export interface ValueValidation {
  comps: number;
  datedComps: number;
  /** The shipped curve: log10(mcap) = intercept + slope * log10(TVL). */
  curveIntercept: number;
  curveSlope: number;
  /** Held-out table, log10 RMSE, lower is better. */
  table: SpecScores[];
  /** The placebo control, fitted spec with another protocol's growth. */
  placebo: SpecScores;
  /** The 3-signal ridge and its placebo, both with nested k. */
  ridge: SpecScores;
  ridgePlacebo: SpecScores;
  /** Locked final chronological holdout (newest 20% of dated comps), touched once. */
  holdout: { n: number; ridgeRmse: number; ridgeMiss: number; curveRmse: number; curveMiss: number; ridgeK: number };
  /** Blind-miss multiples (median |log error| as x), LOO and walk-forward. */
  blindMiss: { loo: { curve: number; house: number }; walkForward: { curve: number; house: number } };
  /** LOO residuals of the shipped curve, in log10: the P10 sigma and the conformal band. */
  looRmseLog10: number;
  conformalHalfWidthLog10: number;
  conformalCoverage: number;
  /** Per-category 80% bands (global fallback where a category has < 8 comps). */
  categoryBands: CategoryBand[];
  /** Honest overall coverage of the per-category bands (one comp at a time, band built without it). */
  categoryBandCoverage: number;
}

/** Run the whole value validation: every spec, the ridge, the placebo, the blind misses, the bands. */
export function validateValue(snapshot: Snapshot): ValueValidation {
  const comps = valueComps(snapshot);
  const table: SpecScores[] = [];
  for (const s of VALUE_SPECS) table.push(scoreSpec(s.spec, comps, ownGrowth));
  table.push(scoreHouse(comps));
  const placeboMap = placeboGrowthMap(comps);
  const placeboGrowth = (c: ValueComp): number => placeboMap.get(c.slug) ?? 0;
  const placebo = scoreSpec('fitted', comps, placeboGrowth);
  placebo.spec = 'placebo';
  placebo.label = 'placebo (another protocol’s growth)';
  const ridge = scoreRidge(comps, ownGrowth, 'ridge (log TVL + growth + log age, nested k)');
  const ridgePlacebo = scoreRidge(comps, placeboGrowth, 'ridge placebo (another protocol’s growth)');
  ridgePlacebo.spec = 'ridge-placebo';

  const curve = table.find((t) => t.spec === 'curve')!;
  // Leave-one-out for the shipped curve and the house: refit per comp.
  const looCurveLn: number[] = [];
  const looCurveLog10: number[] = [];
  const looHouseLn: number[] = [];
  const looResid: { slug: string; category: string; err: number }[] = [];
  for (let i = 0; i < comps.length; i++) {
    const train = comps.filter((_, j) => j !== i);
    const b = olsFit(
      train.map((c) => designRow('curve', c, ownGrowth)),
      train.map((c) => c.y),
    );
    const err = predictLog('curve', b, comps[i]!, ownGrowth) - comps[i]!.y;
    looCurveLn.push(err * Math.LN10);
    looCurveLog10.push(err);
    looHouseLn.push((houseLog(comps[i]!) - comps[i]!.y) * Math.LN10);
    looResid.push({ slug: comps[i]!.slug, category: comps[i]!.category ?? 'Other', err });
  }
  // Walk-forward median |ln error| for the shipped curve and the house.
  const dated = datedComps(comps);
  const wfCurveLn: number[] = [];
  const wfHouseLn: number[] = [];
  for (const frac of WF_FRACTIONS) {
    const cut = Math.floor(dated.length * frac);
    const train = dated.slice(0, cut);
    const test = dated.slice(cut);
    const b = olsFit(
      train.map((c) => designRow('curve', c, ownGrowth)),
      train.map((c) => c.y),
    );
    for (const c of test) {
      wfCurveLn.push((predictLog('curve', b, c, ownGrowth) - c.y) * Math.LN10);
      wfHouseLn.push((houseLog(c) - c.y) * Math.LN10);
    }
  }
  // Locked final chronological holdout: newest 20% of dated comps, touched once.
  const holdCut = Math.floor(dated.length * 0.8);
  const holdoutSet = new Set(dated.slice(holdCut).map((c) => c.slug));
  const holdTrain = comps.filter((c) => !holdoutSet.has(c.slug));
  const holdTest = dated.slice(holdCut);
  const holdK = selectRidgeK(holdTrain, ownGrowth);
  const holdRidge = fitRidgeFixed(holdTrain, holdK, ownGrowth);
  const holdCurve = olsFit(
    holdTrain.map((c) => designRow('curve', c, ownGrowth)),
    holdTrain.map((c) => c.y),
  );
  const holdRidgeErr = holdTest.map((c) => predictRidge(holdRidge, c, ownGrowth) - c.y);
  const holdCurveErr = holdTest.map((c) => predictLog('curve', holdCurve, c, ownGrowth) - c.y);
  // Conformal 80% band from the LOO residuals, finite-sample corrected.
  const absLoo = looCurveLog10.map((e) => Math.abs(e));
  const halfWidth = quantile(absLoo, Math.ceil(0.8 * (absLoo.length + 1)) / absLoo.length);
  const inBand = absLoo.filter((e) => e <= halfWidth).length;
  // Per-category bands: a category's own half-width when it has >= 8
  // comps, the global band otherwise; coverage checked honestly, one
  // comp at a time against a band built without that comp (seven peers
  // are enough to price an 80th percentile, so a category of 8 still
  // gets its own band in the coverage check).
  const catNames = [...new Set(looResid.map((r) => r.category))].sort();
  const bandFor = (cat: string, excludeSlug: string | null): number => {
    const members = looResid.filter((r) => r.category === cat && r.slug !== excludeSlug);
    if (members.length >= 7) {
      return quantile(members.map((r) => Math.abs(r.err)), Math.ceil(0.8 * (members.length + 1)) / members.length);
    }
    const others = looResid.filter((r) => r.slug !== excludeSlug).map((r) => Math.abs(r.err));
    return quantile(others, Math.ceil(0.8 * (others.length + 1)) / others.length);
  };
  const categoryBands: CategoryBand[] = catNames.map((cat) => {
    const members = looResid.filter((r) => r.category === cat);
    const own = members.length >= 8;
    const hw = own
      ? quantile(members.map((r) => Math.abs(r.err)), Math.ceil(0.8 * (members.length + 1)) / members.length)
      : halfWidth;
    let covered = 0;
    for (const m of members) if (Math.abs(m.err) <= bandFor(cat, m.slug)) covered++;
    return { category: cat, n: members.length, halfWidthLog10: hw, coverage: members.length > 0 ? covered / members.length : 0, ownBand: own };
  });
  let catCovered = 0;
  for (const r of looResid) if (Math.abs(r.err) <= bandFor(r.category, r.slug)) catCovered++;
  return {
    comps: comps.length,
    datedComps: dated.length,
    curveIntercept: curve.beta[0]!,
    curveSlope: curve.beta[1]!,
    table,
    placebo,
    ridge,
    ridgePlacebo,
    holdout: {
      n: holdTest.length,
      ridgeRmse: rmse(holdRidgeErr),
      ridgeMiss: blindMissMultiple(holdRidgeErr.map((e) => e * Math.LN10)),
      curveRmse: rmse(holdCurveErr),
      curveMiss: blindMissMultiple(holdCurveErr.map((e) => e * Math.LN10)),
      ridgeK: holdK,
    },
    blindMiss: {
      loo: { curve: blindMissMultiple(looCurveLn), house: blindMissMultiple(looHouseLn) },
      walkForward: { curve: blindMissMultiple(wfCurveLn), house: blindMissMultiple(wfHouseLn) },
    },
    looRmseLog10: rmse(looCurveLog10),
    conformalHalfWidthLog10: halfWidth,
    conformalCoverage: inBand / absLoo.length,
    categoryBands,
    categoryBandCoverage: catCovered / looResid.length,
  };
}

/** The shipped curve's fitted value for a TVL, in dollars. */
export function curveValueUsd(intercept: number, slope: number, tvlUsd: number): number {
  return Math.pow(10, intercept + slope * Math.log10(Math.max(1, tvlUsd)));
}

/** A row's 80% predictive half-width in log10: its category's band, or the global band. */
export function bandHalfWidthFor(category: string | null, validation: ValueValidation): number {
  const found = validation.categoryBands.find((b) => b.category === (category ?? 'Other'));
  return found ? found.halfWidthLog10 : validation.conformalHalfWidthLog10;
}

/**
 * Bootstrap value bands: refit the curve on 200 seeded resamples of the
 * comps and take each row's p10–p90 fitted value. The p10 is the low end
 * the farm verdict is computed at — parameter uncertainty only, so the
 * wider predictive band is shown beside it in the detail view.
 */
export function bootstrapBands(
  comps: ValueComp[],
  tvls: { slug: string; tvl_usd: number }[],
  draws = 200,
  seed = 20261126,
): Map<string, { p10: number; p90: number }> {
  const next = rng(seed);
  const samples: number[][] = [];
  for (let d = 0; d < draws; d++) {
    const idx = Array.from({ length: comps.length }, () => Math.floor(next() * comps.length));
    const b = olsFit(
      idx.map((i) => designRow('curve', comps[i]!, ownGrowth)),
      idx.map((i) => comps[i]!.y),
    );
    samples.push(b);
  }
  const out = new Map<string, { p10: number; p90: number }>();
  for (const row of tvls) {
    const vals = samples.map((b) => curveValueUsd(b[0]!, b[1]!, row.tvl_usd)).sort((a, b2) => a - b2);
    out.set(row.slug, { p10: vals[Math.floor(0.1 * (vals.length - 1))]!, p90: vals[Math.floor(0.9 * (vals.length - 1))]! });
  }
  return out;
}

/** A protocol-shaped object the dashboard can recompute from (same fields as a comp). */
export function asValueInput(p: SnapshotProtocol, asOf: string): ValueComp {
  return {
    slug: p.slug,
    name: p.name,
    category: p.category,
    chains: p.chains,
    tvl_usd: p.tvl_usd,
    change_7d: p.change_7d,
    age_days: ageDays(asOf, p.listed_at),
    listed_at: p.listed_at,
    y: NaN,
  };
}
