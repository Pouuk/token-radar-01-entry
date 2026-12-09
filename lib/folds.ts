// Radar v6 — the held-out machinery, shared by the value and odds tests.
//
// One place defines what "held out" means, so every model is scored on
// the same folds and no test can quietly pick friendlier ones:
//   - repeated 10-fold cross-validation, five seeded shuffles;
//   - chronological walk-forward at stated fractions of the dated rows
//     (oldest first — the training window is always the past);
//   - leave-one-out;
//   - a locked final chronological holdout (newest 20%), touched once.
// Nested selection (a tuning parameter chosen inside the training folds
// only) lives here too, so no outer score ever sees the parameter it
// reports. Rewritten for v6; the splits are the v4 splits.

import { median, rmse, rng, shuffled } from './num.ts';

export interface Split {
  train: number[];
  test: number[];
}

export const CV_SEEDS = [11, 22, 33, 44, 55];
export const WF_FRACS_VALUE = [0.4, 0.55, 0.7];
export const WF_FRACS_ODDS = [0.3, 0.4, 0.5, 0.6, 0.7];

/** Repeated 10-fold CV: five seeded shuffles, ten folds each. Indices refer to the full row list. */
export function cvSplits(n: number, seeds: number[] = CV_SEEDS, folds = 10): Split[] {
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

/** Inner 5-fold CV on one training set only (one fixed shuffle, seed 7) — the nested selector's folds. */
export function innerSplits(train: number[], folds = 5): Split[] {
  const order = shuffled(train, rng(7));
  const out: Split[] = [];
  for (let f = 0; f < folds; f++) {
    const test = order.filter((_, j) => j % folds === f);
    const testSet = new Set(test);
    out.push({ train: order.filter((i) => !testSet.has(i)), test });
  }
  return out;
}

/**
 * Walk-forward splits: `dated` is the row indices in chronological
 * order (oldest first); each fraction cuts the list there, trains on
 * the older part, tests the newer part.
 */
export function wfSplits(dated: number[], fracs: number[]): Split[] {
  return fracs.map((frac) => {
    const cut = Math.floor(dated.length * frac);
    return { train: dated.slice(0, cut), test: dated.slice(cut) };
  });
}

/** Leave-one-out splits. */
export function looSplits(n: number): Split[] {
  return Array.from({ length: n }, (_, i) => ({ train: Array.from({ length: n }, (_, j) => j).filter((j) => j !== i), test: [i] }));
}

/** The locked holdout: train on everything except the newest 20% of `dated`, test on those newest rows. */
export function holdoutSplit(all: number[], dated: number[], keepFrac = 0.8): Split {
  const cut = Math.floor(dated.length * keepFrac);
  const testSet = new Set(dated.slice(cut));
  return { train: all.filter((i) => !testSet.has(i)), test: dated.slice(cut) };
}

/** RMSE of a model's errors over a list of splits. `fit` trains on indices, `err` scores one test index. */
export function rmseOver<T>(splits: Split[], fit: (train: number[]) => T, err: (model: T, i: number) => number): number {
  const errs: number[] = [];
  for (const s of splits) {
    const m = fit(s.train);
    for (const i of s.test) errs.push(err(m, i));
  }
  return rmse(errs);
}

/** Median absolute error (in the error's own units) over a list of splits. */
export function medianAbsOver<T>(splits: Split[], fit: (train: number[]) => T, err: (model: T, i: number) => number): number {
  const errs: number[] = [];
  for (const s of splits) {
    const m = fit(s.train);
    for (const i of s.test) errs.push(Math.abs(err(m, i)));
  }
  return median(errs);
}

/**
 * Pick a tuning parameter by inner CV on one training set only: for
 * each candidate, fit on each inner training fold and score the inner
 * test fold; the candidate with the lowest inner RMSE wins, ties going
 * to the LAST candidate (the most conservative one — the grids below
 * are ordered from least to most shrinkage).
 */
export function pickNested<T>(
  train: number[],
  candidates: readonly unknown[],
  fit: (train: number[], param: unknown) => T,
  err: (model: T, i: number) => number,
): unknown {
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
