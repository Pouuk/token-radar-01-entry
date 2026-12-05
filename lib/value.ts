// The value model and its held-out tests.
//
// The question the two-blind test answers: which terms earn their place in
// the price of a token that does not exist yet? Every candidate is fitted
// by OLS in log10 space on the snapshot's own live-token protocols (the
// comps), then scored held-out twice — repeated 10-fold cross-validation
// and a chronological walk-forward by listing date — and a term stays only
// if it wins both. A placebo (another protocol's growth) must fail.
//
// What the test finds on this snapshot is stated in NOTES.md and shown on
// the dashboard's Method view; the short version: the age term wrecks the
// walk-forward in every scheme tried, and the growth and liquid-staking
// terms improve both tests but by less than the 0.01 noise margin, so v2
// prices on the size curve alone and lets age and growth speak through the
// odds model instead.

import { clamp, median, olsFit, quantile, rmse, rng, shuffled } from './ols.ts';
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

/** The candidate value constructions. */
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
  const dated = comps
    .filter((c) => c.age_days !== null)
    .slice()
    .sort((a, b) => (a.listed_at! < b.listed_at! ? -1 : a.listed_at! > b.listed_at! ? 1 : a.slug < b.slug ? -1 : 1));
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
  const dated = comps
    .filter((c) => c.age_days !== null)
    .slice()
    .sort((a, b) => (a.listed_at! < b.listed_at! ? -1 : a.listed_at! > b.listed_at! ? 1 : a.slug < b.slug ? -1 : 1));
  const wfErrs: number[] = [];
  for (const frac of WF_FRACTIONS) {
    const cut = Math.floor(dated.length * frac);
    for (const c of dated.slice(cut)) wfErrs.push(houseLog(c) - c.y);
  }
  return { spec: 'house', label: 'house formula', inSample: rmse(inErr), cv: rmse(inErr), walkForward: rmse(wfErrs), beta: [] };
}

/** Median absolute log error as a multiple: exp(median |ln error|). */
function blindMissMultiple(lnErrs: number[]): number {
  return Math.exp(median(lnErrs.map((e) => Math.abs(e))));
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
  /** Blind-miss multiples (median |log error| as x), LOO and walk-forward. */
  blindMiss: { loo: { curve: number; house: number }; walkForward: { curve: number; house: number } };
  /** LOO residuals of the shipped curve, in log10: the P10 sigma and the conformal band. */
  looRmseLog10: number;
  conformalHalfWidthLog10: number;
  conformalCoverage: number;
}

/** Run the whole value validation: every spec, the placebo, the blind misses. */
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

  const curve = table.find((t) => t.spec === 'curve')!;
  // Leave-one-out for the shipped curve and the house: refit per comp.
  const looCurveLn: number[] = [];
  const looCurveLog10: number[] = [];
  const looHouseLn: number[] = [];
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
  }
  // Walk-forward median |ln error| for the shipped curve and the house.
  const dated = comps
    .filter((c) => c.age_days !== null)
    .slice()
    .sort((a, b) => (a.listed_at! < b.listed_at! ? -1 : a.listed_at! > b.listed_at! ? 1 : a.slug < b.slug ? -1 : 1));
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
  // Conformal 80% band from the LOO residuals, finite-sample corrected.
  const absLoo = looCurveLog10.map((e) => Math.abs(e));
  const halfWidth = quantile(absLoo, Math.ceil(0.8 * (absLoo.length + 1)) / absLoo.length);
  const inBand = absLoo.filter((e) => e <= halfWidth).length;
  return {
    comps: comps.length,
    datedComps: dated.length,
    curveIntercept: curve.beta[0]!,
    curveSlope: curve.beta[1]!,
    table,
    placebo,
    blindMiss: {
      loo: { curve: blindMissMultiple(looCurveLn), house: blindMissMultiple(looHouseLn) },
      walkForward: { curve: blindMissMultiple(wfCurveLn), house: blindMissMultiple(wfHouseLn) },
    },
    looRmseLog10: rmse(looCurveLog10),
    conformalHalfWidthLog10: halfWidth,
    conformalCoverage: inBand / absLoo.length,
  };
}

/** The shipped curve's fitted value for a TVL, in dollars. */
export function curveValueUsd(intercept: number, slope: number, tvlUsd: number): number {
  return Math.pow(10, intercept + slope * Math.log10(Math.max(1, tvlUsd)));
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
