// Small numeric helpers for the radar: least squares (plain and
// ridge), a seeded shuffle/PRNG (determinism: no Math.random anywhere
// in the build), and the summary statistics the validation tables
// report. Standard library only.

/** Solve A x = b for a small dense square A by Gaussian elimination. */
export function solveLinear(Ain: number[][], bin: number[]): number[] {
  const n = bin.length;
  const M = Ain.map((row, i) => [...row, bin[i]!]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[piv]![c]!)) piv = r;
    const tmp = M[c]!;
    M[c] = M[piv]!;
    M[piv] = tmp;
    const d = M[c]![c]!;
    if (Math.abs(d) < 1e-12) throw new Error('ols: singular design matrix');
    for (let r = c + 1; r < n; r++) {
      const f = M[r]![c]! / d;
      for (let j = c; j <= n; j++) M[r]![j]! -= f * M[c]![j]!;
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let c = n - 1; c >= 0; c--) {
    let s = M[c]![n]!;
    for (let j = c + 1; j < n; j++) s -= M[c]![j]! * x[j]!;
    x[c] = s / M[c]![c]!;
  }
  return x;
}

/** OLS coefficients for design rows X and targets y (normal equations). */
export function olsFit(X: number[][], y: number[]): number[] {
  const k = X[0]!.length;
  const A = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const b = new Array<number>(k).fill(0);
  for (let i = 0; i < X.length; i++) {
    for (let a = 0; a < k; a++) {
      b[a]! += X[i]![a]! * y[i]!;
      for (let c = 0; c < k; c++) A[a]![c]! += X[i]![a]! * X[i]![c]!;
    }
  }
  return solveLinear(A, b);
}

/**
 * Ridge coefficients: OLS with an L2 penalty k on every coefficient
 * except the intercept. The design rows must already be standardised
 * (mean 0, sd 1) for k to mean the same thing across features.
 */
export function ridgeFit(X: number[][], y: number[], k: number): number[] {
  const n = X[0]!.length;
  const A = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const b = new Array<number>(n).fill(0);
  for (let i = 0; i < X.length; i++) {
    for (let a = 0; a < n; a++) {
      b[a]! += X[i]![a]! * y[i]!;
      for (let c = 0; c < n; c++) A[a]![c]! += X[i]![a]! * X[i]![c]!;
    }
  }
  for (let a = 1; a < n; a++) A[a]![a]! += k;
  return solveLinear(A, b);
}

/** Dot product of two equal-length vectors. */
export function dot(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!;
  return s;
}

/** Root-mean-square error of a list of residuals. */
export function rmse(errs: number[]): number {
  let s = 0;
  for (const e of errs) s += e * e;
  return Math.sqrt(s / Math.max(1, errs.length));
}

/** Median of a list of numbers. */
export function median(values: number[]): number {
  const s = values.slice().sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 === 1 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** The q-quantile (0..1) of a list, linear interpolation. */
export function quantile(values: number[], q: number): number {
  const s = values.slice().sort((a, b) => a - b);
  if (s.length === 0) return NaN;
  const pos = q * (s.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return s[lo]!;
  return s[lo]! + (s[hi]! - s[lo]!) * (pos - lo);
}

/** Mean of a list of numbers. */
export function mean(values: number[]): number {
  let s = 0;
  for (const v of values) s += v;
  return s / Math.max(1, values.length);
}

/** Clamp a number into [lo, hi]. */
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

/** Round to 4 decimal places (for stable, readable coefficients). */
export function round4(n: number): number {
  return Math.round(n * 1e4) / 1e4;
}
