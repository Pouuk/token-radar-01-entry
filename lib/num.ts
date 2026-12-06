// Radar v4 ("radar-fit-4") — small numeric toolkit.
//
// Everything the fits need and nothing else: a dense linear solver,
// least squares (plain, ridge, and Huber by reweighting), seeded
// randomness (no Math.random anywhere in the build, so two runs write
// the same bytes), and the summaries the validation tables report.
// Standard library only.

/** Solve A x = b for a small dense square A, Gaussian elimination with partial pivoting. */
export function solve(Ain: number[][], bin: number[]): number[] {
  const n = bin.length;
  const m = Ain.map((row, i) => [...row, bin[i]!]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r]![c]!) > Math.abs(m[piv]![c]!)) piv = r;
    const t = m[c]!;
    m[c] = m[piv]!;
    m[piv] = t;
    const d = m[c]![c]!;
    if (Math.abs(d) < 1e-12) throw new Error('num: singular matrix');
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

/** Normal-equation matrix and right-hand side for rows X, targets y, optional row weights. */
function normalEquations(X: number[][], y: number[], w: number[] | null, ridgeK: number): { A: number[][]; b: number[] } {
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

/** Plain OLS coefficients for design rows X and targets y. */
export function ols(X: number[][], y: number[]): number[] {
  const { A, b } = normalEquations(X, y, null, 0);
  return solve(A, b);
}

/** Weighted OLS coefficients (row weights w). */
export function wols(X: number[][], y: number[], w: number[]): number[] {
  const { A, b } = normalEquations(X, y, w, 0);
  return solve(A, b);
}

/**
 * Ridge coefficients: OLS with an L2 penalty k on every coefficient
 * except the intercept. The design rows must already be standardised
 * (mean 0, sd 1) for k to mean the same thing across features.
 */
export function ridge(X: number[][], y: number[], k: number): number[] {
  const { A, b } = normalEquations(X, y, null, k);
  return solve(A, b);
}

/**
 * Huber fit by iteratively reweighted least squares: residuals larger
 * than delta (in the target's units) are down-weighted linearly, so a
 * few protocols 30x off the line stop dragging the fit. Returns the
 * coefficients and the number of IRLS rounds run.
 */
export function huber(X: number[][], y: number[], delta: number, rounds = 30): { beta: number[]; rounds: number } {
  let beta = ols(X, y);
  let used = 0;
  for (let it = 0; it < rounds; it++) {
    used = it + 1;
    const w = X.map((row, i) => {
      const r = Math.abs(y[i]! - dot(row, beta));
      return r <= delta ? 1 : delta / r;
    });
    const next = wols(X, y, w);
    let shift = 0;
    for (let j = 0; j < beta.length; j++) shift = Math.max(shift, Math.abs(next[j]! - beta[j]!));
    beta = next;
    if (shift < 1e-10) break;
  }
  return { beta, rounds: used };
}

/** Dot product. */
export function dot(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!;
  return s;
}

/** Root-mean-square error. */
export function rmse(errs: number[]): number {
  let s = 0;
  for (const e of errs) s += e * e;
  return Math.sqrt(s / Math.max(1, errs.length));
}

/** Mean of a list. */
export function mean(v: number[]): number {
  let s = 0;
  for (const x of v) s += x;
  return s / Math.max(1, v.length);
}

/** Median of a list. */
export function median(v: number[]): number {
  const s = v.slice().sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 === 1 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** The q-quantile (0..1), linear interpolation. */
export function quantile(v: number[], q: number): number {
  const s = v.slice().sort((a, b) => a - b);
  if (s.length === 0) return NaN;
  const pos = q * (s.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return s[lo]!;
  return s[lo]! + (s[hi]! - s[lo]!) * (pos - lo);
}

/** Sample standard deviation (population denominator, matching the fits' standardisation). */
export function sd(v: number[]): number {
  const m = mean(v);
  return Math.sqrt(mean(v.map((x) => (x - m) * (x - m))));
}

/** Clamp into [lo, hi]. */
export function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

/** Deterministic PRNG (mulberry32). One seed, one stream, every run. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A shuffled copy of an array, from a seeded PRNG. */
export function shuffled<T>(arr: readonly T[], next: () => number): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    const t = a[i]!;
    a[i] = a[j]!;
    a[j] = t;
  }
  return a;
}

/** Round to 4 decimal places (stable, readable coefficients). */
export function round4(n: number): number {
  return Math.round(n * 1e4) / 1e4;
}

/** Brier score: mean squared error of probabilities against 0/1 outcomes. */
export function brier(preds: number[], ys: number[]): number {
  let s = 0;
  for (let i = 0; i < preds.length; i++) s += (preds[i]! - ys[i]!) ** 2;
  return s / Math.max(1, preds.length);
}
