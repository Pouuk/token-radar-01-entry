// Radar v6 — the snapshot and the ranking rule.
//
// The sealed input carries ten fields per protocol. The ranking rule is
// the house watchlist's own, written here as a list of named rules so
// the ledger's audit can name the exact rule that set each protocol
// aside: a pre-token protocol is rankable unless it is a wrapped,
// staked or bridged product of a token that already trades (category),
// a versioned pool of another protocol (name), a wrapped or staked form
// by name, or an exchange product. The rules run in a fixed order, so
// each excluded protocol names exactly one rule. Rewritten for v6;
// the rules, the order and the lane filing are v4's.

import { clamp } from './num.ts';

export interface Proto {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl: number;
  chg7d: number | null;
  mcap: number | null;
  listedAt: string | null;
  gecko: string | null;
  symbol: string | null;
}

export interface Snap {
  asOf: string;
  source: string;
  floor: number;
  protos: Proto[];
  watchlist: string[];
}

export class SnapError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapError';
  }
}

const DAY = 86_400_000;

/** Whole days from a listing date to the snapshot date; null when unlisted. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY));
}

/** Stand-in age when the listing date is unknown. */
export const AGE_UNKNOWN = 365;

/** Age in days, with the unknown-age stand-in applied. */
export function ageOr(age: number | null): number {
  return age ?? AGE_UNKNOWN;
}

/** True when the protocol records no token at all. */
export function isPreToken(p: Proto): boolean {
  return p.mcap === null && p.gecko === null && p.symbol === null;
}

/** 7-day growth in per cent, clamped to [-60, +120], as a fraction. */
export function growth(chg7d: number | null): number {
  return clamp(chg7d ?? 0, -60, 120) / 100;
}

// ---- the exclusion rules (fixed order; first match names the rule) ----

const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const BAD_CATS = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const WRAPPED = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;

interface Rule {
  key: string;
  why: (p: Proto) => string | null;
}

const RULES: Rule[] = [
  {
    key: 'category',
    why: (p) =>
      BAD_CATS.has(p.category ?? '')
        ? `category ${p.category} — a wrapped, staked or bridged product, not a protocol awaiting its own token`
        : null,
  },
  {
    key: 'versioned',
    why: (p) => (VERSIONED.test(p.name) ? 'versioned name — a versioned pool of another protocol' : null),
  },
  {
    key: 'wrapped-word',
    why: (p) =>
      WRAPPED.test(p.name)
        ? 'wrapped / staked word in the name — a wrapped or staked form of a token that already trades'
        : null,
  },
  {
    key: 'exchange',
    why: (p) => (EXCHANGE.test(p.name) ? 'exchange-prefixed name — an exchange product, not an independent protocol' : null),
  },
];

/** Why a pre-token protocol is set aside, or null when the board may rank it. */
export function excludeReason(p: Proto): string | null {
  for (const r of RULES) {
    const why = r.why(p);
    if (why !== null) return why;
  }
  return null;
}

/** True when the board may rank the protocol. */
export function isRankable(p: Proto): boolean {
  return isPreToken(p) && excludeReason(p) === null;
}

// ---- the ledger: every protocol in exactly one lane ----

export interface Lane {
  key: string;
  label: string;
  count: number;
  tvl: number;
  slugs: string[];
}

export interface Ledger {
  total: number;
  lanes: Lane[];
  /** Every excluded pre-token protocol with the rule that excluded it. */
  audit: { slug: string; name: string; category: string | null; tvl: number; rule: string }[];
}

function lane(key: string, label: string, ps: Proto[]): Lane {
  return { key, label, count: ps.length, tvl: ps.reduce((s, p) => s + p.tvl, 0), slugs: ps.map((p) => p.slug) };
}

/** File all 758 protocols into exactly one named lane each. */
export function ledgerOf(snap: Snap): Ledger {
  const watch = new Set(snap.watchlist);
  const ranked: Proto[] = [];
  const aside: Proto[] = [];
  const liveCapped: Proto[] = [];
  const liveBare: Proto[] = [];
  for (const p of snap.protos) {
    if (isPreToken(p)) {
      if (excludeReason(p) === null) ranked.push(p);
      else aside.push(p);
    } else if (p.mcap !== null && p.mcap > 0) {
      liveCapped.push(p);
    } else {
      liveBare.push(p);
    }
  }
  const audit = aside
    .slice()
    .sort((a, b) => b.tvl - a.tvl || (a.slug < b.slug ? -1 : 1))
    .map((p) => ({ slug: p.slug, name: p.name, category: p.category, tvl: p.tvl, rule: excludeReason(p) ?? 'excluded' }));
  return {
    total: snap.protos.length,
    lanes: [
      lane('ranked-watchlist', 'Ranked — on the house watchlist', ranked.filter((p) => watch.has(p.slug))),
      lane('ranked-above-floor', 'Ranked — above the floor, not on the watchlist', ranked.filter((p) => !watch.has(p.slug) && p.tvl >= snap.floor)),
      lane('ranked-below-floor', 'Ranked — below the floor (early finds)', ranked.filter((p) => !watch.has(p.slug) && p.tvl < snap.floor)),
      lane('live-capped', 'Live token — trades with a market cap', liveCapped),
      lane('live-uncapped', 'Live token — token recorded, no market cap', liveBare),
      lane('excluded', 'Set aside — pre-token but excluded by rule', aside),
    ],
    audit,
  };
}

// ---- parsing ----

/** The snapshot out of a file's text, refused unless it has the scored shape. */
export function parseSnap(text: string): Snap {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) {
    throw new SnapError('snapshot.json has no floor_usd');
  }
  if (!Array.isArray(o.protocols)) throw new SnapError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) {
    throw new SnapError('snapshot.json has no watchlist of slugs');
  }
  const protos = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl: p.tvl_usd,
      chg7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listedAt: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return { asOf: o.as_of, source: o.source, floor: o.floor_usd, protos, watchlist: o.watchlist as string[] };
}
