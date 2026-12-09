// Radar v6 — the board: score every rankable protocol, rank by expected value.
//
//   fitted value  = the shipped value model on the protocol's TVL
//                   (the size curve — the v6 challenger did not beat it)
//   odds          = the shipped odds (the ever-framing blend — the
//                   hazard did not beat it), with the 12-month hazard
//                   beside it as a second, conditional reading
//   expected      = fitted x odds — what the board ranks by, and what
//                   board.json carries as implied_value_usd, so the
//                   gate's sorted_by_value check holds on the number the
//                   reader actually ranks by. The pre-odds fitted value,
//                   the odds and the P10 low end travel as extra fields,
//                   and the dashboard and NOTES.md state the choice
//                   plainly. Rewritten for v6; the row shape and the
//                   field order are v4's, so board.json compares clean.

import { bootstrapBands, bandHalfWidth, predictShipped, validateValue, compsOf, type ValueValidation, type ShippedValue } from './value.ts';
import { logisticOdds, shippedOdds, tableDetail, validateOdds, type OddsModel, type OddsValidation } from './odds.ts';
import { costPlan, planPortfolio, type PlannerResult } from './farm.ts';
import { ageDays, ageOr, isRankable, type Snap, type Proto } from './snap.ts';

/** How many giants the quarantine lane holds: the largest-TVl rankable protocols. */
export const QUARANTINE_SIZE = 6;

/** One row of board.json. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  token_status: 'pre-token';
  watchlist: boolean;
  /** True for one of the six largest-TVl giants, filed in the quarantine lane (still ranked). */
  quarantined: boolean;
  /** The odds-weighted value: the number the board ranks by. */
  implied_value_usd: number;
  /** The pre-odds fitted value from the shipped value model. */
  fitted_value_usd: number;
  odds: number;
  odds_table: number;
  odds_logistic: number;
  /** The row's odds as the arithmetic that produced it. */
  odds_formula: string;
  /** The 12-month hazard: the chance of launching in the next 12 months given tokenless at this age. */
  hazard_12m: number;
  p10_value_usd: number;
  p90_value_usd: number;
  p10_expected_usd: number;
  /** The 200-refit bootstrap rank range (parameter uncertainty only). */
  rank_p10: number;
  rank_p90: number;
  /** The 80% predictive band on the expected value, priced per category. */
  band_lo_usd: number;
  band_hi_usd: number;
  capital_usd: number;
  farm_chain: string;
  gas_total_usd: number;
  time_hours: number;
  time_cost_usd: number;
  tbill_cost_usd: number;
  total_cost_usd: number;
  tx_count: number;
  weeks: number;
  hold_days: number;
  gas_share: number;
  min_capital_usd: number;
  farmer_share: number;
  gross_usd: number;
  net_usd: number;
  net_per_hour_usd: number;
  break_even_share: number;
  verdict: 'FARM' | 'THIN' | 'SKIP';
  farm_steps: string[];
}

/** Everything the build fitted and validated, for the board and the dashboard. */
export interface BuildContext {
  value: ValueValidation;
  oddsModel: OddsModel;
  odds: OddsValidation;
  bands: Map<string, { p10: number; p90: number; rankP10: number; rankP90: number }>;
  /** The portfolio planner at four standard budgets/hours, for the dashboard and the gate. */
  plannerScenarios: PlannerResult[];
}

/** The standard planner scenarios (budget $, hours/week). */
export const PLANNER_SCENARIOS: [number, number][] = [
  [250, 2],
  [500, 2],
  [1000, 5],
  [2500, 10],
];

/** Run the fits and validations once; the board and the dashboard share the result. */
export function buildContext(snap: Snap): BuildContext {
  const value = validateValue(snap);
  const { model: oddsModel, validation: odds } = validateOdds(snap);
  const rankable = snap.protos.filter(isRankable);
  // First pass: fitted values and odds without the bootstrap, so the bootstrap can rank against fixed odds.
  const scored = rankable.map((p) => {
    const age = ageDays(snap.asOf, p.listedAt);
    const fitted = predictShipped(value.shippedModel, p.tvl, p.chg7d, p.category);
    const { odds: o } = shippedOdds(oddsModel, odds, p, ageOr(age));
    return { slug: p.slug, tvl: p.tvl, chg7d: p.chg7d, category: p.category, odds: o };
  });
  const bands = bootstrapBands(compsOf(snap), scored, value.shipped, 200, 20261126);
  return { value, oddsModel, odds, bands, plannerScenarios: [] };
}

/** The six largest-TVl rankable protocols, by slug. */
export function quarantineSlugs(snap: Snap): Set<string> {
  const rankable = snap.protos.filter(isRankable).slice().sort((a, b) => b.tvl - a.tvl || (a.slug < b.slug ? -1 : 1));
  return new Set(rankable.slice(0, QUARANTINE_SIZE).map((p) => p.slug));
}

/** Score the rankable protocols and rank them by expected value. */
export function buildBoard(snap: Snap, ctx: BuildContext): BoardRow[] {
  const { value, oddsModel, odds } = ctx;
  const quarantine = quarantineSlugs(snap);
  const rankable = snap.protos.filter(isRankable);
  const rows: BoardRow[] = rankable.map((p) => {
    const age = ageDays(snap.asOf, p.listedAt);
    const ageUsed = ageOr(age);
    const fitted = predictShipped(value.shippedModel, p.tvl, p.chg7d, p.category);
    const { odds: o, hazard12 } = shippedOdds(oddsModel, odds, p, ageUsed);
    const expected = fitted * o;
    const band = ctx.bands.get(p.slug) ?? { p10: fitted, p90: fitted, rankP10: 0, rankP90: 0 };
    const p10Expected = band.p10 * o;
    const plan = costPlan(p, age, expected, p10Expected);
    const halfWidth = bandHalfWidth(p.category, value);
    const bandLo = fitted * Math.pow(10, -halfWidth) * o;
    const bandHi = fitted * Math.pow(10, halfWidth) * o;
    const tDetail = tableDetail(oddsModel.table, p.category, ageUsed);
    const logOdds = logisticOdds(oddsModel.logistic, p.tvl, ageUsed, p.chg7d, p.chains.length);
    const cellNote = tDetail.hasCell
      ? `cell ${tDetail.cellY}/${tDetail.cellN} shrunk toward bucket ${(tDetail.bucketRate * 100).toFixed(0)}%`
      : `no cell, bucket ${(tDetail.bucketRate * 100).toFixed(0)}%`;
    const formula =
      odds.shipped === 'hazard'
        ? `12-month hazard ${(hazard12 * 100).toFixed(1)}% given tokenless at ${ageUsed}d (the hazard ships; the ever-blend ${(o * 100).toFixed(1)}% is shown beside it)`
        : `0.50 x table ${(tDetail.odds * 100).toFixed(0)}% (${cellNote}) + 0.50 x logistic ${(logOdds * 100).toFixed(0)}% = ${(o * 100).toFixed(1)}%`;
    return {
      rank: 0,
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl,
      change_7d: p.chg7d,
      listed_at: p.listedAt,
      age_days: age,
      token_status: 'pre-token',
      watchlist: snap.watchlist.includes(p.slug),
      quarantined: quarantine.has(p.slug),
      implied_value_usd: Math.max(1, Math.round(expected)),
      fitted_value_usd: Math.max(1, Math.round(fitted)),
      odds: o,
      odds_table: tDetail.odds,
      odds_logistic: logOdds,
      odds_formula: formula,
      hazard_12m: hazard12,
      p10_value_usd: Math.max(1, Math.round(band.p10)),
      p90_value_usd: Math.max(1, Math.round(band.p90)),
      p10_expected_usd: Math.max(1, Math.round(p10Expected)),
      rank_p10: band.rankP10,
      rank_p90: band.rankP90,
      band_lo_usd: Math.max(1, Math.round(bandLo)),
      band_hi_usd: Math.max(1, Math.round(bandHi)),
      capital_usd: plan.capital,
      farm_chain: plan.chain,
      gas_total_usd: Math.round(plan.gasTotal * 100) / 100,
      time_hours: Math.round(plan.timeHours * 100) / 100,
      time_cost_usd: Math.round(plan.timeCost * 100) / 100,
      tbill_cost_usd: Math.round(plan.tbillCost * 100) / 100,
      total_cost_usd: Math.round(plan.totalCost * 100) / 100,
      tx_count: plan.txCount,
      weeks: plan.weeks,
      hold_days: plan.holdDays,
      gas_share: plan.gasShare,
      min_capital_usd: plan.minCapital,
      farmer_share: plan.farmerShare,
      gross_usd: Math.round(plan.gross * 100) / 100,
      net_usd: Math.round(plan.net * 100) / 100,
      net_per_hour_usd: Math.round(plan.netPerHour * 100) / 100,
      break_even_share: plan.breakEven,
      verdict: plan.verdict,
      farm_steps: plan.steps,
    };
  });
  rows.sort((a, b) => b.implied_value_usd - a.implied_value_usd || (a.slug < b.slug ? -1 : 1));
  rows.forEach((r, i) => {
    r.rank = i + 1;
  });
  // The planner scenarios, computed on the finished board.
  ctx.plannerScenarios = PLANNER_SCENARIOS.map(([budget, hours]) =>
    planPortfolio(
      rows.map((r) => ({
        slug: r.slug,
        name: r.name,
        rank: r.rank,
        capital: r.capital_usd,
        weeklyHours: r.time_hours / Math.max(1, r.weeks),
        net: r.net_usd,
        netPerHour: r.net_per_hour_usd,
        verdict: r.verdict,
        quarantined: r.quarantined,
      })),
      budget,
      hours,
    ),
  );
  return rows;
}

/** Why a board is not one the gate will take, or null. */
export function boardIssue(board: BoardRow[], snap: Snap): string | null {
  if (board.length < 100 || board.length > 4000) return `the board holds ${board.length} rows, outside 100..4000`;
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snap.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slugs: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) {
    if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  }
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value`;
  }
  const quarantined = board.filter((r) => r.quarantined);
  if (quarantined.length !== QUARANTINE_SIZE) return `${quarantined.length} rows quarantined, expected ${QUARANTINE_SIZE}`;
  const byTvl = board.slice().sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));
  for (let i = 0; i < QUARANTINE_SIZE; i++) {
    if (!byTvl[i]!.quarantined) return `${byTvl[i]!.slug} is among the ${QUARANTINE_SIZE} largest by TVL but is not quarantined`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
    if (typeof r.odds_formula !== 'string' || r.odds_formula.length < 20) return `${r.slug} has no odds formula`;
    if (!(r.band_lo_usd > 0 && r.band_lo_usd <= r.implied_value_usd && r.band_hi_usd >= r.implied_value_usd)) {
      return `${r.slug} has a band that does not contain its expected value`;
    }
    if (!(r.hazard_12m >= 0 && r.hazard_12m <= 1)) return `${r.slug} has hazard ${r.hazard_12m}`;
    if (!(r.rank_p10 >= 1 && r.rank_p10 <= r.rank_p90 && r.rank_p90 <= board.length)) return `${r.slug} has rank range ${r.rank_p10}–${r.rank_p90}`;
  }
  return null;
}

export type { Proto, ShippedValue };
