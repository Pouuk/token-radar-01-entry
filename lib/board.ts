// The board: score every rankable protocol, rank by expected value.
//
//   fitted value  = the size curve on the protocol's TVL
//   odds          = the cohort-rate blend (table + logistic)
//   expected      = fitted x odds — what the board ranks by, and what
//                   board.json carries as implied_value_usd, so the gate's
//                   sorted_by_value check holds on the number the reader
//                   actually ranks by. The pre-odds fitted value, the odds
//                   and the P10 low end travel as extra fields, and the
//                   dashboard and NOTES.md state the choice plainly.

import { bootstrapBands, curveValueUsd, validateValue, valueComps, type ValueValidation } from './value.ts';
import { logisticOdds, oddsOf, tableOdds, validateOdds, type OddsModel, type OddsValidation } from './odds.ts';
import { farmPlan } from './farm.ts';
import { ageDays, ageOrStandin, isRankable, type Snapshot, type SnapshotProtocol } from './snapshot.ts';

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
  /** The odds-weighted value: the number the board ranks by. */
  implied_value_usd: number;
  /** The pre-odds fitted value from the size curve. */
  fitted_value_usd: number;
  odds: number;
  odds_table: number;
  odds_logistic: number;
  p10_value_usd: number;
  p90_value_usd: number;
  p10_expected_usd: number;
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
  bands: Map<string, { p10: number; p90: number }>;
}

/** Run the fits and validations once; the board and the dashboard share the result. */
export function buildContext(snapshot: Snapshot): BuildContext {
  const value = validateValue(snapshot);
  const { model: oddsModel, validation: odds } = validateOdds(snapshot);
  const comps = valueComps(snapshot);
  const rankable = snapshot.protocols.filter(isRankable);
  const bands = bootstrapBands(
    comps,
    rankable.map((p) => ({ slug: p.slug, tvl_usd: p.tvl_usd })),
  );
  return { value, oddsModel, odds, bands };
}

/** Score the rankable protocols and rank them by expected value. */
export function buildBoard(snapshot: Snapshot, ctx: BuildContext): BoardRow[] {
  const { value, oddsModel } = ctx;
  const rankable = snapshot.protocols.filter(isRankable);
  const rows: BoardRow[] = rankable.map((p) => {
    const age = ageDays(snapshot.as_of, p.listed_at);
    const ageUsed = ageOrStandin(age);
    const fitted = curveValueUsd(value.curveIntercept, value.curveSlope, p.tvl_usd);
    const odds = oddsOf(oddsModel, p, ageUsed);
    const expected = fitted * odds;
    const band = ctx.bands.get(p.slug) ?? { p10: fitted, p90: fitted };
    const p10Expected = band.p10 * odds;
    const plan = farmPlan(p, age, expected, p10Expected);
    return {
      rank: 0,
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      listed_at: p.listed_at,
      age_days: age,
      token_status: 'pre-token',
      watchlist: snapshot.watchlist.includes(p.slug),
      implied_value_usd: Math.max(1, Math.round(expected)),
      fitted_value_usd: Math.max(1, Math.round(fitted)),
      odds,
      odds_table: tableOdds(oddsModel.table, p.category, ageUsed),
      odds_logistic: logisticOdds(oddsModel.logistic, p.tvl_usd, ageUsed, p.change_7d, p.chains.length),
      p10_value_usd: Math.max(1, Math.round(band.p10)),
      p90_value_usd: Math.max(1, Math.round(band.p90)),
      p10_expected_usd: Math.max(1, Math.round(p10Expected)),
      capital_usd: plan.capital,
      farm_chain: plan.chain,
      gas_total_usd: Math.round(plan.gas_total * 100) / 100,
      time_hours: Math.round(plan.time_hours * 100) / 100,
      time_cost_usd: Math.round(plan.time_cost * 100) / 100,
      tbill_cost_usd: Math.round(plan.tbill_cost * 100) / 100,
      total_cost_usd: Math.round(plan.total_cost * 100) / 100,
      tx_count: plan.tx_count,
      weeks: plan.weeks,
      hold_days: plan.hold_days,
      gas_share: plan.gas_share,
      min_capital_usd: plan.min_capital,
      farmer_share: plan.farmer_share,
      gross_usd: Math.round(plan.gross * 100) / 100,
      net_usd: Math.round(plan.net * 100) / 100,
      net_per_hour_usd: Math.round(plan.net_per_hour * 100) / 100,
      break_even_share: plan.break_even_share,
      verdict: plan.verdict,
      farm_steps: plan.steps,
    };
  });
  rows.sort((a, b) => b.implied_value_usd - a.implied_value_usd || (a.slug < b.slug ? -1 : 1));
  rows.forEach((r, i) => {
    r.rank = i + 1;
  });
  return rows;
}

/** Why a board is not one the gate will take, or null. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `the board holds ${board.length} rows, outside 100..4000`;
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slugs: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) {
    if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  }
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

export type { SnapshotProtocol };
