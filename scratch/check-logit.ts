import { readFileSync } from 'node:fs';
import { parseSnap } from '../lib/snap.ts';
import { oddsPool, fitLogistic } from '../lib/odds.ts';
const snap = parseSnap(readFileSync(process.argv[2]!, 'utf8'));
const pool = oddsPool(snap);
const ordered = pool.slice().sort((a, b) => b.age - a.age || (a.slug < b.slug ? -1 : 1));
for (const frac of [0.3, 0.5, 0.7]) {
  const cut = Math.floor(ordered.length * frac);
  const train = ordered.slice(0, cut);
  const cold = fitLogistic(train);
  const warm = fitLogistic(train, fitLogistic(pool).beta);
  const dist = Math.sqrt(cold.beta.reduce((s, b, i) => s + (b - warm.beta[i]!) ** 2, 0));
  console.log(`frac ${frac} n_train=${train.length} beta-dist cold-vs-warm ${dist.toFixed(6)} cold=${cold.beta.map(b=>b.toFixed(4)).join(',')} warm=${warm.beta.map(b=>b.toFixed(4)).join(',')}`);
}
