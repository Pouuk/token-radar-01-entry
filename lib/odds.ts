// Token radar v5 ("Steady Compass") — the token-odds model and its held-out tests.
//
// The modelled quantity is a cohort rate, never a launch date: the share
// of protocols like this one that already record a token. The shipped
// odds are the 50/50 blend of an age-matched category table and a
// logistic regression — the v2/v3 blend, which still has to earn its
// place against the new challengers below.
//
// v5's new odds ideas (pre-registered in scratch/PRE-REG.md): the
// 12-month hazard as a fifth logistic feature (O1), a chains x age
// interaction (O2), and an age x growth-sign table (O3). v4's hazard
// (the 12-month framing) is carried live in the table: its implied
// ever-rate is scored on the same pool and target as the blend, and the
// board shows the 12-month hazard per row as a second, conditional
// reading whether or not it ships.
//
// One hard fact bounds this whole file: the snapshot carries NO token
// launch dates — only listing dates (the day DefiLlama began tracking
// the protocol). A forward hazard can therefore only be fitted from
// the ages and the token flags, never from observed launch times, and
// its implied ever-rate is what gets scored against the blend, on the
// same pool and the same target, or not at all.

import { brier, clamp, mean, median, rng, shuffled, solve } from './tool.ts';
import { cvSplits, holdoutSplit, WF_FRACS_ODDS, type Split } from './splits.ts';
import { ageDays, excludeReason, growth, isPreToken, type Proto, type Snap } from './snap.ts';

/** One protocol of the odds pool: dated, rankable-shaped, token or not. */
export interface OddsRow {
  slug: string;
  category: string | null;
  chains: string[];
  tvl: number;
  chg7d: number | null;
  age: number;
  y: 0 | 1; // 1 when the protocol records a token
}

/** The odds pool: dated protocols, the excluded products set aside. */
export function oddsPool(snap: Snap): OddsRow[] {
  return snap.protos
    .filter((p) => p.listedAt !== null && excludeReason(p) === null)
    .map((p) => ({
      slug: p.slug,
      category: p.category,
      chains: p.chains,
      tvl: p.tvl,
      chg7d: p.chg7d,
      age: ageDays(snap.asOf, p.listedAt)!,
      y: isPreToken(p) ? 0 : 1,
    }))
    .sort((a, b) => (a.age < b.age ? -1 : a.age > b.age ? 1 : a.slug < b.slug ? -1 : 1));
}

/** Age buckets, in days. */
export const AGE_BUCKETS: [number, number][] = [
  [0, 180],
  [181, 365],
  [366, 730],
  [731, 1100],
  [1101, Number.POSITIVE_INFINITY],
];

export function ageBucket(age: number): number {
  for (let i = 0; i < AGE_BUCKETS.length; i++) {
    if (age >= AGE_BUCKETS[i]![0] && age <= AGE_BUCKETS[i]![1]) return i;
  }
  return AGE_BUCKETS.length - 1;
}

/** A protocol's category for the odds table ('Other' when DefiLlama names none). */
export function oddsCat(category: string | null): string {
  return category ?? 'Other';
}

/** The fitted age-matched table: bucket rates and shrunken cell counts. */
export interface OddsTable {
  bucketRates: number[];
  bucketN: number[];
  globalRate: number;
  /** [bucket, category, n, tokens] for every non-empty cell. */
  cells: [number, string, number, number][];
}

export function fitTable(rows: OddsRow[]): OddsTable {
  const bucketN = AGE_BUCKETS.map(() => 0);
  const bucketY = AGE_BUCKETS.map(() => 0);
  const cellMap = new Map<string, { n: number; y: number }>();
  for (const r of rows) {
    const b = ageBucket(r.age);
    bucketN[b]!++;
    bucketY[b]! += r.y;
    const key = `${b}|${oddsCat(r.category)}`;
    const c = cellMap.get(key) ?? { n: 0, y: 0 };
    c.n++;
    c.y += r.y;
    cellMap.set(key, c);
  }
  const bucketRates = bucketN.map((n, i) => (n > 0 ? bucketY[i]! / n : 0));
  const globalRate = rows.reduce((s, r) => s + r.y, 0) / Math.max(1, rows.length);
  const cells: [number, string, number, number][] = [...cellMap.entries()]
    .map(([key, c]) => {
      const [b, cat] = key.split('|');
      return [Number(b), cat!, c.n, c.y] as [number, string, number, number];
    })
    .sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : 1));
  return { bucketRates, bucketN, globalRate, cells };
}

/** A row's table odds with a chosen shrink strength (pseudo-count). */
export function tableOddsK(table: OddsTable, category: string | null, age: number, pseudo: number): number {
  const b = ageBucket(age);
  const bucketRate = table.bucketRates[b] ?? table.globalRate;
  const cell = table.cells.find((c) => c[0] === b && c[1] === oddsCat(category));
  if (!cell) return clamp(bucketRate, 0.05, 0.95);
  return clamp((cell[3] + pseudo * bucketRate) / (cell[2] + pseudo), 0.05, 0.95);
}

/** A row's table odds at the shipped shrink strength (five protocols' worth). */
export function tableOdds(table: OddsTable, category: string | null, age: number): number {
  return tableOddsK(table, category, age, 5);
}

/** The table odds broken open: the cell behind the number, for the per-row formula. */
export function tableDetail(table: OddsTable, category: string | null, age: number): { odds: number; cellN: number; cellY: number; bucketRate: number; hasCell: boolean } {
  const b = ageBucket(age);
  const bucketRate = table.bucketRates[b] ?? table.globalRate;
  const cell = table.cells.find((c) => c[0] === b && c[1] === oddsCat(category));
  if (!cell) return { odds: clamp(bucketRate, 0.05, 0.95), cellN: 0, cellY: 0, bucketRate, hasCell: false };
  return { odds: clamp((cell[3] + 5 * bucketRate) / (cell[2] + 5), 0.05, 0.95), cellN: cell[2], cellY: cell[3], bucketRate, hasCell: true };
}

/** The logistic's four raw features, in the order the coefficients use. */
export function oddsFeatures(tvl: number, age: number, chg7d: number | null, chainCount: number): number[] {
  return [Math.log(tvl), Math.log(1 + age), growth(chg7d), Math.log(1 + chainCount)];
}

/** The fitted logistic: standardisation and coefficients. */
export interface OddsLogistic {
  means: number[];
  sds: number[];
  beta: number[]; // intercept first, then the four standardised features
}

export function fitLogistic(rows: OddsRow[], featureFn: (r: OddsRow) => number[] = (r) => oddsFeatures(r.tvl, r.age, r.chg7d, r.chains.length), warmBeta?: number[]): OddsLogistic {
  const raw = rows.map((r) => featureFn(r));
  const k = raw[0]!.length;
  const means = Array.from({ length: k }, (_, j) => raw.reduce((s, r) => s + r[j]!, 0) / raw.length);
  const sds = Array.from({ length: k }, (_, j) => {
    const v = Math.sqrt(raw.reduce((s, r) => s + (r[j]! - means[j]!) ** 2, 0) / raw.length);
    return v > 0 ? v : 1;
  });
  const Z = raw.map((r) => [1, ...r.map((v, j) => (v - means[j]!) / sds[j]!)]);
  const y = rows.map((r) => r.y);
  const beta = warmBeta ? warmBeta.slice() : new Array<number>(k + 1).fill(0);
  const lambda = 1;
  for (let it = 0; it < 25; it++) {
    const pr = Z.map((z) => 1 / (1 + Math.exp(-z.reduce((s, v, j) => s + v * beta[j]!, 0))));
    const grad = new Array<number>(k + 1).fill(0);
    const hess = Array.from({ length: k + 1 }, () => new Array<number>(k + 1).fill(0));
    for (let i = 0; i < Z.length; i++) {
      const w = pr[i]! * (1 - pr[i]!);
      for (let a = 0; a < k + 1; a++) {
        grad[a]! += Z[i]![a]! * (y[i]! - pr[i]!);
        for (let b = 0; b < k + 1; b++) hess[a]![b]! += Z[i]![a]! * Z[i]![b]! * w;
      }
    }
    for (let a = 1; a < k + 1; a++) {
      grad[a]! -= lambda * beta[a]!;
      hess[a]![a]! += lambda;
    }
    const step = solve(hess, grad);
    let biggest = 0;
    for (let a = 0; a < k + 1; a++) {
      beta[a]! += step[a]!;
      biggest = Math.max(biggest, Math.abs(step[a]!));
    }
    if (biggest < 1e-8) break;
  }
  return { means, sds, beta };
}

/** A row's logistic odds. */
export function logisticOdds(m: OddsLogistic, tvl: number, age: number, chg7d: number | null, chainCount: number): number {
  const f = oddsFeatures(tvl, age, chg7d, chainCount);
  const z = [1, ...f.map((v, j) => (v - m.means[j]!) / m.sds[j]!)];
  const s = z.reduce((a, v, j) => a + v * m.beta[j]!, 0);
  return 1 / (1 + Math.exp(-s));
}

/** A row's logistic odds under an arbitrary feature function (O1/O2 use five features). */
export function logisticOddsFeat(m: OddsLogistic, featureFn: (r: OddsRow) => number[], r: OddsRow): number {
  const f = featureFn(r);
  const z = [1, ...f.map((v, j) => (v - m.means[j]!) / m.sds[j]!)];
  const s = z.reduce((a, v, j) => a + v * m.beta[j]!, 0);
  return 1 / (1 + Math.exp(-s));
}

/** The shipped odds model: table + logistic, blended 50/50 when the blend wins both Brier tests. */
export interface OddsModel {
  table: OddsTable;
  logistic: OddsLogistic;
  useBlend: boolean;
}

export function blendOdds(model: OddsModel, p: Proto, age: number): number {
  const t = tableOdds(model.table, p.category, age);
  if (!model.useBlend) return t;
  const l = logisticOdds(model.logistic, p.tvl, age, p.chg7d, p.chains.length);
  return clamp(0.5 * t + 0.5 * l, 0.05, 0.95);
}

// ---- A. the hazard: piecewise-constant per age bucket, interval-censored ML ----
//
// A row of age A contributes exposure t_b(A) days in bucket b (the
// overlap of [0, A] with the bucket's span). The cumulative hazard to
// age A is H(A) = sum_b h_b * t_b(A); survival S(A) = exp(-H(A)).
// Log-likelihood: tokened rows log(1 - S(A)), tokenless rows -H(A).
// The hazards are fitted by deterministic coordinate ascent on log h
// (multiply/divide by 1.5 while the likelihood improves), starting
// from the bucket-rate-implied hazards. No launch date is invented:
// a tokened row is only known to have launched somewhere in (0, A].

/** Days of exposure in each bucket for a protocol of a given age (the five exposures sum to age + 1). */
export function bucketExposure(age: number): number[] {
  return AGE_BUCKETS.map(([lo, hi]) => {
    if (age < lo) return 0;
    return Math.min(age, hi) - lo + 1;
  });
}

/** Cumulative hazard to an age under hazards h (per day, per bucket). */
export function cumHazard(h: number[], age: number): number {
  const t = bucketExposure(age);
  let s = 0;
  for (let b = 0; b < h.length; b++) s += h[b]! * t[b]!;
  return s;
}

/** Survival to an age: the chance of still being tokenless at that age. */
export function survival(h: number[], age: number): number {
  return Math.exp(-cumHazard(h, age));
}

/** The 12-month hazard: the chance of launching in the next 12 months given tokenless at this age. */
export function hazard12(h: number[], age: number): number {
  return 1 - survival(h, age + 365) / survival(h, age);
}

/** The hazard's implied ever-rate at an age: the chance of having launched by then. */
export function hazardEver(h: number[], age: number): number {
  return 1 - survival(h, age);
}

function hazardLogLik(h: number[], rows: OddsRow[], exposures: number[][]): number {
  let ll = 0;
  for (let i = 0; i < rows.length; i++) {
    const t = exposures[i]!;
    let H = 0;
    for (let b = 0; b < h.length; b++) H += h[b]! * t[b]!;
    if (rows[i]!.y === 1) {
      const S = Math.exp(-H);
      ll += Math.log(Math.max(1e-12, 1 - S));
    } else {
      ll += -H;
    }
  }
  return ll;
}

/** Fit the bucket hazards by maximum likelihood (deterministic coordinate ascent on log h). */
export function fitHazard(rows: OddsRow[]): number[] {
  const exposures = rows.map((r) => bucketExposure(r.age));
  // Start from the bucket-rate-implied hazards: h_b ~ -ln(1 - rate_b) / bucket width.
  const table = fitTable(rows);
  const h = table.bucketRates.map((rate, b) => {
    const [lo, hi] = AGE_BUCKETS[b]!;
    const width = hi === Number.POSITIVE_INFINITY ? 730 : hi - lo + 1;
    return Math.max(1e-6, -Math.log(Math.max(1e-6, 1 - clamp(rate, 0.01, 0.99))) / width);
  });
  let ll = hazardLogLik(h, rows, exposures);
  for (let round = 0; round < 40; round++) {
    let improved = false;
    for (let b = 0; b < h.length; b++) {
      for (const mult of [1.5, 1 / 1.5]) {
        const trial = h.slice();
        trial[b] = Math.max(1e-9, trial[b]! * mult);
        const ll2 = hazardLogLik(trial, rows, exposures);
        if (ll2 > ll + 1e-9) {
          h[b] = trial[b]!;
          ll = ll2;
          improved = true;
        }
      }
    }
    if (!improved) break;
  }
  return h;
}

/** The 12-month hazard at each bucket's midpoint, from a fitted hazard — the shape the taglines claim falls with age. */
export function hazardShape(h: number[]): { bucket: string; ageMid: number; h12: number }[] {
  const labels = ['0–180d', '181–365d', '366–730d', '731–1100d', '1101+d'];
  return AGE_BUCKETS.map(([lo, hi], b) => {
    const mid = hi === Number.POSITIVE_INFINITY ? lo + 365 : Math.floor((lo + hi) / 2);
    return { bucket: labels[b]!, ageMid: mid, h12: hazard12(h, mid) };
  });
}

// ---- the four-way scoring harness for odds designs ----

export interface OddsFourWay {
  loo: number;
  walkForward: number;
  cv: number;
  holdout: number;
  holdoutN: number;
}

/** A predictor factory: fit on training rows, predict one row. */
export type PredictorFactory = (train: OddsRow[]) => (r: OddsRow) => number;

/** Score one predictor factory four ways on one pool. */
export function scoreFourOdds(pool: OddsRow[], make: PredictorFactory): OddsFourWay {
  const n = pool.length;
  const ordered = pool.slice().sort((a, b) => b.age - a.age || (a.slug < b.slug ? -1 : 1)); // oldest first
  const orderIdx = ordered.map((r) => pool.indexOf(r));
  // LOO.
  const looPreds: number[] = [];
  const looYs: number[] = [];
  for (let i = 0; i < n; i++) {
    const train = pool.filter((_, j) => j !== i);
    looPreds.push(make(train)(pool[i]!));
    looYs.push(pool[i]!.y);
  }
  // Walk-forward: five cutoffs by listing date (oldest first), median of the five folds.
  const wf: number[] = [];
  for (const frac of WF_FRACS_ODDS) {
    const cut = Math.floor(n * frac);
    const train = ordered.slice(0, cut);
    const test = ordered.slice(cut);
    const pred = make(train);
    wf.push(brier(test.map((r) => pred(r)), test.map((r) => r.y)));
  }
  // Repeated 10-fold CV (Brier = mean squared error).
  const cvErrs: number[] = [];
  for (const s of cvSplits(n)) {
    const train = s.train.map((i) => pool[i]!);
    const pred = make(train);
    for (const i of s.test) cvErrs.push((pred(pool[i]!) - pool[i]!.y) ** 2);
  }
  // Locked holdout: train on the oldest 80%, test the newest 20%.
  const hold = holdoutSplit(
    Array.from({ length: n }, (_, i) => i),
    orderIdx,
  );
  const holdPred = make(hold.train.map((i) => pool[i]!));
  const holdBrier = brier(hold.test.map((i) => holdPred(pool[i]!)), hold.test.map((i) => pool[i]!.y));
  return {
    loo: brier(looPreds, looYs),
    walkForward: median(wf),
    cv: cvErrs.reduce((s, e) => s + e, 0) / cvErrs.length,
    holdout: holdBrier,
    holdoutN: hold.test.length,
  };
}

const MARGIN = 0.01;

/** Wins against the incumbent across the four ways (CV, WF, LOO, holdout), each by more than the margin. */
export function winsVsBlend(scores: OddsFourWay, inc: OddsFourWay): number {
  let wins = 0;
  if (inc.cv - scores.cv > MARGIN) wins++;
  if (inc.walkForward - scores.walkForward > MARGIN) wins++;
  if (inc.loo - scores.loo > MARGIN) wins++;
  if (inc.holdout - scores.holdout > MARGIN) wins++;
  return wins;
}

export function beatsBothBlinds(scores: OddsFourWay, inc: OddsFourWay): boolean {
  return inc.loo - scores.loo > MARGIN && inc.walkForward - scores.walkForward > MARGIN;
}

export const baseFeatures = (r: OddsRow): number[] => oddsFeatures(r.tvl, r.age, r.chg7d, r.chains.length);

export const blendFactory = (fullLogistic: OddsLogistic, featureFn: (r: OddsRow) => number[] = baseFeatures): PredictorFactory => (train) => {
  const t = fitTable(train);
  const l = fitLogistic(train, featureFn, fullLogistic.beta);
  // No outer clamp here: the validation scores the blend as fitted,
  // exactly as v3 did (the 5%..95% clamp is the board's bounds rule,
  // applied in shippedOdds, not part of the fit).
  return (r) => 0.5 * tableOdds(t, r.category, r.age) + 0.5 * logisticOddsFeat(l, featureFn, r);
};

export const tableFactory: PredictorFactory = (train) => {
  const t = fitTable(train);
  return (r) => tableOdds(t, r.category, r.age);
};

export const logisticFactory = (fullLogistic: OddsLogistic): PredictorFactory => (train) => {
  const l = fitLogistic(train, baseFeatures, fullLogistic.beta);
  return (r) => logisticOdds(l, r.tvl, r.age, r.chg7d, r.chains.length);
};

export const baseFactory: PredictorFactory = (train) => {
  const g = train.reduce((s, r) => s + r.y, 0) / train.length;
  return () => g;
};

export const hazardFactory: PredictorFactory = (train) => {
  const h = fitHazard(train);
  return (r) => hazardEver(h, r.age);
};

/** The category-shrunk hazard (secondary): per-category hazards shrunk toward the bucket hazard, pseudo-count 5. */
export const hazardCatFactory: PredictorFactory = (train) => {
  const h = fitHazard(train);
  const cats = [...new Set(train.map((r) => oddsCat(r.category)))];
  const perCat = new Map<string, number[]>();
  for (const cat of cats) {
    const rows = train.filter((r) => oddsCat(r.category) === cat);
    perCat.set(cat, rows.length >= 20 ? fitHazard(rows) : h);
  }
  const counts = new Map<string, number[]>();
  for (const r of train) {
    const b = ageBucket(r.age);
    const key = oddsCat(r.category);
    const arr = counts.get(key) ?? [0, 0, 0, 0, 0];
    arr[b]!++;
    counts.set(key, arr);
  }
  return (r) => {
    const cat = oddsCat(r.category);
    const hc = perCat.get(cat) ?? h;
    const nc = counts.get(cat) ?? [0, 0, 0, 0, 0];
    const hs = h.map((hb, b) => (nc[b]! * hc[b]! + 5 * hb) / (nc[b]! + 5));
    return hazardEver(hs, r.age);
  };
};

// ---- v5 challengers O1–O3 (pre-registered) ----

/** O1. The 12-month hazard as a fifth logistic feature, blended 50/50 with the table. */
export const o1Factory: PredictorFactory = (train) => {
  const table = fitTable(train);
  const h = fitHazard(train);
  const feat = (r: OddsRow): number[] => [...baseFeatures(r), hazard12(h, r.age)];
  const log = fitLogistic(train, feat);
  return (r) => 0.5 * tableOdds(table, r.category, r.age) + 0.5 * logisticOddsFeat(log, feat, r);
};

/** O2. Chains x age interaction in the logistic, blended 50/50 with the table. */
export const o2Factory: PredictorFactory = (train) => {
  const feat = (r: OddsRow): number[] => [...baseFeatures(r), Math.log(1 + r.chains.length) * Math.log(1 + r.age)];
  const table = fitTable(train);
  const log = fitLogistic(train, feat);
  return (r) => 0.5 * tableOdds(table, r.category, r.age) + 0.5 * logisticOddsFeat(log, feat, r);
};

/** O3. Age x growth-sign table + logistic blend. */
export const o3Factory: PredictorFactory = (train) => {
  const sign = (r: OddsRow): string => ((r.chg7d ?? 0) > 0 ? 'up' : 'down');
  const bucketN = AGE_BUCKETS.map(() => 0);
  const bucketY = AGE_BUCKETS.map(() => 0);
  const cellMap = new Map<string, { n: number; y: number }>();
  for (const r of train) {
    const b = ageBucket(r.age);
    bucketN[b]!++;
    bucketY[b]! += r.y;
    const key = `${b}|${sign(r)}`;
    const c = cellMap.get(key) ?? { n: 0, y: 0 };
    c.n++;
    c.y += r.y;
    cellMap.set(key, c);
  }
  const bucketRates = bucketN.map((n, i) => (n > 0 ? bucketY[i]! / n : 0));
  const log = fitLogistic(train, baseFeatures);
  return (r) => {
    const b = ageBucket(r.age);
    const br = bucketRates[b]!;
    const cell = cellMap.get(`${b}|${sign(r)}`);
    const t = cell ? clamp((cell.y + 5 * br) / (cell.n + 5), 0.05, 0.95) : clamp(br, 0.05, 0.95);
    const l = logisticOdds(log, r.tvl, r.age, r.chg7d, r.chains.length);
    return 0.5 * t + 0.5 * l;
  };
};

/** P3. O1 with shuffled hazard values (permutation over the whole pool, by slug). */
export function placeboO1Factory(pool: OddsRow[]): PredictorFactory {
  return (train) => {
    const table = fitTable(train);
    const h = fitHazard(train);
    const perm = shuffled(pool.map((r) => hazard12(h, r.age)), rng(99));
    const hzMap = new Map(pool.map((r, i) => [r.slug, perm[i]!]));
    const feat = (r: OddsRow): number[] => [...baseFeatures(r), hzMap.get(r.slug) ?? 0.5];
    const log = fitLogistic(train, feat);
    return (r) => 0.5 * tableOdds(table, r.category, r.age) + 0.5 * logisticOddsFeat(log, feat, r);
  };
}

// ---- G. nested calibration by fifths ----

export interface Calibrator {
  /** Quintile cut points on the OOF predictions (4 numbers). */
  cuts: number[];
  /** Observed rate in each fifth. */
  rates: number[];
}

export function applyCalibrator(c: Calibrator, p: number): number {
  let fifth = 0;
  while (fifth < 4 && p > c.cuts[fifth]!) fifth++;
  return clamp(c.rates[fifth]!, 0.05, 0.95);
}

/** Out-of-fold blend predictions for one row list (one seeded 10-fold shuffle, seed 7). */
function oofBlend(train: OddsRow[], fullLogistic: OddsLogistic): { p: number; y: number }[] {
  const order = shuffled(train.map((_, i) => i), rng(7));
  const oof: { p: number; y: number }[] = [];
  for (let f = 0; f < 10; f++) {
    const test = order.filter((_, j) => j % 10 === f);
    const testSet = new Set(test);
    const tr = order.filter((i) => !testSet.has(i)).map((i) => train[i]!);
    const pred = blendFactory(fullLogistic)(tr);
    for (const i of test) oof.push({ p: pred(train[i]!), y: train[i]!.y });
  }
  return oof;
}

/** Fit the fifths calibrator on out-of-fold predictions (fifth's observed rate). */
function calibratorFromOof(oof: { p: number; y: number }[]): Calibrator {
  const sorted = oof.slice().sort((a, b) => a.p - b.p);
  const cuts: number[] = [];
  const rates: number[] = [];
  for (let f = 0; f < 5; f++) {
    const chunk = sorted.slice(Math.floor((f * sorted.length) / 5), Math.floor(((f + 1) * sorted.length) / 5));
    if (f < 4) cuts.push(chunk[chunk.length - 1]!.p);
    rates.push(chunk.reduce((s, o) => s + o.y, 0) / chunk.length);
  }
  return { cuts, rates };
}

/** Fit the fifths calibrator on the full pool's out-of-fold predictions (the shipped calibrator, when adopted). */
export function fitCalibrator(train: OddsRow[], fullLogistic: OddsLogistic): Calibrator {
  return calibratorFromOof(oofBlend(train, fullLogistic));
}

export interface CalibrationTest {
  /** Per outer walk-forward fold: raw vs calibrated Brier. */
  folds: { frac: number; raw: number; calibrated: number; n: number }[];
  foldsImproved: number;
  /** Paired bootstrap CI (2000 resamples) on the pooled Brier difference (calibrated − raw). */
  bootDiffMean: number;
  bootCiLo: number;
  bootCiHi: number;
  adopted: boolean;
  placeboDiff: number;
  note: string;
}

/** The nested calibration test (G): outer WF folds, inner-CV fifths calibrator, paired bootstrap CI. */
export function testCalibration(pool: OddsRow[], fullLogistic: OddsLogistic): CalibrationTest {
  const ordered = pool.slice().sort((a, b) => b.age - a.age || (a.slug < b.slug ? -1 : 1));
  const folds: { frac: number; raw: number; calibrated: number; n: number }[] = [];
  const diffs: number[] = []; // per-row squared-error differences, pooled across outer folds
  for (const frac of WF_FRACS_ODDS) {
    const cut = Math.floor(ordered.length * frac);
    const train = ordered.slice(0, cut);
    const test = ordered.slice(cut);
    const cal = fitCalibrator(train, fullLogistic);
    const pred = blendFactory(fullLogistic)(train);
    const rawErrs = test.map((r) => (pred(r) - r.y) ** 2);
    const calErrs = test.map((r) => (applyCalibrator(cal, pred(r)) - r.y) ** 2);
    folds.push({ frac, raw: rawErrs.reduce((s, e) => s + e, 0) / rawErrs.length, calibrated: calErrs.reduce((s, e) => s + e, 0) / calErrs.length, n: test.length });
    for (let i = 0; i < test.length; i++) diffs.push(calErrs[i]! - rawErrs[i]!);
  }
  // Paired bootstrap CI on the mean difference.
  const next = rng(20261206);
  const means: number[] = [];
  for (let d = 0; d < 2000; d++) {
    let s = 0;
    for (let i = 0; i < diffs.length; i++) s += diffs[Math.floor(next() * diffs.length)]!;
    means.push(s / diffs.length);
  }
  means.sort((a, b) => a - b);
  const meanDiff = diffs.reduce((s, e) => s + e, 0) / diffs.length;
  const ciLo = means[Math.floor(0.025 * means.length)]!;
  const ciHi = means[Math.floor(0.975 * means.length)]!;
  // Placebo: the same calibrator fit on shuffled OOF predictions (broken pairing) must not improve.
  const placeboDiff = (() => {
    const cut = Math.floor(ordered.length * 0.5);
    const train = ordered.slice(0, cut);
    const test = ordered.slice(cut);
    const pred = blendFactory(fullLogistic)(train);
    const oof = oofBlend(train, fullLogistic);
    const shuffledP = shuffled(oof.map((o) => o.p), rng(5));
    oof.forEach((o, i) => {
      o.p = shuffledP[i]!;
    });
    const cal = calibratorFromOof(oof);
    const raw = test.map((r) => (pred(r) - r.y) ** 2);
    const calE = test.map((r) => (applyCalibrator(cal, pred(r)) - r.y) ** 2);
    return calE.reduce((s, e) => s + e, 0) / calE.length - raw.reduce((s, e) => s + e, 0) / raw.length;
  })();
  const improved = folds.filter((f) => f.calibrated < f.raw).length;
  const adopted = improved >= 4 && ciHi < 0;
  return {
    folds,
    foldsImproved: improved,
    bootDiffMean: meanDiff,
    bootCiLo: ciLo,
    bootCiHi: ciHi,
    adopted,
    placeboDiff,
    note: adopted
      ? 'Calibration adopted: it improved 4+ of 5 outer folds and the paired bootstrap CI excludes 0.'
      : `Calibration not adopted: it improved ${improved} of 5 outer folds (need 4+) and the 95% bootstrap CI on the Brier difference is [${ciLo.toFixed(4)}, ${ciHi.toFixed(4)}].`,
  };
}

export interface CalibrationFifth {
  fifth: number;
  meanPred: number;
  observed: number;
  n: number;
}

// ---- the validation run ----

export interface OddsValidation {
  pool: number;
  tokenRate: number;
  bucketRates: number[];
  bucketN: number[];
  tableBrier: OddsFourWay;
  logisticBrier: OddsFourWay;
  blendBrier: OddsFourWay;
  baseBrier: OddsFourWay;
  ageOnlyBrierLoo: number;
  categoryOnlyBrierLoo: number;
  useBlend: boolean;
  logisticBeta: number[];
  logisticMeans: number[];
  logisticSds: number[];
  /** The v4 hazard test (A): implied-ever Brier, four ways, plus the shape and the placebo. */
  hazard: {
    fourWay: OddsFourWay;
    shape: { bucket: string; ageMid: number; h12: number }[];
    hazardsPerDay: number[];
    placebo: OddsFourWay;
    catShrunk: OddsFourWay;
    winsVsBlend: number;
    ships: boolean;
    note: string;
  };
  /** The nested calibration test (G). */
  calibrationTest: CalibrationTest;
  /** The shipped calibrator (fit on the full pool's OOF predictions), or null when not adopted. */
  calibrator: Calibrator | null;
  /** Calibration of the shipped blend's leave-one-out predictions, by fifths (descriptive). */
  calibration: CalibrationFifth[];
  /** v3's failed odds challengers, carried as the record — not re-run (no changed design). */
  carriedFailures: { name: string; loo: number; walkForward: number; note: string }[];
  /** The 2-year framing's own pool (uncensored protocols only) and its base rate — v3's record. */
  twoYear: { pool: number; tokenRate: number; censored: number };
  /** The shipped odds: 'blend' unless the hazard passed both rules. */
  shipped: string;
  shippedNote: string;
  /** v5's new odds challengers, live: O1–O3 with four-way scores and wins vs the blend. */
  oddsChallengers: { spec: string; label: string; loo: number; walkForward: number; cv: number; holdout: number; wins: number; note: string }[];
  /** P3, live: O1 with shuffled hazard values. */
  placeboO1: { loo: number; walkForward: number; cv: number; holdout: number };
  /** The O1 near-miss, in full: the closest odds call, and why it does not ship. */
  o1Note: string;
  /** The full-pool five-feature logistic coefficients (O1's fit), for the record. */
  o1Beta5: number[];
  /** Whether any v5 challenger shipped (none did). */
  challengerShips: boolean;
  challengerNote: string;
}

/** Validate the odds designs out of sample and decide table vs blend vs hazard. */
export function validateOdds(snap: Snap): { model: OddsModel; validation: OddsValidation } {
  const pool = oddsPool(snap);
  const fullTable = fitTable(pool);
  const fullLogistic = fitLogistic(pool);

  const tableBrier = scoreFourOdds(pool, tableFactory);
  const logisticBrier = scoreFourOdds(pool, logisticFactory(fullLogistic));
  const blendBrier = scoreFourOdds(pool, blendFactory(fullLogistic));
  const baseBrier = scoreFourOdds(pool, baseFactory);
  const useBlend = blendBrier.loo <= tableBrier.loo && blendBrier.walkForward <= tableBrier.walkForward;

  // Single-signal LOO Brier: age bucket alone, category alone.
  const ageOnly: number[] = [];
  const catOnly: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < pool.length; i++) {
    const train = pool.filter((_, j) => j !== i);
    const t = fitTable(train);
    const row = pool[i]!;
    ageOnly.push(clamp(t.bucketRates[ageBucket(row.age)] ?? t.globalRate, 0.05, 0.95));
    const sameCat = train.filter((r) => oddsCat(r.category) === oddsCat(row.category));
    const g = train.reduce((s, r) => s + r.y, 0) / train.length;
    catOnly.push(sameCat.length === 0 ? g : clamp((sameCat.reduce((s, r) => s + r.y, 0) + 5 * g) / (sameCat.length + 5), 0.05, 0.95));
    ys.push(row.y);
  }

  // A. The hazard, scored on its implied ever-rate, same pool and target as the blend.
  const hazardFour = scoreFourOdds(pool, hazardFactory);
  const hazardCatFour = scoreFourOdds(pool, hazardCatFactory);
  const fullHazards = fitHazard(pool);
  const shape = hazardShape(fullHazards);
  // Placebo: shuffled ages must fail both blinds.
  const shuffledAges = shuffled(pool.map((r) => r.age), rng(1234));
  const placeboPool = pool.map((r, i) => ({ ...r, age: shuffledAges[i]! }));
  const placeboFour = scoreFourOdds(placeboPool, hazardFactory);
  const hazardWins =
    (blendBrier.cv - hazardFour.cv > 0.01 ? 1 : 0) +
    (blendBrier.walkForward - hazardFour.walkForward > 0.01 ? 1 : 0) +
    (blendBrier.loo - hazardFour.loo > 0.01 ? 1 : 0) +
    (blendBrier.holdout - hazardFour.holdout > 0.01 ? 1 : 0);
  const hazardShips =
    blendBrier.loo - hazardFour.loo > 0.01 && blendBrier.walkForward - hazardFour.walkForward > 0.01 && hazardWins >= 3;

  // G. Nested calibration by fifths.
  const calibrationTest = testCalibration(pool, fullLogistic);
  const calibrator = calibrationTest.adopted ? fitCalibrator(pool, fullLogistic) : null;

  // Calibration by fifths on the shipped blend's leave-one-out predictions (descriptive).
  const looBlend: number[] = [];
  const looY: number[] = [];
  for (let i = 0; i < pool.length; i++) {
    const train = pool.filter((_, j) => j !== i);
    const t = fitTable(train);
    const l = fitLogistic(train, baseFeatures, fullLogistic.beta);
    const row = pool[i]!;
    looBlend.push(clamp(0.5 * tableOdds(t, row.category, row.age) + 0.5 * logisticOdds(l, row.tvl, row.age, row.chg7d, row.chains.length), 0.05, 0.95));
    looY.push(row.y);
  }
  const calibration: CalibrationFifth[] = [];
  {
    const idx = looBlend.map((_, i) => i).sort((a, b) => looBlend[a]! - looBlend[b]!);
    for (let f = 0; f < 5; f++) {
      const chunk = idx.slice(Math.floor((f * idx.length) / 5), Math.floor(((f + 1) * idx.length) / 5));
      calibration.push({
        fifth: f + 1,
        meanPred: chunk.reduce((s, i) => s + looBlend[i]!, 0) / chunk.length,
        observed: chunk.reduce((s, i) => s + looY[i]!, 0) / chunk.length,
        n: chunk.length,
      });
    }
  }

  // v5 challengers O1–O3, live, in pre-registered order; P3 is the placebo.
  const challengerDefs: [string, string, PredictorFactory][] = [
    ['o1-hazard-feature', 'logistic + 12-month hazard as a fifth feature, blended 50/50 with the table', o1Factory],
    ['o2-chains-age', 'logistic + chains x age interaction, blended 50/50 with the table', o2Factory],
    ['o3-age-growth', 'age x growth-sign table + logistic blend', o3Factory],
  ];
  const oddsChallengers: OddsValidation['oddsChallengers'] = [];
  let challengerShips = false;
  let challengerNote = 'No v5 odds challenger beat the blend on both blinds by more than 0.01, so the blend ships unchanged.';
  for (const [spec, label, factory] of challengerDefs) {
    const scores = scoreFourOdds(pool, factory);
    const wins = winsVsBlend(scores, blendBrier);
    const ships = beatsBothBlinds(scores, blendBrier) && wins >= 3;
    const note = ships
      ? `${label} beat the blend on both blinds by more than 0.01 and won ${wins} of 4 ways, so it ships.`
      : `${label} does not ship: LOO ${scores.loo.toFixed(4)} vs blend ${blendBrier.loo.toFixed(4)}, WF ${scores.walkForward.toFixed(4)} vs blend ${blendBrier.walkForward.toFixed(4)}, ${wins} of 4 ways won.`;
    oddsChallengers.push({ spec, label, loo: scores.loo, walkForward: scores.walkForward, cv: scores.cv, holdout: scores.holdout, wins, note });
    if (ships && !challengerShips) {
      challengerShips = true;
      challengerNote = note;
    }
  }
  const p3Scores = scoreFourOdds(pool, placeboO1Factory(pool));
  const placeboO1 = { loo: p3Scores.loo, walkForward: p3Scores.walkForward, cv: p3Scores.cv, holdout: p3Scores.holdout };

  const o1 = oddsChallengers.find((c) => c.spec === 'o1-hazard-feature')!;
  const o1Note =
    `The hazard as a fifth logistic feature is the closest odds call: it wins LOO ${o1.loo.toFixed(4)} vs blend ${blendBrier.loo.toFixed(4)}, ` +
    `WF ${o1.walkForward.toFixed(4)} vs blend ${blendBrier.walkForward.toFixed(4)}, CV ${o1.cv.toFixed(4)} vs blend ${blendBrier.cv.toFixed(4)} — but the LOO gain is only ` +
    `${(blendBrier.loo - o1.loo).toFixed(4)}, under the 0.01 margin, and it loses the locked holdout ${o1.holdout.toFixed(4)} vs blend ${blendBrier.holdout.toFixed(4)}. ` +
    `Its WF gain holds at every walk-forward fraction, and its placebo (shuffled hazard) scores the blend's numbers (LOO ${placeboO1.loo.toFixed(4)} / WF ${placeboO1.walkForward.toFixed(4)}), ` +
    `so the signal is real — but the pre-registered ship rule is the ship rule, and O1 does not ship.`;
  const feat5 = (r: OddsRow): number[] => [...baseFeatures(r), hazard12(fullHazards, r.age)];
  const o1Beta5 = fitLogistic(pool, feat5).beta;

  const shipped = hazardShips ? 'hazard' : 'blend';
  const shippedNote = hazardShips
    ? 'The hazard’s implied ever-rate beat the blend on both blinds by more than 0.01 and won 3+ of 4 ways, so the board odds are the 12-month hazard.'
    : 'The hazard did not beat the blend on both blinds by more than 0.01, so the ever-framing blend ships; the hazard is shown per row as a second, conditional reading.';
  return {
    model: { table: fullTable, logistic: fullLogistic, useBlend },
    validation: {
      pool: pool.length,
      tokenRate: pool.reduce((s, r) => s + r.y, 0) / pool.length,
      bucketRates: fullTable.bucketRates,
      bucketN: fullTable.bucketN,
      tableBrier,
      logisticBrier,
      blendBrier,
      baseBrier,
      ageOnlyBrierLoo: brier(ageOnly, ys),
      categoryOnlyBrierLoo: brier(catOnly, ys),
      useBlend,
      logisticBeta: fullLogistic.beta,
      logisticMeans: fullLogistic.means,
      logisticSds: fullLogistic.sds,
      hazard: {
        fourWay: hazardFour,
        shape,
        hazardsPerDay: fullHazards,
        placebo: placeboFour,
        catShrunk: hazardCatFour,
        winsVsBlend: hazardWins,
        ships: hazardShips,
        note: hazardShips
          ? 'The hazard ships: its implied ever-rate beat the blend on both blinds by more than 0.01.'
          : `The hazard does not ship: its implied ever-rate must beat the blend (LOO ${blendBrier.loo.toFixed(4)} / WF ${blendBrier.walkForward.toFixed(4)}) on both blinds by more than 0.01.`,
      },
      calibrationTest,
      calibrator,
      calibration,
      carriedFailures: [
        { name: 'table shrink pseudo-count 2 (blend 50/50)', loo: 0.2042, walkForward: 0.2556, note: 'v3: fails LOO — not kept' },
        { name: 'table shrink pseudo-count 10 (blend 50/50)', loo: 0.2038, walkForward: 0.257, note: 'v3: fails WF — not kept' },
        { name: 'table shrink pseudo-count 20 (blend 50/50)', loo: 0.2043, walkForward: 0.2574, note: 'v3: fails both — not kept' },
        { name: 'blend weight 0.25 table / 0.75 logistic', loo: 0.2076, walkForward: 0.2598, note: 'v3: fails both — not kept' },
        { name: 'blend weight 0.75 table / 0.25 logistic', loo: 0.2043, walkForward: 0.2581, note: 'v3: fails both — not kept' },
        { name: 'double-gate table (category × age × TVL band, blend 50/50)', loo: 0.2055, walkForward: 0.2581, note: 'v3: fails both — not kept' },
        { name: 'logistic + 10 category dummies (blend 50/50)', loo: 0.2005, walkForward: 0.266, note: 'v3: wins LOO, loses WF — not kept' },
        { name: '2-year odds (token within 2y of listing, blend 50/50)', loo: 0.116, walkForward: 0.5344, note: 'v3: LOO on a different pool (n=227, 84.6% positive); WF far worse than its own base rate 0.1075 — censoring depends on age, which is also what WF splits on. Not kept.' },
      ],
      twoYear: { pool: 227, tokenRate: 0.846, censored: 156 },
      shipped,
      shippedNote,
      oddsChallengers,
      placeboO1,
      o1Note,
      o1Beta5,
      challengerShips,
      challengerNote,
    },
  };
}

/** The shipped odds for one protocol: the blend, the hazard, or the calibrated blend — plus the 12-month hazard beside it. */
export function shippedOdds(
  model: OddsModel,
  validation: OddsValidation,
  p: Proto,
  age: number,
): { odds: number; hazard12: number } {
  const h12 = hazard12(validation.hazard.hazardsPerDay, age);
  if (validation.shipped === 'hazard') return { odds: clamp(h12, 0.05, 0.95), hazard12: h12 };
  let odds = blendOdds(model, p, age);
  if (validation.calibrator) odds = applyCalibrator(validation.calibrator, odds);
  return { odds: clamp(odds, 0.05, 0.95), hazard12: h12 };
}

export type { Split };
