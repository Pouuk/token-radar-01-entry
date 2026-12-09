// Radar v6 — the value model and its held-out tests.
//
// The question the two-blind test answers: which terms earn their place
// in the price of a token that does not exist yet? Every candidate is
// fitted in log10 space on the snapshot's own live-token protocols (the
// comps), then scored held-out four ways — repeated 10-fold CV, a
// chronological walk-forward by listing date, leave-one-out, and a
// locked final chronological holdout — and a term ships only if it wins
// both blinds by more than the 0.01 noise margin AND wins at least 3 of
// the 4 ways AND (new in v6) does not lose the median miss on either
// blind. The four ways and the win rule are stated in the Method view
// before the results table, not fitted to the results.
//
// v6's one new challenger (pre-registered in scratch/PRE-REG.md): an
// L1 (median) curve + 7d growth — the two sub-margin wins on record
// (L1 alone, growth alone) combined. v4's challengers (Huber,
// category-multiple, one-per-ticker) are re-run as the reproduction
// battery; v3's failed challengers are not re-run.

import { clamp, dot, huber, l1, median, ols, quantile, ridge, rmse, rng, shuffled, solve } from './num.ts';
import { cvSplits, holdoutSplit, innerSplits, looSplits, pickNested, wfSplits, WF_FRACS_VALUE, type Split } from './folds.ts';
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

/** Index lists for the dated comps, in chronological order. */
function datedIdx(comps: Comp[]): number[] {
  return datedOf(comps).map((c) => comps.indexOf(c));
}

const growthOf = (c: Comp): number => growth(c.chg7d);
const lstOf = (c: Comp): number => (c.category === 'Liquid Staking' ? 1 : 0);

// ---- the OLS constructions: one row function per spec, one clamp rule ----

export type OlsSpec = 'curve' | 'fitted' | 'growth' | 'growthLst' | 'lst' | 'noGrowth';

export const OLS_SPECS: { spec: OlsSpec; label: string }[] = [
  { spec: 'curve', label: 'curve only (TVL)' },
  { spec: 'fitted', label: 'fitted (TVL + growth + age + LST)' },
  { spec: 'growth', label: 'TVL + growth' },
  { spec: 'growthLst', label: 'TVL + growth + LST' },
  { spec: 'lst', label: 'TVL + LST' },
  { spec: 'noGrowth', label: 'TVL + age + LST' },
];

type GrowthFn = (c: Comp) => number;

function olsRow(spec: OlsSpec, c: Comp, g: GrowthFn): number[] {
  const lt = Math.log10(c.tvl);
  const gv = g(c);
  const la = Math.log10(1 + ageOr(c.age));
  const ls = lstOf(c);
  switch (spec) {
    case 'curve':
      return [1, lt];
    case 'fitted':
      return [1, lt, gv, la, ls];
    case 'growth':
      return [1, lt, gv];
    case 'growthLst':
      return [1, lt, gv, ls];
    case 'lst':
      return [1, lt, ls];
    case 'noGrowth':
      return [1, lt, la, ls];
  }
}

/** Predict log10(market cap). Specs with a growth term clamp that term's contribution to ±0.60. */
function olsPredict(spec: OlsSpec, beta: number[], c: Comp, g: GrowthFn): number {
  const x = olsRow(spec, c, g);
  let v = dot(x, beta);
  if (spec === 'fitted' || spec === 'growth' || spec === 'growthLst') {
    const contrib = beta[2]! * g(c);
    v = v - contrib + clamp(contrib, -0.6, 0.6);
  }
  return v;
}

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
  beta: number[];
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

function olsFitter(spec: OlsSpec, comps: Comp[], g: GrowthFn): Fitter {
  return {
    fit: (train) => ols(train.map((i) => olsRow(spec, comps[i]!, g)), train.map((i) => comps[i]!.y)),
    err: (beta, i) => olsPredict(spec, beta as number[], comps[i]!, g) - comps[i]!.y,
  };
}

function houseFitter(comps: Comp[]): Fitter {
  return { fit: () => null, err: (_m, i) => houseLog(comps[i]!) - comps[i]!.y };
}

// ---- B. Huber robust fit (curve-only; delta nested) ----

const HUBER_DELTAS = [0.5, 0.75, 1.0, 1.5];

function huberCurveFitter(comps: Comp[]): Fitter {
  const row = (c: Comp): number[] => [1, Math.log10(c.tvl)];
  const fitWith = (train: number[], delta: number): number[] => huber(train.map((i) => row(comps[i]!)), train.map((i) => comps[i]!.y), delta).beta;
  return {
    fit: (train) => {
      const delta = pickNested(train, HUBER_DELTAS, fitWith, (beta, i) => dot(row(comps[i]!), beta as number[]) - comps[i]!.y) as number;
      return { beta: fitWith(train, delta), delta };
    },
    err: (m, i) => dot(row(comps[i]!), (m as { beta: number[] }).beta) - comps[i]!.y,
  };
}

/** Huber fit on the full comp set (delta nested on the full set, for the shipped coefficients). */
export function huberFull(comps: Comp[]): { beta: number[]; delta: number } {
  const row = (c: Comp): number[] => [1, Math.log10(c.tvl)];
  const all = Array.from({ length: comps.length }, (_, i) => i);
  const delta = pickNested(
    all,
    HUBER_DELTAS,
    (train, d) => huber(train.map((i) => row(comps[i]!)), train.map((i) => comps[i]!.y), d as number).beta,
    (beta, i) => dot(row(comps[i]!), beta as number[]) - comps[i]!.y,
  ) as number;
  return { beta: huber(all.map((i) => row(comps[i]!)), all.map((i) => comps[i]!.y), delta).beta, delta };
}

// ---- B (secondary). Huberised 3-signal ridge: log TVL + growth + log age ----

const RIDGE_K_GRID = [0.3, 1, 3, 10, 30, 100, 300, 1000];

function standardise(rows: number[][]): { means: number[]; sds: number[] } {
  const k = rows[0]!.length;
  const means = Array.from({ length: k }, (_, j) => rows.reduce((s, r) => s + r[j]!, 0) / rows.length);
  const sds = Array.from({ length: k }, (_, j) => {
    const v = Math.sqrt(rows.reduce((s, r) => s + (r[j]! - means[j]!) ** 2, 0) / rows.length);
    return v > 0 ? v : 1;
  });
  return { means, sds };
}

function ridgeRaw(c: Comp, g: GrowthFn): number[] {
  return [Math.log10(c.tvl), g(c), Math.log10(1 + ageOr(c.age))];
}

/** Weighted ridge: IRLS weights w with an L2 penalty k (intercept unpenalised). */
function wridge(X: number[][], y: number[], w: number[], k: number): number[] {
  const n = X[0]!.length;
  const A = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const b = new Array<number>(n).fill(0);
  for (let i = 0; i < X.length; i++) {
    for (let a = 0; a < n; a++) {
      b[a]! += w[i]! * X[i]![a]! * y[i]!;
      for (let c = 0; c < n; c++) A[a]![c]! += w[i]! * X[i]![a]! * X[i]![c]!;
    }
  }
  for (let a = 1; a < n; a++) A[a]![a]! += k;
  return solve(A, b);
}

function huberRidgeFitter(comps: Comp[], g: GrowthFn): Fitter {
  const delta = 1.0; // fixed: the Huber-curve's own delta range centres here; k is the nested parameter
  const design = (train: number[]): { means: number[]; sds: number[] } => {
    const raw = train.map((i) => ridgeRaw(comps[i]!, g));
    return standardise(raw);
  };
  const fitWith = (train: number[], k: number): { means: number[]; sds: number[]; beta: number[] } => {
    const { means, sds } = design(train);
    const X = train.map((i) => [1, ...ridgeRaw(comps[i]!, g).map((v, j) => (v - means[j]!) / sds[j]!)]);
    const y = train.map((i) => comps[i]!.y);
    let beta = ridge(X, y, k);
    for (let it = 0; it < 25; it++) {
      const w = X.map((row, j) => {
        const r = Math.abs(y[j]! - dot(row, beta));
        return r <= delta ? 1 : delta / r;
      });
      const next = wridge(X, y, w, k);
      let shift = 0;
      for (let j = 0; j < beta.length; j++) shift = Math.max(shift, Math.abs(next[j]! - beta[j]!));
      beta = next;
      if (shift < 1e-10) break;
    }
    return { means, sds, beta };
  };
  const predict = (m: { means: number[]; sds: number[]; beta: number[] }, c: Comp): number => {
    const z = [1, ...ridgeRaw(c, g).map((v, j) => (v - m.means[j]!) / m.sds[j]!)];
    let v = dot(z, m.beta);
    const contrib = m.beta[2]! * z[2]!;
    return v - contrib + clamp(contrib, -0.6, 0.6);
  };
  return {
    fit: (train) => {
      const k = pickNested(train, RIDGE_K_GRID, fitWith, (m, i) => predict(m as { means: number[]; sds: number[]; beta: number[] }, comps[i]!) - comps[i]!.y) as number;
      return fitWith(train, k);
    },
    err: (m, i) => predict(m as { means: number[]; sds: number[]; beta: number[] }, comps[i]!) - comps[i]!.y,
  };
}

// ---- C. Category-multiple value model (Abdududu formula, as published) ----
//
//   implied = TVL x category-median(mcap/TVL) shrunk toward the global
//   median with k=3 x (TVL/$100M)^(exponent-1) x bounded momentum 0.8-1.5
// In log space the exponent term turns the TVL factor into the curve's
// own slope, so the model is the curve plus a category-level shift plus
// a bounded momentum tilt. The medians, the global median and the
// exponent are all computed on the TRAINING comps of the fold — never
// on the comps being scored.

export interface CatMultModel {
  slope: number;
  globalMed: number;
  catMed: Map<string, number>;
  catCounts: Map<string, number>;
  k: number;
  momentum: boolean;
}

function catMultFit(train: Comp[], k: number, momentum: boolean): CatMultModel {
  const slope = ols(train.map((c) => [1, Math.log10(c.tvl)]), train.map((c) => c.y))[1]!;
  const ratios = train.map((c) => Math.pow(10, c.y) / c.tvl);
  const globalMed = median(ratios);
  const byCat = new Map<string, number[]>();
  for (const c of train) {
    const key = c.category ?? 'Other';
    const list = byCat.get(key) ?? [];
    list.push(Math.pow(10, c.y) / c.tvl);
    byCat.set(key, list);
  }
  const catMed = new Map<string, number>();
  const catCounts = new Map<string, number>();
  for (const [key, list] of byCat) {
    catMed.set(key, median(list));
    catCounts.set(key, list.length);
  }
  return { slope, globalMed, catMed, catCounts, k, momentum };
}

/** The shrunk category multiple: (n*med_cat + k*med_global)/(n+k), or the global median when the category is unseen in training. */
function catMultShrunk(m: CatMultModel, c: Comp): number {
  const key = c.category ?? 'Other';
  const medCat = m.catMed.get(key);
  if (medCat === undefined) return m.globalMed;
  const n = m.catCounts.get(key) ?? 0;
  return (n * medCat + m.k * m.globalMed) / (n + m.k);
}

function catMultPredict(m: CatMultModel, c: Comp): number {
  const mult = catMultShrunk(m, c);
  const mom = m.momentum ? clamp(1 + growth(c.chg7d), 0.8, 1.5) : 1;
  return Math.log10(c.tvl) + Math.log10(mult) + (m.slope - 1) * Math.log10(c.tvl / 100_000_000) + Math.log10(mom);
}

function catMultFitter(comps: Comp[], k: number, momentum: boolean): Fitter {
  return {
    fit: (train) => catMultFit(train.map((i) => comps[i]!), k, momentum),
    err: (m, i) => catMultPredict(m as CatMultModel, comps[i]!) - comps[i]!.y,
  };
}

// ---- F. One-per-ticker comp set ----

/** Dedup to one comp per ticker: keep the highest-TVL row per symbol (pre-registered primary rule). Tickers compare case-insensitively. */
export function dedupHighTvl(comps: Comp[]): Comp[] {
  const best = new Map<string, Comp>();
  for (const c of comps) {
    if (!c.symbol) continue;
    const key = c.symbol.toLowerCase();
    const cur = best.get(key);
    if (!cur || c.tvl > cur.tvl) best.set(key, c);
  }
  const kept = new Set(best.values());
  return comps.filter((c) => !c.symbol || kept.has(c));
}

/** Sensitivity rule: keep the earliest-listed row per ticker. */
export function dedupEarliest(comps: Comp[]): Comp[] {
  const best = new Map<string, Comp>();
  for (const c of comps) {
    if (!c.symbol) continue;
    const key = c.symbol.toLowerCase();
    const cur = best.get(key);
    if (!cur || (c.listedAt ?? '9999') < (cur.listedAt ?? '9999')) best.set(key, c);
  }
  const kept = new Set(best.values());
  return comps.filter((c) => !c.symbol || kept.has(c));
}

/** A random 127-comp subset (seeded) — the negative control for the dedup test. */
export function randomSubset(comps: Comp[], n: number, seed: number): Comp[] {
  return shuffled(comps, rng(seed)).slice(0, n);
}

// ---- v6. The single challenger: L1 (median) curve + 7d growth ----
//
// log10(mcap) = a + b*log10(TVL) + c*growth7d, fitted by L1. The growth
// term's contribution is clamped to +/-0.60, exactly as in the OLS
// growth specs, so the challenger is judged on the same footing. No
// tuning parameter, so no nesting: the L1 fit is deterministic given
// the training rows.

function l1GrowthRow(c: Comp, g: GrowthFn): number[] {
  return [1, Math.log10(c.tvl), g(c)];
}

function l1GrowthPredict(beta: number[], c: Comp, g: GrowthFn): number {
  const v = dot(l1GrowthRow(c, g), beta);
  const contrib = beta[2]! * g(c);
  return v - contrib + clamp(contrib, -0.6, 0.6);
}

function l1GrowthFitter(comps: Comp[], g: GrowthFn): Fitter {
  return {
    fit: (train) => l1(train.map((i) => l1GrowthRow(comps[i]!, g)), train.map((i) => comps[i]!.y)).beta,
    err: (beta, i) => l1GrowthPredict(beta as number[], comps[i]!, g) - comps[i]!.y,
  };
}

/** L1 + growth fit on the full comp set (the coefficients the Method view reports). */
export function l1GrowthFull(comps: Comp[]): number[] {
  return l1(comps.map((c) => l1GrowthRow(c, growthOf)), comps.map((c) => c.y)).beta;
}

/** The challenger's placebo: the same L1 fit with growth shuffled across comps (seed 4242). */
export function l1GrowthPlaceboComps(comps: Comp[]): Comp[] {
  const shuffledGrowth = shuffled(comps.map((c) => c.chg7d), rng(4242));
  return comps.map((c, i) => ({ ...c, chg7d: shuffledGrowth[i]! }));
}

// ---- the validation run: every construction, four ways, ship decision ----

export interface CategoryBand {
  category: string;
  n: number;
  halfWidthLog10: number;
  coverage: number;
  ownBand: boolean;
}

export interface ValueValidation {
  comps: number;
  datedComps: number;
  curveIntercept: number;
  curveSlope: number;
  /** Every construction tested, with its four-way scores. */
  table: ModelResult[];
  /** The placebo controls. */
  placeboHuber: ModelResult;
  placeboCatMult: ModelResult;
  /** Blind-miss multiples (median |log error| as x), LOO and walk-forward. */
  blindMiss: { loo: { curve: number; house: number }; walkForward: { curve: number; house: number } };
  looRmseLog10: number;
  conformalHalfWidthLog10: number;
  conformalCoverage: number;
  categoryBands: CategoryBand[];
  categoryBandCoverage: number;
  /** The shipped value model: 'curve' unless a challenger passed both rules. */
  shipped: string;
  shippedNote: string;
  /** The shipped model, as data (see ShippedValue). */
  shippedModel: ShippedValue;
  /** True when the shipped fit uses the deduped comp set. */
  shippedDeduped: boolean;
  /** Bootstrap (200 refits): slope/intercept standard errors. */
  bootSlopeSe: number;
  bootInterceptSe: number;
  /** Dedup detail: comp counts per rule. */
  dedup: { full: number; highTvl: number; earliest: number };
  /** Category-multiple detail: global median on the full set. */
  catMultGlobalMed: number;
  /** v6 challenger: L1 curve + 7d growth, its placebo, and the ship decision. */
  challenger: ModelResult;
  challengerPlacebo: ModelResult;
  challengerShips: boolean;
  challengerNote: string;
  /** Worst leave-one-out miss on the curve, as a multiple (the ceiling's tail). */
  worstMissLoo: number;
}

/** The shipped value model, as data the board and the dashboard can both read. */
export type ShippedValue =
  | { kind: 'curve'; intercept: number; slope: number }
  | { kind: 'huber'; intercept: number; slope: number; delta: number }
  | { kind: 'catmult'; slope: number; globalMed: number; cats: [string, number, number][]; k: number; momentum: boolean }
  | { kind: 'l1growth'; beta: number[] };

/** A row's fitted value (pre-odds) under the shipped model, in dollars. */
export function predictShipped(m: ShippedValue, tvl: number, chg7d: number | null, category: string | null): number {
  if (m.kind === 'curve' || m.kind === 'huber') return Math.pow(10, m.intercept + m.slope * Math.log10(Math.max(1, tvl)));
  if (m.kind === 'l1growth') {
    const g = growth(chg7d);
    const contrib = m.beta[2]! * g;
    return Math.pow(10, m.beta[0]! + m.beta[1]! * Math.log10(Math.max(1, tvl)) + clamp(contrib, -0.6, 0.6));
  }
  const key = category ?? 'Other';
  const found = m.cats.find(([c]) => c === key);
  const mult = found ? (found[2] * found[1] + m.k * m.globalMed) / (found[2] + m.k) : m.globalMed;
  const mom = m.momentum ? clamp(1 + growth(chg7d), 0.8, 1.5) : 1;
  return Math.pow(10, Math.log10(tvl) + Math.log10(mult) + (m.slope - 1) * Math.log10(tvl / 100_000_000) + Math.log10(mom));
}

/** Refit the shipped model kind on a (possibly resampled) comp set — the bootstrap's refit step. */
export function refitShipped(kind: string, sample: Comp[]): ShippedValue {
  const base = kind.startsWith('dedup') ? dedupHighTvl(sample) : sample;
  if (kind === 'huber') {
    const hb = huberFull(base);
    return { kind: 'huber', intercept: hb.beta[0]!, slope: hb.beta[1]!, delta: hb.delta };
  }
  if (kind === 'l1-growth') {
    return { kind: 'l1growth', beta: l1GrowthFull(base) };
  }
  if (kind === 'catmult-mom' || kind === 'catmult') {
    const cm = catMultFit(base, 3, kind === 'catmult-mom');
    return {
      kind: 'catmult',
      slope: cm.slope,
      globalMed: cm.globalMed,
      cats: [...cm.catMed.entries()].map(([cat, med]) => [cat, med, cm.catCounts.get(cat) ?? 0] as [string, number, number]),
      k: 3,
      momentum: kind === 'catmult-mom',
    };
  }
  const b = ols(base.map((c) => [1, Math.log10(c.tvl)]), base.map((c) => c.y));
  return { kind: 'curve', intercept: b[0]!, slope: b[1]! };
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

/** Run the whole value validation: every spec, the v4 challengers, the v6 challenger, the placebos, the bands. */
export function validateValue(snap: Snap): ValueValidation {
  const comps = compsOf(snap);
  const ownG: GrowthFn = growthOf;
  const table: ModelResult[] = [];
  const incumbent = scoreFour(comps, olsFitter('curve', comps, ownG));
  const incResult: ModelResult = { spec: 'curve', label: 'curve only (TVL)', scores: incumbent, winsVsIncumbent: 0, beta: [] };
  table.push(incResult);
  for (const s of OLS_SPECS.filter((x) => x.spec !== 'curve')) {
    const scores = scoreFour(comps, olsFitter(s.spec, comps, ownG));
    table.push({ spec: s.spec, label: s.label, scores, winsVsIncumbent: winsVs(scores, incumbent), beta: [] });
  }
  const houseScores = scoreFour(comps, houseFitter(comps));
  table.push({ spec: 'house', label: 'house formula', scores: houseScores, winsVsIncumbent: winsVs(houseScores, incumbent), beta: [] });

  // B. Huber curve-only (delta nested per outer fold).
  const huberScores = scoreFour(comps, huberCurveFitter(comps));
  const huberResult: ModelResult = { spec: 'huber', label: 'Huber curve (delta nested)', scores: huberScores, winsVsIncumbent: winsVs(huberScores, incumbent), beta: [] };
  table.push(huberResult);
  // B (secondary). Huberised 3-signal ridge.
  const huberRidgeScores = scoreFour(comps, huberRidgeFitter(comps, ownG));
  table.push({ spec: 'huber-ridge', label: 'Huber ridge (log TVL + growth + log age, nested k)', scores: huberRidgeScores, winsVsIncumbent: winsVs(huberRidgeScores, incumbent), beta: [] });

  // C. Category-multiple, momentum ON and OFF (k=3 pre-registered), plus the nested-k sensitivity.
  const cmOn = scoreFour(comps, catMultFitter(comps, 3, true));
  table.push({ spec: 'catmult-mom', label: 'category multiple k=3 + momentum', scores: cmOn, winsVsIncumbent: winsVs(cmOn, incumbent), beta: [] });
  const cmOff = scoreFour(comps, catMultFitter(comps, 3, false));
  table.push({ spec: 'catmult', label: 'category multiple k=3, no momentum', scores: cmOff, winsVsIncumbent: winsVs(cmOff, incumbent), beta: [] });
  const cmNested = scoreFour(comps, {
    fit: (train) => {
      const k = pickNested(
        train,
        [1, 3, 5, 10],
        (tr, kk) => catMultFit(tr.map((i) => comps[i]!), kk as number, true),
        (m, i) => catMultPredict(m as CatMultModel, comps[i]!) - comps[i]!.y,
      ) as number;
      return catMultFit(train.map((i) => comps[i]!), k, true);
    },
    err: (m, i) => catMultPredict(m as CatMultModel, comps[i]!) - comps[i]!.y,
  });
  table.push({ spec: 'catmult-nested-k', label: 'category multiple, k nested {1,3,5,10} + momentum', scores: cmNested, winsVsIncumbent: winsVs(cmNested, incumbent), beta: [] });

  // Placebos: Huber on permuted market caps; category-multiple on shuffled category labels.
  const permuted = comps.map((c, i) => ({ ...c, y: comps[(i + 37) % comps.length]!.y }));
  const placeboHuber = scoreFour(permuted, huberCurveFitter(permuted));
  const shuffledCats = shuffled(comps.map((c) => c.category), rng(99));
  const catShuffled = comps.map((c, i) => ({ ...c, category: shuffledCats[i]! }));
  const placeboCat = scoreFour(catShuffled, catMultFitter(catShuffled, 3, true));

  // F. One-per-ticker: paired scoring on identical folds/test sets.
  const deduped = dedupHighTvl(comps);
  const dedupSet = new Set(deduped.map((c) => c.slug));
  const dedupFitter: Fitter = {
    fit: (train) => {
      const tr = train.filter((i) => dedupSet.has(comps[i]!.slug));
      return ols(tr.map((i) => [1, Math.log10(comps[i]!.tvl)]), tr.map((i) => comps[i]!.y));
    },
    err: (beta, i) => beta[0]! + beta[1]! * Math.log10(comps[i]!.tvl) - comps[i]!.y,
  };
  const dedupScores = scoreFour(comps, dedupFitter);
  const dedupResult: ModelResult = { spec: 'dedup-127', label: 'curve on 127 one-per-ticker comps (highest TVL)', scores: dedupScores, winsVsIncumbent: winsVs(dedupScores, incumbent), beta: [] };
  table.push(dedupResult);
  // F sensitivity: earliest-listed rule, same paired folds.
  const dedupEarly = dedupEarliest(comps);
  const earlySet = new Set(dedupEarly.map((c) => c.slug));
  const earlyScores = scoreFour(comps, {
    fit: (train) => {
      const tr = train.filter((i) => earlySet.has(comps[i]!.slug));
      return ols(tr.map((i) => [1, Math.log10(comps[i]!.tvl)]), tr.map((i) => comps[i]!.y));
    },
    err: (beta, i) => beta[0]! + beta[1]! * Math.log10(comps[i]!.tvl) - comps[i]!.y,
  });
  table.push({ spec: 'dedup-127-earliest', label: 'curve on 127 one-per-ticker comps (earliest listed)', scores: earlyScores, winsVsIncumbent: winsVs(earlyScores, incumbent), beta: [] });
  // F negative control: a random 127-comp subset must not beat the curve.
  const random127 = randomSubset(comps, 127, 20261206);
  const randomSet = new Set(random127.map((c) => c.slug));
  const randomScores = scoreFour(comps, {
    fit: (train) => {
      const tr = train.filter((i) => randomSet.has(comps[i]!.slug));
      return ols(tr.map((i) => [1, Math.log10(comps[i]!.tvl)]), tr.map((i) => comps[i]!.y));
    },
    err: (beta, i) => beta[0]! + beta[1]! * Math.log10(comps[i]!.tvl) - comps[i]!.y,
  });
  table.push({ spec: 'dedup-127-random', label: 'curve on a random 127-comp subset (negative control)', scores: randomScores, winsVsIncumbent: winsVs(randomScores, incumbent), beta: [] });

  // v6. The single challenger: L1 curve + 7d growth, same four ways.
  const challScores = scoreFour(comps, l1GrowthFitter(comps, ownG));
  const challBeta = l1GrowthFull(comps);
  const challenger: ModelResult = { spec: 'l1-growth', label: 'L1 curve + 7d growth (median regression)', scores: challScores, winsVsIncumbent: winsVs(challScores, incumbent), beta: challBeta };
  table.push(challenger);
  const placeboComps = l1GrowthPlaceboComps(comps);
  const placeboChall = scoreFour(placeboComps, l1GrowthFitter(placeboComps, ownG));
  const challengerPlacebo: ModelResult = { spec: 'placebo-l1-growth', label: 'L1 curve + shuffled growth (placebo)', scores: placeboChall, winsVsIncumbent: winsVs(placeboChall, incumbent), beta: [] };

  // Ship decision, in the pre-registered test order B -> C -> F, then the v6 challenger.
  let shipped = 'curve';
  let shippedNote = 'No challenger beat the curve on both blinds by more than 0.01, so the curve ships unchanged.';
  let shippedDeduped = false;
  const challengers = [huberResult, table.find((t) => t.spec === 'catmult-mom')!, table.find((t) => t.spec === 'catmult')!, dedupResult];
  for (const ch of challengers) {
    if (beatsBoth(ch.scores, incumbent) && ch.winsVsIncumbent >= 3) {
      shipped = ch.spec;
      shippedNote = `${ch.label} beat the curve on both blinds by more than 0.01 and won ${ch.winsVsIncumbent} of 4 ways, so it ships.`;
      shippedDeduped = ch.spec === 'dedup-127';
      break;
    }
  }
  // The v6 challenger, judged by its own pre-registered rule: both
  // blinds by >0.01, 3+ of 4 ways, and the median-miss veto (it must
  // not lose the median miss on LOO or on walk-forward).
  const vetoOk = challenger.scores.missLoo <= incumbent.missLoo && challenger.scores.missWf <= incumbent.missWf;
  const challengerShips =
    shipped === 'curve' && beatsBoth(challenger.scores, incumbent) && challenger.winsVsIncumbent >= 3 && vetoOk;
  let challengerNote: string;
  if (challengerShips) {
    shipped = 'l1-growth';
    shippedNote = 'L1 curve + 7d growth beat the curve on both blinds by more than 0.01, won 3+ of 4 ways, and did not lose the median miss on either blind, so it ships.';
    challengerNote = 'Ships: beats the curve on both blinds by >0.01, wins 3+ of 4 ways, and passes the median-miss veto.';
  } else if (!beatsBoth(challenger.scores, incumbent)) {
    challengerNote = `Does not ship: it must beat the curve (CV ${incumbent.cv.toFixed(4)} / WF ${incumbent.walkForward.toFixed(4)}) on both blinds by more than 0.01.`;
  } else if (!vetoOk) {
    challengerNote = `Does not ship: it wins both blinds on RMSE but loses the median miss (LOO x${challenger.scores.missLoo.toFixed(2)} vs curve x${incumbent.missLoo.toFixed(2)}, WF x${challenger.scores.missWf.toFixed(2)} vs x${incumbent.missWf.toFixed(2)}) — the median-miss veto.`;
  } else {
    challengerNote = `Does not ship: it wins both blinds by >0.01 but wins only ${challenger.winsVsIncumbent} of 4 ways (needs 3).`;
  }

  // The shipped model, as data the board and the dashboard can both
  // read: a curve (or Huber curve) is two coefficients; a
  // category-multiple model is its slope, its global median and its
  // per-category medians with counts; the L1 challenger is its three
  // coefficients.
  const shipComps = shippedDeduped ? deduped : comps;
  const curveBeta = ols(comps.map((c) => [1, Math.log10(c.tvl)]), comps.map((c) => c.y));
  let shippedModel: ShippedValue;
  if (shipped === 'huber') {
    const hb = huberFull(shipComps);
    shippedModel = { kind: 'huber', intercept: hb.beta[0]!, slope: hb.beta[1]!, delta: hb.delta };
  } else if (shipped === 'l1-growth') {
    shippedModel = { kind: 'l1growth', beta: l1GrowthFull(shipComps) };
  } else if (shipped === 'catmult-mom' || shipped === 'catmult') {
    const cm = catMultFit(shipComps, 3, shipped === 'catmult-mom');
    shippedModel = {
      kind: 'catmult',
      slope: cm.slope,
      globalMed: cm.globalMed,
      cats: [...cm.catMed.entries()].map(([cat, med]) => [cat, med, cm.catCounts.get(cat) ?? 0] as [string, number, number]),
      k: 3,
      momentum: shipped === 'catmult-mom',
    };
  } else {
    const b = ols(shipComps.map((c) => [1, Math.log10(c.tvl)]), shipComps.map((c) => c.y));
    shippedModel = { kind: 'curve', intercept: b[0]!, slope: b[1]! };
  }

  // Leave-one-out for the shipped curve and the house: refit per comp.
  const looCurveLn: number[] = [];
  const looCurveLog10: number[] = [];
  const looHouseLn: number[] = [];
  const looResid: { slug: string; category: string; err: number }[] = [];
  for (let i = 0; i < comps.length; i++) {
    const train = comps.filter((_, j) => j !== i);
    const b = ols(train.map((c) => [1, Math.log10(c.tvl)]), train.map((c) => c.y));
    const err = b[0]! + b[1]! * Math.log10(comps[i]!.tvl) - comps[i]!.y;
    looCurveLn.push(err * Math.LN10);
    looCurveLog10.push(err);
    looHouseLn.push((houseLog(comps[i]!) - comps[i]!.y) * Math.LN10);
    looResid.push({ slug: comps[i]!.slug, category: comps[i]!.category ?? 'Other', err });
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
  // Conformal 80% band from the LOO residuals, finite-sample corrected.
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
    const hw = own
      ? quantile(members.map((r) => Math.abs(r.err)), Math.ceil(0.8 * (members.length + 1)) / members.length)
      : halfWidth;
    let covered = 0;
    for (const m of members) if (Math.abs(m.err) <= bandFor(cat, m.slug)) covered++;
    return { category: cat, n: members.length, halfWidthLog10: hw, coverage: members.length > 0 ? covered / members.length : 0, ownBand: own };
  });
  let catCovered = 0;
  for (const r of looResid) if (Math.abs(r.err) <= bandFor(r.category, r.slug)) catCovered++;

  // Bootstrap: 200 refits of the curve on resampled comps — slope/intercept standard errors.
  const bootBetas: number[][] = [];
  const next = rng(20261126);
  for (let d = 0; d < 200; d++) {
    const idx = Array.from({ length: comps.length }, () => Math.floor(next() * comps.length));
    bootBetas.push(ols(idx.map((i) => [1, Math.log10(comps[i]!.tvl)]), idx.map((i) => comps[i]!.y)));
  }
  const bootSlopeSe = Math.sqrt(bootBetas.reduce((s, b) => s + (b[1]! - curveBeta[1]!) ** 2, 0) / bootBetas.length);
  const bootInterceptSe = Math.sqrt(bootBetas.reduce((s, b) => s + (b[0]! - curveBeta[0]!) ** 2, 0) / bootBetas.length);

  return {
    comps: comps.length,
    datedComps: datedOf(comps).length,
    curveIntercept: curveBeta[0]!,
    curveSlope: curveBeta[1]!,
    table,
    placeboHuber: { spec: 'placebo-huber', label: 'Huber on permuted market caps (placebo)', scores: placeboHuber, winsVsIncumbent: winsVs(placeboHuber, incumbent), beta: [] },
    placeboCatMult: { spec: 'placebo-catmult', label: 'category multiple on shuffled categories (placebo)', scores: placeboCat, winsVsIncumbent: winsVs(placeboCat, incumbent), beta: [] },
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
    shippedDeduped,
    bootSlopeSe,
    bootInterceptSe,
    dedup: { full: comps.length, highTvl: deduped.length, earliest: dedupEarly.length },
    catMultGlobalMed: median(comps.map((c) => Math.pow(10, c.y) / c.tvl)),
    challenger,
    challengerPlacebo,
    challengerShips,
    challengerNote,
    worstMissLoo: Math.max(...looCurveLn.map((e) => Math.exp(Math.abs(e)))),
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

/** A protocol-shaped object the dashboard can recompute from (same fields as a comp). */
export function asComp(p: Proto, asOf: string): Comp {
  return {
    slug: p.slug,
    name: p.name,
    category: p.category,
    symbol: p.symbol,
    tvl: p.tvl,
    chg7d: p.chg7d,
    age: ageDays(asOf, p.listedAt),
    listedAt: p.listedAt,
    y: NaN,
  };
}
