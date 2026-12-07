// Token radar v5 — scratch test harness (NOT part of the entry).
//
// Pre-registered challengers from scratch/PRE-REG.md, scored four ways on
// the same folds v2/v3/v4 used. Reproduction gate first: the curve must
// score CV 0.9178 / WF 0.9258 and the odds blend LOO 0.2037 / WF 0.2565,
// or the folds differ and no challenger result is trusted.
//
//   node scratch/run-tests.ts --input ../token-radar-01-kit/token-radar-01-kit/input/snapshot.json

import { readFileSync, writeFileSync } from 'node:fs';

// ---------- numerics (fresh implementation) ----------

function solve(Ain: number[][], bin: number[]): number[] {
  const n = bin.length;
  const m = Ain.map((row, i) => [...row, bin[i]!]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r]![c]!) > Math.abs(m[piv]![c]!)) piv = r;
    const t = m[c]!;
    m[c] = m[piv]!;
    m[piv] = t;
    const d = m[c]![c]!;
    if (Math.abs(d) < 1e-12) throw new Error('singular matrix');
    for (let r = c + 1; r < n; r++) {
      const f = m[r]![c]! / d;
      for (let j = c; j <= n; j++) m[r]![j]! -= f * m[c]![j]!;
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let c = n - 1; c >= 0; c--) {
    let s = m[c]![n]!;
    for (let j = c + 1; j < n; j++) s -= m[c]![j]! * x[j]!;
    x[c] = s / m[c]![c]!;
  }
  return x;
}

function normalEq(X: number[][], y: number[], w: number[] | null, ridgeK: number): { A: number[][]; b: number[] } {
  const k = X[0]!.length;
  const A = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const b = new Array<number>(k).fill(0);
  for (let i = 0; i < X.length; i++) {
    const wi = w === null ? 1 : w[i]!;
    for (let a = 0; a < k; a++) {
      b[a]! += wi * X[i]![a]! * y[i]!;
      for (let c = 0; c < k; c++) A[a]![c]! += wi * X[i]![a]! * X[i]![c]!;
    }
  }
  for (let a = 1; a < k; a++) A[a]![a]! += ridgeK;
  return { A, b };
}

function ols(X: number[][], y: number[]): number[] {
  const { A, b } = normalEq(X, y, null, 0);
  return solve(A, b);
}

function wols(X: number[][], y: number[], w: number[]): number[] {
  const { A, b } = normalEq(X, y, w, 0);
  return solve(A, b);
}

function dot(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!;
  return s;
}

function rmse(errs: number[]): number {
  let s = 0;
  for (const e of errs) s += e * e;
  return Math.sqrt(s / Math.max(1, errs.length));
}

function mean(v: number[]): number {
  let s = 0;
  for (const x of v) s += x;
  return s / Math.max(1, v.length);
}

function median(v: number[]): number {
  const s = v.slice().sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 === 1 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

function sd(v: number[]): number {
  const m = mean(v);
  return Math.sqrt(mean(v.map((x) => (x - m) * (x - m))));
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

function brier(preds: number[], ys: number[]): number {
  let s = 0;
  for (let i = 0; i < preds.length; i++) s += (preds[i]! - ys[i]!) ** 2;
  return s / Math.max(1, preds.length);
}

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(arr: readonly T[], next: () => number): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    const t = a[i]!;
    a[i] = a[j]!;
    a[j] = t;
  }
  return a;
}

// ---------- snapshot, rules, pools ----------

interface Proto {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl: number;
  chg7d: number | null;
  mcap: number | null;
  listedAt: string | null;
  gecko: string | null;
  symbol: string | null;
}

const DAY = 86_400_000;
const AS_OF = '2026-11-14';
const AGE_UNKNOWN = 365;

function ageDays(listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${AS_OF}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY));
}

function ageOr(age: number | null): number {
  return age ?? AGE_UNKNOWN;
}

function isPreToken(p: Proto): boolean {
  return p.mcap === null && p.gecko === null && p.symbol === null;
}

const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const BAD_CATS = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const WRAPPED = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;

function excluded(p: Proto): boolean {
  return BAD_CATS.has(p.category ?? '') || VERSIONED.test(p.name) || WRAPPED.test(p.name) || EXCHANGE.test(p.name);
}

function growth(chg7d: number | null): number {
  return clamp(chg7d ?? 0, -60, 120) / 100;
}

const inputFile = process.argv[process.argv.indexOf('--input') + 1]!;
const raw = JSON.parse(readFileSync(inputFile, 'utf8')) as {
  as_of: string;
  floor_usd: number;
  protocols: Record<string, unknown>[];
  watchlist: string[];
};
const protos: Proto[] = raw.protocols.map((v) => {
  const p = v as Record<string, unknown>;
  return {
    slug: p.slug as string,
    name: p.name as string,
    category: typeof p.category === 'string' ? p.category : null,
    chains: Array.isArray(p.chains) ? (p.chains as unknown[]).filter((c): c is string => typeof c === 'string') : [],
    tvl: p.tvl_usd as number,
    chg7d: typeof p.change_7d === 'number' ? (p.change_7d as number) : null,
    mcap: typeof p.mcap_usd === 'number' ? (p.mcap_usd as number) : null,
    listedAt: typeof p.listed_at === 'string' ? (p.listed_at as string) : null,
    gecko: typeof p.gecko_id === 'string' ? (p.gecko_id as string) : null,
    symbol: typeof p.symbol === 'string' ? (p.symbol as string) : null,
  };
});

// ---------- pool assertions (PRE-REG §0) ----------

interface Comp {
  slug: string;
  category: string | null;
  tvl: number;
  chg7d: number | null;
  age: number | null;
  listedAt: string | null;
  y: number; // log10(mcap)
}

const comps: Comp[] = protos
  .filter((p) => p.mcap !== null && p.mcap > 0 && p.tvl > 0)
  .map((p) => ({ slug: p.slug, category: p.category, tvl: p.tvl, chg7d: p.chg7d, age: ageDays(p.listedAt), listedAt: p.listedAt, y: Math.log10(p.mcap!) }));
const dated = comps
  .filter((c) => c.age !== null)
  .slice()
  .sort((a, b) => (a.listedAt! < b.listedAt! ? -1 : a.listedAt! > b.listedAt! ? 1 : a.slug < b.slug ? -1 : 1));

interface OddsRow {
  slug: string;
  category: string | null;
  chains: string[];
  tvl: number;
  chg7d: number | null;
  age: number;
  y: 0 | 1;
}

const oddsPool: OddsRow[] = protos
  .filter((p) => p.listedAt !== null && !excluded(p))
  .map((p) => ({ slug: p.slug, category: p.category, chains: p.chains, tvl: p.tvl, chg7d: p.chg7d, age: ageDays(p.listedAt)!, y: isPreToken(p) ? 0 : 1 }))
  .sort((a, b) => (a.age < b.age ? -1 : a.age > b.age ? 1 : a.slug < b.slug ? -1 : 1));

function assert(cond: boolean, msg: string): void {
  if (!cond) {
    process.stderr.write(`ASSERT FAILED: ${msg}\n`);
    process.exit(1);
  }
}
assert(protos.length === 758, `758 protocols, got ${protos.length}`);
assert(comps.length === 128, `128 value comps, got ${comps.length}`);
assert(dated.length === 95, `95 dated comps, got ${dated.length}`);
assert(oddsPool.length === 383, `383 odds pool, got ${oddsPool.length}`);
assert(oddsPool.filter((r) => r.y === 1).length === 192, `192 tokened in odds pool, got ${oddsPool.filter((r) => r.y === 1).length}`);
assert(oddsPool.filter((r) => r.y === 0).length === 191, `191 pre-token in odds pool, got ${oddsPool.filter((r) => r.y === 0).length}`);
process.stdout.write(`pools OK: 758 protocols, 128 comps (95 dated), odds pool 383 (192 tokened / 191 pre-token)\n`);

// ---------- splits ----------

interface Split {
  train: number[];
  test: number[];
}

const CV_SEEDS = [11, 22, 33, 44, 55];

function cvSplits(n: number, seeds: number[] = CV_SEEDS, folds = 10): Split[] {
  const out: Split[] = [];
  for (const seed of seeds) {
    const order = shuffled(Array.from({ length: n }, (_, i) => i), rng(seed));
    for (let f = 0; f < folds; f++) {
      const test = order.filter((_, j) => j % folds === f);
      const testSet = new Set(test);
      out.push({ train: order.filter((i) => !testSet.has(i)), test });
    }
  }
  return out;
}

function innerSplits(train: number[], folds = 5): Split[] {
  const order = shuffled(train, rng(7));
  const out: Split[] = [];
  for (let f = 0; f < folds; f++) {
    const test = order.filter((_, j) => j % folds === f);
    const testSet = new Set(test);
    out.push({ train: order.filter((i) => !testSet.has(i)), test });
  }
  return out;
}

function wfSplits(datedIdx: number[], fracs: number[]): Split[] {
  return fracs.map((frac) => {
    const cut = Math.floor(datedIdx.length * frac);
    return { train: datedIdx.slice(0, cut), test: datedIdx.slice(cut) };
  });
}

function looSplits(n: number): Split[] {
  return Array.from({ length: n }, (_, i) => ({ train: Array.from({ length: n }, (_, j) => j).filter((j) => j !== i), test: [i] }));
}

function holdoutSplit(all: number[], datedIdx: number[], keepFrac = 0.8): Split {
  const cut = Math.floor(datedIdx.length * keepFrac);
  const testSet = new Set(datedIdx.slice(cut));
  return { train: all.filter((i) => !testSet.has(i)), test: datedIdx.slice(cut) };
}

function pickNested<T>(train: number[], candidates: readonly unknown[], fit: (train: number[], param: unknown) => T, err: (model: T, i: number) => number): unknown {
  const inner = innerSplits(train);
  let best: unknown = candidates[candidates.length - 1];
  let bestErr = Infinity;
  for (const c of candidates) {
    const errs: number[] = [];
    for (const s of inner) {
      const m = fit(s.train, c);
      for (const i of s.test) errs.push(err(m, i));
    }
    const e = rmse(errs);
    if (e < bestErr - 1e-9) {
      bestErr = e;
      best = c;
    }
  }
  return best;
}

// ---------- value: four-way scoring ----------

const MARGIN = 0.01;

interface FourWay {
  inSample: number;
  cv: number;
  walkForward: number;
  loo: number;
  holdout: number;
  missLoo: number;
  missWf: number;
  holdoutN: number;
}

interface Fitter {
  fit: (train: number[]) => unknown;
  err: (model: unknown, i: number) => number;
}

function datedIdx(): number[] {
  const bySlug = new Map(comps.map((c, i) => [c.slug, i]));
  return dated.map((c) => bySlug.get(c.slug)!);
}

function scoreFourValue(f: Fitter): FourWay {
  const n = comps.length;
  const dIdx = datedIdx();
  const cv = cvSplits(n);
  const wf = wfSplits(dIdx, [0.4, 0.55, 0.7]);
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
  const miss = (errs: number[]): number => Math.exp(median(errs.map((e) => Math.abs(e * Math.LN10))));
  return {
    inSample: rmse(inErrs),
    cv: rmse(cvErrs),
    walkForward: rmse(wfErrs),
    loo: rmse(looErrs),
    holdout: rmse(holdErrs),
    missLoo: miss(looErrs),
    missWf: miss(wfErrs),
    holdoutN: hold.test.length,
  };
}

const xOf = (c: Comp): number => Math.log10(c.tvl);
const gOf = (c: Comp): number => growth(c.chg7d);

function curveFitter(): Fitter {
  const row = (c: Comp): number[] => [1, xOf(c)];
  return {
    fit: (train) => ols(train.map((i) => row(comps[i]!)), train.map((i) => comps[i]!.y)),
    err: (beta, i) => dot(row(comps[i]!), beta as number[]) - comps[i]!.y,
  };
}

function houseFitter(): Fitter {
  const houseLog = (c: Comp): number => {
    const gp = clamp(c.chg7d ?? 0, -60, 120);
    const maturity = 0.6 + (Math.min(Math.max(ageOr(c.age), 0), 1095) / 1095) * 0.4;
    return Math.log10(Math.max(1, c.tvl * 0.25 * (1 + (gp / 100) * 0.5) * maturity));
  };
  return { fit: () => null, err: (_m, i) => houseLog(comps[i]!) - comps[i]!.y };
}

// V1. Category slopes, shrunk toward the global slope.
function v1Fitter(): Fitter {
  const fitWith = (train: number[], k: number): { slopes: Map<string, number>; intercepts: Map<string, number>; gSlope: number; gInt: number } => {
    const X = train.map((i) => [1, xOf(comps[i]!)]);
    const y = train.map((i) => comps[i]!.y);
    const [gInt, gSlope] = ols(X, y);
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
  const pred = (m: { slopes: Map<string, number>; intercepts: Map<string, number>; gSlope: number; gInt: number }, c: Comp): number => {
    const key = c.category ?? 'Other';
    const s = m.slopes.get(key);
    if (s === undefined) return m.gInt + m.gSlope * xOf(c);
    return m.intercepts.get(key)! + s * xOf(c);
  };
  return {
    fit: (train) => {
      const k = pickNested(train, [5, 15, 50], fitWith, (m, i) => pred(m, comps[i]!) - comps[i]!.y) as number;
      return { model: fitWith(train, k), k };
    },
    err: (m, i) => pred((m as { model: ReturnType<typeof fitWith> }).model, comps[i]!) - comps[i]!.y,
  };
}

// V2. Quadratic curve.
function v2Fitter(): Fitter {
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
function v3Fitter(): Fitter {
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
function v4Fitter(): Fitter {
  const row = (c: Comp): number[] => [1, xOf(c)];
  const fitWith = (train: number[]): number[] => {
    const X = train.map((i) => row(comps[i]!));
    const y = train.map((i) => comps[i]!.y);
    let beta = ols(X, y);
    for (let it = 0; it < 50; it++) {
      const w = X.map((r, j) => 1 / Math.max(0.05, Math.abs(y[j]! - dot(r, beta))));
      const next = wols(X, y, w);
      let shift = 0;
      for (let j = 0; j < beta.length; j++) shift = Math.max(shift, Math.abs(next[j]! - beta[j]!));
      beta = next;
      if (shift < 1e-10) break;
    }
    return beta;
  };
  return {
    fit: (train) => fitWith(train),
    err: (beta, i) => dot(row(comps[i]!), beta as number[]) - comps[i]!.y,
  };
}

// V5. Winsorized OLS, clip level nested.
function v5Fitter(): Fitter {
  const row = (c: Comp): number[] => [1, xOf(c)];
  const fitWith = (train: number[], k: number): number[] => {
    const X = train.map((i) => row(comps[i]!));
    const y = train.map((i) => comps[i]!.y);
    const beta0 = ols(X, y);
    const res = y.map((v, j) => v - dot(X[j]!, beta0));
    const s = sd(res);
    const yc = y.map((v, j) => {
      const f = dot(X[j]!, beta0);
      return clamp(v, f - k * s, f + k * s);
    });
    return ols(X, yc);
  };
  return {
    fit: (train) => {
      const k = pickNested(train, [2.0, 2.5, 3.0], fitWith, (beta, i) => dot(row(comps[i]!), beta as number[]) - comps[i]!.y) as number;
      return { beta: fitWith(train, k), k };
    },
    err: (m, i) => dot(row(comps[i]!), (m as { beta: number[] }).beta) - comps[i]!.y,
  };
}

// V6. Growth interactions: (a) curve + g + g^2 ; (b) curve + g + g*(x - mean x).
function v6Fitter(variant: 'a' | 'b'): Fitter {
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
function v7Fitter(): Fitter {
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
      return { beta: fitWith(train, tau), tau };
    },
    err: (m, i) => dot(row(comps[i]!), (m as { beta: number[] }).beta) - comps[i]!.y,
  };
}

// V8. Curve + category-multiple ensemble, weight nested.
function catmultLog(train: number[], c: Comp, slope: number): number {
  const ratios = train.map((i) => Math.pow(10, comps[i]!.y) / comps[i]!.tvl);
  const globalMed = median(ratios);
  const key = c.category ?? 'Other';
  const inCat = train.filter((i) => (comps[i]!.category ?? 'Other') === key);
  const medCat = inCat.length > 0 ? median(inCat.map((i) => Math.pow(10, comps[i]!.y) / comps[i]!.tvl)) : globalMed;
  const mult = (inCat.length * medCat + 3 * globalMed) / (inCat.length + 3);
  return Math.log10(c.tvl) + Math.log10(mult) + (slope - 1) * Math.log10(c.tvl / 100_000_000);
}

function v8Fitter(): Fitter {
  const fitWith = (train: number[], w: number): { curve: number[]; slope: number; w: number; train: number[] } => {
    const X = train.map((i) => [1, xOf(comps[i]!)]);
    const y = train.map((i) => comps[i]!.y);
    const beta = ols(X, y);
    return { curve: beta, slope: beta[1]!, w, train: train.slice() };
  };
  const pred = (m: { curve: number[]; slope: number; w: number; train: number[] }, c: Comp): number => {
    const curveLog = dot([1, xOf(c)], m.curve);
    const cmLog = catmultLog(m.train, c, m.slope);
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

// Placebos.
function placeboV1(): Fitter {
  // V1 with shuffled category labels (rng 99, fixed permutation of the 128 comps).
  const perm = shuffled(comps.map((c) => c.category ?? 'Other'), rng(99));
  const cats = new Map(comps.map((c, i) => [c.slug, perm[i]!]));
  const fitWith = (train: number[], k: number): { slopes: Map<string, number>; intercepts: Map<string, number>; gSlope: number; gInt: number } => {
    const X = train.map((i) => [1, xOf(comps[i]!)]);
    const y = train.map((i) => comps[i]!.y);
    const [gInt, gSlope] = ols(X, y);
    const byCat = new Map<string, number[]>();
    for (const i of train) {
      const key = cats.get(comps[i]!.slug)!;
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
  const pred = (m: { slopes: Map<string, number>; intercepts: Map<string, number>; gSlope: number; gInt: number }, c: Comp): number => {
    const key = cats.get(c.slug)!;
    const s = m.slopes.get(key);
    if (s === undefined) return m.gInt + m.gSlope * xOf(c);
    return m.intercepts.get(key)! + s * xOf(c);
  };
  return {
    fit: (train) => {
      const k = pickNested(train, [5, 15, 50], fitWith, (m, i) => pred(m, comps[i]!) - comps[i]!.y) as number;
      return fitWith(train, k);
    },
    err: (m, i) => pred(m as { slopes: Map<string, number>; intercepts: Map<string, number>; gSlope: number; gInt: number }, comps[i]!) - comps[i]!.y,
  };
}

function placeboV6(): Fitter {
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

// ---------- odds: table, logistic, hazard, four-way scoring ----------

const AGE_BUCKETS: [number, number][] = [
  [0, 180],
  [181, 365],
  [366, 730],
  [731, 1100],
  [1101, Number.POSITIVE_INFINITY],
];

function ageBucket(age: number): number {
  for (let i = 0; i < AGE_BUCKETS.length; i++) {
    if (age >= AGE_BUCKETS[i]![0] && age <= AGE_BUCKETS[i]![1]) return i;
  }
  return AGE_BUCKETS.length - 1;
}

interface OddsTable {
  bucketRates: number[];
  globalRate: number;
  cells: [number, string, number, number][];
}

function fitTable(rows: OddsRow[]): OddsTable {
  const bucketN = AGE_BUCKETS.map(() => 0);
  const bucketY = AGE_BUCKETS.map(() => 0);
  const cellMap = new Map<string, { n: number; y: number }>();
  for (const r of rows) {
    const b = ageBucket(r.age);
    bucketN[b]!++;
    bucketY[b]! += r.y;
    const key = `${b}|${r.category ?? 'Other'}`;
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
  return { bucketRates, globalRate, cells };
}

function tableOdds(table: OddsTable, category: string | null, age: number): number {
  const b = ageBucket(age);
  const bucketRate = table.bucketRates[b] ?? table.globalRate;
  const cell = table.cells.find((c) => c[0] === b && c[1] === (category ?? 'Other'));
  if (!cell) return clamp(bucketRate, 0.05, 0.95);
  return clamp((cell[3] + 5 * bucketRate) / (cell[2] + 5), 0.05, 0.95);
}

type FeatureFn = (r: OddsRow) => number[];

const baseFeatures: FeatureFn = (r) => [Math.log(r.tvl), Math.log(1 + r.age), growth(r.chg7d), Math.log(1 + r.chains.length)];

interface Logistic {
  means: number[];
  sds: number[];
  beta: number[];
}

function fitLogistic(rows: OddsRow[], featureFn: FeatureFn, warmBeta?: number[]): Logistic {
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

function logisticPredict(m: Logistic, featureFn: FeatureFn, r: OddsRow): number {
  const f = featureFn(r);
  const z = [1, ...f.map((v, j) => (v - m.means[j]!) / m.sds[j]!)];
  const s = z.reduce((a, v, j) => a + v * m.beta[j]!, 0);
  return 1 / (1 + Math.exp(-s));
}

// Hazard: piecewise-constant per age bucket, current-status ML.
function bucketExposure(age: number): number[] {
  return AGE_BUCKETS.map(([lo, hi]) => {
    if (age < lo) return 0;
    return Math.min(age, hi) - lo + 1;
  });
}

function cumHazard(h: number[], age: number): number {
  const t = bucketExposure(age);
  let s = 0;
  for (let b = 0; b < h.length; b++) s += h[b]! * t[b]!;
  return s;
}

function survival(h: number[], age: number): number {
  return Math.exp(-cumHazard(h, age));
}

function hazard12(h: number[], age: number): number {
  return 1 - survival(h, age + 365) / survival(h, age);
}

function hazardEver(h: number[], age: number): number {
  return 1 - survival(h, age);
}

function fitHazard(rows: OddsRow[]): number[] {
  const exposures = rows.map((r) => bucketExposure(r.age));
  const table = fitTable(rows);
  const h = table.bucketRates.map((rate, b) => {
    const [lo, hi] = AGE_BUCKETS[b]!;
    const width = hi === Number.POSITIVE_INFINITY ? 730 : hi - lo + 1;
    return Math.max(1e-6, -Math.log(Math.max(1e-6, 1 - clamp(rate, 0.01, 0.99))) / width);
  });
  const logLik = (hh: number[]): number => {
    let ll = 0;
    for (let i = 0; i < rows.length; i++) {
      const t = exposures[i]!;
      let H = 0;
      for (let b = 0; b < hh.length; b++) H += hh[b]! * t[b]!;
      if (rows[i]!.y === 1) ll += Math.log(Math.max(1e-12, 1 - Math.exp(-H)));
      else ll += -H;
    }
    return ll;
  };
  let ll = logLik(h);
  for (let round = 0; round < 40; round++) {
    let improved = false;
    for (let b = 0; b < h.length; b++) {
      for (const mult of [1.5, 1 / 1.5]) {
        const trial = h.slice();
        trial[b] = Math.max(1e-9, trial[b]! * mult);
        const ll2 = logLik(trial);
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

// ---------- odds four-way scoring ----------

interface OddsFourWay {
  loo: number;
  walkForward: number;
  cv: number;
  holdout: number;
  holdoutN: number;
}

type OddsFactory = (train: OddsRow[]) => (r: OddsRow) => number;

function scoreFourOdds(make: OddsFactory): OddsFourWay {
  const pool = oddsPool;
  const n = pool.length;
  const ordered = pool.slice().sort((a, b) => b.age - a.age || (a.slug < b.slug ? -1 : 1));
  const orderIdx = ordered.map((r) => pool.indexOf(r));
  const looPreds: number[] = [];
  const looYs: number[] = [];
  for (let i = 0; i < n; i++) {
    const train = pool.filter((_, j) => j !== i);
    looPreds.push(make(train)(pool[i]!));
    looYs.push(pool[i]!.y);
  }
  const wf: number[] = [];
  for (const frac of [0.3, 0.4, 0.5, 0.6, 0.7]) {
    const cut = Math.floor(n * frac);
    const train = ordered.slice(0, cut);
    const test = ordered.slice(cut);
    const pred = make(train);
    wf.push(brier(test.map((r) => pred(r)), test.map((r) => r.y)));
  }
  const cvErrs: number[] = [];
  for (const s of cvSplits(n)) {
    const train = s.train.map((i) => pool[i]!);
    const pred = make(train);
    for (const i of s.test) cvErrs.push((pred(pool[i]!) - pool[i]!.y) ** 2);
  }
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

function blendFactory(featureFn: FeatureFn = baseFeatures, fullBeta?: number[]): OddsFactory {
  return (train) => {
    const table = fitTable(train);
    const log = fitLogistic(train, featureFn, fullBeta);
    return (r) => {
      const t = tableOdds(table, r.category, r.age);
      const l = logisticPredict(log, featureFn, r);
      return 0.5 * t + 0.5 * l;
    };
  };
}

function tableOnlyFactory(): OddsFactory {
  return (train) => {
    const table = fitTable(train);
    return (r) => tableOdds(table, r.category, r.age);
  };
}

function logisticOnlyFactory(fullBeta?: number[]): OddsFactory {
  return (train) => {
    const log = fitLogistic(train, baseFeatures, fullBeta);
    return (r) => logisticPredict(log, baseFeatures, r);
  };
}

function baseRateFactory(): OddsFactory {
  return (train) => {
    const rate = train.reduce((s, r) => s + r.y, 0) / Math.max(1, train.length);
    return (_r) => rate;
  };
}

function hazardEverFactory(): OddsFactory {
  return (train) => {
    const h = fitHazard(train);
    return (r) => hazardEver(h, r.age);
  };
}

// O1. Hazard as a fifth logistic feature.
function o1Factory(fullBeta?: number[]): OddsFactory {
  return (train) => {
    const table = fitTable(train);
    const h = fitHazard(train);
    const feat: FeatureFn = (r) => [...baseFeatures(r), hazard12(h, r.age)];
    const log = fitLogistic(train, feat, fullBeta);
    return (r) => {
      const t = tableOdds(table, r.category, r.age);
      const l = logisticPredict(log, feat, r);
      return 0.5 * t + 0.5 * l;
    };
  };
}

// O2. Chains x age interaction in the logistic.
function o2Factory(): OddsFactory {
  const feat: FeatureFn = (r) => [...baseFeatures(r), Math.log(1 + r.chains.length) * Math.log(1 + r.age)];
  return blendFactory(feat);
}

// O3. Age x growth-sign table + logistic blend.
function o3Factory(): OddsFactory {
  return (train) => {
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
      const l = logisticPredict(log, baseFeatures, r);
      return 0.5 * t + 0.5 * l;
    };
  };
}

// P3. O1 with shuffled hazard values (permutation over the whole pool, by slug).
function placeboO1(): OddsFactory {
  return (train) => {
    const table = fitTable(train);
    const h = fitHazard(train);
    const perm = shuffled(oddsPool.map((r) => hazard12(h, r.age)), rng(99));
    const hzMap = new Map(oddsPool.map((r, i) => [r.slug, perm[i]!]));
    const feat: FeatureFn = (r) => [...baseFeatures(r), hzMap.get(r.slug) ?? 0.5];
    const log = fitLogistic(train, feat);
    return (r) => {
      const t = tableOdds(table, r.category, r.age);
      const l = logisticPredict(log, feat, r);
      return 0.5 * t + 0.5 * l;
    };
  };
}

// ---------- run ----------

const f4 = (x: number): string => x.toFixed(4);

function valueLine(spec: string, s: FourWay): string {
  return `${spec.padEnd(22)} CV ${f4(s.cv)}  WF ${f4(s.walkForward)}  LOO ${f4(s.loo)}  holdout ${f4(s.holdout)} (n=${s.holdoutN})  miss x${s.missLoo.toFixed(2)}/x${s.missWf.toFixed(2)}`;
}

function oddsLine(spec: string, s: OddsFourWay): string {
  return `${spec.padEnd(22)} LOO ${f4(s.loo)}  WF ${f4(s.walkForward)}  CV ${f4(s.cv)}  holdout ${f4(s.holdout)} (n=${s.holdoutN})`;
}

const valueResults: [string, FourWay][] = [];
const oddsResults: [string, OddsFourWay][] = [];

process.stdout.write('\n--- value (log10 RMSE; ship needs CV and WF both >0.01 below curve) ---\n');
const curve = scoreFourValue(curveFitter());
valueResults.push(['curve (incumbent)', curve]);
process.stdout.write(valueLine('curve (incumbent)', curve) + '\n');
const house = scoreFourValue(houseFitter());
valueResults.push(['house', house]);
process.stdout.write(valueLine('house', house) + '\n');

// Reproduction gate.
const reproOk = Math.abs(curve.cv - 0.9178) < 0.00005 && Math.abs(curve.walkForward - 0.9258) < 0.00005;
process.stdout.write(`reproduction gate (curve CV 0.9178 / WF 0.9258): ${reproOk ? 'PASS' : 'FAIL — folds differ, STOP'}\n`);
if (!reproOk) process.exit(1);

const challengers: [string, () => Fitter][] = [
  ['V1 cat-slopes', v1Fitter],
  ['V2 quadratic', v2Fitter],
  ['V3 piecewise', v3Fitter],
  ['V4 L1 median', v4Fitter],
  ['V5 winsorized', v5Fitter],
  ['V6a growth+g2', () => v6Fitter('a')],
  ['V6b growth x TVL', () => v6Fitter('b')],
  ['V7 recency-wtd', v7Fitter],
  ['V8 curve+catmult', v8Fitter],
  ['P1 V1 shuffled cats', placeboV1],
  ['P2 V6a shuffled g', placeboV6],
];
for (const [name, make] of challengers) {
  const s = scoreFourValue(make());
  valueResults.push([name, s]);
  const ship = curve.cv - s.cv > MARGIN && curve.walkForward - s.walkForward > MARGIN;
  process.stdout.write(valueLine(name, s) + (ship ? '  *** SHIPS ***' : '') + '\n');
}

process.stdout.write('\n--- odds (Brier; ship needs LOO and WF both >0.01 below blend) ---\n');
const fullLogistic = fitLogistic(oddsPool, baseFeatures);
const blend = scoreFourOdds(blendFactory(baseFeatures, fullLogistic.beta));
oddsResults.push(['blend (incumbent)', blend]);
process.stdout.write(oddsLine('blend (incumbent)', blend) + '\n');
const base = scoreFourOdds(baseRateFactory());
oddsResults.push(['base rate', base]);
process.stdout.write(oddsLine('base rate', base) + '\n');
const tableOnly = scoreFourOdds(tableOnlyFactory());
oddsResults.push(['table alone', tableOnly]);
process.stdout.write(oddsLine('table alone', tableOnly) + '\n');
const logOnly = scoreFourOdds(logisticOnlyFactory(fullLogistic.beta));
oddsResults.push(['logistic alone', logOnly]);
process.stdout.write(oddsLine('logistic alone', logOnly) + '\n');
const hzEver = scoreFourOdds(hazardEverFactory());
oddsResults.push(['hazard implied-ever', hzEver]);
process.stdout.write(oddsLine('hazard implied-ever', hzEver) + '\n');

const reproOddsOk = Math.abs(blend.loo - 0.2037) < 0.00005 && Math.abs(blend.walkForward - 0.2565) < 0.00005;
process.stdout.write(`reproduction gate (blend LOO 0.2037 / WF 0.2565): ${reproOddsOk ? 'PASS' : 'FAIL — folds differ, STOP'}\n`);
if (!reproOddsOk) process.exit(1);

const oddsChallengers: [string, () => OddsFactory][] = [
  ['O1 hazard feature', () => o1Factory()],
  ['O2 chains x age', o2Factory],
  ['O3 age x growth tbl', o3Factory],
  ['P3 O1 shuffled hz', placeboO1],
];
for (const [name, make] of oddsChallengers) {
  const s = scoreFourOdds(make());
  oddsResults.push([name, s]);
  const ship = blend.loo - s.loo > MARGIN && blend.walkForward - s.walkForward > MARGIN;
  process.stdout.write(oddsLine(name, s) + (ship ? '  *** SHIPS ***' : '') + '\n');
}

const lines: string[] = [
  '# Token Radar v5 — TEST RESULTS (scratch, pre-registered)',
  '',
  `Run: 7 Dec 2026. Pools asserted: 128 value comps (95 dated), odds pool 383 (192 tokened / 191 pre-token).`,
  `Reproduction gates: curve CV 0.9178 / WF 0.9258 ${reproOk ? 'PASS' : 'FAIL'}; blend LOO 0.2037 / WF 0.2565 ${reproOddsOk ? 'PASS' : 'FAIL'}.`,
  '',
  '## Value — log10 RMSE (ship: beat curve on CV and WF by >0.01)',
  '',
  '| Model | CV | Walk-fwd | LOO | Holdout | Miss LOO/WF | Ships? |',
  '|---|---:|---:|---:|---:|---:|:---:|',
  ...valueResults.map(([name, s]) => {
    const ship = name !== 'curve (incumbent)' && name !== 'house' && curve.cv - s.cv > MARGIN && curve.walkForward - s.walkForward > MARGIN;
    return `| ${name} | ${f4(s.cv)} | ${f4(s.walkForward)} | ${f4(s.loo)} | ${f4(s.holdout)} | x${s.missLoo.toFixed(2)} / x${s.missWf.toFixed(2)} | ${ship ? 'YES' : 'no'} |`;
  }),
  '',
  '## Odds — Brier (ship: beat blend on LOO and WF by >0.01)',
  '',
  '| Model | LOO | Walk-fwd | CV | Holdout | Ships? |',
  '|---|---:|---:|---:|---:|:---:|',
  ...oddsResults.map(([name, s]) => {
    const ship = name !== 'blend (incumbent)' && blend.loo - s.loo > MARGIN && blend.walkForward - s.walkForward > MARGIN;
    return `| ${name} | ${f4(s.loo)} | ${f4(s.walkForward)} | ${f4(s.cv)} | ${f4(s.holdout)} | ${ship ? 'YES' : 'no'} |`;
  }),
  '',
];
writeFileSync('scratch/TEST-RESULTS.md', lines.join('\n'));
process.stdout.write('\nwrote scratch/TEST-RESULTS.md\n');
