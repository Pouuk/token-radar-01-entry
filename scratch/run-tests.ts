// Scratch: run the v6 model tests and print the tables (not part of the entry).
// Pre-registered in scratch/PRE-REG.md before this ran: the one challenger
// is L1 curve + 7d growth; it ships only if it beats the curve on BOTH
// blinds by >0.01, wins 3+ of 4 ways, and does not lose the median miss
// on LOO or walk-forward.
import { readFileSync } from 'node:fs';
import { parseSnap } from '../lib/snap.ts';
import { validateValue } from '../lib/value.ts';
import { validateOdds } from '../lib/odds.ts';

const snap = parseSnap(readFileSync(process.argv[2]!, 'utf8'));
const t0 = Date.now();
const v = validateValue(snap);
console.log(`value done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
console.log(`curve: intercept ${v.curveIntercept.toFixed(4)} slope ${v.curveSlope.toFixed(4)} | comps ${v.comps} dated ${v.datedComps}`);
console.log(`shipped value: ${v.shipped} — ${v.shippedNote}`);
console.log(`shipped model: ${JSON.stringify(v.shippedModel)}`);
console.log('--- value table (log10 RMSE) ---');
console.log('spec | inSample | CV | WF | LOO | holdout | missLOO | missWF | winsVsCurve');
for (const t of v.table) {
  const s = t.scores;
  console.log(`${t.spec} | ${s.inSample.toFixed(4)} | ${s.cv.toFixed(4)} | ${s.walkForward.toFixed(4)} | ${s.loo.toFixed(4)} | ${s.holdout.toFixed(4)} (n=${s.holdoutN}) | x${s.missLoo.toFixed(2)} | x${s.missWf.toFixed(2)} | ${t.winsVsIncumbent}/4`);
}
console.log(`placebo huber: CV ${v.placeboHuber.scores.cv.toFixed(4)} WF ${v.placeboHuber.scores.walkForward.toFixed(4)}`);
console.log(`placebo catmult: CV ${v.placeboCatMult.scores.cv.toFixed(4)} WF ${v.placeboCatMult.scores.walkForward.toFixed(4)}`);
console.log(`blind miss: curve LOO x${v.blindMiss.loo.curve.toFixed(2)} / house x${v.blindMiss.loo.house.toFixed(2)}; WF curve x${v.blindMiss.walkForward.curve.toFixed(2)} / house x${v.blindMiss.walkForward.house.toFixed(2)}`);
console.log(`conformal half-width ${v.conformalHalfWidthLog10.toFixed(3)} coverage ${v.conformalCoverage.toFixed(2)}; per-cat coverage ${v.categoryBandCoverage.toFixed(2)}`);
console.log(`boot SE: slope ${v.bootSlopeSe.toFixed(4)} intercept ${v.bootInterceptSe.toFixed(4)}`);
console.log(`dedup: full ${v.dedup.full} highTvl ${v.dedup.highTvl} earliest ${v.dedup.earliest}; catMult global median ${v.catMultGlobalMed.toFixed(4)}`);
console.log('--- v6 challenger: L1 curve + 7d growth ---');
const c = v.challenger;
console.log(`beta (full fit): ${c.beta.map((b) => b.toFixed(4)).join(', ')}`);
console.log(`challenger: CV ${c.scores.cv.toFixed(4)} WF ${c.scores.walkForward.toFixed(4)} LOO ${c.scores.loo.toFixed(4)} holdout ${c.scores.holdout.toFixed(4)} missLOO x${c.scores.missLoo.toFixed(2)} missWF x${c.scores.missWf.toFixed(2)} wins ${c.winsVsIncumbent}/4`);
console.log(`placebo (shuffled growth): CV ${v.challengerPlacebo.scores.cv.toFixed(4)} WF ${v.challengerPlacebo.scores.walkForward.toFixed(4)} LOO ${v.challengerPlacebo.scores.loo.toFixed(4)} holdout ${v.challengerPlacebo.scores.holdout.toFixed(4)}`);
console.log(`curve for reference: CV ${v.table[0]!.scores.cv.toFixed(4)} WF ${v.table[0]!.scores.walkForward.toFixed(4)} missLOO x${v.table[0]!.scores.missLoo.toFixed(2)} missWF x${v.table[0]!.scores.missWf.toFixed(2)}`);
console.log(`SHIPS: ${v.challengerShips} — ${v.challengerNote}`);

const t1 = Date.now();
const { validation: o } = validateOdds(snap);
console.log(`\nodds done in ${((Date.now() - t1) / 1000).toFixed(1)}s`);
console.log(`pool ${o.pool} token rate ${o.tokenRate.toFixed(3)}; buckets ${o.bucketRates.map((r, i) => `${r.toFixed(3)}(n=${o.bucketN[i]})`).join(' ')}`);
console.log(`logistic beta: ${o.logisticBeta.map((b) => b.toFixed(4)).join(', ')}`);
console.log('--- odds Brier (LOO / WF / CV / holdout) ---');
for (const [name, b] of [['table', o.tableBrier], ['logistic', o.logisticBrier], ['blend', o.blendBrier], ['base', o.baseBrier]] as const) {
  console.log(`${name}: ${b.loo.toFixed(4)} / ${b.walkForward.toFixed(4)} / ${b.cv.toFixed(4)} / ${b.holdout.toFixed(4)} (n=${b.holdoutN})`);
}
console.log(`age-only LOO ${o.ageOnlyBrierLoo.toFixed(4)}; category-only LOO ${o.categoryOnlyBrierLoo.toFixed(4)}; useBlend ${o.useBlend}`);
console.log('--- hazard (A) ---');
const h = o.hazard;
console.log(`implied-ever: LOO ${h.fourWay.loo.toFixed(4)} / WF ${h.fourWay.walkForward.toFixed(4)} / CV ${h.fourWay.cv.toFixed(4)} / holdout ${h.fourWay.holdout.toFixed(4)} (n=${h.fourWay.holdoutN})`);
console.log(`hazard shape (12m): ${h.shape.map((s) => `${s.bucket} ${s.h12.toFixed(3)}`).join(' | ')}`);
console.log(`hazards/day: ${h.hazardsPerDay.map((x) => x.toFixed(6)).join(', ')}`);
console.log(`placebo (shuffled ages): LOO ${h.placebo.loo.toFixed(4)} / WF ${h.placebo.walkForward.toFixed(4)} / CV ${h.placebo.cv.toFixed(4)} / holdout ${h.placebo.holdout.toFixed(4)}`);
console.log(`cat-shrunk hazard: LOO ${h.catShrunk.loo.toFixed(4)} / WF ${h.catShrunk.walkForward.toFixed(4)} / CV ${h.catShrunk.cv.toFixed(4)} / holdout ${h.catShrunk.holdout.toFixed(4)}`);
console.log(`hazard wins vs blend: ${h.winsVsBlend}/4; ships: ${h.ships}; ${h.note}`);
console.log('--- calibration (G) ---');
const cal = o.calibrationTest;
for (const f of cal.folds) console.log(`WF frac ${f.frac}: raw ${f.raw.toFixed(4)} calibrated ${f.calibrated.toFixed(4)} n=${f.n}`);
console.log(`improved ${cal.foldsImproved}/5; boot diff mean ${cal.bootDiffMean.toFixed(5)} CI [${cal.bootCiLo.toFixed(5)}, ${cal.bootCiHi.toFixed(5)}]; placebo diff ${cal.placeboDiff.toFixed(5)}; adopted ${cal.adopted}`);
console.log(`calibration fifths (LOO blend): ${o.calibration.map((f) => `${f.meanPred.toFixed(3)}/${f.observed.toFixed(3)}`).join(' ')}`);
console.log(`shipped odds: ${o.shipped} — ${o.shippedNote}`);
console.log(`\nTOTAL ${((Date.now() - t0) / 1000).toFixed(1)}s`);
