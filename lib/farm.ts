// Token radar v5 ("Steady Compass") — costed farm plans and the portfolio planner.
//
// One scenario, stated up front and used for every row:
//   - the airdrop pool is 10% of the row's expected (odds-weighted) value;
//   - an active farmer's points are worth 25x a passive deposit of the
//     same size, so the farmer's share of the pool is 25 x capital / TVL,
//     capped at 5% of the pool;
//   - the cost is every transaction's gas over the hold (2 to set up, 1 a
//     week, 1 to exit) plus the time at $10 an hour plus the 4% T-bill
//     return the deployed capital would have earned over the hold.
// The verdict is computed at the P10 of the row's value range (the low
// end of the bootstrap band), not at the point estimate: SKIP when gas
// alone exceeds the capital or the P10 is under $1M; THIN when gas is
// over half the capital or the P10 is under $10M. FARM additionally
// requires the plan to pay for itself at the point estimate (net >= $0):
// a row that clears the P10 thresholds while its own arithmetic loses
// money — the giants, where a $150 position is a rounding error of the
// TVL — is THIN, not FARM, because a verdict that says "farm this" on
// a money-losing plan is not a verdict.
//
// Gas is priced by the protocol's cheapest chain: Ethereum ~$12, Solana
// ~$0.05, major L2s ~$1, everything else ~$0.50 a transaction.
//
// The portfolio planner answers the next question: given a budget and a
// number of hours a week, which rows does a farmer actually take?
// Greedy by net-per-hour, under a capital cap and a weekly-hours cap,
// skipping SKIP rows and the quarantined giants. The planner is honest
// about the base case: the FARM set is only 5 rows, so at small budgets
// it mostly restates the board.

import { ageOr, type Proto } from './snap.ts';

/** Gas in dollars per transaction, by chain. */
export function gasPerTx(chain: string): number {
  if (chain === 'Ethereum') return 12;
  if (chain === 'Solana') return 0.05;
  const L2 = new Set([
    'Arbitrum', 'Base', 'Optimism', 'Polygon', 'zkSync Era', 'Linea', 'Blast',
    'Scroll', 'Mantle', 'Starknet', 'Ink', 'Unichain', 'Mode', 'Soneium',
    'World Chain', 'Fraxtal', 'MetalL2', 'Op_Bnb', 'Lisk', 'Manta', 'Zircuit',
    'Taiko', 'Polygon zkEVM', 'X Layer', 'Reya Network', 'Metis', 'ApeChain',
    'Boba', 'Kinto', 'Abstract', 'Berachain',
  ]);
  if (L2.has(chain)) return 1;
  return 0.5;
}

/** The protocol's cheapest chain and its gas price. */
export function cheapestChain(p: Proto): { chain: string; gas: number } {
  if (p.chains.length === 0) return { chain: 'its main chain', gas: 0.5 };
  let best = p.chains[0]!;
  let bestGas = gasPerTx(best);
  for (const c of p.chains) {
    const g = gasPerTx(c);
    if (g < bestGas) {
      best = c;
      bestGas = g;
    }
  }
  return { chain: best, gas: bestGas };
}

/** Deposit tier from the protocol's own TVL. */
export function capitalTier(tvl: number): number {
  if (tvl >= 1_000_000_000) return 250;
  if (tvl >= 250_000_000) return 150;
  if (tvl >= 75_000_000) return 100;
  return 50;
}

/** Hold in days from the protocol's age: younger protocols get a longer qualifying window. */
export function holdDays(age: number | null): number {
  const a = ageOr(age);
  if (a < 180) return 60;
  if (a < 365) return 45;
  return 30;
}

interface Moves {
  main: (name: string, capital: number, chain: string) => string;
  second: (name: string, capital: number, chain: string) => string;
  weekly: (name: string, chain: string) => string;
}

const GENERIC: Moves = {
  main: (name, capital, chain) => `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open`,
  second: (name, capital, chain) => `Make a second, different qualifying action on ${name} — a swap, a borrow or a vote — so the wallet shows more than one deposit on ${chain}`,
  weekly: (name) => `Make one qualifying action on ${name} this week, such as a deposit, a swap or a vote`,
};

/** The category's mechanism: what the main action, the second action and the weekly action are. */
export function movesFor(category: string | null): Moves {
  const c = (category ?? '').toLowerCase();
  if (c.includes('curator') || c.includes('allocator')) {
    return {
      main: (name, capital, chain) => `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares`,
      second: (name, capital, chain) => `Allocate a second, smaller deposit to a different ${name} vault on ${chain}, so the wallet shows two vaults`,
      weekly: (name) => `Top up or rebalance one ${name} vault position this week`,
    };
  }
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return {
      main: (name, capital, chain) => `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open`,
      second: (name, capital, chain) => `Borrow a small amount against the $${capital} supply on ${name} and repay it, so the wallet shows borrowing as well as supplying`,
      weekly: (name) => `Top up the ${name} supply or adjust the borrow a little this week`,
    };
  }
  if (c.includes('dex') || c.includes('liquidity manager')) {
    return {
      main: (name, capital, chain) => `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open`,
      second: (name, capital, chain) => `Swap a small amount through the ${name} pool on ${chain} so the wallet shows trading as well as liquidity`,
      weekly: (name) => `Claim the ${name} pool fees and add them back to the position this week`,
    };
  }
  if (c.includes('yield') || c.includes('farm') || c.includes('aggregator')) {
    return {
      main: (name, capital, chain) => `Deposit $${capital} into ${name}'s main yield vault on ${chain} and keep the position open`,
      second: (name, capital, chain) => `Stake the receipt token from the ${name} deposit so the wallet shows a second layer of participation`,
      weekly: (name) => `Harvest the ${name} yield and restake it this week`,
    };
  }
  if (c.includes('derivative') || c.includes('perpetual') || c.includes('basis') || c.includes('interest rate')) {
    return {
      main: (name, capital, chain) => `Deposit $${capital} of USDC as margin on ${name} on ${chain} and open one small hedge`,
      second: (name, capital, chain) => `Close the first ${name} hedge and reopen it at a new size, so the wallet shows two filled trades`,
      weekly: (name) => `Roll the open ${name} hedge to the next funding window this week`,
    };
  }
  if (c.includes('rwa')) {
    return {
      main: (name, capital, chain) => `Mint $${capital} of the protocol's yield-bearing asset through ${name} on ${chain} and hold it`,
      second: (name, capital, chain) => `Mint a second, smaller tranche of the ${name} asset so the wallet shows two mints`,
      weekly: (name) => `Claim the ${name} yield that has accrued this week`,
    };
  }
  if (c.includes('restak') || c.includes('staking')) {
    return {
      main: (name, capital, chain) => `Stake $${capital} of the chain's staking asset through ${name} on ${chain} and keep the receipt`,
      second: (name, capital, chain) => `Restake the staking rewards from ${name} so the wallet shows compounding, not a single deposit`,
      weekly: (name) => `Claim the ${name} staking rewards and restake them this week`,
    };
  }
  if (c.includes('prediction')) {
    return {
      main: (name, capital, chain) => `Fund $${capital} and place one market position on ${name} on ${chain}`,
      second: (name, capital, chain) => `Place a position on a second, different ${name} market so the wallet shows two markets`,
      weekly: (name) => `Place one new ${name} market position this week`,
    };
  }
  if (c.includes('insurance')) {
    return {
      main: (name, capital, chain) => `Buy $${capital} of cover from ${name} on ${chain} and keep the policy`,
      second: (name, capital, chain) => `Buy a second, smaller ${name} cover on a different protocol so the wallet shows two policies`,
      weekly: (name) => `Check the ${name} policy and stake any cover rewards this week`,
    };
  }
  if (c.includes('stable')) {
    return {
      main: (name, capital, chain) => `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold it`,
      second: (name, capital, chain) => `Swap a small amount between the ${name} stable asset and USDC so the wallet shows both holding and trading`,
      weekly: (name) => `Top up the ${name} stable position a little this week`,
    };
  }
  if (c.includes('bridge')) {
    return {
      main: (name, capital, chain) => `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app`,
      second: (name, capital, chain) => `Bridge a small amount back through ${name} so the wallet shows two-way bridge use`,
      weekly: (name) => `Bridge a small amount through ${name} this week`,
    };
  }
  if (c.includes('chain')) {
    return {
      main: (name, capital, chain) => `Bridge $${capital} to ${chain} through ${name} and use it in the chain's flagship app`,
      second: (name, capital, chain) => `Stake a small amount of the ${chain} gas token through ${name} so the wallet shows staking as well as bridging`,
      weekly: (name) => `Make one on-chain transaction on ${name}'s chain this week`,
    };
  }
  if (c.includes('payment') || c.includes('card')) {
    return {
      main: (name, capital, chain) => `Fund $${capital} into ${name} on ${chain} and keep the balance available`,
      second: (name, capital, chain) => `Make one payment with the ${name} balance so the wallet shows spending as well as funding`,
      weekly: (name) => `Make one small payment through ${name} this week`,
    };
  }
  if (c.includes('index')) {
    return {
      main: (name, capital, chain) => `Buy $${capital} of the ${name} index on ${chain} and hold it`,
      second: (name, capital, chain) => `Rebalance the ${name} index position once so the wallet shows two index actions`,
      weekly: (name) => `Top up the ${name} index position a little this week`,
    };
  }
  if (c.includes('otc')) {
    return {
      main: (name, capital, chain) => `Place a $${capital} order on the ${name} OTC desk on ${chain}`,
      second: (name, capital, chain) => `Place a second, smaller ${name} OTC order at a different price`,
      weekly: (name) => `Check the ${name} order book and refresh the order this week`,
    };
  }
  if (c.includes('governance')) {
    return {
      main: (name, capital, chain) => `Deposit $${capital} into ${name} on ${chain} and vote on an open proposal`,
      second: (name, capital, chain) => `Delegate a small part of the ${name} voting power so the wallet shows delegation as well as voting`,
      weekly: (name) => `Vote on a new ${name} proposal this week`,
    };
  }
  if (c.includes('btc') || c.includes('bitcoin')) {
    return {
      main: (name, capital, chain) => `Mint $${capital} of the BTC-backed asset through ${name} on ${chain} and hold it`,
      second: (name, capital, chain) => `Use the ${name} BTC-backed asset as collateral for a small borrow so the wallet shows two uses`,
      weekly: (name) => `Top up the ${name} BTC-backed position a little this week`,
    };
  }
  return GENERIC;
}

export type Verdict = 'FARM' | 'THIN' | 'SKIP';

/** Everything a costed farm plan carries, per row. */
export interface Plan {
  capital: number;
  chain: string;
  gasPerTx: number;
  txCount: number;
  weeks: number;
  holdDays: number;
  gasTotal: number;
  timeHours: number;
  timeCost: number;
  tbillCost: number;
  totalCost: number;
  gasShare: number;
  minCapital: number;
  farmerShare: number;
  gross: number;
  net: number;
  netPerHour: number;
  breakEven: number;
  verdict: Verdict;
  steps: string[];
}

const money = (n: number): string => (n >= 100 ? `$${Math.round(n)}` : `$${n.toFixed(2)}`);

/** The verdict for a plan, from its P10 expected value and its point-estimate net. */
export function verdictFor(gasTotal: number, capital: number, p10Expected: number, net: number): Verdict {
  if (gasTotal > capital || p10Expected < 1_000_000) return 'SKIP';
  if (gasTotal > capital / 2 || p10Expected < 10_000_000 || net < 0) return 'THIN';
  return 'FARM';
}

/**
 * The costed plan for one ranked row. `expected` is the odds-weighted
 * value, `p10Expected` its P10 low end; both in dollars.
 */
export function costPlan(p: Proto, age: number | null, expected: number, p10Expected: number): Plan {
  const capital = capitalTier(p.tvl);
  const { chain, gas } = cheapestChain(p);
  const hold = holdDays(age);
  const weeks = Math.ceil(hold / 7);
  const txCount = 2 + weeks + 1;
  const gasTotal = txCount * gas;
  const timeHours = 0.25 + 0.167 + weeks * 0.167 + 0.167 + 0.083;
  const timeCost = timeHours * 10;
  const tbillCost = capital * 0.04 * (hold / 365);
  const totalCost = gasTotal + timeCost + tbillCost;
  const farmerShare = Math.min((25 * capital) / p.tvl, 0.05);
  const gross = expected * 0.1 * farmerShare;
  const net = gross - totalCost;
  const netPerHour = net / timeHours;
  const breakEven = totalCost / Math.max(1, expected);
  const verdict = verdictFor(gasTotal, capital, p10Expected, net);

  const mv = movesFor(p.category);
  const step = (text: string, cost: string, time: string): string => {
    let s = `${text} Cost: ${cost}. Time: ${time}.`;
    if (s.length > 600) s = `${s.slice(0, 596)}...`;
    if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
    return s;
  };
  const steps = [
    step('Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline', `${money(gas)} of gas for the first transaction on ${chain}`, '5 minutes'),
    step(`${mv.main(p.name, capital, chain)}.`, `${money(capital)} of capital and ${money(gas)} of gas`, '15 minutes to set up'),
    step(`${mv.second(p.name, capital, chain)}.`, `${money(gas)} of gas`, '10 minutes'),
    step(`${mv.weekly(p.name, chain)} — once a week for ${weeks} weeks, so the activity spans the whole hold`, `${money(gas)} of gas a week, ${money(weeks * gas)} in all`, '10 minutes a week'),
    step(`Hold the position for at least ${hold} days so the activity is counted in more than one snapshot`, `the ${money(capital)} stays deployed; the 4% T-bill alternative would pay ${money(tbillCost)} over the hold`, `${hold} days`),
    step(`Before you withdraw, open ${p.name}'s own points or rewards page and claim only from the link it publishes; never pay to claim`, `${money(gas)} of gas to exit`, '10 minutes'),
    step(
      `Write the wallet, the dates and every transaction in a farm log. Whole plan: ${txCount} transactions, ${money(gasTotal)} gas, ${timeHours.toFixed(1)} hours and ${money(totalCost)} all-in; expected net ${money(net)} (${money(netPerHour)} an hour); break-even ${breakEven >= 0.01 ? `${(breakEven * 100).toFixed(1)}%` : `${(breakEven * 100).toFixed(2)}%`} of launch value; verdict ${verdict}`,
      'nothing but the log',
      '5 minutes',
    ),
  ];
  return {
    capital,
    chain,
    gasPerTx: gas,
    txCount,
    weeks,
    holdDays: hold,
    gasTotal,
    timeHours,
    timeCost,
    tbillCost,
    totalCost,
    gasShare: gasTotal / capital,
    minCapital: Math.ceil(2 * gasTotal),
    farmerShare,
    gross,
    net,
    netPerHour,
    breakEven,
    verdict,
    steps,
  };
}

/**
 * The net of farming at a different capital and a different airdrop-pool
 * share — the sensitivity table's cell, and the What-if sliders' cell.
 * Gas and time do not change with the capital; the T-bill cost and the
 * farmer's share do.
 */
export function netAt(plan: Plan, expected: number, tvl: number, capital: number, poolShare: number): number {
  const share = Math.min((25 * capital) / tvl, 0.05);
  const gross = expected * poolShare * share;
  const tbill = capital * 0.04 * (plan.holdDays / 365);
  return gross - plan.gasTotal - plan.timeCost - tbill;
}

/** The verdict of farming at a different capital and pool share (same P10 rule, live net). */
export function verdictAt(plan: Plan, expected: number, p10Expected: number, tvl: number, capital: number, poolShare: number): Verdict {
  return verdictFor(plan.gasTotal, capital, p10Expected, netAt(plan, expected, tvl, capital, poolShare));
}

// ---- the portfolio planner ----

export interface PlannerRow {
  slug: string;
  name: string;
  rank: number;
  capital: number;
  weeklyHours: number;
  net: number;
  netPerHour: number;
  verdict: Verdict;
  quarantined: boolean;
}

export interface PlannerResult {
  budget: number;
  hoursPerWeek: number;
  taken: { slug: string; name: string; rank: number; capital: number; weeklyHours: number; net: number; netPerHour: number }[];
  capitalDeployed: number;
  expectedNet: number;
  hoursPerWeekUsed: number;
  leftOut: { slug: string; name: string; reason: string }[];
  eligible: number;
}

/**
 * Greedy portfolio: take rows in net-per-hour order while they fit the
 * remaining budget and the remaining weekly hours. SKIP rows and the
 * quarantined giants are never taken; every row left out names its
 * reason. A row's weekly time is its plan time spread over its hold
 * weeks. Deterministic: ties break by rank.
 */
export function planPortfolio(rows: PlannerRow[], budget: number, hoursPerWeek: number): PlannerResult {
  const eligible = rows
    .filter((r) => r.verdict !== 'SKIP' && !r.quarantined)
    .sort((a, b) => b.netPerHour - a.netPerHour || a.rank - b.rank);
  const taken: PlannerResult['taken'] = [];
  const leftOut: PlannerResult['leftOut'] = [];
  let capitalLeft = budget;
  let hoursLeft = hoursPerWeek;
  for (const r of eligible) {
    if (r.capital > capitalLeft) {
      leftOut.push({ slug: r.slug, name: r.name, reason: `needs $${r.capital} capital, $${capitalLeft.toFixed(0)} left` });
      continue;
    }
    if (r.weeklyHours > hoursLeft) {
      leftOut.push({ slug: r.slug, name: r.name, reason: `needs ${r.weeklyHours.toFixed(2)} h/week, ${hoursLeft.toFixed(2)} h/week left` });
      continue;
    }
    taken.push({ slug: r.slug, name: r.name, rank: r.rank, capital: r.capital, weeklyHours: r.weeklyHours, net: r.net, netPerHour: r.netPerHour });
    capitalLeft -= r.capital;
    hoursLeft -= r.weeklyHours;
  }
  for (const r of rows.filter((x) => x.verdict === 'SKIP' || x.quarantined)) {
    leftOut.push({ slug: r.slug, name: r.name, reason: r.quarantined ? 'quarantined giant — never offered as a farm' : 'SKIP at the P10 verdict — the plan does not pay at the low end' });
  }
  return {
    budget,
    hoursPerWeek,
    taken,
    capitalDeployed: taken.reduce((s, t) => s + t.capital, 0),
    expectedNet: taken.reduce((s, t) => s + t.net, 0),
    hoursPerWeekUsed: taken.reduce((s, t) => s + t.weeklyHours, 0),
    leftOut,
    eligible: eligible.length,
  };
}

/** The farm queue: eligible rows in net-per-hour order with running capital and net — the capital curve's data. */
export function farmQueue(rows: PlannerRow[]): { slug: string; name: string; capital: number; net: number; netPerHour: number; cumCapital: number; cumNet: number }[] {
  const eligible = rows
    .filter((r) => r.verdict !== 'SKIP' && !r.quarantined)
    .sort((a, b) => b.netPerHour - a.netPerHour || a.rank - b.rank);
  let cumCapital = 0;
  let cumNet = 0;
  return eligible.map((r) => {
    cumCapital += r.capital;
    cumNet += r.net;
    return { slug: r.slug, name: r.name, capital: r.capital, net: r.net, netPerHour: r.netPerHour, cumCapital, cumNet };
  });
}
