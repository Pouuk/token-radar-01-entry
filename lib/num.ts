// Radar v6 ("radar-fit-6") — numeric toolkit, rewritten for v6.
//
// Dense solver, least squares (plain, weighted, ridge), robust fits
// (Huber and, new in v6, L1 median regression by reweighting), seeded
// randomness (no Math.random anywhere, so two runs write the same
// bytes), and the summaries the validation tables report. Standard
// library only. The arithmetic is the v4 arithmetic: same solver, same
// loop order, same seeds — so the fitted numbers come out identical.

export function dot(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!;
  return s;
}

export function mean(v: number[]): number {
  let s = 0;
  for (const x of v) s += x;
  return s / Math.max(1, v.length);
}

export function median(v: number[]): number {
  const s = v.slice().sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 === 1 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

export function quantile(v: number[], q: number): number {
  const s = v.slice().sort((a, b) => a - b);
  if (s.length === 0) return NaN;
  const pos = q * (s.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return s[lo]!;
  return s[lo]! + (s[hi]! - s[lo]!) * (pos - lo);
}

/** Population sd (the denominator the fits' standardisation uses). */
export function sd(v: number[]): number {
  const m = mean(v);
  return Math.sqrt(mean(v.map((x) => (x - m) * (x - m))));
}

export function rmse(errs: number[]): number {
  let s = 0;
  for (const e of errs) s += e * e;
  return Math.sqrt(s / Math.max(1, errs.length));
}

export function brier(preds: number[], ys: number[]): number {
  let s = 0;
  for (let i = 0; i < preds.length; i++) s += (preds[i]! - ys[i]!) ** 2;
  return s / Math.max(1, preds.length);
}

export function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

export function round4(n: number): number {
  return Math.round(n * 1e4) / 1e4;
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

/** Normal equations for rows X, targets y, optional row weights, ridge k on all but the intercept. */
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

/** Plain OLS coefficients for design rows X and targets y. */
export function ols(X: number[][], y: number[]): number[] {
  const { A, b } = normalEq(X, y, null, 0);
  return solve(A, b);
}

/** Weighted OLS coefficients (row weights w). */
export function wols(X: number[][], y: number[], w: number[]): number[] {
  const { A, b } = normalEq(X, y, w, 0);
  return solve(A, b);
}

/**
 * Ridge coefficients: L2 penalty k on every coefficient except the
 * intercept. Design rows must already be standardised for k to mean
 * the same thing across features.
 */
export function ridge(X: number[][], y: number[], k: number): number[] {
  const { A, b } = normalEq(X, y, null, k);
  return solve(A, b);
}

/**
 * Huber fit by IRLS: residuals larger than delta (target units) are
 * down-weighted linearly, so a few protocols 30x off the line stop
 * dragging the fit. Returns coefficients and rounds run.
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

/**
 * L1 (median regression) fit by IRLS — NEW in v6, for the single
 * challenger (curve + 7d growth). Minimises sum |residual| instead of
 * sum residual^2, so the >30x vertical outliers count as one vote
 * each instead of dominating the fit. Weights 1/max(|r|, eps) from
 * the OLS start, 50 rounds max, same 1e-10 stop as Huber.
 */
export function l1(X: number[][], y: number[], rounds = 50): { beta: number[]; rounds: number } {
  let beta = ols(X, y);
  let used = 0;
  for (let it = 0; it < rounds; it++) {
    used = it + 1;
    const w = X.map((row, i) => 1 / Math.max(Math.abs(y[i]! - dot(row, beta)), 1e-3));
    const next = wols(X, y, w);
    let shift = 0;
    for (let j = 0; j < beta.length; j++) shift = Math.max(shift, Math.abs(next[j]! - beta[j]!));
    beta = next;
    if (shift < 1e-10) break;
  }
  return { beta, rounds: used };
}
