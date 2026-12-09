// audit-board.ts
//
// Independent arithmetic audit of the token-radar board (board.json).
// It re-derives every number it can from the model constants and the
// raw inputs, and flags any row where the board disagrees with the
// recomputation. It never trusts the board's own derived columns.
//
// The 20 checks: row-count, ranks-sequential, fitted-matches-curve,
// odds-is-blend, implied-equals-fitted-times-odds, p10-expected,
// band-contains-implied, verdict-counts, verdict-net-rule, net-arithmetic,
// break-even, net-per-hour, farm-steps-shape, rank-range,
// quarantine-six-largest, watchlist-count, farm-totals, movers, hazard-present, odds-formula-present.
//
// Report format: one PASS/FAIL line per check, failures indented below
// it, and a summary line at the end. --quiet hides the passing checks.
//
// Tolerances: --tolerance sets the relative tolerance (default 0.001);
// money checks use fixed $0.02 (cent rounding), odds blend 0.001, curve 0.5%.
//
// Usage: node scratch/audit-board.ts --board out/board.json [--tolerance 0.002] [--quiet]
//
// Exit code: 0 when every check passes, 1 when any check fails or
// the board file cannot be read. Model constants (same as main.ts):
//   fitted = 10 ^ (3.0247 + 0.5223 * log10(tvl_usd))
//   odds   = (odds_table + odds_logistic) / 2

import { readFileSync } from "node:fs";
// Expectations

// Money tolerances stay fixed when --tolerance changes: the board stores
// dollars rounded to cents, so $0.01 is the rounding floor.
const EXPECTED_ROWS = 198;
const EXPECTED_FARM = 5; const EXPECTED_THIN = 137; const EXPECTED_SKIP = 56;
const EXPECTED_WATCHLIST = 40;
const EXPECTED_QUARANTINE = 6;
const EXPECTED_QUARANTINE_NAMES = [
  "Steakhouse Financial", "Sentora Curator", "Veda",
  "Gauntlet", "USDD", "Nonce Capital",
];
const EXPECTED_FARM_IMPLIED = 77_297_611;
const EXPECTED_FARM_P10 = 59_333_592;
const EXPECTED_FARM_NET = 17.34;
const EXPECTED_TOP_GAINER = "Shift DeFi";
const EXPECTED_TOP_GAINER_CHANGE = 444_847.5;
const CURVE_INTERCEPT = 3.0247; const CURVE_SLOPE = 0.5223;
const DEFAULT_REL_TOL = 0.001;
const CURVE_REL_TOL = 0.005;
const BREAK_EVEN_REL_TOL = 0.01;
const ODDS_ABS_TOL = 0.001;
const NET_ARITH_TOL = 0.02;
const NET_PER_HOUR_ABS_TOL = 0.02;
const NET_PER_HOUR_REL_TOL = 0.01;
const FARM_NET_TOL = 0.05;
const TOP_GAINER_REL_TOL = 0.01;
const FARM_STEP_MIN_LEN = 20; const FARM_STEP_MAX_LEN = 600;
const MAX_FAILURES_SHOWN = 10;

// Types

type Verdict = "FARM" | "THIN" | "SKIP";

interface BoardRow {
  rank: number; slug: string; name: string; category: string; chains: string[];
  tvl_usd: number; change_7d: number; listed_at: string; age_days: number; token_status: string;
  watchlist: boolean; quarantined: boolean; implied_value_usd: number; fitted_value_usd: number;
  odds: number; odds_table: number; odds_logistic: number; odds_formula: string; hazard_12m: number;
  p10_value_usd: number; p90_value_usd: number; p10_expected_usd: number; rank_p10: number; rank_p90: number;
  band_lo_usd: number; band_hi_usd: number; capital_usd: number; farm_chain: string; gas_total_usd: number; time_hours: number;
  time_cost_usd: number; tbill_cost_usd: number; total_cost_usd: number; tx_count: number; weeks: number; hold_days: number; gas_share: number; min_capital_usd: number; farmer_share: number; gross_usd: number; net_usd: number; net_per_hour_usd: number; break_even_share: number; verdict: Verdict; farm_steps: string[];
}

interface AuditOptions { boardPath: string; relTol: number; quiet: boolean; }

interface CheckOutcome { name: string; passed: boolean; failures: string[]; note: string; }

type CheckFn = (rows: BoardRow[], opts: AuditOptions) => CheckOutcome;

// Small helpers

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}
function approxRel(actual: number, expected: number, relTol: number): boolean {
  if (!isFiniteNumber(actual) || !isFiniteNumber(expected)) return false;
  if (expected === 0) return actual === 0;
  return Math.abs(actual - expected) <= Math.abs(expected) * relTol;
}
function approxAbs(actual: number, expected: number, absTol: number): boolean {
  if (!isFiniteNumber(actual) || !isFiniteNumber(expected)) return false;
  return Math.abs(actual - expected) <= absTol;
}
function fittedValue(tvlUsd: number): number {
  return 10 ** (CURVE_INTERCEPT + CURVE_SLOPE * Math.log10(tvlUsd));
}
function fmtUsd(value: number): string {
  if (!isFiniteNumber(value)) return String(value);
  return "$" + value.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function failAt(slug: string, detail: string): string {
  return `${slug}: ${detail}`;
}

function outcome(name: string, failures: string[], note = ""): CheckOutcome {
  return { name, passed: failures.length === 0, failures, note };
}

function topN(rows: BoardRow[], n: number): BoardRow[] {
  return [...rows].sort((a, b) => b.change_7d - a.change_7d).slice(0, n);
}

function bottomN(rows: BoardRow[], n: number): BoardRow[] {
  return [...rows].sort((a, b) => a.change_7d - b.change_7d).slice(0, n);
}

// collectFailures keeps only the first few failures, with a trailing
// overflow line, so one bad column cannot flood the report.
function collectFailures<T>(items: T[], test: (item: T) => string | null): string[] {
  const failures: string[] = [];
  let hidden = 0;
  for (const item of items) {
    const msg = test(item);
    if (msg === null) continue;
    if (failures.length < MAX_FAILURES_SHOWN) failures.push(msg);
    else hidden++;
  }
  if (hidden > 0) failures.push(`... and ${hidden} more`);
  return failures;
}

// Argument parsing

function printHelp(): void {
  console.log(`Usage: node scratch/audit-board.ts --board <path> [options]
  --board <path>      path to board.json (required)
  --tolerance <num>   relative tolerance for ratio checks (default ${DEFAULT_REL_TOL})
  --quiet             only print failures and the summary
  --help              show this help and exit
Exit code 0 when every check passes, 1 otherwise.`);
}

function parseArgs(argv: string[]): AuditOptions {
  let boardPath = "";
  let relTol = DEFAULT_REL_TOL;
  let quiet = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--board") boardPath = argv[++i] ?? "";
    else if (arg === "--tolerance") {
      relTol = Number(argv[++i] ?? "");
      if (!Number.isFinite(relTol) || relTol < 0) throw new Error("--tolerance must be a non-negative number");
    } else if (arg === "--quiet") quiet = true;
    else if (arg === "--help" || arg === "-h") { printHelp(); process.exit(0); }
    else throw new Error(`unknown argument "${arg}" (try --help)`);
  }
  if (!boardPath) throw new Error("--board <path> is required (try --help)");
  return { boardPath, relTol, quiet };
}

// Checks — each returns its failures (empty means PASS)

function checkRowCount(rows: BoardRow[], _opts: AuditOptions): CheckOutcome {
  const failures: string[] = [];
  if (rows.length !== EXPECTED_ROWS) failures.push(`expected ${EXPECTED_ROWS} rows, found ${rows.length}`);
  return outcome("row-count", failures, `${rows.length} rows`);
}
function checkRanksSequential(rows: BoardRow[], _opts: AuditOptions): CheckOutcome {
  const failures: string[] = [];
  const seen = new Set<string>();
  rows.forEach((row, i) => {
    if (row.rank !== i + 1) failures.push(failAt(row.slug, `rank ${row.rank} at position ${i + 1}`));
    if (seen.has(row.slug)) failures.push(failAt(row.slug, "duplicate slug"));
    seen.add(row.slug);
  });
  return outcome("ranks-sequential", failures, `${seen.size} unique slugs`);
}
function checkImpliedEqualsFittedTimesOdds(rows: BoardRow[], opts: AuditOptions): CheckOutcome {
  const failures = collectFailures(rows, (row) => {
    const expected = row.fitted_value_usd * row.odds;
    if (approxRel(row.implied_value_usd, expected, opts.relTol)) return null;
    return failAt(row.slug, `implied ${fmtUsd(row.implied_value_usd)} != fitted * odds ${fmtUsd(expected)}`);
  });
  return outcome("implied-equals-fitted-times-odds", failures, `${rows.length} rows checked`);
}

function checkFittedMatchesCurve(rows: BoardRow[], _opts: AuditOptions): CheckOutcome {
  const failures = collectFailures(rows, (row) => {
    const expected = fittedValue(row.tvl_usd);
    if (approxRel(row.fitted_value_usd, expected, CURVE_REL_TOL)) return null;
    return failAt(row.slug, `fitted ${fmtUsd(row.fitted_value_usd)} != curve ${fmtUsd(expected)} (tvl ${fmtUsd(row.tvl_usd)})`);
  });
  return outcome("fitted-matches-curve", failures, `${rows.length} rows checked`);
}

function checkOddsIsBlend(rows: BoardRow[], _opts: AuditOptions): CheckOutcome {
  const failures = collectFailures(rows, (row) => {
    const expected = (row.odds_table + row.odds_logistic) / 2;
    if (approxAbs(row.odds, expected, ODDS_ABS_TOL)) return null;
    return failAt(row.slug, `odds ${row.odds} != (table ${row.odds_table} + logistic ${row.odds_logistic}) / 2 = ${expected}`);
  });
  return outcome("odds-is-blend", failures, `${rows.length} rows checked`);
}

function checkP10Expected(rows: BoardRow[], opts: AuditOptions): CheckOutcome {
  const failures = collectFailures(rows, (row) => {
    const expected = row.p10_value_usd * row.odds;
    if (approxRel(row.p10_expected_usd, expected, opts.relTol)) return null;
    return failAt(row.slug, `p10_expected ${fmtUsd(row.p10_expected_usd)} != p10 * odds ${fmtUsd(expected)}`);
  });
  return outcome("p10-expected", failures, `${rows.length} rows checked`);
}

function checkBandContainsImplied(rows: BoardRow[], _opts: AuditOptions): CheckOutcome {
  const failures = collectFailures(rows, (row) => {
    if (!(row.band_lo_usd > 0)) return failAt(row.slug, `band_lo ${fmtUsd(row.band_lo_usd)} is not positive`);
    if (row.band_lo_usd >= row.band_hi_usd) return failAt(row.slug, `band inverted: lo ${fmtUsd(row.band_lo_usd)} >= hi ${fmtUsd(row.band_hi_usd)}`);
    if (!(row.band_lo_usd < row.implied_value_usd && row.implied_value_usd < row.band_hi_usd)) return failAt(row.slug, `implied ${fmtUsd(row.implied_value_usd)} outside band [${fmtUsd(row.band_lo_usd)}, ${fmtUsd(row.band_hi_usd)}]`);
    return null;
  });
  const impliedInside = rows.filter((row) => row.band_lo_usd < row.implied_value_usd && row.implied_value_usd < row.band_hi_usd).length;
  const fittedInside = rows.filter((row) => row.band_lo_usd < row.fitted_value_usd && row.fitted_value_usd < row.band_hi_usd).length;
  return outcome("band-contains-implied", failures, `implied inside band on ${impliedInside}/${rows.length} rows; fitted inside on ${fittedInside}/${rows.length}`);
}

function checkVerdictCounts(rows: BoardRow[], _opts: AuditOptions): CheckOutcome {
  const counts: Record<string, number> = { FARM: 0, THIN: 0, SKIP: 0 };
  const failures: string[] = [];
  for (const row of rows) {
    if (row.verdict in counts) counts[row.verdict]++;
    else failures.push(failAt(row.slug, `unknown verdict "${row.verdict}"`));
  }
  if (counts.FARM !== EXPECTED_FARM) failures.push(`FARM ${counts.FARM}, expected ${EXPECTED_FARM}`);
  if (counts.THIN !== EXPECTED_THIN) failures.push(`THIN ${counts.THIN}, expected ${EXPECTED_THIN}`);
  if (counts.SKIP !== EXPECTED_SKIP) failures.push(`SKIP ${counts.SKIP}, expected ${EXPECTED_SKIP}`);
  return outcome("verdict-counts", failures, `FARM ${counts.FARM} / THIN ${counts.THIN} / SKIP ${counts.SKIP}`);
}

function checkVerdictNetRule(rows: BoardRow[], _opts: AuditOptions): CheckOutcome {
  const failures = collectFailures(rows, (row) => {
    if (row.verdict !== "FARM" || row.net_usd >= -1e-9) return null;
    return failAt(row.slug, `FARM row with negative net ${fmtUsd(row.net_usd)}`);
  });
  const farmCount = rows.filter((row) => row.verdict === "FARM").length;
  return outcome("verdict-net-rule", failures, `${farmCount} FARM rows, all net >= 0`);
}

function checkNetArithmetic(rows: BoardRow[], _opts: AuditOptions): CheckOutcome {
  const failures = collectFailures(rows, (row) => {
    const expected = row.gross_usd - row.total_cost_usd;
    // net, gross and cost are each rounded to cents, so the difference
    // can be off by up to $0.015; $0.02 covers it.
    if (approxAbs(row.net_usd, expected, NET_ARITH_TOL)) return null;
    return failAt(row.slug, `net ${fmtUsd(row.net_usd)} != gross - cost ${fmtUsd(expected)}`);
  });
  return outcome("net-arithmetic", failures, `${rows.length} rows checked`);
}

function checkBreakEven(rows: BoardRow[], _opts: AuditOptions): CheckOutcome {
  const failures = collectFailures(rows, (row) => {
    if (!(row.implied_value_usd > 0)) return null;
    const expected = row.total_cost_usd / row.implied_value_usd;
    if (approxRel(row.break_even_share, expected, BREAK_EVEN_REL_TOL)) return null;
    return failAt(row.slug, `break-even ${row.break_even_share} != cost/implied ${expected}`);
  });
  return outcome("break-even", failures, `${rows.length} rows checked`);
}

function checkNetPerHour(rows: BoardRow[], _opts: AuditOptions): CheckOutcome {
  const failures = collectFailures(rows, (row) => {
    if (!(row.time_hours > 0)) return null;
    const expected = row.net_usd / row.time_hours;
    // Absolute leg covers near-zero rows where cent rounding dominates;
    // relative leg covers large rows where a small time_hours amplifies
    // the rounding of net and time_hours.
    if (approxAbs(row.net_per_hour_usd, expected, NET_PER_HOUR_ABS_TOL)) return null;
    if (approxRel(row.net_per_hour_usd, expected, NET_PER_HOUR_REL_TOL)) return null;
    return failAt(row.slug, `net/hour ${row.net_per_hour_usd} != net/time ${expected}`);
  });
  return outcome("net-per-hour", failures, `${rows.length} rows checked`);
}

function checkFarmStepsShape(rows: BoardRow[], _opts: AuditOptions): CheckOutcome {
  const failures = collectFailures(rows, (row) => {
    if (!Array.isArray(row.farm_steps)) return failAt(row.slug, "farm_steps is not an array");
    if (row.farm_steps.length !== 7) return failAt(row.slug, `farm_steps has ${row.farm_steps.length} steps, expected 7`);
    for (let i = 0; i < row.farm_steps.length; i++) {
      const step = row.farm_steps[i];
      if (typeof step !== "string") return failAt(row.slug, `farm step ${i + 1} is not a string`);
      if (step.length < FARM_STEP_MIN_LEN || step.length > FARM_STEP_MAX_LEN) return failAt(row.slug, `farm step ${i + 1} is ${step.length} chars (want ${FARM_STEP_MIN_LEN}..${FARM_STEP_MAX_LEN})`);
    }
    return null;
  });
  return outcome("farm-steps-shape", failures, `${rows.length} rows checked`);
}

function checkRankRange(rows: BoardRow[], _opts: AuditOptions): CheckOutcome {
  const failures = collectFailures(rows, (row) => {
    if (!isFiniteNumber(row.rank_p10) || !isFiniteNumber(row.rank_p90)) return failAt(row.slug, "rank_p10/rank_p90 is not a finite number");
    if (row.rank_p10 <= row.rank && row.rank <= row.rank_p90) return null;
    return failAt(row.slug, `rank ${row.rank} outside [${row.rank_p10}, ${row.rank_p90}]`);
  });
  return outcome("rank-range", failures, `${rows.length} rows checked`);
}

function checkQuarantineSixLargest(rows: BoardRow[], _opts: AuditOptions): CheckOutcome {
  const failures: string[] = [];
  const quarantined = rows.filter((row) => row.quarantined);
  if (quarantined.length !== EXPECTED_QUARANTINE) failures.push(`expected ${EXPECTED_QUARANTINE} quarantined rows, found ${quarantined.length}`);
  const largest = [...rows].sort((a, b) => b.tvl_usd - a.tvl_usd).slice(0, EXPECTED_QUARANTINE);
  const largestSlugs = new Set(largest.map((row) => row.slug));
  for (const row of quarantined) {
    if (!largestSlugs.has(row.slug)) failures.push(failAt(row.slug, "quarantined but not among the 6 largest by TVL"));
  }
  const names = new Set(quarantined.map((row) => row.name));
  for (const expected of EXPECTED_QUARANTINE_NAMES) {
    if (!names.has(expected)) failures.push(`expected quarantined row "${expected}" not found`);
  }
  return outcome("quarantine-six-largest", failures, quarantined.map((row) => row.name).join(", "));
}

function checkWatchlistCount(rows: BoardRow[], _opts: AuditOptions): CheckOutcome {
  const failures: string[] = [];
  const count = rows.filter((row) => row.watchlist).length;
  if (count !== EXPECTED_WATCHLIST) failures.push(`watchlist has ${count} rows, expected ${EXPECTED_WATCHLIST}`);
  return outcome("watchlist-count", failures, `${count} watchlist rows`);
}

function checkFarmTotals(rows: BoardRow[], opts: AuditOptions): CheckOutcome {
  const failures: string[] = [];
  const farm = rows.filter((row) => row.verdict === "FARM");
  const sumImplied = farm.reduce((sum, row) => sum + row.implied_value_usd, 0);
  const sumP10 = farm.reduce((sum, row) => sum + row.p10_expected_usd, 0);
  const sumNet = farm.reduce((sum, row) => sum + row.net_usd, 0);
  if (!approxRel(sumImplied, EXPECTED_FARM_IMPLIED, opts.relTol)) failures.push(`FARM implied total ${fmtUsd(sumImplied)} != expected ${fmtUsd(EXPECTED_FARM_IMPLIED)}`);
  if (!approxRel(sumP10, EXPECTED_FARM_P10, opts.relTol)) failures.push(`FARM P10 total ${fmtUsd(sumP10)} != expected ${fmtUsd(EXPECTED_FARM_P10)}`);
  if (!approxAbs(sumNet, EXPECTED_FARM_NET, FARM_NET_TOL)) failures.push(`FARM net total ${fmtUsd(sumNet)} != expected ${fmtUsd(EXPECTED_FARM_NET)}`);
  const note = `FARM implied ${fmtUsd(sumImplied)} · P10 expected ${fmtUsd(sumP10)} · net ${fmtUsd(sumNet)}`;
  return outcome("farm-totals", failures, note);
}

function checkMovers(rows: BoardRow[], _opts: AuditOptions): CheckOutcome {
  const failures: string[] = [];
  const gainers = topN(rows, 5);
  const fallers = bottomN(rows, 5);
  const top = gainers[0];
  if (!top) {
    failures.push("no rows to rank as movers");
  } else {
    if (top.name !== EXPECTED_TOP_GAINER) failures.push(`top gainer is "${top.name}", expected "${EXPECTED_TOP_GAINER}"`);
    // change_7d is stored as a fraction (1.0 = 100%); the board shows it
    // times 100, so the expected +444847.5% is a stored 4448.475. Accept
    // the percent-unit reading too, so a unit change cannot hide a miss.
    const pctOk = approxRel(top.change_7d, EXPECTED_TOP_GAINER_CHANGE, TOP_GAINER_REL_TOL);
    const fracOk = approxRel(top.change_7d, EXPECTED_TOP_GAINER_CHANGE / 100, TOP_GAINER_REL_TOL);
    if (!pctOk && !fracOk) failures.push(`top gainer change ${top.change_7d} is far from ${EXPECTED_TOP_GAINER_CHANGE}%`);
  }
  const show = (list: BoardRow[]): string => list.map((row) => `${row.name} ${(row.change_7d * 100).toFixed(1)}%`).join(" | ");
  const note = `gainers: ${show(gainers)} — fallers: ${show(fallers)}`;
  return outcome("movers", failures, note);
}

function checkHazardPresent(rows: BoardRow[], _opts: AuditOptions): CheckOutcome {
  const failures = collectFailures(rows, (row) => {
    if (!isFiniteNumber(row.hazard_12m)) return failAt(row.slug, "hazard_12m is not a finite number");
    if (row.hazard_12m < 0 || row.hazard_12m > 1) return failAt(row.slug, `hazard_12m ${row.hazard_12m} outside 0..1`);
    return null;
  });
  return outcome("hazard-present", failures, `${rows.length} rows checked`);
}

function checkOddsFormulaPresent(rows: BoardRow[], _opts: AuditOptions): CheckOutcome {
  const failures = collectFailures(rows, (row) => {
    const formula = row.odds_formula;
    if (typeof formula !== "string" || formula.trim() === "") return failAt(row.slug, "odds_formula is empty");
    const lower = formula.toLowerCase();
    if (!lower.includes("table")) return failAt(row.slug, `odds_formula lacks "table": ${formula}`);
    if (!lower.includes("logistic")) return failAt(row.slug, `odds_formula lacks "logistic": ${formula}`);
    return null;
  });
  return outcome("odds-formula-present", failures, `${rows.length} rows checked`);
}

// Runner

const CHECKS: CheckFn[] = [checkRowCount, checkRanksSequential, checkImpliedEqualsFittedTimesOdds, checkFittedMatchesCurve, checkOddsIsBlend, checkP10Expected, checkBandContainsImplied, checkVerdictCounts, checkVerdictNetRule, checkNetArithmetic, checkBreakEven, checkNetPerHour, checkFarmStepsShape, checkRankRange, checkQuarantineSixLargest, checkWatchlistCount, checkFarmTotals, checkMovers, checkHazardPresent, checkOddsFormulaPresent];

function loadBoard(path: string): BoardRow[] {
  const raw = readFileSync(path, "utf8");
  const data = JSON.parse(raw) as { rows?: unknown };
  if (!data || !Array.isArray(data.rows)) throw new Error(`board file ${path} has no "rows" array`);
  return data.rows as BoardRow[];
}

function main(): void {
  let opts: AuditOptions;
  try { opts = parseArgs(process.argv.slice(2)); } catch (err) {
    console.error(`error: ${(err as Error).message}`);
    process.exitCode = 1;
    return;
  }
  let rows: BoardRow[];
  try { rows = loadBoard(opts.boardPath); } catch (err) {
    console.error(`error: cannot load board: ${(err as Error).message}`);
    process.exitCode = 1;
    return;
  }
  const outcomes = CHECKS.map((check) => check(rows, opts));
  const passed = outcomes.filter((o) => o.passed).length;
  for (const o of outcomes) {
    if (o.passed && opts.quiet) continue;
    console.log(`${o.passed ? "PASS" : "FAIL"} ${o.name}${o.note ? ` — ${o.note}` : ""}`);
    for (const failure of o.failures) console.log(`    ${failure}`);
  }
  console.log(`\n${passed}/${outcomes.length} checks passed (${rows.length} rows audited)`);
  if (passed !== outcomes.length) console.log(`${outcomes.length - passed} check(s) failed.`);
  process.exitCode = passed === outcomes.length ? 0 : 1;
}

main();
