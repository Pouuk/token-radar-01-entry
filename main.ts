// Token radar v6 ("radar-fit-6"): the entrypoint.
//
// Reads the sealed snapshot from /input/snapshot.json (or --input
// <file|dir>), fits the value curve and the token-odds blend at runtime,
// runs the experiment battery (Huber robust fit, category-multiple
// value, one-per-ticker comps, the 12-month hazard odds, nested
// calibration by fifths, and the v6 challenger L1 curve + 7d growth —
// every challenger reported with four-way held-out scores, kept or
// rejected by the pre-registered rule), ranks every rankable pre-token
// protocol by expected value, writes the ranked board to
// /output/board.json, the dashboard's data to /output/data.js, copies
// this repository's dashboard/ and screenshots/ to /output, and writes
// /output/dossier.json with the vendored make.fun library.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
//
// Standard library only; deterministic — two runs write the same bytes.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue } from './lib/board.ts';
import { buildRadar, dataScript } from './lib/radar.ts';
import { parseSnap } from './lib/snap.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

/** The scorer's own caps: the text cap shapes the bytes, the rest refuse. */
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** --name <value> out of the arguments, or the fallback. */
function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals === undefined ? fallback : withEquals.slice(name.length + 3);
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token radar: no snapshot at ${inputFile}: pass --input <snapshot.json|directory> or mount the sealed /input\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const started = Date.now();
const snap = parseSnap(readFileSync(inputFile, 'utf8'));
const { board, radar } = buildRadar(snap);
const issue = boardIssue(board, snap);
if (issue !== null) {
  process.stderr.write(`token radar: the model wrote a board the gate refuses: ${issue}\n`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(out, 'data.js'), dataScript(radar));

/** Copy one directory's regular files into `to`, skipping names that start with a dot. */
function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyFiles(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3) {
  process.stderr.write(`token radar: screenshots/ holds ${shots.length} image${shots.length === 1 ? '' : 's'}: hand in 3, the board, a detail view and a filtered view\n`);
  process.exit(1);
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`token radar: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters\n`);
    process.exit(1);
  }
}

// The dossier is written last: the scorer rebuilds it from this /output and compares bytes.
writeFileSync(join(out, 'dossier.json'), buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES, screenshots: SCREENSHOT_CAPS, dashboard: { max_files: 400, max_bytes: 4_194_304 } }));

const curve = radar.validation.value_table.find((t) => t.spec === 'curve')!;
const house = radar.validation.value_table.find((t) => t.spec === 'house')!;
const huber = radar.validation.value_table.find((t) => t.spec === 'huber')!;
const catmult = radar.validation.value_table.find((t) => t.spec === 'catmult')!;
const dedup = radar.validation.value_table.find((t) => t.spec === 'dedup-127')!;
const chall = radar.validation.challenger;
process.stdout.write(
  `token radar: ${snap.protos.length} protocols, ${snap.watchlist.length} on the watchlist, ${board.length} rows ranked (${radar.early_size} early, ${radar.ledger.lanes.find((l) => l.key === 'live-capped')!.count} live with a cap set aside)\n` +
    `token radar: curve log10(mcap) = ${radar.curve.intercept.toFixed(4)} + ${radar.curve.slope.toFixed(4)} x log10(TVL); CV ${curve.cv.toFixed(4)} / walk-forward ${curve.walk_forward.toFixed(4)} vs house ${house.cv.toFixed(4)} / ${house.walk_forward.toFixed(4)}\n` +
    `token radar: value ships ${radar.shipped_value} (${radar.shipped_value_note}); Huber CV ${huber.cv.toFixed(4)} / WF ${huber.walk_forward.toFixed(4)}, category-multiple CV ${catmult.cv.toFixed(4)} / WF ${catmult.walk_forward.toFixed(4)}, dedup-127 CV ${dedup.cv.toFixed(4)} / WF ${dedup.walk_forward.toFixed(4)} — all fail both blinds\n` +
    `token radar: challenger L1+growth CV ${chall.cv.toFixed(4)} / WF ${chall.walk_forward.toFixed(4)} / LOO ${chall.loo.toFixed(4)} / holdout ${chall.holdout.toFixed(4)}, miss LOO x${chall.miss_loo.toFixed(2)} / WF x${chall.miss_wf.toFixed(2)}, wins ${chall.wins}/4, ships ${radar.validation.challenger_ships} — ${radar.validation.challenger_note}\n` +
    `token radar: odds ships ${radar.odds.shipped} (${radar.odds.shipped_note}); blend Brier LOO ${radar.validation.odds_blend_brier.loo.toFixed(4)} / walk-forward ${radar.validation.odds_blend_brier.walk_forward.toFixed(4)} vs base ${radar.validation.odds_base_brier.loo.toFixed(4)} / ${radar.validation.odds_base_brier.walk_forward.toFixed(4)}; hazard implied-ever LOO ${radar.validation.hazard_four_way.loo.toFixed(4)} / WF ${radar.validation.hazard_four_way.walk_forward.toFixed(4)} — does not ship\n` +
    `token radar: farm verdicts FARM ${radar.verdict_counts.FARM} / THIN ${radar.verdict_counts.THIN} / SKIP ${radar.verdict_counts.SKIP}; quarantine ${radar.quarantine.map((q) => q.name).join(', ')}\n` +
    `token radar: planner scenarios ${radar.planner_scenarios.map((s) => `$${s.budget}/${s.hoursPerWeek}h takes ${s.taken.length} rows, net $${s.expectedNet.toFixed(2)}`).join('; ')}\n` +
    `token radar: wrote ${join(out, 'board.json')}, ${join(out, 'data.js')}, ${join(out, 'dashboard')}, ${join(out, 'screenshots')} (${shots.length} images) and ${join(out, 'dossier.json')} in ${((Date.now() - started) / 1000).toFixed(1)}s\n`,
);
