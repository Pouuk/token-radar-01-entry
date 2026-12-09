import { readFileSync } from 'node:fs';
import { parseSnap as parse4, ageDays as age4 } from '../lib/snap.ts';
import { oddsPool as pool4, fitTable as table4, fitLogistic as logit4, tableOdds as tOdds4, logisticOdds as lOdds4 } from '../lib/odds.ts';
// v3 lib uses different field names; import via its modules
import { parseSnapshot as parse3 } from '../../token-radar-01-entry-v3/lib/snapshot.ts';
import { oddsPool as pool3, fitTable as table3, fitLogistic as logit3, tableOdds as tOdds3, logisticOdds as lOdds3 } from '../../token-radar-01-entry-v3/lib/odds.ts';
import { brier } from '../lib/num.ts';

const snap4 = parse4(readFileSync(process.argv[2]!, 'utf8'));
const snap3 = parse3(readFileSync(process.argv[2]!, 'utf8'));
const p4 = pool4(snap4);
const p3 = pool3(snap3);
console.log('pools equal:', p4.length, p3.length, p4.every((r, i) => r.slug === p3[i]!.slug && r.age === (p3[i] as any).age_days && r.y === (p3[i] as any).y));
const o4 = p4.slice().sort((a, b) => b.age - a.age || (a.slug < b.slug ? -1 : 1));
const o3 = (p3 as any[]).slice().sort((a: any, b: any) => b.age_days - a.age_days || (a.slug < b.slug ? -1 : 1));
console.log('order equal:', o4.every((r, i) => r.slug === o3[i].slug));
for (const frac of [0.3, 0.4, 0.5, 0.6, 0.7]) {
  const cut = Math.floor(o4.length * frac);
  const tr4 = o4.slice(0, cut), te4 = o4.slice(cut);
  const tr3 = o3.slice(0, cut), te3 = o3.slice(cut);
  const t4 = table4(tr4), l4 = logit4(tr4);
  const t3 = table3(tr3), l3 = logit3(tr3);
  const betaDiff = Math.sqrt(l4.beta.reduce((s, b, i) => s + (b - l3.beta[i]) ** 2, 0));
  const brierL4 = brier(te4.map((r) => lOdds4(l4, r.tvl, r.age, r.chg7d, r.chains.length)), te4.map((r) => r.y));
  const brierL3 = brier(te3.map((r) => lOdds3(l3, (r as any).tvl_usd, (r as any).age_days, (r as any).change_7d, (r as any).chains.length)), te3.map((r) => (r as any).y));
  const brierB4 = brier(te4.map((r) => 0.5 * tOdds4(t4, r.category, r.age) + 0.5 * lOdds4(l4, r.tvl, r.age, r.chg7d, r.chains.length)), te4.map((r) => r.y));
  const brierB3 = brier(te3.map((r) => 0.5 * tOdds3(t3, (r as any).category, (r as any).age_days) + 0.5 * lOdds3(l3, (r as any).tvl_usd, (r as any).age_days, (r as any).change_7d, (r as any).chains.length)), te3.map((r) => (r as any).y));
  console.log(`frac ${frac}: betaDiff ${betaDiff.toExponential(2)} logistic WF v4=${brierL4.toFixed(4)} v3=${brierL3.toFixed(4)} | blend v4=${brierB4.toFixed(4)} v3=${brierB3.toFixed(4)}`);
}
