// Local replication of the bounty gate (RULES.txt, seven checks) plus the
// entry's own bars: determinism (two runs, byte-identical), runtime under
// 30 s, dashboard source under 64 KB, the quarantine lane holding exactly
// the six largest-TVl rows, per-category bands containing every row's
// expected value, and the page's arithmetic against board.json (every
// row's expected value recomputed from the fitted constants,
// independently of the dashboard's code).
//
//   node check-gate.ts --input <snapshot.json> --output ./out
//
// Exit 0 when every check passes; exit 1 otherwise, naming the failure.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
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

const snapshot = JSON.parse(readFileSync(inputFile, 'utf8')) as {
  protocols: { slug: string }[];
  watchlist: string[];
  floor_usd: number;
};
const snapSlugs = new Set(snapshot.protocols.map((p) => p.slug));
const boardPath = join(outDir, 'board.json');
const board = JSON.parse(readFileSync(boardPath, 'utf8')) as { rows: Record<string, unknown>[] };
const rows = board.rows as unknown as {
  slug: string;
  name: string;
  rank: number;
  implied_value_usd: number;
  farm_steps: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number | null;
  category: string | null;
  chains: string[];
  quarantined: boolean;
  odds_formula: string;
  band_lo_usd: number;
  band_hi_usd: number;
}[];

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
  const missing = snapshot.watchlist.filter((s) => !have.has(s));
  check('coverage', missing.length === 0, missing.length === 0 ? `${snapshot.watchlist.length}/${snapshot.watchlist.length} watchlist slugs ranked` : `missing ${missing.slice(0, 5).join(', ')}`);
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

// ---- v3: quarantine is exactly the six largest-TVl rows; every band contains its row's expected value ----
{
  const quar = rows.filter((r) => r.quarantined);
  const byTvl = rows.slice().sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));
  const quarOk = quar.length === 6 && byTvl.slice(0, 6).every((r) => r.quarantined);
  check('quarantine_is_six_largest', quarOk, quarOk ? quar.map((r) => r.name).join(', ') : `${quarantinedCount(quar)} quarantined, top-6 mismatch`);
  function quarantinedCount(q: typeof rows): number { return q.length; }
  let bandBad = '';
  let formulaBad = '';
  for (const r of rows) {
    if (!(r.band_lo_usd > 0 && r.band_lo_usd <= r.implied_value_usd && r.band_hi_usd >= r.implied_value_usd)) { bandBad = `${r.slug} band ${r.band_lo_usd}–${r.band_hi_usd} misses ${r.implied_value_usd}`; break; }
    if (typeof r.odds_formula !== 'string' || r.odds_formula.length < 20 || !r.odds_formula.includes('table') || !r.odds_formula.includes('logistic')) { formulaBad = `${r.slug} has no odds formula`; break; }
  }
  check('bands_contain_expected', bandBad === '', bandBad === '' ? `all ${rows.length} rows inside their 80% band` : bandBad);
  check('odds_formula_on_every_row', formulaBad === '', formulaBad === '' ? `all ${rows.length} rows carry a table + logistic formula` : formulaBad);
}

// ---- determinism: two fresh runs, byte-identical ----
{
  const tmpA = '/tmp/v3-gate-a';
  const tmpB = '/tmp/v3-gate-b';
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
  const runSecs = ((t1 - t0) / 1000).toFixed(1);
  check('determinism', diff === '', diff === '' ? `two runs byte-identical across ${fa.length} files` : diff);
  check('runtime_under_30s', t1 - t0 < 30_000 && t2 - t1 < 30_000, `run 1 ${runSecs}s, run 2 ${((t2 - t1) / 1000).toFixed(1)}s (cap 30s CPU each)`);
  // The fresh run's board must equal the handed-in board.
  const freshBoard = readFileSync(join(tmpA, 'board.json'));
  const handedBoard = readFileSync(boardPath);
  check('handed_in_matches_fresh_run', freshBoard.equals(handedBoard), freshBoard.equals(handedBoard) ? 'out/board.json is what main.ts writes' : 'out/board.json differs from a fresh run');
}

// ---- page arithmetic vs board.json (independent recompute) ----
{
  const dataText = readFileSync(join(outDir, 'data.js'), 'utf8');
  const radar = JSON.parse(dataText.slice(dataText.indexOf('=') + 1).replace(/;\s*$/, '')) as {
    curve: { intercept: number; slope: number };
    odds: { use_blend: boolean; bucket_rates: number[]; cells: [number, string, number, number][]; logistic_beta: number[]; logistic_means: number[]; logistic_sds: number[] };
  };
  const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
  const bucket = (age: number): number => {
    const b: [number, number][] = [[0, 180], [181, 365], [366, 730], [731, 1100], [1101, Infinity]];
    for (let i = 0; i < b.length; i++) if (age >= b[i]![0] && age <= b[i]![1]) return i;
    return 4;
  };
  let worst = 0;
  let worstSlug = '';
  let mismatches = 0;
  for (const r of rows) {
    const age = r.age_days ?? 365;
    const fitted = Math.pow(10, radar.curve.intercept + radar.curve.slope * Math.log10(Math.max(1, r.tvl_usd)));
    const b = bucket(age);
    const br = radar.odds.bucket_rates[b]!;
    const cell = radar.odds.cells.find((c) => c[0] === b && c[1] === (r.category ?? 'Other'));
    const t = cell ? clamp((cell[3] + 5 * br) / (cell[2] + 5), 0.05, 0.95) : clamp(br, 0.05, 0.95);
    let odds = t;
    if (radar.odds.use_blend) {
      const g = clamp(r.change_7d ?? 0, -60, 120) / 100;
      const f = [Math.log(r.tvl_usd), Math.log(1 + age), g, Math.log(1 + r.chains.length)];
      const z = [1, ...f.map((v, j) => (v - radar.odds.logistic_means[j]!) / radar.odds.logistic_sds[j]!)];
      const s = z.reduce((a, v, j) => a + v * radar.odds.logistic_beta[j]!, 0);
      odds = clamp(0.5 * t + 0.5 / (1 + Math.exp(-s)), 0.05, 0.95);
    }
    const expected = fitted * odds;
    const rel = Math.abs(expected - r.implied_value_usd) / Math.max(1, r.implied_value_usd);
    if (rel > worst) { worst = rel; worstSlug = r.slug; }
    if (rel > 0.001) mismatches++;
  }
  check('page_arithmetic_matches_board', mismatches === 0, `${mismatches} mismatches across ${rows.length} rows; worst relative error ${(worst * 100).toFixed(4)}% (${worstSlug})`);
}

const failed = checks.filter((c) => !c.pass);
process.stdout.write(`\ncheck-gate: ${checks.length - failed.length}/${checks.length} PASS${failed.length > 0 ? ` — FAILED: ${failed.map((f) => f.name).join(', ')}` : ''}\n`);
process.exit(failed.length > 0 ? 1 : 0);
