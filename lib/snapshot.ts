// Token radar v3 ("radar-fit-3") — the snapshot and the ranking rule.
//
// The sealed input carries ten fields per protocol. The ranking rule is
// the house watchlist's own: a pre-token protocol is rankable unless it
// is a wrapped, staked or bridged product of a token that already trades
// (category), a versioned pool of another protocol (name), a wrapped or
// staked form by name, or an exchange product. The rule is applied to
// every row, watchlist or not, and every excluded protocol is named in
// the ledger's audit with the rule that excluded it.

import { clamp } from './ols.ts';

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** Whole days from a listing date to the snapshot date; null when unlisted. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Stand-in age when the listing date is unknown. */
export const UNKNOWN_AGE_DAYS = 365;

/** Age in days, with the unknown-age stand-in applied. */
export function ageOrStandin(age: number | null): number {
  return age ?? UNKNOWN_AGE_DAYS;
}

/** True when the protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** A name ending in a release marker is a versioned pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
/** Categories that are a wrapped, staked or bridged product, not a protocol awaiting its own token. */
export const EXCLUDED_CATEGORIES = new Set([
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
  'CEX',
]);
/** A whole word in the name saying the product is wrapped or staked. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
/** An exchange's name at the start of the protocol's name. */
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;

/**
 * Why a pre-token protocol is set aside, or null when the board may rank
 * it. Checks run in a fixed order so each excluded protocol names exactly
 * one rule: category, versioned name, wrapped word, exchange prefix.
 */
export function exclusionReason(p: SnapshotProtocol): string | null {
  if (EXCLUDED_CATEGORIES.has(p.category ?? '')) return `category ${p.category} — a wrapped, staked or bridged product, not a protocol awaiting its own token`;
  if (VERSIONED.test(p.name)) return 'versioned name — a versioned pool of another protocol';
  if (WRAPPED_WORD.test(p.name)) return 'wrapped / staked word in the name — a wrapped or staked form of a token that already trades';
  if (EXCHANGE_PREFIX.test(p.name)) return 'exchange-prefixed name — an exchange product, not an independent protocol';
  return null;
}

/** True when the board may rank the protocol. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && exclusionReason(p) === null;
}

export interface LedgerLane {
  key: string;
  label: string;
  count: number;
  tvl_usd: number;
  slugs: string[];
}

export interface Ledger {
  total: number;
  lanes: LedgerLane[];
  /** Every excluded pre-token protocol with the rule that excluded it. */
  audit: { slug: string; name: string; category: string | null; tvl_usd: number; rule: string }[];
}

function makeLane(key: string, label: string, ps: SnapshotProtocol[]): LedgerLane {
  return {
    key,
    label,
    count: ps.length,
    tvl_usd: ps.reduce((s, p) => s + p.tvl_usd, 0),
    slugs: ps.map((p) => p.slug),
  };
}

/** File all 758 protocols into exactly one named lane each. */
export function buildLedger(snapshot: Snapshot): Ledger {
  const watch = new Set(snapshot.watchlist);
  const ranked: SnapshotProtocol[] = [];
  const excluded: SnapshotProtocol[] = [];
  const liveCapped: SnapshotProtocol[] = [];
  const liveUncapped: SnapshotProtocol[] = [];
  for (const p of snapshot.protocols) {
    if (isPreToken(p)) {
      if (exclusionReason(p) === null) ranked.push(p);
      else excluded.push(p);
    } else if (p.mcap_usd !== null && p.mcap_usd > 0) {
      liveCapped.push(p);
    } else {
      liveUncapped.push(p);
    }
  }
  const rankedWatch = ranked.filter((p) => watch.has(p.slug));
  const rankedAbove = ranked.filter((p) => !watch.has(p.slug) && p.tvl_usd >= snapshot.floor_usd);
  const rankedBelow = ranked.filter((p) => !watch.has(p.slug) && p.tvl_usd < snapshot.floor_usd);
  const audit = excluded
    .slice()
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1))
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      tvl_usd: p.tvl_usd,
      rule: exclusionReason(p) ?? 'excluded',
    }));
  const lanes = [
    makeLane('ranked-watchlist', 'Ranked — on the house watchlist', rankedWatch),
    makeLane('ranked-above-floor', 'Ranked — above the floor, not on the watchlist', rankedAbove),
    makeLane('ranked-below-floor', 'Ranked — below the floor (early finds)', rankedBelow),
    makeLane('live-capped', 'Live token — trades with a market cap', liveCapped),
    makeLane('live-uncapped', 'Live token — token recorded, no market cap', liveUncapped),
    makeLane('excluded', 'Set aside — pre-token but excluded by rule', excluded),
  ];
  return { total: snapshot.protocols.length, lanes, audit };
}

/** The snapshot out of a file's text, refused unless it has the scored shape. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new SnapshotError('snapshot.json is not a JSON object');
  }
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) {
    throw new SnapshotError('snapshot.json has no as_of date');
  }
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) {
    throw new SnapshotError('snapshot.json has no floor_usd');
  }
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) {
    throw new SnapshotError('snapshot.json has no watchlist of slugs');
  }
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    }
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** 7-day growth in per cent, clamped to [-60, +120], as a fraction. */
export function growthFraction(change7d: number | null): number {
  return clamp(change7d ?? 0, -60, 120) / 100;
}
