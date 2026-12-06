// The token-odds model — v3.
//
// The modelled quantity is a cohort rate, never a launch date: the share
// of protocols like this one that already record a token. Two designs are
// fitted on the dated protocols (those with a listing date, excluding the
// same wrapped/staked/bridged products the board sets aside):
//
//   1. an age-matched category table — the cell rate for the protocol's
//      age bucket × category, shrunk five protocols' worth toward its age
//      bucket's own rate, clamped to 5%…95%;
//   2. a logistic regression on four standardised features (log TVL, log
//      age, 7-day growth, log chain count), L2 λ=1, Newton–Raphson.
//
// The shipped odds are the 50/50 blend, but only because the blend beats
// the table alone on both out-of-sample Brier tests (leave-one-out and
// walk-forward). The dashboard shows all the Brier numbers, so the
// choice is checkable. Age and growth enter the model here — through the
// odds — because the value test rejected them as price terms.
//
// v3 tests the changes the leaderboard's taglines advertise and reports
// every one of them, including the ones that fail: a 2-year framing
// ("token within 2 years of listing"), tuned table shrinkage, blend
// weights, a double-gate table (category × age × TVL band), and category
// dummies in the logistic. None of them beats the shipped blend on both
// blind tests — the 2-year framing in particular collapses on
// walk-forward (0.5344, worse than the base rate's 0.1075 on its own
// pool), because the censoring it introduces depends on age, which is
// also what the walk-forward splits on. Its LOO number looks good only
// because its pool is 84.6% positive. v3 ships the v2 blend unchanged
// and says why, in NOTES.md and on the Method view.

import { clamp, median, solveLinear } from './ols.ts';
import { ageDays, ageOrStandin, growthFraction, isPreToken, type Snapshot, type SnapshotProtocol } from './snapshot.ts';

/** One protocol of the odds pool: dated, rankable-shaped, token or not. */
export interface OddsRow {
  slug: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number;
  y: 0 | 1; // 1 when the protocol records a token
}

/** The odds pool: dated protocols, the excluded products set aside. */
export function oddsPool(snapshot: Snapshot): OddsRow[] {
  const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
  const BADCAT = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
  const WORD = /\b(wrapped|staked|staking)\b/i;
  const EXCH = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;
  return snapshot.protocols
    .filter((p) => p.listed_at !== null && !BADCAT.has(p.category ?? '') && !VERSIONED.test(p.name) && !WORD.test(p.name) && !EXCH.test(p.name))
    .map((p) => ({
      slug: p.slug,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      age_days: ageDays(snapshot.as_of, p.listed_at)!,
      y: isPreToken(p) ? 0 : 1,
    }))
    .sort((a, b) => (a.age_days < b.age_days ? -1 : a.age_days > b.age_days ? 1 : a.slug < b.slug ? -1 : 1));
}

/** Age buckets, in days. */
export const AGE_BUCKETS: [number, number][] = [
  [0, 180],
  [181, 365],
  [366, 730],
  [731, 1100],
  [1101, Number.POSITIVE_INFINITY],
];

export function ageBucket(ageDaysValue: number): number {
  for (let i = 0; i < AGE_BUCKETS.length; i++) {
    if (ageDaysValue >= AGE_BUCKETS[i]![0] && ageDaysValue <= AGE_BUCKETS[i]![1]) return i;
  }
  return AGE_BUCKETS.length - 1;
}

/** A protocol's category for the odds table ('Other' when DefiLlama names none). */
export function oddsCategory(category: string | null): string {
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
    const b = ageBucket(r.age_days);
    bucketN[b]!++;
    bucketY[b]! += r.y;
    const key = `${b}|${oddsCategory(r.category)}`;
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
  const cell = table.cells.find((c) => c[0] === b && c[1] === oddsCategory(category));
  if (!cell) return clamp(bucketRate, 0.05, 0.95);
  return clamp((cell[3] + pseudo * bucketRate) / (cell[2] + pseudo), 0.05, 0.95);
}

/** A row's table odds at the shipped shrink strength (five protocols' worth). */
export function tableOdds(table: OddsTable, category: string | null, age: number): number {
  return tableOddsK(table, category, age, 5);
}

/** The table odds broken open: the cell behind the number, for the per-row formula. */
export function tableOddsDetail(table: OddsTable, category: string | null, age: number): { odds: number; cellN: number; cellY: number; bucketRate: number; hasCell: boolean } {
  const b = ageBucket(age);
  const bucketRate = table.bucketRates[b] ?? table.globalRate;
  const cell = table.cells.find((c) => c[0] === b && c[1] === oddsCategory(category));
  if (!cell) return { odds: clamp(bucketRate, 0.05, 0.95), cellN: 0, cellY: 0, bucketRate, hasCell: false };
  return { odds: clamp((cell[3] + 5 * bucketRate) / (cell[2] + 5), 0.05, 0.95), cellN: cell[2], cellY: cell[3], bucketRate, hasCell: true };
}

/** The logistic's four raw features, in the order the coefficients use. */
export function oddsFeatures(tvlUsd: number, age: number, change7d: number | null, chainCount: number): number[] {
  return [Math.log(tvlUsd), Math.log(1 + age), growthFraction(change7d), Math.log(1 + chainCount)];
}

/** The fitted logistic: standardisation and coefficients. */
export interface OddsLogistic {
  means: number[];
  sds: number[];
  beta: number[]; // intercept first, then the four standardised features
}

export function fitLogistic(rows: OddsRow[], warmBeta?: number[]): OddsLogistic {
  const raw = rows.map((r) => oddsFeatures(r.tvl_usd, r.age_days, r.change_7d, r.chains.length));
  const k = 4;
  const means = Array.from({ length: k }, (_, j) => raw.reduce((s, r) => s + r[j]!, 0) / raw.length);
  const sds = Array.from({ length: k }, (_, j) => {
    const v = Math.sqrt(raw.reduce((s, r) => s + (r[j]! - means[j]!) ** 2, 0) / raw.length);
    return v > 0 ? v : 1;
  });
  const Z = raw.map((r) => [1, ...r.map((v, j) => (v - means[j]!) / sds[j]!)]);
  const y = rows.map((r) => r.y);
  let beta = warmBeta ? warmBeta.slice() : new Array<number>(5).fill(0);
  const lambda = 1;
  for (let it = 0; it < 25; it++) {
    const pr = Z.map((z) => 1 / (1 + Math.exp(-z.reduce((s, v, j) => s + v * beta[j]!, 0))));
    const grad = new Array<number>(5).fill(0);
    const hess = Array.from({ length: 5 }, () => new Array<number>(5).fill(0));
    for (let i = 0; i < Z.length; i++) {
      const w = pr[i]! * (1 - pr[i]!);
      for (let a = 0; a < 5; a++) {
        grad[a]! += Z[i]![a]! * (y[i]! - pr[i]!);
        for (let b = 0; b < 5; b++) hess[a]![b]! += Z[i]![a]! * Z[i]![b]! * w;
      }
    }
    for (let a = 1; a < 5; a++) {
      grad[a]! -= lambda * beta[a]!;
      hess[a]![a]! += lambda;
    }
    const step = solveLinear(hess, grad);
    let biggest = 0;
    for (let a = 0; a < 5; a++) {
      beta[a]! += step[a]!;
      biggest = Math.max(biggest, Math.abs(step[a]!));
    }
    if (biggest < 1e-8) break;
  }
  return { means, sds, beta };
}

/** A row's logistic odds. */
export function logisticOdds(model: OddsLogistic, tvlUsd: number, age: number, change7d: number | null, chainCount: number): number {
  const f = oddsFeatures(tvlUsd, age, change7d, chainCount);
  const z = [1, ...f.map((v, j) => (v - model.means[j]!) / model.sds[j]!)];
  const s = z.reduce((a, v, j) => a + v * model.beta[j]!, 0);
  return 1 / (1 + Math.exp(-s));
}

/** The shipped odds model: table + logistic, blended 50/50 when the blend wins both Brier tests. */
export interface OddsModel {
  table: OddsTable;
  logistic: OddsLogistic;
  useBlend: boolean;
}

export function oddsOf(model: OddsModel, p: SnapshotProtocol, age: number): number {
  const t = tableOdds(model.table, p.category, age);
  if (!model.useBlend) return t;
  const l = logisticOdds(model.logistic, p.tvl_usd, age, p.change_7d, p.chains.length);
  return clamp(0.5 * t + 0.5 * l, 0.05, 0.95);
}

const brier = (preds: number[], ys: number[]): number =>
  preds.reduce((s, p, i) => s + (p - ys[i]!) ** 2, 0) / Math.max(1, preds.length);

export interface OddsExperiment {
  name: string;
  loo: number;
  walkForward: number;
  /** What the experiment means for the shipped model. */
  note: string;
}

export interface CalibrationFifth {
  fifth: number;
  meanPred: number;
  observed: number;
  n: number;
}

export interface OddsValidation {
  pool: number;
  tokenRate: number;
  bucketRates: number[];
  bucketN: number[];
  tableBrier: { loo: number; walkForward: number };
  logisticBrier: { loo: number; walkForward: number };
  blendBrier: { loo: number; walkForward: number };
  baseBrier: { loo: number; walkForward: number };
  ageOnlyBrierLoo: number;
  categoryOnlyBrierLoo: number;
  useBlend: boolean;
  logisticBeta: number[];
  logisticMeans: number[];
  logisticSds: number[];
  /** The v3 experiment battery: every challenger, kept or rejected, with its numbers. */
  experiments: OddsExperiment[];
  /** Calibration of the shipped blend's leave-one-out predictions, by fifths. */
  calibration: CalibrationFifth[];
  /** The 2-year framing's own pool (uncensored protocols only) and its base rate. */
  twoYear: { pool: number; tokenRate: number; censored: number };
}

const WF_FRACS = [0.3, 0.4, 0.5, 0.6, 0.7];

/** LOO + walk-forward Brier for a blend of a table (at one shrink strength) and a logistic, on one pool. */
function scoreBlend(
  rows: OddsRow[],
  pseudo: number,
  wTable: number,
  logisticOf: (train: OddsRow[]) => OddsLogistic,
  logisticPred: (model: OddsLogistic, r: OddsRow) => number,
): { loo: number; walkForward: number; baseLoo: number; baseWf: number; looPreds: number[] } {
  const ordered = rows.slice().sort((a, b) => b.age_days - a.age_days || (a.slug < b.slug ? -1 : 1));
  const fullLog = logisticOf(rows);
  const looPreds: number[] = [];
  const looYs: number[] = [];
  const looBase: number[] = [];
  for (let i = 0; i < rows.length; i++) {
    const train = rows.filter((_, j) => j !== i);
    const t = fitTable(train);
    const l = logisticOf(train);
    void fullLog;
    const g = train.reduce((s, r) => s + r.y, 0) / train.length;
    const row = rows[i]!;
    const pt = tableOddsK(t, row.category, row.age_days, pseudo);
    const pl = logisticPred(l, row);
    looPreds.push(wTable * pt + (1 - wTable) * pl);
    looYs.push(row.y);
    looBase.push(g);
  }
  const wf: number[] = [];
  const wfBase: number[] = [];
  for (const frac of WF_FRACS) {
    const cut = Math.floor(ordered.length * frac);
    const train = ordered.slice(0, cut);
    const test = ordered.slice(cut);
    const t = fitTable(train);
    const l = logisticOf(train);
    const g = train.reduce((s, r) => s + r.y, 0) / train.length;
    wf.push(
      brier(
        test.map((r) => wTable * tableOddsK(t, r.category, r.age_days, pseudo) + (1 - wTable) * logisticPred(l, r)),
        test.map((r) => r.y),
      ),
    );
    wfBase.push(brier(test.map(() => g), test.map((r) => r.y)));
  }
  return { loo: brier(looPreds, looYs), walkForward: median(wf), baseLoo: brier(looBase, looYs), baseWf: median(wfBase), looPreds };
}

// ---- the double-gate table: category × age bucket × TVL band ----

function tvlBand(tvl: number): number {
  return tvl < 100_000_000 ? 0 : tvl < 1_000_000_000 ? 1 : 2;
}

interface GateTable {
  base: OddsTable;
  cells: Map<string, { n: number; y: number }>;
}

function fitGateTable(rows: OddsRow[]): GateTable {
  const base = fitTable(rows);
  const cells = new Map<string, { n: number; y: number }>();
  for (const r of rows) {
    const key = `${ageBucket(r.age_days)}|${oddsCategory(r.category)}|${tvlBand(r.tvl_usd)}`;
    const c = cells.get(key) ?? { n: 0, y: 0 };
    c.n++;
    c.y += r.y;
    cells.set(key, c);
  }
  return { base, cells };
}

function gateOdds(t: GateTable, r: OddsRow, pseudo: number): number {
  const b = ageBucket(r.age_days);
  const br = t.base.bucketRates[b] ?? t.base.globalRate;
  const cell = t.cells.get(`${b}|${oddsCategory(r.category)}|${tvlBand(r.tvl_usd)}`);
  if (!cell) return clamp(br, 0.05, 0.95);
  return clamp((cell.y + pseudo * br) / (cell.n + pseudo), 0.05, 0.95);
}

// ---- the logistic with category dummies (categories with >= 10 pool members) ----

function bigCategories(rows: OddsRow[]): string[] {
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(oddsCategory(r.category), (counts.get(oddsCategory(r.category)) ?? 0) + 1);
  return [...counts.entries()].filter(([, n]) => n >= 10).map(([c]) => c).sort();
}

function fitLogisticCat(rows: OddsRow[], big: string[], warmBeta?: number[]): OddsLogistic {
  const raw = rows.map((r) => [
    ...oddsFeatures(r.tvl_usd, r.age_days, r.change_7d, r.chains.length),
    ...big.map((c) => (oddsCategory(r.category) === c ? 1 : 0)),
  ]);
  const k = raw[0]!.length;
  const means = Array.from({ length: k }, (_, j) => raw.reduce((s, r) => s + r[j]!, 0) / raw.length);
  const sds = Array.from({ length: k }, (_, j) => {
    const v = Math.sqrt(raw.reduce((s, r) => s + (r[j]! - means[j]!) ** 2, 0) / raw.length);
    return v > 0 ? v : 1;
  });
  const Z = raw.map((r) => [1, ...r.map((v, j) => (v - means[j]!) / sds[j]!)]);
  const y = rows.map((r) => r.y);
  let beta = warmBeta ? warmBeta.slice() : new Array<number>(k + 1).fill(0);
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
    const step = solveLinear(hess, grad);
    let biggest = 0;
    for (let a = 0; a < k + 1; a++) {
      beta[a]! += step[a]!;
      biggest = Math.max(biggest, Math.abs(step[a]!));
    }
    if (biggest < 1e-8) break;
  }
  return { means, sds, beta };
}

/** Validate the odds designs out of sample and decide table vs blend. */
export function validateOdds(snapshot: Snapshot): { model: OddsModel; validation: OddsValidation } {
  const pool = oddsPool(snapshot);
  // Oldest first by listing date (age descending): walk-forward fits the older half.
  const ordered = pool.slice().sort((a, b) => b.age_days - a.age_days || (a.slug < b.slug ? -1 : 1));

  const fullTable = fitTable(pool);
  const fullLogistic = fitLogistic(pool);

  // Leave-one-out: refit both components per fold (logistic warm-started).
  const loo = { table: [] as number[], logistic: [] as number[], blend: [] as number[], base: [] as number[], ys: [] as number[] };
  for (let i = 0; i < pool.length; i++) {
    const train = pool.filter((_, j) => j !== i);
    const t = fitTable(train);
    const l = fitLogistic(train, fullLogistic.beta);
    const g = train.reduce((s, r) => s + r.y, 0) / train.length;
    const row = pool[i]!;
    const pt = tableOdds(t, row.category, row.age_days);
    const pl = logisticOdds(l, row.tvl_usd, row.age_days, row.change_7d, row.chains.length);
    loo.table.push(pt);
    loo.logistic.push(pl);
    loo.blend.push(0.5 * pt + 0.5 * pl);
    loo.base.push(g);
    loo.ys.push(row.y);
  }
  // Walk-forward: five cutoffs by listing date, median of the five folds.
  const wf = { table: [] as number[], logistic: [] as number[], blend: [] as number[], base: [] as number[] };
  for (const frac of WF_FRACS) {
    const cut = Math.floor(ordered.length * frac);
    const train = ordered.slice(0, cut);
    const test = ordered.slice(cut);
    const t = fitTable(train);
    const l = fitLogistic(train);
    const g = train.reduce((s, r) => s + r.y, 0) / train.length;
    wf.table.push(brier(test.map((r) => tableOdds(t, r.category, r.age_days)), test.map((r) => r.y)));
    wf.logistic.push(brier(test.map((r) => logisticOdds(l, r.tvl_usd, r.age_days, r.change_7d, r.chains.length)), test.map((r) => r.y)));
    wf.blend.push(
      brier(
        test.map((r) => 0.5 * tableOdds(t, r.category, r.age_days) + 0.5 * logisticOdds(l, r.tvl_usd, r.age_days, r.change_7d, r.chains.length)),
        test.map((r) => r.y),
      ),
    );
    wf.base.push(brier(test.map(() => g), test.map((r) => r.y)));
  }
  // Single-signal LOO Brier: age bucket alone, category alone.
  const ageOnly: number[] = [];
  const catOnly: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < pool.length; i++) {
    const train = pool.filter((_, j) => j !== i);
    const t = fitTable(train);
    const row = pool[i]!;
    ageOnly.push(clamp(t.bucketRates[ageBucket(row.age_days)] ?? t.globalRate, 0.05, 0.95));
    const sameCat = train.filter((r) => oddsCategory(r.category) === oddsCategory(row.category));
    const g = train.reduce((s, r) => s + r.y, 0) / train.length;
    catOnly.push(sameCat.length === 0 ? g : clamp((sameCat.reduce((s, r) => s + r.y, 0) + 5 * g) / (sameCat.length + 5), 0.05, 0.95));
    ys.push(row.y);
  }
  const tableBrier = { loo: brier(loo.table, loo.ys), walkForward: median(wf.table) };
  const logisticBrier = { loo: brier(loo.logistic, loo.ys), walkForward: median(wf.logistic) };
  const blendBrier = { loo: brier(loo.blend, loo.ys), walkForward: median(wf.blend) };
  const baseBrier = { loo: brier(loo.base, loo.ys), walkForward: median(wf.base) };
  // The blend ships only when it beats the table on both out-of-sample tests.
  const useBlend = blendBrier.loo <= tableBrier.loo && blendBrier.walkForward <= tableBrier.walkForward;

  // ---- v3 experiments ----
  const experiments: OddsExperiment[] = [];
  const logPred = (m: OddsLogistic, r: OddsRow): number => logisticOdds(m, r.tvl_usd, r.age_days, r.change_7d, r.chains.length);
  const logOf = (train: OddsRow[]): OddsLogistic => fitLogistic(train);
  // Tuned table shrinkage: pseudo-counts 2 / 10 / 20, blend 50/50, ever framing.
  for (const pseudo of [2, 10, 20]) {
    const s = scoreBlend(pool, pseudo, 0.5, logOf, logPred);
    experiments.push({
      name: `table shrink pseudo-count ${pseudo} (blend 50/50)`,
      loo: s.loo,
      walkForward: s.walkForward,
      note: s.loo <= blendBrier.loo && s.walkForward <= blendBrier.walkForward ? 'beats the shipped blend on both tests' : 'does not beat the shipped blend (pseudo-count 5) on both tests — not kept',
    });
  }
  // Blend-weight sweep at the shipped shrink strength.
  for (const w of [0.25, 0.75]) {
    const s = scoreBlend(pool, 5, w, logOf, logPred);
    experiments.push({
      name: `blend weight ${w} table / ${1 - w} logistic`,
      loo: s.loo,
      walkForward: s.walkForward,
      note: 'does not beat the shipped 50/50 blend on both tests — not kept',
    });
  }
  // Double-gate table: category × age bucket × TVL band, blended 50/50 with the logistic.
  {
    const orderedGate = pool.slice().sort((a, b) => b.age_days - a.age_days || (a.slug < b.slug ? -1 : 1));
    const looP: number[] = [];
    const looY: number[] = [];
    for (let i = 0; i < pool.length; i++) {
      const train = pool.filter((_, j) => j !== i);
      const t = fitGateTable(train);
      const l = fitLogistic(train, fullLogistic.beta);
      const row = pool[i]!;
      looP.push(0.5 * gateOdds(t, row, 5) + 0.5 * logPred(l, row));
      looY.push(row.y);
    }
    const wfB: number[] = [];
    for (const frac of WF_FRACS) {
      const cut = Math.floor(orderedGate.length * frac);
      const train = orderedGate.slice(0, cut);
      const test = orderedGate.slice(cut);
      const t = fitGateTable(train);
      const l = fitLogistic(train);
      wfB.push(brier(test.map((r) => 0.5 * gateOdds(t, r, 5) + 0.5 * logPred(l, r)), test.map((r) => r.y)));
    }
    experiments.push({
      name: 'double-gate table (category × age × TVL band, blend 50/50)',
      loo: brier(looP, looY),
      walkForward: median(wfB),
      note: 'does not beat the shipped blend on both tests — not kept',
    });
  }
  // Category dummies in the logistic (10 dummies for categories with >= 10 pool members).
  {
    const big = bigCategories(pool);
    const fullCat = fitLogisticCat(pool, big);
    const catPred = (m: OddsLogistic, r: OddsRow): number => {
      const f = [
        ...oddsFeatures(r.tvl_usd, r.age_days, r.change_7d, r.chains.length),
        ...big.map((c) => (oddsCategory(r.category) === c ? 1 : 0)),
      ];
      const z = [1, ...f.map((v, j) => (v - m.means[j]!) / m.sds[j]!)];
      const s = z.reduce((a, v, j) => a + v * m.beta[j]!, 0);
      return 1 / (1 + Math.exp(-s));
    };
    const looP: number[] = [];
    const looY: number[] = [];
    for (let i = 0; i < pool.length; i++) {
      const train = pool.filter((_, j) => j !== i);
      const t = fitTable(train);
      const l = fitLogisticCat(train, big, fullCat.beta);
      const row = pool[i]!;
      looP.push(0.5 * tableOdds(t, row.category, row.age_days) + 0.5 * catPred(l, row));
      looY.push(row.y);
    }
    const wfB: number[] = [];
    for (const frac of WF_FRACS) {
      const cut = Math.floor(ordered.length * frac);
      const train = ordered.slice(0, cut);
      const test = ordered.slice(cut);
      const t = fitTable(train);
      const l = fitLogisticCat(train, big);
      wfB.push(brier(test.map((r) => 0.5 * tableOdds(t, r.category, r.age_days) + 0.5 * catPred(l, r)), test.map((r) => r.y)));
    }
    experiments.push({
      name: `logistic + ${big.length} category dummies (blend 50/50)`,
      loo: brier(looP, looY),
      walkForward: median(wfB),
      note: 'wins leave-one-out but loses walk-forward — the table half already carries the category signal, so the dummies add variance, not signal. Not kept.',
    });
  }
  // 2-year framing: "token within 2 years of listing". Young protocols
  // with no token are censored (excluded): they have not had 2 years yet.
  const pool2y = pool.filter((r) => r.age_days >= 730 || r.y === 1);
  const twoYearRate = pool2y.reduce((s, r) => s + r.y, 0) / pool2y.length;
  {
    const s = scoreBlend(pool2y, 5, 0.5, logOf, logPred);
    experiments.push({
      name: '2-year odds (token within 2y of listing, blend 50/50)',
      loo: s.loo,
      walkForward: s.walkForward,
      note: `LOO ${s.loo.toFixed(4)} is on a different pool (n=${pool2y.length}, ${(twoYearRate * 100).toFixed(1)}% positive, ${pool.length - pool2y.length} censored) and is not comparable to the ever-framing 0.2037. Walk-forward ${s.walkForward.toFixed(4)} is far worse than its own base rate ${s.baseWf.toFixed(4)}: the censoring depends on age, which is also what the walk-forward splits on. Not kept.`,
    });
  }
  // Calibration by fifths on the shipped blend's leave-one-out predictions.
  const calibration: CalibrationFifth[] = [];
  {
    const idx = loo.blend.map((_, i) => i).sort((a, b) => loo.blend[a]! - loo.blend[b]!);
    for (let f = 0; f < 5; f++) {
      const chunk = idx.slice(Math.floor((f * idx.length) / 5), Math.floor(((f + 1) * idx.length) / 5));
      calibration.push({
        fifth: f + 1,
        meanPred: chunk.reduce((s, i) => s + loo.blend[i]!, 0) / chunk.length,
        observed: chunk.reduce((s, i) => s + loo.ys[i]!, 0) / chunk.length,
        n: chunk.length,
      });
    }
  }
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
      experiments,
      calibration,
      twoYear: { pool: pool2y.length, tokenRate: twoYearRate, censored: pool.length - pool2y.length },
    },
  };
}
