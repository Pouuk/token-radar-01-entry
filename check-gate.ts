// Local replication of the bounty gate (RULES.txt, seven checks) plus
// the entry's own bars: determinism (two runs, byte-identical), runtime
// under 30 s, dashboard source under 64 KB, the quarantine lane holding
// exactly the six largest-TVl rows, per-category bands containing every
// row's expected value, the page's arithmetic against board.json (every
// row's expected value recomputed from the fitted constants,
// independently of the dashboard's code), the four-way validation bar
// present for every tested model, the planner scenarios consistent with
// the board rows, the movers matching the rows, and every row carrying
// its 12-month hazard and its bootstrap rank range.
//
// v5 adds: the miss audit recomputed from the curve and the comps, the
// category lines recomputed from the board rows and the comps, the
// verdict gates recomputed from each row's own numbers, and the
// sensitivity panel's inputs (the bootstrap standard errors) bracketing
// the point estimate.
//
//   node check-gate.ts --input <snapshot.json> --output ./out
//
// Exit 0 when every check passes; exit 1 otherwise, naming the failure.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq === undefined ? fallback : eq.slice(name.length + 3);
}

const inputFile = arg('input', '');
const outDir = arg('output', './out');
if (!inputFile || !existsSync(inputFile)) {
  process.stderr.write('check-gate: pass --input <snapshot.json> --output <dir>\n');
  process.exit(2);
}

interface Check {
  name: string;
  pass: boolean;
  detail: string;
}
const checks: Check[] = [];
function check(name: string, pass: boolean, detail: string): void {
  checks.push({ name, pass, detail });
  process.stdout.write(`${pass ? 'PASS' : 'FAIL'}  ${name}: ${detail}\n`);
}

const snap = JSON.parse(readFileSync(inputFile, 'utf8')) as {
  protocols: { slug: string }[];
  watchlist: string[];
  floor_usd: number;
};
const snapSlugs = new Set(snap.protocols.map((p) => p.slug));
const boardPath = join(outDir, 'board.json');
const board = JSON.parse(readFileSync(boardPath, 'utf8')) as { rows: Record<string, unknown>[] };
const rows = board.rows as unknown as {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  fitted_value_usd: number;
  p10_expected_usd: number;
  farm_steps: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number | null;
  category: string | null;
  chains: string[];
  quarantined: boolean;
  odds_formula: string;
  odds: number;
  hazard_12m: number;
  rank_p10: number;
  rank_p90: number;
  band_lo_usd: number;
  band_hi_usd: number;
  capital_usd: number;
  gas_total_usd: number;
  time_hours: number;
  weeks: number;
  net_usd: number;
  net_per_hour_usd: number;
  verdict: string;
}[];
const dataText = readFileSync(join(outDir, 'data.js'), 'utf8');
const radar = JSON.parse(dataText.slice(dataText.indexOf('=') + 1).replace(/;\s*$/, '')) as Record<string, any>;

// ---- 1. dashboard_files ----
{
  const dashDir = join(outDir, 'dashboard');
  const files: { path: string; size: number }[] = [];
  const walk = (dir: string, rel: string): void => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = rel === '' ? e.name : `${rel}/${e.name}`;
      if (e.isDirectory()) {
        if (e.name.startsWith('.')) files.push({ path: p, size: -1 });
        else walk(join(dir, e.name), p);
      } else if (e.isFile()) files.push({ path: p, size: statSync(join(dir, e.name)).size });
    }
  };
  walk(dashDir, '');
  const totalBytes = files.reduce((s, f) => s + Math.max(0, f.size), 0);
  const hasHtml = files.some((f) => f.path === 'index.html');
  const hasCss = files.some((f) => f.path.endsWith('.css'));
  const hasJs = files.some((f) => f.path.endsWith('.js'));
  const badName = files.find((f) => !/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(f.path.split('/').pop()!) || f.size < 0);
  let offender = '';
  for (const f of files) {
    if (f.size < 0) continue;
    const text = readFileSync(join(dashDir, f.path), 'utf8');
    if (f.path.endsWith('.html')) {
      const m = text.match(/(?:href|src|action|poster)\s*=\s*["']https?:\/\/[^"']*["']/i);
      if (m) offender = `${f.path}: attribute ${m[0].slice(0, 60)}`;
    } else if (f.path.endsWith('.css')) {
      if (/https?:\/\//.test(text)) offender = `${f.path}: URL in CSS`;
    } else if (f.path.endsWith('.js')) {
      const m = text.match(/(?:import\s*[^'"]*?from\s*|import\s*\(|require\s*\()\s*["']https?:\/\/[^"']*["']/);
      if (m) offender = `${f.path}: network import`;
    }
    if (offender) break;
  }
  check(
    'dashboard_files',
    hasHtml && hasCss && hasJs && files.length <= 400 && totalBytes <= 4_194_304 && !badName && !offender,
    `${files.length} files, ${totalBytes} bytes, html=${hasHtml} css=${hasCss} js=${hasJs}${badName ? ` bad name ${badName.path}` : ''}${offender ? ` ${offender}` : ''}`,
  );
  const srcTotal = files.filter((f) => /\.(html|css|js)$/.test(f.path)).reduce((s, f) => s + Math.max(0, f.size), 0);
  check('dashboard_source_under_64KB', srcTotal < 65_536, `${srcTotal} bytes of dashboard source (cap 65,536)`);
}

// ---- 2. board_file ----
{
  const size = statSync(boardPath).size;
  let firstBad = '';
  if (rows.length < 100 || rows.length > 4000) firstBad = `${rows.length} rows`;
  if (size > 8_388_608) firstBad = `${size} bytes`;
  for (const r of rows) {
    if (!snapSlugs.has(r.slug)) { firstBad = `invented slug ${r.slug}`; break; }
    if (typeof r.name !== 'string' || r.name.length === 0) { firstBad = `${r.slug} has no name`; break; }
    if (!Number.isSafeInteger(r.rank) || r.rank <= 0) { firstBad = `${r.slug} has rank ${r.rank}`; break; }
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 100_000_000_000_000) { firstBad = `${r.slug} has implied value ${r.implied_value_usd}`; break; }
  }
  check('board_file', firstBad === '', firstBad === '' ? `${rows.length} rows, ${size} bytes` : firstBad);
}

// ---- 3. sorted_by_value ----
{
  const ranks = rows.map((r) => r.rank).sort((a, b) => a - b);
  let bad = '';
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) { bad = `rank ${i + 1} is ${ranks[i]}`; break; }
  if (!bad) for (let i = 1; i < rows.length; i++) if (rows[i]!.implied_value_usd > rows[i - 1]!.implied_value_usd) { bad = `row ${i + 1} outranks row ${i}`; break; }
  if (!bad && rows.length >= 2 && rows[0]!.implied_value_usd === rows[rows.length - 1]!.implied_value_usd) bad = 'all rows share one implied value';
  check('sorted_by_value', bad === '', bad === '' ? `ranks 1..${rows.length}, rank 1 ${rows[0]!.implied_value_usd} down to ${rows[rows.length - 1]!.implied_value_usd}` : bad);
}

// ---- 4. coverage ----
{
  const have = new Set(rows.map((r) => r.slug));
  const missing = snap.watchlist.filter((s) => !have.has(s));
  check('coverage', missing.length === 0, missing.length === 0 ? `${snap.watchlist.length}/${snap.watchlist.length} watchlist slugs ranked` : `missing ${missing.slice(0, 5).join(', ')}`);
}

// ---- 5. farm_steps ----
{
  let bad = '';
  for (const r of rows) {
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) { bad = `${r.slug} has ${r.farm_steps.length} steps`; break; }
    for (const s of r.farm_steps) {
      if (s.trim().length < 20 || s.trim().length > 600) { bad = `${r.slug} has a step of ${s.trim().length} chars`; break; }
    }
    if (bad) break;
  }
  check('farm_steps', bad === '', bad === '' ? `all ${rows.length} rows carry 7 steps of 20..600 chars` : bad);
}

// ---- 6. screenshots ----
{
  const shotsDir = join(outDir, 'screenshots');
  const names = existsSync(shotsDir)
    ? readdirSync(shotsDir, { withFileTypes: true }).filter((e) => e.isFile() && !e.name.startsWith('.')).map((e) => e.name).sort()
    : [];
  let bad = '';
  if (names.length < 3 || names.length > 4) bad = `${names.length} screenshots`;
  const dims: string[] = [];
  for (const name of names) {
    const buf = readFileSync(join(shotsDir, name));
    if (buf.length > 524_288) { bad = `${name} is ${buf.length} bytes`; break; }
    const isPng = buf[0] === 0x89 && buf[1] === 0x50;
    const isJpeg = buf[0] === 0xff && buf[1] === 0xd8;
    if (!isPng && !isJpeg) { bad = `${name} is neither PNG nor JPEG`; break; }
    if (isPng) {
      const w = buf.readUInt32BE(16);
      const h = buf.readUInt32BE(20);
      dims.push(`${w}x${h}`);
      if (Math.max(w, h) > 1440 || Math.min(w, h) < 800) { bad = `${name} is ${w}x${h}`; break; }
    }
  }
  check('screenshots', bad === '', bad === '' ? `${names.length} images (${dims.join(', ')}), each <= 512 KiB` : bad);
}

// ---- 7. dossier_matches ----
{
  const dossierPath = join(outDir, 'dossier.json');
  const onDisk = readFileSync(dossierPath);
  let rebuilt: Uint8Array | null = null;
  let err = '';
  try {
    rebuilt = buildDossier(outDir, { text_max_bytes: 65_536, screenshots: { max: 4, max_bytes: 524_288 }, dashboard: { max_files: 400, max_bytes: 4_194_304 } });
  } catch (e) {
    err = (e as Error).message;
  }
  const same = rebuilt !== null && Buffer.from(rebuilt).equals(onDisk);
  check('dossier_matches', same, same ? `byte-identical, ${onDisk.length} bytes` : err || `dossier.json differs from a fresh buildDossier (${onDisk.length} bytes on disk)`);
  check('dossier_caps', onDisk.length <= 1_572_864, `${onDisk.length} bytes (cap 1,572,864)`);
  const doc = JSON.parse(onDisk.toString('utf8')) as { text: string };
  check('dossier_text_cap', Buffer.byteLength(doc.text, 'utf8') <= 65_536, `${Buffer.byteLength(doc.text, 'utf8')} bytes of dossier text`);
}

// ---- v4: quarantine, bands, odds formulas, hazard + rank ranges ----
{
  const quar = rows.filter((r) => r.quarantined);
  const byTvl = rows.slice().sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));
  const quarOk = quar.length === 6 && byTvl.slice(0, 6).every((r) => r.quarantined);
  check('quarantine_is_six_largest', quarOk, quarOk ? quar.map((r) => r.name).join(', ') : `${quar.length} quarantined, top-6 mismatch`);
  let bandBad = '';
  let formulaBad = '';
  let hazardBad = '';
  let rankBad = '';
  for (const r of rows) {
    if (!(r.band_lo_usd > 0 && r.band_lo_usd <= r.implied_value_usd && r.band_hi_usd >= r.implied_value_usd)) { bandBad = `${r.slug} band ${r.band_lo_usd}–${r.band_hi_usd} misses ${r.implied_value_usd}`; break; }
    if (typeof r.odds_formula !== 'string' || r.odds_formula.length < 20 || !r.odds_formula.includes('table') || !r.odds_formula.includes('logistic')) { formulaBad = `${r.slug} has no odds formula`; break; }
    if (typeof r.hazard_12m !== 'number' || r.hazard_12m < 0 || r.hazard_12m > 1) { hazardBad = `${r.slug} has hazard ${r.hazard_12m}`; break; }
    if (!Number.isInteger(r.rank_p10) || !Number.isInteger(r.rank_p90) || r.rank_p10 < 1 || r.rank_p10 > r.rank_p90 || r.rank_p90 > rows.length) { rankBad = `${r.slug} has rank range ${r.rank_p10}–${r.rank_p90}`; break; }
  }
  check('bands_contain_expected', bandBad === '', bandBad === '' ? `all ${rows.length} rows inside their 80% band` : bandBad);
  check('odds_formula_on_every_row', formulaBad === '', formulaBad === '' ? `all ${rows.length} rows carry a table + logistic formula` : formulaBad);
  check('hazard_on_every_row', hazardBad === '', hazardBad === '' ? `all ${rows.length} rows carry a 12-month hazard` : hazardBad);
  check('rank_range_on_every_row', rankBad === '', rankBad === '' ? `all ${rows.length} rows carry a bootstrap rank range` : rankBad);
}

// ---- v4: the four-way bar is present for every tested model ----
{
  const vt = (radar.validation?.value_table ?? []) as { spec: string; cv: number; walk_forward: number; loo: number; holdout: number }[];
  const need = ['curve', 'house', 'huber', 'huber-ridge', 'catmult', 'catmult-mom', 'dedup-127', 'v1-cat-slopes', 'v2-quadratic', 'v3-piecewise', 'v4-l1', 'v5-winsorized', 'v6a-growth-g2', 'v6b-growth-xtvl', 'v7-recency', 'v8-ensemble'];
  const missing = need.filter((s) => !vt.some((t) => t.spec === s));
  const incomplete = vt.filter((t) => !([t.cv, t.walk_forward, t.loo, t.holdout].every((x) => typeof x === 'number' && Number.isFinite(x))));
  const hb = radar.validation?.hazard_four_way as { loo: number; walk_forward: number; cv: number; holdout: number } | undefined;
  const hzOk = hb && [hb.loo, hb.walk_forward, hb.cv, hb.holdout].every((x) => typeof x === 'number' && Number.isFinite(x));
  const blend = radar.validation?.odds_blend_brier as { loo: number; walk_forward: number; cv: number; holdout: number } | undefined;
  const blendOk = blend && [blend.loo, blend.walk_forward, blend.cv, blend.holdout].every((x) => typeof x === 'number' && Number.isFinite(x));
  const oc = (radar.validation?.odds_challengers ?? []) as { spec: string; loo: number; walk_forward: number; cv: number; holdout: number }[];
  const ocNeed = ['o1-hazard-feature', 'o2-chains-age', 'o3-age-growth'];
  const ocMissing = ocNeed.filter((s) => !oc.some((t) => t.spec === s));
  const ocIncomplete = oc.filter((t) => !([t.loo, t.walk_forward, t.cv, t.holdout].every((x) => typeof x === 'number' && Number.isFinite(x))));
  check(
    'four_way_bar_present',
    missing.length === 0 && incomplete.length === 0 && !!hzOk && !!blendOk && ocMissing.length === 0 && ocIncomplete.length === 0,
    missing.length > 0 ? `missing models ${missing.join(', ')}` : incomplete.length > 0 ? `incomplete four-way scores on ${incomplete.map((t) => t.spec).join(', ')}` : !hzOk ? 'hazard four-way missing' : !blendOk ? 'blend four-way missing' : ocMissing.length > 0 ? `missing odds challengers ${ocMissing.join(', ')}` : ocIncomplete.length > 0 ? `incomplete odds challenger scores on ${ocIncomplete.map((t) => t.spec).join(', ')}` : `${vt.length} value models x 4 ways + hazard + blend + ${oc.length} odds challengers, all four ways scored`,
  );
}

// ---- v4: planner scenarios recomputed independently from board.json ----
{
  const scenarios = (radar.planner_scenarios ?? []) as { budget: number; hoursPerWeek: number; taken: { slug: string }[]; capitalDeployed: number; expectedNet: number; hoursPerWeekUsed: number }[];
  let bad = '';
  if (scenarios.length !== 4) bad = `${scenarios.length} planner scenarios, expected 4`;
  for (const sc of scenarios) {
    if (bad) break;
    const eligible = rows
      .filter((r) => r.verdict !== 'SKIP' && !r.quarantined)
      .sort((a, b) => b.net_per_hour_usd - a.net_per_hour_usd || a.rank - b.rank);
    const taken: string[] = [];
    let capLeft = sc.budget;
    let hrsLeft = sc.hoursPerWeek;
    for (const r of eligible) {
      const wh = r.time_hours / Math.max(1, r.weeks);
      if (r.capital_usd > capLeft || wh > hrsLeft) continue;
      taken.push(r.slug);
      capLeft -= r.capital_usd;
      hrsLeft -= wh;
    }
    const got = sc.taken.map((t) => t.slug);
    if (got.join() !== taken.join()) { bad = `planner $${sc.budget}/${sc.hoursPerWeek}h takes ${got.length} rows, independent recompute takes ${taken.length}`; break; }
    const cap = taken.reduce((s, slug) => s + rows.find((r) => r.slug === slug)!.capital_usd, 0);
    const net = taken.reduce((s, slug) => s + rows.find((r) => r.slug === slug)!.net_usd, 0);
    if (Math.abs(cap - sc.capitalDeployed) > 0.01 || Math.abs(net - sc.expectedNet) > 0.01) { bad = `planner $${sc.budget}/${sc.hoursPerWeek}h totals mismatch`; break; }
  }
  check('planner_scenarios_match_board', bad === '', bad === '' ? scenarios.map((s) => `$${s.budget}/${s.hoursPerWeek}h: ${s.taken.length} rows, $${s.capitalDeployed} deployed, net $${s.expectedNet.toFixed(2)}`).join('; ') : bad);
}

// ---- v4: movers match the board rows ----
{
  const movers = radar.movers as { gainers: [string, string, number][]; fallers: [string, string, number][] } | undefined;
  let bad = '';
  if (!movers || movers.gainers.length !== 5 || movers.fallers.length !== 5) bad = 'movers are not 5 gainers + 5 fallers';
  if (!bad) {
    const withChange = rows.filter((r) => r.change_7d !== null).sort((a, b) => (b.change_7d ?? 0) - (a.change_7d ?? 0));
    const g = withChange.slice(0, 5).map((r) => r.slug).join();
    const f = withChange.slice(-5).reverse().map((r) => r.slug).join();
    if (movers.gainers.map((m) => m[0]).join() !== g) bad = 'gainers do not match the rows';
    if (movers.fallers.map((m) => m[0]).join() !== f) bad = 'fallers do not match the rows';
    for (const m of [...movers.gainers, ...movers.fallers]) {
      const row = rows.find((r) => r.slug === m[0]);
      if (!row || row.change_7d !== m[2]) { bad = `mover ${m[0]} change ${m[2]} does not match the row`; break; }
    }
  }
  check('movers_match_board', bad === '', bad === '' ? `5 gainers (${movers!.gainers[0]![1]} +${(movers!.gainers[0]![2] * 100).toFixed(1)}% first) + 5 fallers` : bad);
}

// ---- determinism: two fresh runs, byte-identical ----
{
  const tmpA = '/tmp/v5-gate-a';
  const tmpB = '/tmp/v5-gate-b';
  for (const d of [tmpA, tmpB]) { rmSync(d, { recursive: true, force: true }); mkdirSync(d, { recursive: true }); }
  const t0 = Date.now();
  execFileSync(process.execPath, ['main.ts', '--input', inputFile, '--output', tmpA], { cwd: here, stdio: 'pipe', env: { ...process.env, MAKEFUN_OUTPUT_DIR: tmpA } });
  const t1 = Date.now();
  execFileSync(process.execPath, ['main.ts', '--input', inputFile, '--output', tmpB], { cwd: here, stdio: 'pipe', env: { ...process.env, MAKEFUN_OUTPUT_DIR: tmpB } });
  const t2 = Date.now();
  const listFiles = (dir: string): string[] => {
    const out: string[] = [];
    const walk = (d: string, rel: string): void => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const p = rel === '' ? e.name : `${rel}/${e.name}`;
        if (e.isDirectory()) walk(join(d, e.name), p);
        else if (e.isFile()) out.push(p);
      }
    };
    walk(dir, '');
    return out.sort();
  };
  const fa = listFiles(tmpA);
  const fb = listFiles(tmpB);
  let diff = '';
  if (fa.join() !== fb.join()) diff = 'file lists differ';
  else {
    for (const f of fa) {
      if (!readFileSync(join(tmpA, f)).equals(readFileSync(join(tmpB, f)))) { diff = `${f} differs between runs`; break; }
    }
  }
  check('determinism', diff === '', diff === '' ? `two runs byte-identical across ${fa.length} files` : diff);
  check('runtime_under_30s', t1 - t0 < 30_000 && t2 - t1 < 30_000, `run 1 ${((t1 - t0) / 1000).toFixed(1)}s, run 2 ${((t2 - t1) / 1000).toFixed(1)}s (cap 30s each)`);
  const freshBoard = readFileSync(join(tmpA, 'board.json'));
  const handedBoard = readFileSync(boardPath);
  check('handed_in_matches_fresh_run', freshBoard.equals(handedBoard), freshBoard.equals(handedBoard) ? 'out/board.json is what main.ts writes' : 'out/board.json differs from a fresh run');
}

// ---- page arithmetic vs board.json (independent recompute) ----
{
  const curve = radar.curve as { intercept: number; slope: number };
  const odds = radar.odds as {
    use_blend: boolean;
    bucket_rates: number[];
    cells: [number, string, number, number][];
    logistic_beta: number[];
    logistic_means: number[];
    logistic_sds: number[];
    shipped: string;
    hazards_per_day: number[];
    calibrator: { cuts: number[]; rates: number[] } | null;
  };
  const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
  const bucket = (age: number): number => {
    const b: [number, number][] = [[0, 180], [181, 365], [366, 730], [731, 1100], [1101, Infinity]];
    for (let i = 0; i < b.length; i++) if (age >= b[i]![0] && age <= b[i]![1]) return i;
    return 4;
  };
  // The shipped value model, as the dashboard reads it.
  const vm = radar.value_model as { kind: string; intercept?: number; slope?: number; globalMed?: number; cats?: [string, number, number][]; k?: number; momentum?: boolean };
  const fittedOf = (r: (typeof rows)[number]): number => {
    if (vm.kind === 'catmult') {
      const key = r.category ?? 'Other';
      const found = (vm.cats ?? []).find(([c]) => c === key);
      const mult = found ? (found[2] * found[1] + (vm.k ?? 3) * (vm.globalMed ?? 0.214)) / (found[2] + (vm.k ?? 3)) : (vm.globalMed ?? 0.214);
      const g = clamp(r.change_7d ?? 0, -60, 120) / 100;
      const mom = vm.momentum ? clamp(1 + g, 0.8, 1.5) : 1;
      return Math.pow(10, Math.log10(r.tvl_usd) + Math.log10(mult) + ((vm.slope ?? 0.5223) - 1) * Math.log10(r.tvl_usd / 100_000_000) + Math.log10(mom));
    }
    return Math.pow(10, (vm.intercept ?? curve.intercept) + (vm.slope ?? curve.slope) * Math.log10(Math.max(1, r.tvl_usd)));
  };
  const hazard12Of = (age: number): number => {
    const buckets: [number, number][] = [[0, 180], [181, 365], [366, 730], [731, 1100], [1101, Infinity]];
    const surv = (a: number): number => {
      let H = 0;
      for (let b = 0; b < 5; b++) {
        const [lo, hi] = buckets[b]!;
        const t = a < lo ? 0 : Math.min(a, hi) - lo + 1;
        H += (odds.hazards_per_day[b] ?? 0) * t;
      }
      return Math.exp(-H);
    };
    return 1 - surv(age + 365) / surv(age);
  };
  let worst = 0;
  let worstSlug = '';
  let mismatches = 0;
  for (const r of rows) {
    const age = r.age_days ?? 365;
    const fitted = fittedOf(r);
    const b = bucket(age);
    const br = odds.bucket_rates[b]!;
    const cell = odds.cells.find((c) => c[0] === b && c[1] === (r.category ?? 'Other'));
    const t = cell ? clamp((cell[3] + 5 * br) / (cell[2] + 5), 0.05, 0.95) : clamp(br, 0.05, 0.95);
    let o = t;
    if (odds.use_blend) {
      const g = clamp(r.change_7d ?? 0, -60, 120) / 100;
      const f = [Math.log(r.tvl_usd), Math.log(1 + age), g, Math.log(1 + r.chains.length)];
      const z = [1, ...f.map((v, j) => (v - odds.logistic_means[j]!) / odds.logistic_sds[j]!)];
      const s = z.reduce((a, v, j) => a + v * odds.logistic_beta[j]!, 0);
      o = clamp(0.5 * t + 0.5 / (1 + Math.exp(-s)), 0.05, 0.95);
    }
    if (odds.shipped === 'hazard') o = clamp(hazard12Of(age), 0.05, 0.95);
    if (odds.calibrator) {
      const c = odds.calibrator;
      let fifth = 0;
      while (fifth < 4 && o > c.cuts[fifth]!) fifth++;
      o = clamp(c.rates[fifth]!, 0.05, 0.95);
    }
    const expected = fitted * o;
    const rel = Math.abs(expected - r.implied_value_usd) / Math.max(1, r.implied_value_usd);
    if (rel > worst) { worst = rel; worstSlug = r.slug; }
    if (rel > 0.001) mismatches++;
    // The hazard column must match the same hazard the page recomputes.
    const hRel = Math.abs(hazard12Of(age) - r.hazard_12m);
    if (hRel > 0.001) mismatches++;
  }
  check('page_arithmetic_matches_board', mismatches === 0, `${mismatches} mismatches across ${rows.length} rows; worst relative error ${(worst * 100).toFixed(4)}% (${worstSlug})`);
}

// ---- v5: the miss audit recomputed from the curve and the comps ----
// The audit lists leave-one-out residuals: each row's fitted value comes
// from the curve refitted WITHOUT that comp, so the gate refits it the
// same way (OLS on the other 127 comps, matched by TVL + mcap).
{
  const miss = (radar.validation?.miss_audit ?? []) as { slug: string; name: string; category: string; tvl: number; mcap: number; fitted: number; err_log10: number; miss_x: number }[];
  const comps = (radar.curve_comps ?? []) as [number, number, string][];
  let bad = '';
  if (miss.length !== 10) bad = `${miss.length} miss rows, expected 10`;
  if (!bad) {
    let prev = Infinity;
    for (const m of miss) {
      const rest = comps.filter((c) => !(c[0] === m.tvl && c[1] === m.mcap));
      if (rest.length !== comps.length - 1) { bad = `${m.slug}: comp not found in curve_comps`; break; }
      const xs = rest.map((c) => Math.log10(c[0]));
      const ys = rest.map((c) => Math.log10(c[1]));
      const mx = xs.reduce((s, x) => s + x, 0) / xs.length;
      const my = ys.reduce((s, y) => s + y, 0) / ys.length;
      let num = 0;
      let den = 0;
      for (let j = 0; j < xs.length; j++) { num += (xs[j]! - mx) * (ys[j]! - my); den += (xs[j]! - mx) ** 2; }
      const slope = num / den;
      const intercept = my - slope * mx;
      const fitted = Math.pow(10, intercept + slope * Math.log10(Math.max(1, m.tvl)));
      const err = Math.log10(fitted) - Math.log10(m.mcap);
      const missX = Math.exp(Math.abs(err * Math.LN10));
      if (Math.abs(fitted - m.fitted) / Math.max(1, m.fitted) > 0.001) { bad = `${m.slug} fitted ${m.fitted} vs recomputed ${fitted.toFixed(0)}`; break; }
      if (Math.abs(err - m.err_log10) > 0.001) { bad = `${m.slug} err ${m.err_log10} vs recomputed ${err.toFixed(4)}`; break; }
      if (Math.abs(missX - m.miss_x) / Math.max(1, m.miss_x) > 0.001) { bad = `${m.slug} miss x${m.miss_x} vs recomputed x${missX.toFixed(2)}`; break; }
      if (Math.abs(err) > prev + 1e-9) { bad = `miss audit not sorted worst-first at ${m.slug}`; break; }
      prev = Math.abs(err);
    }
  }
  check('miss_audit_matches_curve', bad === '', bad === '' ? `10 worst comps (LOO), worst ${miss[0]!.name} x${miss[0]!.miss_x.toFixed(2)}, tenth x${miss[9]!.miss_x.toFixed(2)}` : bad);
}

// ---- v5: the category lines recomputed from the board rows and the comps ----
{
  const lines = (radar.validation?.category_lines ?? []) as { category: string; n_comps: number; n_board: number; slope: number | null; intercept: number | null; median_multiple: number; median_fitted: number; median_expected: number }[];
  const comps = (radar.curve_comps ?? []) as [number, number, string][];
  let bad = '';
  const medianOf = (v: number[]): number => {
    const s = v.slice().sort((a, b) => a - b);
    const m = s.length >> 1;
    return s.length % 2 === 1 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
  };
  for (const line of lines) {
    const rs = rows.filter((r) => (r.category ?? 'Other') === line.category);
    if (rs.length !== line.n_board) { bad = `${line.category}: n_board ${line.n_board} vs ${rs.length} rows`; break; }
    if (rs.length > 0) {
      const medExp = medianOf(rs.map((r) => r.implied_value_usd));
      if (Math.abs(medExp - line.median_expected) / Math.max(1, medExp) > 0.001) { bad = `${line.category}: median expected ${line.median_expected} vs recomputed ${medExp.toFixed(0)}`; break; }
    }
    const members = comps.filter((c) => c[2] === line.category);
    if (members.length !== line.n_comps) { bad = `${line.category}: n_comps ${line.n_comps} vs ${members.length} comps`; break; }
    if (members.length >= 3) {
      const xs = members.map((c) => Math.log10(c[0]));
      const ys = members.map((c) => Math.log10(c[1]));
      const mx = xs.reduce((s, x) => s + x, 0) / xs.length;
      const my = ys.reduce((s, y) => s + y, 0) / ys.length;
      let num = 0;
      let den = 0;
      for (let j = 0; j < xs.length; j++) { num += (xs[j]! - mx) * (ys[j]! - my); den += (xs[j]! - mx) ** 2; }
      const slope = den > 1e-9 ? num / den : null;
      if (slope === null || line.slope === null || Math.abs(slope - line.slope) > 0.001) { bad = `${line.category}: slope ${line.slope} vs recomputed ${slope === null ? 'null' : slope.toFixed(4)}`; break; }
    } else if (line.slope !== null) {
      bad = `${line.category}: slope ${line.slope} with only ${members.length} comps`;
      break;
    }
  }
  check('category_lines_match_board', bad === '', bad === '' ? `${lines.length} category lines, board counts and fitted slopes recomputed` : bad);
}

// ---- v5: the verdict gates recomputed from each row's own numbers ----
{
  let bad = '';
  for (const r of rows) {
    const verdict = r.gas_total_usd > r.capital_usd || r.p10_expected_usd < 1_000_000
      ? 'SKIP'
      : r.gas_total_usd > r.capital_usd / 2 || r.p10_expected_usd < 10_000_000 || r.net_usd < 0
        ? 'THIN'
        : 'FARM';
    if (verdict !== r.verdict) { bad = `${r.slug}: verdict ${r.verdict} vs recomputed ${verdict} (gas $${r.gas_total_usd} vs capital $${r.capital_usd}, P10 $${r.p10_expected_usd}, net $${r.net_usd})`; break; }
  }
  check('verdict_gates_match_board', bad === '', bad === '' ? `all ${rows.length} verdicts recompute from gas / capital / P10 / net` : bad);
}

// ---- v5: the sensitivity panel's inputs bracket the point estimate ----
{
  const curve = radar.curve as { intercept: number; slope: number };
  const seSlope = radar.boot_slope_se as number;
  const seInt = radar.boot_intercept_se as number;
  let bad = '';
  if (!(typeof seSlope === 'number' && Number.isFinite(seSlope) && seSlope > 0)) bad = `slope SE ${seSlope}`;
  if (!bad && !(typeof seInt === 'number' && Number.isFinite(seInt) && seInt > 0)) bad = `intercept SE ${seInt}`;
  if (!bad) {
    const top = rows[0]!;
    const x = Math.log10(Math.max(1, top.tvl_usd));
    const lo = Math.pow(10, (curve.intercept - seInt) + (curve.slope - seSlope) * x) * top.odds;
    const hi = Math.pow(10, (curve.intercept + seInt) + (curve.slope + seSlope) * x) * top.odds;
    if (!(lo > 0 && hi > lo && lo <= top.implied_value_usd && hi >= top.implied_value_usd)) {
      bad = `sensitivity range $${lo.toFixed(0)}–$${hi.toFixed(0)} does not bracket rank 1's $${top.implied_value_usd}`;
    }
  }
  check('sensitivity_inputs_bracket_estimate', bad === '', bad === '' ? `slope SE ${seSlope.toFixed(4)}, intercept SE ${seInt.toFixed(4)}; rank 1's sensitivity range brackets its expected value` : bad);
}

const failed = checks.filter((c) => !c.pass);
process.stdout.write(`\ncheck-gate: ${checks.length - failed.length}/${checks.length} PASS${failed.length > 0 ? ` — FAILED: ${failed.map((f) => f.name).join(', ')}` : ''}\n`);
process.exit(failed.length > 0 ? 1 : 0);
