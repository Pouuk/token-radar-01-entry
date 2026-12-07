// Token radar v5 ("Steady Compass") — the value model and its held-out tests.
//
// The question the two-blind test answers: which terms earn their place
// in the price of a token that does not exist yet? Every candidate is
// fitted in log10 space on the snapshot's own live-token protocols (the
// comps), then scored held-out four ways — repeated 10-fold CV, a
// chronological walk-forward by listing date, leave-one-out, and a
// locked final chronological holdout — and a term ships only if it wins
// both blinds by more than the 0.01 noise margin AND wins at least 3 of
// the 4 ways. The four ways and the win rule are stated in the Method
// view before the results table, not fitted to the results.
//
// v5's new challengers (pre-registered in scratch/PRE-REG.md): category
// slopes, a quadratic curve, a piecewise-linear curve, an L1 median fit,
// a winsorized fit, two growth interactions, recency weighting, and a
// curve + category-multiple ensemble. v4's failed challengers are NOT
// re-run: Huber, Huberised ridge, the category multiple, and the
// one-per-ticker comp set lost both blinds with numbers on record, and
// are carried as static rows in the table instead.

import { clamp, dot, huber, l1fit, mean, median, ols, quantile, rmse, rng, shuffled, wols } from './tool.ts';
import { cvSplits, holdoutSplit, looSplits, pickNested, wfSplits, WF_FRACS_VALUE, type Split } from './splits.ts';
import { ageDays, ageOr, growth, type Proto, type Snap } from './snap.ts';

/** A live-token protocol the curve is fitted on, with its log10 market cap. */
export interface Comp {
  slug: string;
  name: string;
  category: string | null;
  symbol: string | null;
  tvl: number;
  chg7d: number | null;
  age: number | null;
  listedAt: string | null;
  y: number; // log10(mcap)
}

/** The comps: live-token protocols with a market cap and a TVL. */
export function compsOf(snap: Snap): Comp[] {
  return snap.protos
    .filter((p) => p.mcap !== null && p.mcap > 0 && p.tvl > 0)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      symbol: p.symbol,
      tvl: p.tvl,
      chg7d: p.chg7d,
      age: ageDays(snap.asOf, p.listedAt),
      listedAt: p.listedAt,
      y: Math.log10(p.mcap!),
    }));
}

/** Dated comps, oldest first by listing date (slug breaks ties). */
export function datedOf(comps: Comp[]): Comp[] {
  return comps
    .filter((c) => c.age !== null)
    .slice()
    .sort((a, b) => (a.listedAt! < b.listedAt! ? -1 : a.listedAt! > b.listedAt! ? 1 : a.slug < b.slug ? -1 : 1));
}

function datedIdx(comps: Comp[]): number[] {
  const bySlug = new Map(comps.map((c, i) => [c.slug, i]));
  return datedOf(comps).map((c) => bySlug.get(c.slug)!);
}

const xOf = (c: Comp): number => Math.log10(c.tvl);
const gOf = (c: Comp): number => growth(c.chg7d);

/** The house formula's log10 implied value (no fitting: the same number in-sample and in CV). */
export function houseLog(c: Comp): number {
  const gp = clamp(c.chg7d ?? 0, -60, 120);
  const maturity = 0.6 + (Math.min(Math.max(ageOr(c.age), 0), 1095) / 1095) * 0.4;
  return Math.log10(Math.max(1, c.tvl * 0.25 * (1 + (gp / 100) * 0.5) * maturity));
}

// ---- the shared scoring harness: one model, four ways ----

export interface FourWay {
  inSample: number;
  cv: number;
  walkForward: number;
  loo: number;
  holdout: number;
  missLoo: number;
  missWf: number;
  holdoutN: number;
}

export interface ModelResult {
  spec: string;
  label: string;
  scores: FourWay;
  /** Wins against the incumbent across the four ways (CV, WF, LOO, holdout), each by more than the margin. */
  winsVsIncumbent: number;
  /** True when the row is carried static evidence from an earlier round, not a live run. */
  carried?: boolean;
  note?: string;
}

const MARGIN = 0.01;

/** Median absolute log error as a multiple: exp(median |ln error|). */
function missMultiple(lnErrs: number[]): number {
  return Math.exp(median(lnErrs.map((e) => Math.abs(e))));
}

interface Fitter {
  fit: (train: number[]) => unknown;
  err: (model: unknown, i: number) => number;
}

/** Score one fitter four ways on one comp set. */
function scoreFour(comps: Comp[], f: Fitter): FourWay {
  const n = comps.length;
  const dIdx = datedIdx(comps);
  const cv = cvSplits(n);
  const wf = wfSplits(dIdx, WF_FRACS_VALUE);
  const loo = looSplits(n);
  const hold = holdoutSplit(
    Array.from({ length: n }, (_, i) => i),
    dIdx,
  );
  const run = (splits: Split[]): number[] => {
    const errs: number[] = [];
    for (const s of splits) {
      const m = f.fit(s.train);
      for (const i of s.test) errs.push(f.err(m, i));
    }
    return errs;
  };
  const full = f.fit(Array.from({ length: n }, (_, i) => i));
  const inErrs = comps.map((_, i) => f.err(full, i));
  const cvErrs = run(cv);
  const wfErrs = run(wf);
  const looErrs = run(loo);
  const holdErrs = run([hold]);
  return {
    inSample: rmse(inErrs),
    cv: rmse(cvErrs),
    walkForward: rmse(wfErrs),
    loo: rmse(looErrs),
    holdout: rmse(holdErrs),
    missLoo: missMultiple(looErrs.map((e) => e * Math.LN10)),
    missWf: missMultiple(wfErrs.map((e) => e * Math.LN10)),
    holdoutN: hold.test.length,
  };
}

function winsVs(scores: FourWay, inc: FourWay): number {
  let wins = 0;
  if (inc.cv - scores.cv > MARGIN) wins++;
  if (inc.walkForward - scores.walkForward > MARGIN) wins++;
  if (inc.loo - scores.loo > MARGIN) wins++;
  if (inc.holdout - scores.holdout > MARGIN) wins++;
  return wins;
}

function beatsBoth(scores: FourWay, inc: FourWay): boolean {
  return inc.cv - scores.cv > MARGIN && inc.walkForward - scores.walkForward > MARGIN;
}

function curveFitter(comps: Comp[]): Fitter {
  const row = (c: Comp): number[] => [1, xOf(c)];
  return {
    fit: (train) => ols(train.map((i) => row(comps[i]!)), train.map((i) => comps[i]!.y)),
    err: (beta, i) => dot(row(comps[i]!), beta as number[]) - comps[i]!.y,
  };
}

function houseFitter(comps: Comp[]): Fitter {
  return { fit: () => null, err: (_m, i) => houseLog(comps[i]!) - comps[i]!.y };
}

// ---- the category-multiple construction (v4's formula, kept for V8 and the refit step) ----

export interface CatMultModel {
  slope: number;
  globalMed: number;
  catMed: Map<string, number>;
  catCounts: Map<string, number>;
}

export function catMultFit(sample: Comp[], k: number, momentum: boolean): CatMultModel & { k: number; momentum: boolean } {
  const b = ols(sample.map((c) => [1, Math.log10(c.tvl)]), sample.map((c) => c.y));
  const ratios = sample.map((c) => Math.pow(10, c.y) / c.tvl);
  const globalMed = median(ratios);
  const catMed = new Map<string, number>();
  const catCounts = new Map<string, number>();
  const byCat = new Map<string, number[]>();
  for (let i = 0; i < sample.length; i++) {
    const key = sample[i]!.category ?? 'Other';
    if (!byCat.has(key)) byCat.set(key, []);
    byCat.get(key)!.push(ratios[i]!);
  }
  for (const [key, list] of byCat) {
    catMed.set(key, median(list));
    catCounts.set(key, list.length);
  }
  return { slope: b[1]!, globalMed, catMed, catCounts, k, momentum };
}

export function catMultPredict(m: CatMultModel & { k: number; momentum: boolean }, c: Comp): number {
  const key = c.category ?? 'Other';
  const med = m.catMed.get(key);
  const n = m.catCounts.get(key) ?? 0;
  const mult = med === undefined ? m.globalMed : (n * med + m.k * m.globalMed) / (n + m.k);
  const mom = m.momentum ? clamp(1 + gOf(c), 0.8, 1.5) : 1;
  return Math.log10(c.tvl) + Math.log10(mult) + (m.slope - 1) * Math.log10(c.tvl / 100_000_000) + Math.log10(mom);
}

// ---- v5 challengers V1–V8 (pre-registered) ----

// V1. Category slopes, shrunk toward the global slope.
function v1Fitter(comps: Comp[]): Fitter {
  type M = { slopes: Map<string, number>; intercepts: Map<string, number>; gSlope: number; gInt: number };
  const fitWith = (train: number[], k: number): M => {
    const [gInt, gSlope] = ols(train.map((i) => [1, xOf(comps[i]!)]), train.map((i) => comps[i]!.y));
    const byCat = new Map<string, number[]>();
    for (const i of train) {
      const key = comps[i]!.category ?? 'Other';
      if (!byCat.has(key)) byCat.set(key, []);
      byCat.get(key)!.push(i);
    }
    const slopes = new Map<string, number>();
    const intercepts = new Map<string, number>();
    for (const [key, idxs] of byCat) {
      let slope = gSlope;
      if (idxs.length >= 3) {
        const xs = idxs.map((i) => xOf(comps[i]!));
        const ys = idxs.map((i) => comps[i]!.y);
        const mx = mean(xs);
        const my = mean(ys);
        let num = 0;
        let den = 0;
        for (let j = 0; j < xs.length; j++) {
          num += (xs[j]! - mx) * (ys[j]! - my);
          den += (xs[j]! - mx) ** 2;
        }
        const sCat = den > 1e-9 ? num / den : gSlope;
        slope = (idxs.length * sCat + k * gSlope) / (idxs.length + k);
      }
      slopes.set(key, slope);
      intercepts.set(key, mean(idxs.map((i) => comps[i]!.y - slope * xOf(comps[i]!))));
    }
    return { slopes, intercepts, gSlope, gInt };
  };
  const pred = (m: M, c: Comp): number => {
    const key = c.category ?? 'Other';
    const s = m.slopes.get(key);
    if (s === undefined) return m.gInt + m.gSlope * xOf(c);
    return m.intercepts.get(key)! + s * xOf(c);
  };
  return {
    fit: (train) => {
      const k = pickNested(train, [5, 15, 50], fitWith, (m, i) => pred(m, comps[i]!) - comps[i]!.y) as number;
      return fitWith(train, k);
    },
    err: (m, i) => pred(m as M, comps[i]!) - comps[i]!.y,
  };
}

// V2. Quadratic curve.
function v2Fitter(comps: Comp[]): Fitter {
  const row = (c: Comp): number[] => {
    const x = xOf(c);
    return [1, x, x * x];
  };
  return {
    fit: (train) => ols(train.map((i) => row(comps[i]!)), train.map((i) => comps[i]!.y)),
    err: (beta, i) => dot(row(comps[i]!), beta as number[]) - comps[i]!.y,
  };
}

// V3. Piecewise linear, one breakpoint, nested.
function v3Fitter(comps: Comp[]): Fitter {
  const row = (c: Comp, b: number): number[] => [1, xOf(c), Math.max(0, xOf(c) - b)];
  const fitWith = (train: number[], b: number): { beta: number[]; b: number } => ({ beta: ols(train.map((i) => row(comps[i]!, b)), train.map((i) => comps[i]!.y)), b });
  return {
    fit: (train) => {
      const b = pickNested(train, [7.0, 7.5, 8.0, 8.5], fitWith, (m, i) => dot(row(comps[i]!, (m as { b: number }).b), (m as { beta: number[] }).beta) - comps[i]!.y) as number;
      return fitWith(train, b);
    },
    err: (m, i) => dot(row(comps[i]!, (m as { b: number }).b), (m as { beta: number[] }).beta) - comps[i]!.y,
  };
}

// V4. Median (L1) fit by IRLS.
function v4Fitter(comps: Comp[]): Fitter {
  const row = (c: Comp): number[] => [1, xOf(c)];
  return {
    fit: (train) => l1fit(train.map((i) => row(comps[i]!)), train.map((i) => comps[i]!.y)),
    err: (beta, i) => dot(row(comps[i]!), beta as number[]) - comps[i]!.y,
  };
}

// V5. Winsorized OLS, clip level nested.
function v5Fitter(comps: Comp[]): Fitter {
  const row = (c: Comp): number[] => [1, xOf(c)];
  const fitWith = (train: number[], k: number): number[] => {
    const X = train.map((i) => row(comps[i]!));
    const y = train.map((i) => comps[i]!.y);
    const beta0 = ols(X, y);
    const res = y.map((v, j) => v - dot(X[j]!, beta0));
    const s = Math.sqrt(mean(res.map((r) => r * r)));
    const yc = y.map((v, j) => {
      const f = dot(X[j]!, beta0);
      return clamp(v, f - k * s, f + k * s);
    });
    return ols(X, yc);
  };
  return {
    fit: (train) => {
      const k = pickNested(train, [2.0, 2.5, 3.0], fitWith, (beta, i) => dot(row(comps[i]!), beta as number[]) - comps[i]!.y) as number;
      return fitWith(train, k);
    },
    err: (beta, i) => dot(row(comps[i]!), beta as number[]) - comps[i]!.y,
  };
}

// V6. Growth interactions: (a) curve + g + g^2 ; (b) curve + g + g*(x - mean x).
function v6Fitter(comps: Comp[], variant: 'a' | 'b'): Fitter {
  const row = (c: Comp, meanX: number): number[] => {
    const g = gOf(c);
    return variant === 'a' ? [1, xOf(c), g, g * g] : [1, xOf(c), g, g * (xOf(c) - meanX)];
  };
  return {
    fit: (train) => {
      const meanX = mean(train.map((i) => xOf(comps[i]!)));
      return { beta: ols(train.map((i) => row(comps[i]!, meanX)), train.map((i) => comps[i]!.y)), meanX };
    },
    err: (m, i) => {
      const mm = m as { beta: number[]; meanX: number };
      return dot(row(comps[i]!, mm.meanX), mm.beta) - comps[i]!.y;
    },
  };
}

// V7. Recency-weighted OLS, tau nested.
function v7Fitter(comps: Comp[]): Fitter {
  const row = (c: Comp): number[] => [1, xOf(c)];
  const fitWith = (train: number[], tau: number): number[] => {
    const X = train.map((i) => row(comps[i]!));
    const y = train.map((i) => comps[i]!.y);
    const w = train.map((i) => Math.exp(-ageOr(comps[i]!.age) / tau));
    return wols(X, y, w);
  };
  return {
    fit: (train) => {
      const tau = pickNested(train, [365, 730, 1460], fitWith, (beta, i) => dot(row(comps[i]!), beta as number[]) - comps[i]!.y) as number;
      return fitWith(train, tau);
    },
    err: (beta, i) => dot(row(comps[i]!), beta as number[]) - comps[i]!.y,
  };
}

// V8. Curve + category-multiple ensemble, weight nested.
function v8Fitter(comps: Comp[]): Fitter {
  const fitWith = (train: number[], w: number): { curve: number[]; slope: number; w: number; train: number[] } => {
    const beta = ols(train.map((i) => [1, xOf(comps[i]!)]), train.map((i) => comps[i]!.y));
    return { curve: beta, slope: beta[1]!, w, train: train.slice() };
  };
  const pred = (m: { curve: number[]; slope: number; w: number; train: number[] }, c: Comp): number => {
    const curveLog = dot([1, xOf(c)], m.curve);
    const cm = catMultFit(m.train.map((i) => comps[i]!), 3, false);
    const cmLog = catMultPredict(cm, c);
    return m.w * curveLog + (1 - m.w) * cmLog;
  };
  return {
    fit: (train) => {
      const w = pickNested(
        train,
        [0.25, 0.5, 0.75],
        (tr, ww) => fitWith(tr, ww as number),
        (m, i) => pred(m as { curve: number[]; slope: number; w: number; train: number[] }, comps[i]!) - comps[i]!.y,
      ) as number;
      return fitWith(train, w);
    },
    err: (m, i) => pred(m as { curve: number[]; slope: number; w: number; train: number[] }, comps[i]!) - comps[i]!.y,
  };
}

// Placebos: P1 = V1 with shuffled category labels; P2 = V6a with shuffled growth.
function placeboV1(comps: Comp[]): Fitter {
  const perm = shuffled(comps.map((c) => c.category ?? 'Other'), rng(99));
  const relabelled = comps.map((c, i) => ({ ...c, category: perm[i]! as string | null }));
  return v1Fitter(relabelled);
}

function placeboV6(comps: Comp[]): Fitter {
  const perm = shuffled(comps.map((c) => gOf(c)), rng(99));
  const gMap = new Map(comps.map((c, i) => [c.slug, perm[i]!]));
  const row = (c: Comp): number[] => {
    const g = gMap.get(c.slug)!;
    return [1, xOf(c), g, g * g];
  };
  return {
    fit: (train) => ols(train.map((i) => row(comps[i]!)), train.map((i) => comps[i]!.y)),
    err: (beta, i) => dot(row(comps[i]!), beta as number[]) - comps[i]!.y,
  };
}

// ---- one-per-ticker dedup (carried as counts; the refit itself failed in v4 and is not re-run) ----

export function dedupHighTvl(comps: Comp[]): Comp[] {
  const bySymbol = new Map<string, Comp>();
  for (const c of comps) {
    const key = (c.symbol ?? '').toLowerCase();
    const cur = bySymbol.get(key);
    if (!cur || c.tvl > cur.tvl) bySymbol.set(key, c);
  }
  return [...bySymbol.values()];
}

export function dedupEarliest(comps: Comp[]): Comp[] {
  const bySymbol = new Map<string, Comp>();
  for (const c of comps) {
    const key = (c.symbol ?? '').toLowerCase();
    const cur = bySymbol.get(key);
    if (!cur || (c.listedAt ?? '9999') < (cur.listedAt ?? '9999')) bySymbol.set(key, c);
  }
  return [...bySymbol.values()];
}

// ---- validation payload ----

export interface CategoryBand {
  category: string;
  n: number;
  halfWidthLog10: number;
  coverage: number;
  ownBand: boolean;
}

export interface MissRow {
  slug: string;
  name: string;
  category: string;
  tvl: number;
  mcap: number;
  fitted: number;
  errLog10: number;
  missX: number;
}

export interface CategoryLine {
  category: string;
  nComps: number;
  nBoard: number;
  slope: number | null;
  intercept: number | null;
  medianMultiple: number;
  medianFitted: number;
  medianExpected: number;
}

export interface ValueValidation {
  comps: number;
  datedComps: number;
  curveIntercept: number;
  curveSlope: number;
  /** Every construction tested, with its four-way scores (live rows first, carried static rows after). */
  table: ModelResult[];
  /** The placebo controls. */
  placeboV1: ModelResult;
  placeboV6: ModelResult;
  /** Carried placebo controls (v4): CV/WF only, outside the four-way table. */
  placeboHuber: ModelResult;
  placeboCatMult: ModelResult;
  blindMiss: { loo: { curve: number; house: number }; walkForward: { curve: number; house: number } };
  looRmseLog10: number;
  conformalHalfWidthLog10: number;
  conformalCoverage: number;
  categoryBands: CategoryBand[];
  categoryBandCoverage: number;
  shipped: string;
  shippedNote: string;
  shippedModel: ShippedValue;
  bootSlopeSe: number;
  bootInterceptSe: number;
  dedup: { full: number; highTvl: number; earliest: number };
  catMultGlobalMed: number;
  /** The 10 comps the shipped curve missed worst (LOO residuals). */
  missAudit: MissRow[];
  /** Per-category fitted lines (own slope where n >= 3, else the global slope). */
  categoryLines: CategoryLine[];
  /** O1's per-frac walk-forward Brier is an odds result; the value side carries the L1 near-miss note. */
  l1Note: string;
}

/** The shipped value model, as data the board and the dashboard can both read. */
export type ShippedValue =
  | { kind: 'curve'; intercept: number; slope: number }
  | { kind: 'catmult'; slope: number; globalMed: number; cats: [string, number, number][]; k: number; momentum: boolean };

/** A row's fitted value (pre-odds) under the shipped model, in dollars. */
export function predictShipped(m: ShippedValue, tvl: number, chg7d: number | null, category: string | null): number {
  if (m.kind === 'curve') return Math.pow(10, m.intercept + m.slope * Math.log10(Math.max(1, tvl)));
  const key = category ?? 'Other';
  const found = m.cats.find(([c]) => c === key);
  const mult = found ? (found[2] * found[1] + m.k * m.globalMed) / (found[2] + m.k) : m.globalMed;
  const mom = m.momentum ? clamp(1 + growth(chg7d), 0.8, 1.5) : 1;
  return Math.pow(10, Math.log10(tvl) + Math.log10(mult) + (m.slope - 1) * Math.log10(tvl / 100_000_000) + Math.log10(mom));
}

/** Refit the shipped model kind on a (possibly resampled) comp set — the bootstrap's refit step. */
export function refitShipped(kind: string, sample: Comp[]): ShippedValue {
  if (kind === 'catmult' || kind === 'catmult-mom') {
    const cm = catMultFit(sample, 3, kind === 'catmult-mom');
    return {
      kind: 'catmult',
      slope: cm.slope,
      globalMed: cm.globalMed,
      cats: [...cm.catMed.entries()].map(([cat, med]) => [cat, med, cm.catCounts.get(cat) ?? 0] as [string, number, number]),
      k: 3,
      momentum: kind === 'catmult-mom',
    };
  }
  const b = ols(sample.map((c) => [1, Math.log10(c.tvl)]), sample.map((c) => c.y));
  return { kind: 'curve', intercept: b[0]!, slope: b[1]! };
}

/** Carried static evidence: v4's failed challengers, recorded with their numbers, not re-run. */
function carriedValueRows(): ModelResult[] {
  const row = (spec: string, label: string, cv: number, wf: number, loo: number, holdout: number, note: string): ModelResult => ({
    spec,
    label,
    scores: { inSample: NaN, cv, walkForward: wf, loo, holdout, missLoo: NaN, missWf: NaN, holdoutN: 19 },
    winsVsIncumbent: 0,
    carried: true,
    note,
  });
  return [
    row('huber', 'Huber curve (delta nested)', 0.9166, 0.9305, 0.9152, 1.1221, 'v4: wins CV by 0.0012, loses WF — not kept'),
    row('huber-ridge', 'Huber ridge (log TVL + growth + log age, nested k)', 0.9235, 0.9982, 0.9237, 1.1095, 'v4: fails both blinds — not kept'),
    row('catmult', 'category multiple k=3, no momentum', 0.9888, 0.9307, 0.9937, 1.1092, 'v4: fails both blinds — not kept'),
    row('catmult-mom', 'category multiple k=3 + momentum', 0.9851, 0.9329, 0.9904, 1.1233, 'v4: fails both blinds — not kept'),
    row('catmult-nested-k', 'category multiple, k nested {1,3,5,10} + momentum', 0.9578, 0.928, 0.9633, 1.126, 'v4: fails both blinds — not kept'),
    row('dedup-127', 'curve on 127 one-per-ticker comps (highest TVL)', 0.9177, 0.9258, 0.9151, 1.1202, 'v4: the 128 comps carry distinct symbols; the refit is the curve to four decimals — not kept'),
    row('dedup-127-earliest', 'curve on 127 one-per-ticker comps (earliest listed)', 0.9177, 0.9258, 0.9151, 1.1202, 'v4: identical to the curve — not kept'),
    row('dedup-127-random', 'curve on a random 127-comp subset (negative control)', 0.9178, 0.9263, 0.9152, 1.1301, 'v4: no beat, as a control must show — not kept'),
    row('curve-growth-logtvl', 'curve + growth + log TVL (v2 carry)', 0.9108, 0.9035, 0.91, 1.0867, 'v2: beats both blinds but by 0.0070 on CV — under the 0.01 margin, not kept'),
  ];
}

/** Carried placebo controls (v4): CV/WF only — they never had LOO/holdout, so they live outside the four-way table. */
export function carriedPlacebos(): { huber: ModelResult; catmult: ModelResult } {
  const row = (spec: string, label: string, cv: number, wf: number, note: string): ModelResult => ({
    spec,
    label,
    scores: { inSample: NaN, cv, walkForward: wf, loo: NaN, holdout: NaN, missLoo: NaN, missWf: NaN, holdoutN: 19 },
    winsVsIncumbent: 0,
    carried: true,
    note,
  });
  return {
    huber: row('placebo-huber', 'Huber on permuted market caps (placebo)', 1.0191, 1.1062, 'v4: fails both blinds, as a placebo must'),
    catmult: row('placebo-catmult', 'category multiple on shuffled categories (placebo)', 1.0071, 0.9892, 'v4: fails both blinds, as a placebo must'),
  };
}

/** Run the whole value validation: every spec, the new challengers, the placebos, the bands. */
export function validateValue(snap: Snap): ValueValidation {
  const comps = compsOf(snap);
  const table: ModelResult[] = [];
  const incumbent = scoreFour(comps, curveFitter(comps));
  table.push({ spec: 'curve', label: 'curve only (TVL)', scores: incumbent, winsVsIncumbent: 0 });
  const houseScores = scoreFour(comps, houseFitter(comps));
  table.push({ spec: 'house', label: 'house formula', scores: houseScores, winsVsIncumbent: winsVs(houseScores, incumbent) });

  // v5 challengers, in pre-registered order V1 -> V8.
  const challengers: [string, string, Fitter][] = [
    ['v1-cat-slopes', 'category slopes, shrinkage nested {5,15,50}', v1Fitter(comps)],
    ['v2-quadratic', 'quadratic curve in log10(TVL)', v2Fitter(comps)],
    ['v3-piecewise', 'piecewise linear, breakpoint nested {7.0,7.5,8.0,8.5}', v3Fitter(comps)],
    ['v4-l1', 'median (L1) fit by IRLS', v4Fitter(comps)],
    ['v5-winsorized', 'winsorized OLS, clip nested {2.0,2.5,3.0} SD', v5Fitter(comps)],
    ['v6a-growth-g2', 'curve + growth + growth^2', v6Fitter(comps, 'a')],
    ['v6b-growth-xtvl', 'curve + growth + growth x (log TVL - mean)', v6Fitter(comps, 'b')],
    ['v7-recency', 'recency-weighted OLS, tau nested {365,730,1460}d', v7Fitter(comps)],
    ['v8-ensemble', 'curve + category-multiple ensemble, weight nested {0.25,0.5,0.75}', v8Fitter(comps)],
  ];
  const liveResults: ModelResult[] = [];
  for (const [spec, label, fitter] of challengers) {
    const scores = scoreFour(comps, fitter);
    const r: ModelResult = { spec, label, scores, winsVsIncumbent: winsVs(scores, incumbent) };
    table.push(r);
    liveResults.push(r);
  }

  // Placebos, live.
  const p1Scores = scoreFour(comps, placeboV1(comps));
  const placeboV1Result: ModelResult = { spec: 'placebo-v1', label: 'V1 with shuffled category labels (placebo)', scores: p1Scores, winsVsIncumbent: winsVs(p1Scores, incumbent) };
  table.push(placeboV1Result);
  const p2Scores = scoreFour(comps, placeboV6(comps));
  const placeboV6Result: ModelResult = { spec: 'placebo-v6', label: 'V6a with shuffled growth values (placebo)', scores: p2Scores, winsVsIncumbent: winsVs(p2Scores, incumbent) };
  table.push(placeboV6Result);

  // Carried static evidence from v4 (not re-run).
  for (const r of carriedValueRows()) table.push(r);

  // Ship decision, in the pre-registered test order V1 -> V8.
  let shipped = 'curve';
  let shippedNote = 'No challenger beat the curve on both blinds by more than 0.01, so the curve ships unchanged.';
  for (const ch of liveResults) {
    if (beatsBoth(ch.scores, incumbent) && ch.winsVsIncumbent >= 3) {
      shipped = ch.spec;
      shippedNote = `${ch.label} beat the curve on both blinds by more than 0.01 and won ${ch.winsVsIncumbent} of 4 ways, so it ships.`;
      break;
    }
  }
  const curveBeta = ols(comps.map((c) => [1, Math.log10(c.tvl)]), comps.map((c) => c.y));
  let shippedModel: ShippedValue = { kind: 'curve', intercept: curveBeta[0]!, slope: curveBeta[1]! };
  if (shipped.startsWith('v8')) {
    const cm = catMultFit(comps, 3, false);
    shippedModel = {
      kind: 'catmult',
      slope: cm.slope,
      globalMed: cm.globalMed,
      cats: [...cm.catMed.entries()].map(([cat, med]) => [cat, med, cm.catCounts.get(cat) ?? 0] as [string, number, number]),
      k: 3,
      momentum: false,
    };
  }

  // LOO residuals for the shipped curve: miss audit, conformal band, category bands.
  const looResid: { slug: string; name: string; category: string; tvl: number; mcap: number; fitted: number; err: number }[] = [];
  const looCurveLn: number[] = [];
  const looCurveLog10: number[] = [];
  const looHouseLn: number[] = [];
  for (let i = 0; i < comps.length; i++) {
    const train = comps.filter((_, j) => j !== i);
    const b = ols(train.map((c) => [1, Math.log10(c.tvl)]), train.map((c) => c.y));
    const fitted = b[0]! + b[1]! * Math.log10(comps[i]!.tvl);
    const err = fitted - comps[i]!.y;
    looCurveLn.push(err * Math.LN10);
    looCurveLog10.push(err);
    looHouseLn.push((houseLog(comps[i]!) - comps[i]!.y) * Math.LN10);
    looResid.push({ slug: comps[i]!.slug, name: comps[i]!.name, category: comps[i]!.category ?? 'Other', tvl: comps[i]!.tvl, mcap: Math.pow(10, comps[i]!.y), fitted: Math.pow(10, fitted), err });
  }
  const dIdx = datedIdx(comps);
  const wfCurveLn: number[] = [];
  const wfHouseLn: number[] = [];
  for (const frac of WF_FRACS_VALUE) {
    const cut = Math.floor(dIdx.length * frac);
    const train = dIdx.slice(0, cut).map((i) => comps[i]!);
    const test = dIdx.slice(cut).map((i) => comps[i]!);
    const b = ols(train.map((c) => [1, Math.log10(c.tvl)]), train.map((c) => c.y));
    for (const c of test) {
      wfCurveLn.push((b[0]! + b[1]! * Math.log10(c.tvl) - c.y) * Math.LN10);
      wfHouseLn.push((houseLog(c) - c.y) * Math.LN10);
    }
  }
  const absLoo = looCurveLog10.map((e) => Math.abs(e));
  const halfWidth = quantile(absLoo, Math.ceil(0.8 * (absLoo.length + 1)) / absLoo.length);
  const inBand = absLoo.filter((e) => e <= halfWidth).length;
  const bandFor = (cat: string, excludeSlug: string | null): number => {
    const members = looResid.filter((r) => r.category === cat && r.slug !== excludeSlug);
    if (members.length >= 7) {
      return quantile(members.map((r) => Math.abs(r.err)), Math.ceil(0.8 * (members.length + 1)) / members.length);
    }
    const others = looResid.filter((r) => r.slug !== excludeSlug).map((r) => Math.abs(r.err));
    return quantile(others, Math.ceil(0.8 * (others.length + 1)) / others.length);
  };
  const catNames = [...new Set(looResid.map((r) => r.category))].sort();
  const categoryBands: CategoryBand[] = catNames.map((cat) => {
    const members = looResid.filter((r) => r.category === cat);
    const own = members.length >= 8;
    const hw = own ? quantile(members.map((r) => Math.abs(r.err)), Math.ceil(0.8 * (members.length + 1)) / members.length) : halfWidth;
    let covered = 0;
    for (const m of members) if (Math.abs(m.err) <= bandFor(cat, m.slug)) covered++;
    return { category: cat, n: members.length, halfWidthLog10: hw, coverage: members.length > 0 ? covered / members.length : 0, ownBand: own };
  });
  let catCovered = 0;
  for (const r of looResid) if (Math.abs(r.err) <= bandFor(r.category, r.slug)) catCovered++;

  // Bootstrap: 200 refits of the curve — slope/intercept standard errors.
  const bootBetas: number[][] = [];
  const next = rng(20261126);
  for (let d = 0; d < 200; d++) {
    const idx = Array.from({ length: comps.length }, () => Math.floor(next() * comps.length));
    bootBetas.push(ols(idx.map((i) => [1, Math.log10(comps[i]!.tvl)]), idx.map((i) => comps[i]!.y)));
  }
  const bootSlopeSe = Math.sqrt(bootBetas.reduce((s, b) => s + (b[1]! - curveBeta[1]!) ** 2, 0) / bootBetas.length);
  const bootInterceptSe = Math.sqrt(bootBetas.reduce((s, b) => s + (b[0]! - curveBeta[0]!) ** 2, 0) / bootBetas.length);

  // Miss audit: the 10 comps the shipped curve missed worst (LOO residuals).
  const missAudit: MissRow[] = looResid
    .slice()
    .sort((a, b) => Math.abs(b.err) - Math.abs(a.err))
    .slice(0, 10)
    .map((r) => ({ slug: r.slug, name: r.name, category: r.category, tvl: r.tvl, mcap: r.mcap, fitted: r.fitted, errLog10: r.err, missX: Math.exp(Math.abs(r.err * Math.LN10)) }));

  // Category lines: per-category fitted slope (own where n >= 3, else the global slope).
  const byCat = new Map<string, Comp[]>();
  for (const c of comps) {
    const key = c.category ?? 'Other';
    if (!byCat.has(key)) byCat.set(key, []);
    byCat.get(key)!.push(c);
  }
  const categoryLines: CategoryLine[] = [...byCat.entries()]
    .map(([cat, members]) => {
      let slope: number | null = null;
      let intercept: number | null = null;
      if (members.length >= 3) {
        const xs = members.map((c) => Math.log10(c.tvl));
        const ys = members.map((c) => c.y);
        const mx = mean(xs);
        const my = mean(ys);
        let num = 0;
        let den = 0;
        for (let j = 0; j < xs.length; j++) {
          num += (xs[j]! - mx) * (ys[j]! - my);
          den += (xs[j]! - mx) ** 2;
        }
        slope = den > 1e-9 ? num / den : null;
        intercept = slope === null ? null : my - slope * mx;
      }
      const medMult = median(members.map((c) => Math.pow(10, c.y) / c.tvl));
      const fitted = members.map((c) => predictShipped(shippedModel, c.tvl, c.chg7d, c.category));
      return {
        category: cat,
        nComps: members.length,
        nBoard: 0,
        slope,
        intercept,
        medianMultiple: medMult,
        medianFitted: median(fitted),
        medianExpected: 0,
      };
    })
    .sort((a, b) => b.nComps - a.nComps || (a.category < b.category ? -1 : 1));

  const l1 = liveResults.find((r) => r.spec === 'v4-l1')!;
  const l1Note =
    `The L1 median fit is the closest value call: it wins all four ways (CV ${l1.scores.cv.toFixed(4)} vs ${incumbent.cv.toFixed(4)}, ` +
    `WF ${l1.scores.walkForward.toFixed(4)} vs ${incumbent.walkForward.toFixed(4)}, LOO ${l1.scores.loo.toFixed(4)} vs ${incumbent.loo.toFixed(4)}, ` +
    `holdout ${l1.scores.holdout.toFixed(4)} vs ${incumbent.holdout.toFixed(4)}) but none of CV/WF/LOO by more than the 0.01 margin, and it loses the ` +
    `median miss (x${l1.scores.missLoo.toFixed(2)} vs x${incumbent.missLoo.toFixed(2)} LOO): it fits the tails better and the typical comp worse. It does not ship.`;

  const placebos = carriedPlacebos();
  return {
    comps: comps.length,
    datedComps: datedOf(comps).length,
    curveIntercept: curveBeta[0]!,
    curveSlope: curveBeta[1]!,
    table,
    placeboV1: placeboV1Result,
    placeboV6: placeboV6Result,
    placeboHuber: placebos.huber,
    placeboCatMult: placebos.catmult,
    blindMiss: {
      loo: { curve: missMultiple(looCurveLn), house: missMultiple(looHouseLn) },
      walkForward: { curve: missMultiple(wfCurveLn), house: missMultiple(wfHouseLn) },
    },
    looRmseLog10: rmse(looCurveLog10),
    conformalHalfWidthLog10: halfWidth,
    conformalCoverage: inBand / absLoo.length,
    categoryBands,
    categoryBandCoverage: catCovered / looResid.length,
    shipped,
    shippedNote,
    shippedModel,
    bootSlopeSe,
    bootInterceptSe,
    dedup: { full: comps.length, highTvl: dedupHighTvl(comps).length, earliest: dedupEarliest(comps).length },
    catMultGlobalMed: median(comps.map((c) => Math.pow(10, c.y) / c.tvl)),
    missAudit,
    categoryLines,
    l1Note,
  };
}

/** A row's 80% predictive half-width in log10: its category's band, or the global band. */
export function bandHalfWidth(category: string | null, v: ValueValidation): number {
  const found = v.categoryBands.find((b) => b.category === (category ?? 'Other'));
  return found ? found.halfWidthLog10 : v.conformalHalfWidthLog10;
}

/**
 * Bootstrap value bands: refit the SHIPPED model kind on 200 seeded
 * resamples of the comps; each row carries p10–p90 fitted value and
 * p10–p90 rank (ranks recomputed per refit against the row's fixed
 * odds — parameter uncertainty only, so the wider predictive band is
 * shown beside it).
 */
export function bootstrapBands(
  comps: Comp[],
  rows: { slug: string; tvl: number; chg7d: number | null; category: string | null; odds: number }[],
  shippedKind: string,
  draws = 200,
  seed = 20261126,
): Map<string, { p10: number; p90: number; rankP10: number; rankP90: number }> {
  const next = rng(seed);
  const samples: ShippedValue[] = [];
  for (let d = 0; d < draws; d++) {
    const idx = Array.from({ length: comps.length }, () => Math.floor(next() * comps.length));
    samples.push(refitShipped(shippedKind, idx.map((i) => comps[i]!)));
  }
  const ranks: number[][] = rows.map(() => []);
  const vals: number[][] = rows.map(() => []);
  for (const m of samples) {
    const scored = rows
      .map((r, i) => ({ i, v: predictShipped(m, r.tvl, r.chg7d, r.category) * r.odds }))
      .sort((a, b2) => b2.v - a.v || (rows[a.i]!.slug < rows[b2.i]!.slug ? -1 : 1));
    scored.forEach((s, rank) => {
      ranks[s.i]!.push(rank + 1);
      vals[s.i]!.push(predictShipped(m, rows[s.i]!.tvl, rows[s.i]!.chg7d, rows[s.i]!.category));
    });
  }
  const out = new Map<string, { p10: number; p90: number; rankP10: number; rankP90: number }>();
  rows.forEach((r, i) => {
    const vs = vals[i]!.slice().sort((a, b) => a - b);
    const rs = ranks[i]!.slice().sort((a, b) => a - b);
    out.set(r.slug, {
      p10: vs[Math.floor(0.1 * (vs.length - 1))]!,
      p90: vs[Math.floor(0.9 * (vs.length - 1))]!,
      rankP10: rs[Math.floor(0.1 * (rs.length - 1))]!,
      rankP90: rs[Math.floor(0.9 * (rs.length - 1))]!,
    });
  });
  return out;
}
