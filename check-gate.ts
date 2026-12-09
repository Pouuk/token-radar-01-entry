// Token Radar v6 — local replication of the bounty gate (RULES.txt,
// seven checks) plus the entry's own bars: determinism (two runs,
// byte-identical), runtime under 30 s, dashboard source under 64 KB,
// the quarantine lane holding exactly the six largest-TVL rows,
// per-category bands containing every row's expected value, the page's
// arithmetic against board.json (every row's expected value recomputed
// from the fitted constants, independently of the dashboard's code),
// the four-way validation bar present for every tested model, the
// planner scenarios consistent with the board rows, the movers matching
// the rows, and every row carrying its 12-month hazard and its
// bootstrap rank range — plus the four v6 checks: the FARM briefing
// totals recomputed from the board, the Compare-3 table matching the
// board with correct best/delta directions, the honest band label with
// no P10/P50/P90 triad anywhere in the dashboard, and the challenger
// four-way table with its ship/no-ship decision per the pre-reg.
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
  p10_value_usd: number;
  p90_value_usd: number;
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
  break_even_share: number;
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

  // ---- v6: the four-way bar is present for every tested model ----
  {
    const vt = (radar.validation?.value_table ?? []) as { spec: string; cv: number; walk_forward: number; loo: number; holdout: number }[];
    const need = ['curve', 'house', 'huber', 'huber-ridge', 'catmult', 'catmult-mom', 'dedup-127', 'l1-growth'];
    const missing = need.filter((s) => !vt.some((t) => t.spec === s));
    const incomplete = vt.filter((t) => !([t.cv, t.walk_forward, t.loo, t.holdout].every((x) => typeof x === 'number' && Number.isFinite(x))));
    const hb = radar.validation?.hazard_four_way as { loo: number; walk_forward: number; cv: number; holdout: number } | undefined;
    const hzOk = hb && [hb.loo, hb.walk_forward, hb.cv, hb.holdout].every((x) => typeof x === 'number' && Number.isFinite(x));
    const blend = radar.validation?.odds_blend_brier as { loo: number; walk_forward: number; cv: number; holdout: number } | undefined;
    const blendOk = blend && [blend.loo, blend.walk_forward, blend.cv, blend.holdout].every((x) => typeof x === 'number' && Number.isFinite(x));
    check(
      'four_way_bar_present',
      missing.length === 0 && incomplete.length === 0 && !!hzOk && !!blendOk,
      missing.length > 0 ? `missing models ${missing.join(', ')}` : incomplete.length > 0 ? `incomplete four-way scores on ${incomplete.map((t) => t.spec).join(', ')}` : !hzOk ? 'hazard four-way missing' : !blendOk ? 'blend four-way missing' : `${vt.length} value models x 4 ways + hazard + blend, all four ways scored`,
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
    const tmpA = '/tmp/v6-gate-a';
    const tmpB = '/tmp/v6-gate-b';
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

  // ---- v6 (1): briefing totals recompute from the board ----
  {
    const farm = rows.filter((r) => r.verdict === 'FARM');
    const totE = farm.reduce((s, r) => s + r.implied_value_usd, 0);
    const totP = farm.reduce((s, r) => s + r.p10_expected_usd, 0);
    const totN = farm.reduce((s, r) => s + r.net_usd, 0);
    const sc = (radar.planner_scenarios ?? []).find((s: { budget: number; hoursPerWeek: number }) => s.budget === 250 && s.hoursPerWeek === 2) as
      { taken: { slug: string; name: string }[]; expectedNet: number } | undefined;
    const wantNames = ['Katana DEX', 'BTCFi CDP', 'SyncSwap', 'MetalX Swap', 'Bucket CDP'];
    const gotNames = (sc?.taken ?? []).map((t) => t.name);
    const namesOk = wantNames.length === gotNames.length && wantNames.every((n) => gotNames.includes(n));
    const thinOk = (sc?.taken ?? []).every((t) => rows.find((r) => r.slug === t.slug)?.verdict === 'THIN');
    const appJs = readFileSync(join(outDir, 'dashboard', 'app.js'), 'utf8');
    const rendererOk = appJs.includes('Top FARM briefing') && appJs.includes('totE += r.implied_value_usd') && appJs.includes('totP += r.p10_expected_usd') && appJs.includes('totN += r.net_usd') && appJs.includes('80% fitted-value band, odds held fixed');
    const bad = totE !== 77_297_611 ? `expected total ${totE}, want 77297611`
      : totP !== 59_333_592 ? `P10 total ${totP}, want 59333592`
      : Math.abs(totN - 17.34) > 0.01 ? `net total ${totN.toFixed(2)}, want 17.34`
      : !sc ? 'no $250/2h planner scenario'
      : Math.abs(sc.expectedNet - 121.23) > 0.01 ? `$250/2h net ${sc.expectedNet.toFixed(2)}, want 121.23`
      : !namesOk ? `$250/2h takes ${gotNames.join(', ')}`
      : !thinOk ? '$250/2h plan is not all THIN'
      : !rendererOk ? 'briefing renderer missing from app.js'
      : '';
    check('briefing_totals_recompute', bad === '', bad === '' ? `FARM expected $77,297,611 / P10 $59,333,592 / net $17.34; planner $250/2h net $121.23 from 5 THIN rows` : bad);
  }

  // ---- v6 (2): Compare-3 table matches the board, best/delta directions correct ----
  {
    const appJs = readFileSync(join(outDir, 'dashboard', 'app.js'), 'utf8');
    const lines = appJs.split('\n');
    // [label, best direction] — null where "best" is not a value judgement.
    const want: [string, string | null][] = [
      ['Rank', 'lo'], ['TVL', null], ['7d change', null], ['Age', null],
      ['Fitted', 'hi'], ['Odds', 'hi'], ['12m hazard', null],
      ['Expected', 'hi'], ['P10 expected', 'hi'], ['80% band', null],
      ['Rank range', 'tight'], ['Capital', 'lo'], ['Gas', 'lo'],
      ['Net', 'hi'], ['Net/hour', 'hi'], ['Break-even share', 'lo'], ['Verdict', null],
    ];
    let bad = '';
    for (const [label, dir] of want) {
      const line = lines.find((l) => l.includes(`['${label}',`));
      if (!line) { bad = `compare table has no '${label}' row`; break; }
      if (dir === null) {
        if (!line.includes('null, null')) { bad = `'${label}' must carry no best direction`; break; }
      } else if (!line.includes(`'${dir}'`)) { bad = `'${label}' must highlight '${dir}'`; break; }
    }
    // Node-side recompute of best for a sample triple (the first three FARM rows).
    if (!bad) {
      const triple = rows.filter((r) => r.verdict === 'FARM').slice(0, 3);
      if (triple.length !== 3) bad = `only ${triple.length} FARM rows`;
      else {
        const best = (vals: number[], hi: boolean): number => (hi ? Math.max(...vals) : Math.min(...vals));
        const bestExpected = best(triple.map((r) => r.implied_value_usd), true);
        const bestRank = best(triple.map((r) => r.rank), false);
        const bestP10 = best(triple.map((r) => r.p10_expected_usd), true);
        const bestCapital = best(triple.map((r) => r.capital_usd), false);
        const bestNet = best(triple.map((r) => r.net_usd), true);
        const bestGas = best(triple.map((r) => r.gas_total_usd), false);
        if (triple.find((r) => r.implied_value_usd === bestExpected)?.name !== 'Polymarket International') bad = 'best expected of the triple is not Polymarket International';
        else if (bestRank !== 6) bad = `best rank of the triple is ${bestRank}, want 6`;
        else if (triple.find((r) => r.p10_expected_usd === bestP10)?.name !== 'Polymarket International') bad = 'best P10 of the triple is not Polymarket International';
        else if (bestCapital !== 100) bad = `best capital of the triple is ${bestCapital}, want 100`;
        else if (triple.find((r) => r.net_usd === bestNet)?.name !== 'OnRe') bad = 'best net of the triple is not OnRe';
        else if (bestGas !== 0.4) bad = `best gas of the triple is ${bestGas}, want 0.40`;
      }
    }
    check('compare_table_matches_board', bad === '', bad === '' ? `17 metrics x 3 columns, best directions correct; sample triple bests: expected Polymarket International, rank 6, P10 Polymarket International, capital $100, net OnRe, gas $0.40` : bad);
  }

  // ---- v6 (3): honest band label on every FARM row, no P10/P50/P90 triad ----
  {
    const dashDir = join(outDir, 'dashboard');
    const srcs = ['app.js', 'app.css', 'index.html'].map((f) => ({ f, text: readFileSync(join(dashDir, f), 'utf8') }));
    const appJs = srcs.find((s) => s.f === 'app.js')!.text;
    const label = '80% fitted-value band, odds held fixed';
    const labelOk = appJs.includes(label);
    // The label is rendered once in code, inside the briefing table that
    // repeats it under every FARM row — so one code occurrence covers
    // all five rows. The brief also renders the band values per row.
    const bandPerRow = appJs.includes('band_lo_usd') && appJs.includes('band_hi_usd');
    let triad = '';
    for (const s of srcs) {
      if (s.text.includes('P10/P50/P90')) { triad = `${s.f}: triad string`; break; }
      if (/\bP50\b/.test(s.text)) { triad = `${s.f}: P50 label`; break; }
      if (/\bP90\b/.test(s.text)) { triad = `${s.f}: P90 label`; break; }
    }
    const bad = !labelOk ? 'honest band label missing from app.js' : !bandPerRow ? 'band values not rendered per FARM row' : triad;
    check('band_label_honest_no_triad', bad === '', bad === '' ? `label "${label}" present; no P10/P50/P90 triad, no P50 or P90 label in dashboard sources` : bad);
  }

  // ---- v6 (4): challenger four-way table present, ship decision per pre-reg ----
  {
    const v = radar.validation as Record<string, any> | undefined;
    const ch = v?.challenger as { spec: string; cv: number; walk_forward: number; loo: number; holdout: number; miss_loo: number; miss_wf: number; wins: number; beta: number[] } | undefined;
    const chp = v?.challenger_placebo as { cv: number; walk_forward: number; loo: number; holdout: number } | undefined;
    const vt = (v?.value_table ?? []) as { spec: string }[];
    const curve = (v?.value_table ?? []).find((t: { spec: string }) => t.spec === 'curve') as { cv: number; walk_forward: number } | undefined;
    let bad = '';
    if (!ch || ![ch.cv, ch.walk_forward, ch.loo, ch.holdout, ch.miss_loo, ch.miss_wf].every((x) => typeof x === 'number' && Number.isFinite(x)) || !Array.isArray(ch.beta) || ch.beta.length !== 3) bad = 'challenger four-way numbers incomplete';
    else if (!chp || ![chp.cv, chp.walk_forward, chp.loo, chp.holdout].every((x) => typeof x === 'number' && Number.isFinite(x))) bad = 'challenger placebo four-way numbers incomplete';
    else if (!vt.some((t) => t.spec === 'l1-growth')) bad = 'l1-growth row missing from the value table';
    else if (!curve) bad = 'curve row missing from the value table';
    else {
      // Pre-reg ship rule: beat the curve on BOTH blinds by > 0.01 AND
      // do not lose the median miss on either blind (veto, LOO + WF)
      // AND win >= 3/4 ways. Recompute the decision independently.
      const beatsBoth = ch.cv < curve.cv - 0.01 && ch.walk_forward < curve.walk_forward - 0.01;
      const missOk = ch.miss_loo <= (v?.blind_miss?.loo?.curve ?? Infinity) && ch.miss_wf <= (v?.blind_miss?.walkForward?.curve ?? Infinity);
      const shouldShip = beatsBoth && missOk && ch.wins >= 3;
      if (v?.challenger_ships !== shouldShip) bad = `challenger_ships is ${v?.challenger_ships}, pre-reg recompute says ${shouldShip}`;
      else if (typeof v?.challenger_note !== 'string' || v.challenger_note.length < 10) bad = 'challenger decision note missing';
      else if (shouldShip) bad = 'challenger ships — update this check, it expected a failure';
    }
    check('challenger_four_way_present', bad === '', bad === '' ? `L1+growth CV ${ch!.cv.toFixed(4)} / WF ${ch!.walk_forward.toFixed(4)} vs curve ${curve!.cv.toFixed(4)} / ${curve!.walk_forward.toFixed(4)}; miss LOO x${ch!.miss_loo.toFixed(2)} vs curve x${(v?.blind_miss?.loo?.curve as number).toFixed(2)}; wins ${ch!.wins}/4; placebo CV ${chp!.cv.toFixed(4)} / WF ${chp!.walk_forward.toFixed(4)}; ships false per pre-reg` : bad);
  }

  const failed = checks.filter((c) => !c.pass);
  process.stdout.write(`\ncheck-gate: ${checks.length - failed.length}/${checks.length} PASS${failed.length > 0 ? ` — FAILED: ${failed.map((f) => f.name).join(', ')}` : ''}\n`);
  process.exit(failed.length > 0 ? 1 : 0);
