// The token-odds model.
//
// The modelled quantity is a cohort rate, never a launch date: the share of
// protocols like this one that already record a token. Two designs are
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
// walk-forward). The dashboard shows all three Brier numbers, so the
// choice is checkable. Age and growth enter the model here — through the
// odds — because the value test rejected them as price terms.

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

/** A row's table odds: its cell rate shrunk toward its bucket rate. */
export function tableOdds(table: OddsTable, category: string | null, age: number): number {
  const b = ageBucket(age);
  const bucketRate = table.bucketRates[b] ?? table.globalRate;
  const cell = table.cells.find((c) => c[0] === b && c[1] === oddsCategory(category));
  if (!cell) return clamp(bucketRate, 0.05, 0.95);
  return clamp((cell[3] + 5 * bucketRate) / (cell[2] + 5), 0.05, 0.95);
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
  for (const frac of [0.3, 0.4, 0.5, 0.6, 0.7]) {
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
    },
  };
}
