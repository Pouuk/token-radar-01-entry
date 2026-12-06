// Costed farm plans — v3.
//
// One scenario, stated up front and used for every row:
//   - the airdrop pool is 10% of the row's expected (odds-weighted) value;
//   - an active farmer's points are worth 25x a passive deposit of the same
//     size, so the farmer's share of the pool is 25 x capital / TVL,
//     capped at 5% of the pool;
//   - the cost is every transaction's gas over the hold (2 to set up, 1 a
//     week, 1 to exit) plus the time at $10 an hour plus the 4% T-bill
//     return the deployed capital would have earned over the hold.
// The verdict is computed at the P10 of the row's value range (the low end
// of the bootstrap band), not at the point estimate: SKIP when gas alone
// exceeds the capital or the P10 is under $1M; THIN when gas is over half
// the capital or the P10 is under $10M. FARM additionally requires the
// plan to pay for itself at the point estimate (net >= $0): a row that
// clears the P10 thresholds while its own arithmetic loses money — the
// giants, where a $150 position is a rounding error of the TVL — is THIN,
// not FARM, because a verdict that says "farm this" on a money-losing plan
// is not a verdict. Most rows are SKIP or THIN, and the board says so.
//
// Gas is priced by the protocol's cheapest chain: Ethereum ~$12, Solana
// ~$0.05, major L2s ~$1, everything else ~$0.50 a transaction.

import { ageOrStandin, type SnapshotProtocol } from './snapshot.ts';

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
export function cheapestChain(p: SnapshotProtocol): { chain: string; gasUsd: number } {
  if (p.chains.length === 0) return { chain: 'its main chain', gasUsd: 0.5 };
  let best = p.chains[0]!;
  let bestGas = gasPerTx(best);
  for (const c of p.chains) {
    const g = gasPerTx(c);
    if (g < bestGas) {
      best = c;
      bestGas = g;
    }
  }
  return { chain: best, gasUsd: bestGas };
}

/** Deposit tier from the protocol's own TVL. */
export function capitalTier(tvlUsd: number): number {
  if (tvlUsd >= 1_000_000_000) return 250;
  if (tvlUsd >= 250_000_000) return 150;
  if (tvlUsd >= 75_000_000) return 100;
  return 50;
}

/** Hold in days from the protocol's age: younger protocols get a longer qualifying window. */
export function holdDaysFor(age: number | null): number {
  const a = ageOrStandin(age);
  if (a < 180) return 60;
  if (a < 365) return 45;
  return 30;
}

interface Mechanism {
  main: (name: string, capital: number, chain: string) => string;
  second: (name: string, capital: number, chain: string) => string;
  weekly: (name: string, chain: string) => string;
}

const FALLBACK: Mechanism = {
  main: (name, capital, chain) => `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open`,
  second: (name, capital, chain) => `Make a second, different qualifying action on ${name} — a swap, a borrow or a vote — so the wallet shows more than one deposit on ${chain}`,
  weekly: (name) => `Make one qualifying action on ${name} this week, such as a deposit, a swap or a vote`,
};

/** The category's mechanism: what the main action, the second action and the weekly action are. */
export function mechanismFor(category: string | null): Mechanism {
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
  return FALLBACK;
}

export type FarmVerdict = 'FARM' | 'THIN' | 'SKIP';

/** Everything a costed farm plan carries, per row. */
export interface FarmPlan {
  capital: number;
  chain: string;
  gas_per_tx: number;
  tx_count: number;
  weeks: number;
  hold_days: number;
  gas_total: number;
  time_hours: number;
  time_cost: number;
  tbill_cost: number;
  total_cost: number;
  gas_share: number;
  min_capital: number;
  farmer_share: number;
  gross: number;
  net: number;
  net_per_hour: number;
  break_even_share: number;
  verdict: FarmVerdict;
  steps: string[];
}

const money = (n: number): string => (n >= 100 ? `$${Math.round(n)}` : `$${n.toFixed(2)}`);

/** The verdict for a plan, from its P10 expected value and its point-estimate net. */
export function verdictFor(gasTotal: number, capital: number, p10ExpectedUsd: number, net: number): FarmVerdict {
  if (gasTotal > capital || p10ExpectedUsd < 1_000_000) return 'SKIP';
  if (gasTotal > capital / 2 || p10ExpectedUsd < 10_000_000 || net < 0) return 'THIN';
  return 'FARM';
}

/**
 * The costed plan for one ranked row. `expectedUsd` is the odds-weighted
 * value, `p10ExpectedUsd` its P10 low end; both in dollars.
 */
export function farmPlan(
  p: SnapshotProtocol,
  age: number | null,
  expectedUsd: number,
  p10ExpectedUsd: number,
): FarmPlan {
  const capital = capitalTier(p.tvl_usd);
  const { chain, gasUsd } = cheapestChain(p);
  const hold = holdDaysFor(age);
  const weeks = Math.ceil(hold / 7);
  const txCount = 2 + weeks + 1;
  const gasTotal = txCount * gasUsd;
  const timeHours = 0.25 + 0.167 + weeks * 0.167 + 0.167 + 0.083;
  const timeCost = timeHours * 10;
  const tbillCost = capital * 0.04 * (hold / 365);
  const totalCost = gasTotal + timeCost + tbillCost;
  const farmerShare = Math.min((25 * capital) / p.tvl_usd, 0.05);
  const gross = expectedUsd * 0.1 * farmerShare;
  const net = gross - totalCost;
  const netPerHour = net / timeHours;
  const breakEven = totalCost / Math.max(1, expectedUsd);
  const gasShare = gasTotal / capital;
  const minCapital = Math.ceil(2 * gasTotal);
  const verdict = verdictFor(gasTotal, capital, p10ExpectedUsd, net);

  const mech = mechanismFor(p.category);
  const step = (text: string, cost: string, time: string): string => {
    let s = `${text} Cost: ${cost}. Time: ${time}.`;
    if (s.length > 600) s = `${s.slice(0, 596)}...`;
    if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
    return s;
  };
  const steps = [
    step(
      'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline',
      `${money(gasUsd)} of gas for the first transaction on ${chain}`,
      '5 minutes',
    ),
    step(
      `${mech.main(p.name, capital, chain)}.`,
      `${money(capital)} of capital and ${money(gasUsd)} of gas`,
      '15 minutes to set up',
    ),
    step(
      `${mech.second(p.name, capital, chain)}.`,
      `${money(gasUsd)} of gas`,
      '10 minutes',
    ),
    step(
      `${mech.weekly(p.name, chain)} — once a week for ${weeks} weeks, so the activity spans the whole hold`,
      `${money(gasUsd)} of gas a week, ${money(weeks * gasUsd)} in all`,
      '10 minutes a week',
    ),
    step(
      `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot`,
      `the ${money(capital)} stays deployed; the 4% T-bill alternative would pay ${money(tbillCost)} over the hold`,
      `${hold} days`,
    ),
    step(
      `Before you withdraw, open ${p.name}'s own points or rewards page and claim only from the link it publishes; never pay to claim`,
      `${money(gasUsd)} of gas to exit`,
      '10 minutes',
    ),
    step(
      `Write the wallet, the dates and every transaction in a farm log. Whole plan: ${txCount} transactions, ${money(gasTotal)} gas, ${timeHours.toFixed(1)} hours and ${money(totalCost)} all-in; expected net ${money(net)} (${money(netPerHour)} an hour); break-even ${breakEven >= 0.01 ? `${(breakEven * 100).toFixed(1)}%` : `${(breakEven * 100).toFixed(2)}%`} of launch value; verdict ${verdict}`,
      'nothing but the log',
      '5 minutes',
    ),
  ];
  return {
    capital,
    chain,
    gas_per_tx: gasUsd,
    tx_count: txCount,
    weeks,
    hold_days: hold,
    gas_total: gasTotal,
    time_hours: timeHours,
    time_cost: timeCost,
    tbill_cost: tbillCost,
    total_cost: totalCost,
    gas_share: gasShare,
    min_capital: minCapital,
    farmer_share: farmerShare,
    gross,
    net,
    net_per_hour: netPerHour,
    break_even_share: breakEven,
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
export function sensitivityNet(
  plan: FarmPlan,
  expectedUsd: number,
  tvlUsd: number,
  capital: number,
  poolShare: number,
): number {
  const share = Math.min((25 * capital) / tvlUsd, 0.05);
  const gross = expectedUsd * poolShare * share;
  const tbill = capital * 0.04 * (plan.hold_days / 365);
  return gross - plan.gas_total - plan.time_cost - tbill;
}

/** The verdict of farming at a different capital and pool share (same P10 rule, live net). */
export function whatIfVerdict(
  plan: FarmPlan,
  expectedUsd: number,
  p10ExpectedUsd: number,
  tvlUsd: number,
  capital: number,
  poolShare: number,
): FarmVerdict {
  const net = sensitivityNet(plan, expectedUsd, tvlUsd, capital, poolShare);
  return verdictFor(plan.gas_total, capital, p10ExpectedUsd, net);
}
