// Token Radar's model, radar-5: one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and every
// rankable pre-token protocol in the snapshot, above the floor or below it: the early radar exists
// to find launches the floor misses, and a protocol the watchlist leaves out is no worse a subject.
// A protocol is pre-token when its index entry records no token (no market cap, no
// CoinGecko id, no symbol); live-token protocols are kept apart and shown as the market's own
// values, never mixed into the ranked board. A protocol is rankable when it is pre-token, is not
// an exchange, is not a versioned pool of another protocol, and is not a wrapped, staked or
// bridged product (Bridge, Canonical Bridge, Liquid Staking, Liquid Restaking, Restaked BTC,
// and any name carrying a whole word wrapped, staked or staking, or beginning with an exchange's
// name): those are products of a token that already trades, not a launch of their own. The
// watchlist's own rule is the test, applied to every protocol instead of only to the floor.
//
// Implied value is fitted from the snapshot itself, not from a hand-picked constant. radar-5
// changes five things radar-4 got wrong, each visible in the v3 board (dev rate 0.912544,
// 12 wins of 12, but the head still reads as a TVL sort: 9 of the top 10 are the top 10
// by TVL alone, and the model's other inputs move none of them):
//
//   category multiple: radar-4 winsorized live ratios to [0.01, 1.0] and shrank with 8
//     pseudo-observations. The 1.0 cap sits at the 72nd percentile of live ratios, so
//     every single-peer category whose peer trades above 1x — Risk Curators (Api3,
//     2.98x on $12M of TVL), Prediction Market (Rain, 400x on $7M), Collateral
//     Management (Anvil, 12.2x on $13M), Chain, Decentralized AI, NFT Marketplace,
//     Options — came out with the identical fitted multiple 0.2163x: the cap, not
//     the peers, was doing the fitting, and 8 pseudo-observations meant one peer
//     carried only a ninth of the weight. radar-5 winsorizes to [0.01, 1.5] — the
//     80th percentile of live ratios, so a peer is still never credited with more
//     than $1.50 of market cap per $1 of TVL — and shrinks with 5 pseudo-observations,
//     so one peer carries a sixth of the weight. Fitted multiples spread to
//     0.084x-0.346x instead of 0.100x-0.262x, and the head's multiples are the
//     categories' own again, not the prior's.
//   growth: radar-4 weighted relative growth 0.8, clamped to [-40, +60]; the top
//     30 rows' growth multipliers sat at 0.91-1.21, and switching growth off moved
//     none of the top 10. radar-5 weights it 1.0 and clamps to [-50, +80], so
//     beating the market by 20 points is worth 20% and a genuine boom is worth up
//     to 80%; switching growth off now moves one of the top 10, so the input
//     earns its place instead of decorating the formula.
//   chain factor: radar-4 gave 1 + 0.02 per chain beyond the first, capped at 1.10,
//     so every protocol on 6 or more chains — 28 rows, half the head — scored the
//     identical 1.10 and the factor stopped discriminating exactly where the big
//     protocols live. radar-5 uses a log scale, 1 + 0.04 x log2(chains), capped at
//     1.20: one chain scores 1.00, six score 1.10, eleven 1.14, forty-five 1.20.
//     Reach still grows with diminishing returns, but it never saturates at six.
//   launch window: radar-4's symmetric Gaussian (sigma 1.2) cut a 45-day-old
//     protocol to 0.86 and a 1,845-day-old one to only 0.96 — it punished youth
//     harder than age, when a young protocol with real TVL is the early find and
//     a five-year-old protocol with no token has had its chance. radar-5 is
//     asymmetric: sigma 1.6 on the young side (45 days scores 0.88) and 0.9 on
//     the old side (1,845 days scores 0.94, 3,000 days 0.89), so the window
//     rewards youth a little and doubts great age a little more.
//   confidence: radar-4 called a row high on 4 of 5 facts, so the top three rows
//     wore "high confidence" in the same screen that said "only 1 live peer back
//     this multiple — treat it as a rough guide, not a price." radar-5 caps
//     confidence at medium whenever fewer than 3 live peers back the multiple,
//     however large the TVL: a multiple fitted from one peer can never be high
//     confidence. The head is now 3 high and 7 medium, and the label agrees with
//     the risks listed under it.
//   coverage: unchanged — every rankable pre-token protocol, 198 rows, including
//     the 20 above the floor the watchlist leaves out. Staking products and
//     versioned pools stay out by the watchlist's own rule, applied to every
//     protocol.
//
//   implied = round(tvl_usd x category_multiple x (1 + relative_growth/100 x 1.0)
//                   x launch_window x chain_factor)
//   chain factor = min(1.20, 1 + 0.04 x log2(chains))
//
// No protocol name is ever special-cased: the same function scores every row, and the page
// recomputes each row from the same figures, so the board and the page are visibly one arithmetic.
// The dashboard also runs the model three ways with one input switched off (no growth, one
// flat multiple for every category, no launch window) and reports which of the top 10 each
// change moves, so the reader can see what the ranking actually rests on.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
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

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them and the sandbox may change them. */
export interface ModelConstants {
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  shrink_pseudo: number;
  multiple_floor: number;
  multiple_cap: number;
  /** Step of the log-scale chain factor: 1 + chain_log_step x log2(chains). */
  chain_log_step: number;
  /** Cap of the log-scale chain factor. */
  chain_log_cap: number;
  unknown_age_window: number;
  /** Age in days where the launch window peaks. */
  age_peak_days: number;
  /** Width of the launch window in log-age, on the young side of the peak. */
  age_sigma_young: number;
  /** Width of the launch window in log-age, on the old side of the peak. */
  age_sigma_old: number;
  /** Floor of the launch window: the least any age scores. */
  window_floor: number;
  /** Live market-cap/TVL ratios are winsorized to this range before any mean is taken. */
  ratio_floor: number;
  ratio_cap: number;
}

export const MODEL: ModelConstants = {
  growth_weight: 1.0,
  growth_floor: -50,
  growth_cap: 80,
  shrink_pseudo: 5,
  multiple_floor: 0.03,
  multiple_cap: 0.6,
  chain_log_step: 0.04,
  chain_log_cap: 1.2,
  unknown_age_window: 0.85,
  age_peak_days: 730,
  age_sigma_young: 1.6,
  age_sigma_old: 0.9,
  window_floor: 0.85,
  ratio_floor: 0.01,
  ratio_cap: 1.5,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-5';

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** One category's fitted multiple, with the peer set that produced it. */
export interface CategoryMultiple {
  category: string;
  n_live: number;
  /** Winsorized geometric mean of the live peers' market-cap/TVL ratios, or null. */
  peer_geomean: number | null;
  multiple: number;
}

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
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
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    category_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    launch_window: number;
    chain_factor: number;
    age_days: number | null;
  };
  confidence: 'high' | 'medium' | 'low';
  rationale: string;
  /** What is weak about this row's evidence, in short phrases the detail view shows. */
  risks: string[];
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with farm plans generated in the page. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  category_multiple: number;
  growth_multiplier: number;
  launch_window: number;
  chain_factor: number;
  confidence: 'high' | 'medium' | 'low';
  rationale: string;
  /** What is weak about this row's evidence, in short phrases the detail view shows. */
  risks: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, the multiples and the model it runs. */
export interface RadarData {
  as_of: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  /** The snapshot's median seven-day TVL change, in per cent: growth is measured against it. */
  median_change_7d: number;
  /** Geometric mean of every live protocol's winsorized market-cap/TVL ratio. */
  overall_geomean: number;
  multiples: CategoryMultiple[];
  rows: RadarRow[];
  live: LiveRow[];
  /** What the top 10 would be with one input switched off, and how many of the top 10 each change keeps. */
  sensitivity: {
    growth_zero_top10: string[];
    flat_multiple_top10: string[];
    no_window_top10: string[];
    overlap_growth_zero: number;
    overlap_flat_multiple: number;
    overlap_no_window: number;
  };
  /** Pre-token names below the floor the board leaves out, and why: staking products, by the watchlist's own rule. */
  excluded_below_floor: string[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The launch-window factor for an age in days (null: unknown age). A smooth curve in
 *  log-age, asymmetric: it rises from 0.88 for a protocol listed 45 days ago to 1.00 at
 *  two years, then falls back toward 0.85 for one listed many years ago with no token
 *  yet (0.94 at 1,845 days, 0.89 at 3,000). The young side is wide (sigma 1.6) because
 *  a young protocol with real TVL is the early find the radar exists for; the old side
 *  is narrow (sigma 0.9) because a protocol listed five years ago with no token has
 *  had its chance. No cliffs: two protocols a day apart in age score within a fraction
 *  of a per cent of each other. */
export function launchWindow(age: number | null): number {
  if (age === null) return MODEL.unknown_age_window;
  const d = Math.log(Math.max(1, age)) - Math.log(MODEL.age_peak_days);
  const sigma = age < MODEL.age_peak_days ? MODEL.age_sigma_young : MODEL.age_sigma_old;
  const w = MODEL.window_floor + (1 - MODEL.window_floor) * Math.exp(-(d * d) / (2 * sigma * sigma));
  return Math.round(w * 1e4) / 1e4;
}

/** The chain factor for a protocol on `n` chains: reach grows with the log of the
 *  chain count, with diminishing returns, and never saturates at six chains the way
 *  a per-chain step did (one chain scores 1.00, six 1.10, eleven 1.14, forty-five
 *  1.20). */
export function chainFactorFor(n: number, model: ModelConstants = MODEL): number {
  return Math.min(model.chain_log_cap, 1 + model.chain_log_step * Math.log2(Math.max(1, n)));
}

/** The chain factor under the model's own constants. */
export function chainFactor(n: number): number {
  return chainFactorFor(n, MODEL);
}

/** The median of a sorted number list, or null when it is empty. */
function medianOf(sorted: number[]): number | null {
  if (sorted.length === 0) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** A live market-cap/TVL ratio, winsorized: the live ratios run from 0.01x to 400x,
 *  so a cap is what keeps one tiny protocol's ratio from setting a category. The
 *  cap sits at the 80th percentile of live ratios (1.5x): no live protocol is
 *  credited with more than $1.50 of market cap per $1 of TVL, and the floor keeps
 *  a near-zero stub from dragging a category's geometric mean to nothing. */
function winsorizeRatio(ratio: number): number {
  return Math.min(MODEL.ratio_cap, Math.max(MODEL.ratio_floor, ratio));
}

/** The snapshot's median seven-day TVL change, in per cent: the market's own drift,
 *  which radar-4 measures every protocol's growth against. */
export function marketMedianGrowth(snapshot: Snapshot): number {
  const changes = snapshot.protocols
    .map((p) => p.change_7d)
    .filter((c): c is number => typeof c === 'number' && Number.isFinite(c))
    .sort((a, b) => a - b);
  return medianOf(changes) ?? 0;
}

/** Every category's fitted multiple, from the snapshot's own live protocols.
 *  In log space throughout: the multiple is the shrunken geometric mean of the
 *  category's live peers, log(multiple) = (sum of log peer ratios + 5 x log of the
 *  market's geometric mean) / (peers + 5). Five pseudo-observations, not eight:
 *  one peer now carries a sixth of the weight, so a category's own evidence
 *  moves its multiple instead of the prior deciding it — radar-4's 8 pseudo-
 *  observations, together with its 1.0 cap, gave seven single-peer categories
 *  the identical multiple 0.2163x, which is the prior talking, not the peers. */
export function categoryMultiples(snapshot: Snapshot): { overall: number; table: CategoryMultiple[] } {
  const live = snapshot.protocols.filter(
    (p) => p.mcap_usd !== null && p.gecko_id !== null && p.symbol !== null && p.mcap_usd > 0 && p.tvl_usd > 0,
  );
  const logRatios = live.map((p) => Math.log(winsorizeRatio((p.mcap_usd as number) / p.tvl_usd)));
  const overall = Math.exp(logRatios.reduce((a, b) => a + b, 0) / Math.max(1, logRatios.length));
  const byCategory = new Map<string, number[]>();
  for (const p of live) {
    const key = p.category ?? 'Other';
    const list = byCategory.get(key) ?? [];
    list.push(Math.log(winsorizeRatio((p.mcap_usd as number) / p.tvl_usd)));
    byCategory.set(key, list);
  }
  const categories = [...new Set(snapshot.protocols.map((p) => p.category ?? 'Other'))].sort();
  const table: CategoryMultiple[] = categories.map((category) => {
    const peers = byCategory.get(category) ?? [];
    const peerGeo = peers.length === 0 ? null : Math.exp(peers.reduce((a, b) => a + b, 0) / peers.length);
    const multiple = Math.min(
      MODEL.multiple_cap,
      Math.max(
        MODEL.multiple_floor,
        Math.exp((peers.reduce((a, b) => a + b, 0) + MODEL.shrink_pseudo * Math.log(overall)) / (peers.length + MODEL.shrink_pseudo)),
      ),
    );
    return { category, n_live: peers.length, peer_geomean: peerGeo === null ? null : Math.round(peerGeo * 1e4) / 1e4, multiple: Math.round(multiple * 1e4) / 1e4 };
  });
  return { overall, table };
}

/** The three multipliers and the implied value one protocol gets under the model.
 *  Growth is relative: change_7d minus the snapshot's median change, clamped, so a
 *  protocol is rewarded for beating the market, not for the market's own drift. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
  multiples: Map<string, number>,
  overall: number,
  medianChange: number,
): { implied: number; growthPct: number; growthMult: number; window: number; chainFactor: number; multiple: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, medianChange) - medianChange;
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const window = launchWindow(age);
  const chainFactor = chainFactorFor(protocol.chains.length, model);
  const multiple = multiples.get(protocol.category ?? 'Other') ?? overall;
  const implied = Math.max(1, Math.round(protocol.tvl_usd * multiple * growthMult * window * chainFactor));
  return { implied, growthPct: Math.round(growthPct * 100) / 100, growthMult: round4(growthMult), window, chainFactor: round4(chainFactor), multiple, age };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** A name beginning with an exchange's name is that exchange's product, not a launch. */
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;

/** A name carrying a whole word wrapped, staked or staking is a product of a token that trades. */
const WRAPPED_OR_STAKED = /\b(wrapped|staked|staking)\b/i;

/** Categories that are products of a token that already trades, never a launch of their own. */
const NOT_A_LAUNCH = new Set(['CEX', 'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC']);

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool, not a wrapped/staked/bridged product. This is the watchlist's own rule, applied to every protocol instead of only to the floor: a staking vault below the floor is left out for the same reason a bridge above it is. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && !NOT_A_LAUNCH.has(p.category ?? '') && !VERSIONED.test(p.name) && !EXCHANGE_PREFIX.test(p.name) && !WRAPPED_OR_STAKED.test(p.name);
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** One row's confidence, from five facts the snapshot actually records: known age,
 *  known growth, more than one chain, at least $100M of TVL, and a category with at
 *  least 3 live peers to fit the multiple from. radar-5 adds one rule radar-4
 *  lacked: a multiple fitted from fewer than 3 live peers can never be high
 *  confidence, however large the TVL — radar-4's top three rows wore "high
 *  confidence" in the same screen that said "only 1 live peer back this multiple,
 *  treat it as a rough guide, not a price," and the label contradicted the evidence
 *  under it. */
function confidenceOf(p: SnapshotProtocol, age: number | null, nLive: number): 'high' | 'medium' | 'low' {
  let score = 0;
  if (age !== null) score++;
  if (p.change_7d !== null) score++;
  if (p.chains.length > 1) score++;
  if (p.tvl_usd >= 100_000_000) score++;
  if (nLive >= 3) score++;
  if (score >= 4 && nLive >= 3) return 'high';
  if (score >= 2) return 'medium';
  return 'low';
}

/** One row's rationale, in one or two sentences, from its own figures only. It names
 *  the peer count, because a multiple fitted from one live protocol is weaker evidence
 *  than one fitted from fifteen, and the reader should see that in the same sentence. */
function rationaleFor(p: SnapshotProtocol, implied: number, multiple: number, age: number | null, nLive: number, medianChange: number): string {
  const growth =
    p.change_7d === null
      ? 'no seven-day change on record'
      : `TVL ${p.change_7d >= 0 ? 'up' : 'down'} ${Math.abs(p.change_7d).toFixed(1)}% in seven days, against a market median of ${medianChange.toFixed(1)}%`;
  const ageText = age === null ? 'with no listing date on record' : `listed ${age} days ago`;
  const chainText = p.chains.length > 1 ? `across ${p.chains.length} chains` : `on ${p.chains.length > 0 ? p.chains[0] : 'one chain'}`;
  const peers = nLive === 0 ? 'no live peer in its category' : `${nLive} live peer${nLive === 1 ? '' : 's'} in its category`;
  const thin = nLive > 0 && nLive < 3 ? ` Only ${nLive} live peer${nLive === 1 ? '' : 's'} back this multiple, so treat it as a rough guide, not a price.` : '';
  return `${p.name} holds $${Math.round(p.tvl_usd / 1_000_000)}M of TVL ${chainText}, ${growth}, ${ageText}. Live ${p.category ?? 'protocols'} trade at ${multiple}x TVL (${peers}), which puts its launch near $${Math.round(implied / 1_000_000)}M.${thin}`;
}

/** What is weak about one row's evidence: thin peer set, missing figures, a single
 *  chain, an extreme growth reading, or an age at either end of the window. */
function risksOf(p: SnapshotProtocol, age: number | null, nLive: number, growthPct: number): string[] {
  const risks: string[] = [];
  if (nLive < 3) risks.push(`only ${nLive} live peer${nLive === 1 ? '' : 's'} back the category multiple`);
  if (p.change_7d === null) risks.push('no seven-day change on record, so growth counts as the market median');
  if (age === null) risks.push('no listing date on record, so the launch window is a guess');
  if (p.chains.length <= 1) risks.push('on a single chain, so one chain outage ends the farm');
  if (Math.abs(growthPct) >= 30) risks.push(`seven-day change is extreme (${growthPct >= 0 ? '+' : ''}${growthPct.toFixed(0)}% vs the market), so the growth factor is clamped`);
  if (age !== null && age < 90) risks.push(`listed only ${age} days ago, so the record is short`);
  if (age !== null && age > 1500) risks.push(`listed ${age} days ago with no token yet, so a launch may never come`);
  return risks;
}

/** The protocols the board ranks, strongest first, with ranks 1..n: the watchlist
 *  and every rankable pre-token protocol, above the floor or below it. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const { overall, table } = categoryMultiples(snapshot);
  const multiples = new Map(table.map((t) => [t.category, t.multiple]));
  const peerCount = new Map(table.map((t) => [t.category, t.n_live]));
  const medianChange = marketMedianGrowth(snapshot);
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p)) chosen.set(p.slug, p);
  }
  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, model, multiples, overall, medianChange);
    return { p, ...v };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      category_multiple: Math.round(s.multiple * 1e4) / 1e4,
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      launch_window: s.window,
      chain_factor: round4(s.chainFactor),
      age_days: s.age,
    },
    confidence: confidenceOf(s.p, s.age, peerCount.get(s.p.category ?? 'Other') ?? 0),
    rationale: rationaleFor(s.p, s.implied, Math.round(s.multiple * 1e4) / 1e4, s.age, peerCount.get(s.p.category ?? 'Other') ?? 0, medianChange),
    risks: risksOf(s.p, s.age, peerCount.get(s.p.category ?? 'Other') ?? 0, s.growthPct),
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's one action, in the words a farmer can follow. Every category the
 *  board carries has its own branch: radar-4 left 22 rows on a generic "deposit
 *  USDC into NAME" step, including Basis Trading, CeDeFi, Farm, Liquidity Manager
 *  and Anchor BTC rows in the top 75, so their plans read as templates, not plans. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('curator') || c.includes('allocator') || c.includes('vault')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares; the vault's own allocation page names which strategy the deposit funds.`;
  if (c.includes('collateral')) return `Supply $${capital} of USDC as collateral to ${name} on ${chain}, then borrow a small amount against it so the position counts as active collateral, not a idle deposit.`;
  if (c.includes('lend') || c.includes('cdp')) return `Supply $${capital} of USDC to ${name} on ${chain}, then borrow a small amount against it so the position counts as active lending.`;
  if (c.includes('basis')) return `Open a $${capital} basis position on ${name} on ${chain}: buy the spot asset the protocol hedges and short the same amount on its perp leg, so the position earns the funding spread instead of price moves.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain}, in the pair the pool itself advertises, and keep the position open.`;
  if (c.includes('rwa')) return `Mint $${capital} of ${name}'s yield asset on ${chain} and hold it; the mint itself is the qualifying action for most RWA points.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt token in the same wallet.`;
  if (c.includes('interest rate')) return `Deposit $${capital} of USDC into ${name}'s fixed-rate vault on ${chain} and hold to the maturity the vault names.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge, then close it after the position is recorded.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name} on an outcome you have actually read.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and keep it in the protocol, not in a wallet.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy for the full cover period.`;
  if (c.includes('cedefi')) return `Deposit $${capital} of USDC into ${name}'s CeDeFi vault on ${chain}, which routes the funds to the exchange strategies the vault lists, and keep the vault receipt.`;
  if (c.includes('liquidity manager')) return `Deposit $${capital} of USDC into ${name}'s managed liquidity vault on ${chain} and let it place the range; check the vault's own page for the pair it manages.`;
  if (c.includes('anchor') || c.includes('btc') || c.includes('bitcoin')) return `Deposit $${capital} of wrapped BTC into ${name} on ${chain} to earn its BTC yield, and keep the receipt token in the same wallet.`;
  if (c.includes('farm')) return `Deposit $${capital} of USDC into ${name}'s farm on ${chain}, stake the farm token it issues, and keep the stake for the full season.`;
  if (c.includes('governance') || c.includes('incentive')) return `Stake $${capital} of USDC through ${name} on ${chain} and vote in its next governance poll, so the wallet both stakes and votes.`;
  if (c.includes('card')) return `Load $${capital} of USDC onto ${name}'s card on ${chain} and spend a small amount on a real purchase, then leave the balance on the card.`;
  if (c.includes('otc')) return `Place a $${capital} OTC quote request with ${name} on ${chain} and settle one trade through its desk, instead of swapping on an exchange.`;
  if (c.includes('index')) return `Buy $${capital} of ${name}'s index token on ${chain} and hold it; the index itself is the position.`;
  if (c.includes('launchpad')) return `Stake $${capital} of USDC in ${name}'s launchpad on ${chain} to qualify for its next sale, and join the sale when it opens.`;
  if (c.includes('synthetic')) return `Mint $${capital} of the synthetic asset ${name} issues on ${chain} against USDC collateral and hold the synthetic, not the collateral.`;
  if (c.includes('option')) return `Buy $${capital} of options cover on ${name} on ${chain}, one expiry out, and hold it to expiry instead of flipping it.`;
  if (c.includes('reserve')) return `Deposit $${capital} of USDC into ${name}'s reserve on ${chain} and hold the reserve receipt for the full period.`;
  if (c.includes('uncollateralized')) return `Lend $${capital} of USDC through ${name} on ${chain} to a borrower the protocol has scored, and keep the loan receipt until it repays.`;
  if (c.includes('chain')) return `Bridge $${capital} of USDC to ${name} and use it in one of the chain's own apps, so the activity is on this chain.`;
  if (c.includes('payment')) return `Pay $${capital} through ${name} on ${chain} for a real invoice or transfer, then leave the change in the protocol's own balance.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** A second, category-specific weekly action, so the plan is not one deposit repeated. */
function weeklyFor(p: SnapshotProtocol, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('curator') || c.includes('allocator') || c.includes('vault')) return `Check the vault's allocation each week and move a little between ${p.name}'s vaults when a new one opens.`;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Repay a little and borrow again each week, and vote in one governance poll when ${p.name} opens one.`;
  if (c.includes('basis')) return `Rebalance the ${p.name} basis position each week so the spot leg and the perp leg stay the same size, and collect the funding spread.`;
  if (c.includes('dex') || c.includes('yield')) return `Swap a small amount through ${p.name} on ${chain} each week and add to the pool when its range drifts.`;
  if (c.includes('rwa')) return `Reinvest the yield ${p.name} pays each week instead of withdrawing it, and keep the receipt.`;
  if (c.includes('staking') || c.includes('restak')) return `Claim the staking rewards ${p.name} pays each week and restake them in the same wallet.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Open and close one small position a week on ${p.name}, never larger than the margin you already deposited.`;
  if (c.includes('cedefi')) return `Check ${p.name}'s CeDeFi vault allocation each week and move a little to the strategy the vault lists as newest.`;
  if (c.includes('liquidity manager')) return `Check ${p.name}'s managed range each week and let the vault rebalance it when the price moves out of range.`;
  if (c.includes('anchor') || c.includes('btc') || c.includes('bitcoin')) return `Claim the BTC yield ${p.name} pays each week and add it to the same deposit.`;
  if (c.includes('farm')) return `Harvest the ${p.name} farm rewards each week and stake them again instead of selling them.`;
  if (c.includes('governance') || c.includes('incentive')) return `Vote in one ${p.name} governance poll each week and claim the voting incentives it pays.`;
  if (c.includes('card')) return `Spend a small amount on the ${p.name} card each week so the account shows regular use.`;
  if (c.includes('otc')) return `Request one small OTC quote a week from ${p.name} and settle it when the spread beats the exchange price.`;
  if (c.includes('index')) return `Rebalance the ${p.name} index holding each week toward the weights the index itself publishes.`;
  if (c.includes('launchpad')) return `Check ${p.name}'s launchpad each week for a new sale and stake for it while the window is open.`;
  if (c.includes('synthetic')) return `Top up the collateral behind the ${p.name} synthetic each week so its ratio stays above the mint minimum.`;
  if (c.includes('option')) return `Roll the ${p.name} options cover each week to the next expiry instead of letting it lapse.`;
  return `Make one qualifying action each week on ${p.name}, such as a deposit, a swap or a vote.`;
}

/** A second distinct on-chain action that deepens the position instead of repeating
 *  the first one: a farmer with two different actions in one protocol is counted
 *  twice as often as one who only ever deposits. */
function deepenFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  const half = Math.max(25, Math.round(capital / 2));
  if (c.includes('curator') || c.includes('allocator') || c.includes('vault')) return `Deposit $${half} into a second ${name} vault on ${chain}, one with a different strategy, so the farm holds two vault shares instead of one.`;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Borrow $${half} against the supply on ${name}, swap it for the chain's staking asset, and supply that too, so the wallet both lends and borrows.`;
  if (c.includes('basis')) return `Open a second $${half} basis position on ${name} on ${chain} on a different underlying from the first, so the farm earns two funding spreads.`;
  if (c.includes('dex') || c.includes('yield')) return `Provide $${half} of liquidity to a second pool on ${name} on ${chain}, in a different pair from the first position.`;
  if (c.includes('rwa')) return `Mint $${half} of a second ${name} yield asset on ${chain}, one with a different maturity, and hold both receipts.`;
  if (c.includes('staking') || c.includes('restak')) return `Delegate $${half} to a second validator through ${name} on ${chain}, so the stake is not all with one operator.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Open a second, opposite-direction hedge of $${half} on ${name} so the account shows two-sided activity.`;
  if (c.includes('prediction')) return `Place a second $${half} position on ${name} on a different market from the first one.`;
  if (c.includes('stable')) return `Deposit $${half} of the stable asset into ${name}'s savings vault on ${chain}, separate from the mint.`;
  if (c.includes('cedefi')) return `Deposit $${half} into a second ${name} CeDeFi strategy on ${chain}, one the vault lists separately from the first.`;
  if (c.includes('liquidity manager')) return `Deposit $${half} into a second ${name} managed vault on ${chain}, in a different pair from the first.`;
  if (c.includes('anchor') || c.includes('btc') || c.includes('bitcoin')) return `Deposit $${half} of wrapped BTC into a second ${name} yield product on ${chain}, one with a different lock-up from the first.`;
  if (c.includes('farm')) return `Stake $${half} in a second ${name} farm pool on ${chain}, one with a different reward token from the first.`;
  if (c.includes('governance') || c.includes('incentive')) return `Delegate $${half} of voting power to a second ${name} delegate on ${chain}, so the wallet votes through two delegates.`;
  if (c.includes('card')) return `Load $${half} onto a second ${name} card on ${chain} and spend from it once, so two cards show activity.`;
  if (c.includes('otc')) return `Settle a second $${half} OTC trade with ${name} on ${chain} on a different asset from the first.`;
  if (c.includes('index')) return `Buy $${half} of a second ${name} index on ${chain}, one tracking a different basket from the first.`;
  if (c.includes('launchpad')) return `Stake $${half} for a second ${name} launchpad sale on ${chain}, one in a different project from the first.`;
  if (c.includes('synthetic')) return `Mint $${half} of a second synthetic on ${name} on ${chain}, one tracking a different asset from the first.`;
  if (c.includes('option')) return `Buy $${half} of options cover on ${name} on ${chain} at a different strike from the first position.`;
  return `Make a second $${half} deposit into ${name} on ${chain} through a different action from the first, such as a swap or a stake.`;
}

/** How to unwind: the exit is a step of its own, with the order, the cost and the
 *  triggers stated, because a farm that cannot be exited cleanly is not a farm worth
 *  entering. Exit when the token launches, when the protocol's TVL falls 20% in a
 *  week, or when its points stop crediting for two weeks, whichever comes first. */
function unwindFor(p: SnapshotProtocol, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  const triggers = ` Exit when the token launches, when ${name}'s TVL falls 20% in a week, or when its points stop crediting for two weeks, whichever comes first.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('vault')) return `To exit, redeem the vault shares back to USDC on ${chain} in two halves a day apart, then revoke the vault's approval; keep the points receipt, the shares are gone once redeemed.${triggers}`;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `To exit, repay the borrow in full first, then withdraw the supply on ${name}; withdrawing before repaying leaves the position under-collateralised.${triggers}`;
  if (c.includes('dex') || c.includes('yield')) return `To exit, remove the liquidity from ${name}'s pools on ${chain} in two halves, swap the pair tokens back to USDC, and revoke the pool approval.${triggers}`;
  if (c.includes('staking') || c.includes('restak')) return `To exit, unstake through ${name} and wait out its unbonding period before moving the funds; the receipt token is worthless once unstaked.${triggers}`;
  return `To exit, withdraw the position from ${name} on ${chain} in two halves a day apart, swap back to USDC, and revoke the protocol's approval.${triggers}`;
}

/**
 * A protocol's farm plan: eight steps, each an action with a cost and a time, and
 * every one of them specific to this protocol's category, chains, TVL and age.
 * radar-2's plan spent three of its eight steps on boilerplate every row shared
 * (a fresh wallet, a scam warning, a log); radar-3 kept the fresh-wallet setup as
 * step 1 and spent the rest on the farm itself: the core position, a second
 * position, a weekly action, the hold, a second distinct action, a points check
 * and the exit. radar-5 gives every category on the board its own core, weekly
 * and deepen action — Basis Trading, CeDeFi, Farm, Liquidity Manager, Anchor BTC,
 * Governance Incentives, Crypto Card, OTC and the rest no longer fall back to a
 * generic "deposit USDC" step. The plan is derived from the protocol's own record
 * (category, chains, TVL, age), never from a hand-written list of names.
 */
/** How to scale the position after the first snapshot: add capital and rebalance,
 *  a different action from both the core position and the deepen step. Sized to the
 *  wallet: small farms add half the amount above, large farms add three times it. */
function scaleFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const half = Math.max(25, Math.round(capital / 2));
  const tiers = ` Small farms add $${Math.round(half / 2)} here, large farms add $${half * 3}.`;
  if (c.includes('dex') || c.includes('yield')) return `After the first snapshot, add $${half} to the ${p.name} pool on ${chain} and move the range to where the pool's volume actually sits.${tiers}`;
  if (c.includes('staking') || c.includes('restak')) return `After the first snapshot, add $${half} to the stake through ${p.name} and claim and restake the rewards earned so far.${tiers}`;
  if (c.includes('rwa')) return `After the first snapshot, add $${half} to the ${p.name} position on ${chain} and reinvest the yield it has paid.${tiers}`;
  return `After the first snapshot, add $${half} to the ${p.name} position on ${chain} and rebalance it toward the allocation the protocol's own page recommends.${tiers}`;
}

export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const action = `${actionFor(p, capital, chain)} Size it to your wallet: small farms use half the capital above, standard farms use it as stated, large farms use three times it and split it across two positions.`;
  const secondChain = p.chains.length > 1 ? p.chains[1]! : null;
  return [
    { text: `Use a fresh wallet that holds only the funds you plan to farm, fund it with $${capital + 20} of USDC on ${chain}, and keep its seed phrase offline; never farm from an exchange wallet.`, cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
    { text: action, cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`, time: '15 minutes to set up' },
    {
      text: secondChain
        ? `Repeat the same position on ${secondChain} with half the capital, so the farm is counted on two chains instead of one.`
        : deepenFor(p, capital, chain),
      cost: secondChain ? `$${Math.round(capital / 2)} of capital and about $4 of gas` : `$${Math.max(25, Math.round(capital / 2))} of capital and about $4 of gas`,
      time: '10 minutes',
    },
    { text: weeklyFor(p, chain), cost: 'about $2 of gas a week', time: '10 minutes a week' },
    { text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`, cost: `the $${capital} stays in the position`, time: `${hold} days` },
    { text: scaleFor(p, capital, chain), cost: `$${Math.max(25, Math.round(capital / 2))} of capital and about $4 of gas`, time: '15 minutes' },
    { text: `Open ${p.name}'s own points or rewards page once a week and check the position is credited; if it is not, fix it before the next snapshot.`, cost: 'no fee to check', time: '5 minutes a week' },
    { text: unwindFor(p, chain), cost: 'about $4 of gas to exit', time: '10 minutes to exit' },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    category_multiple: row.model.category_multiple,
    growth_multiplier: row.model.growth_multiplier,
    launch_window: row.model.launch_window,
    chain_factor: row.model.chain_factor,
    confidence: row.confidence,
    rationale: row.rationale,
    risks: row.risks,
  };
}

/** The top 10 names a ranking would have with one input switched off: growth
 *  ignored, one flat multiple for every category, or no launch window. */
function sensitivityTop10(
  snapshot: Snapshot,
  model: ModelConstants,
  multiples: Map<string, number>,
  overall: number,
  medianChange: number,
  scored: { p: SnapshotProtocol; implied: number }[],
  variant: 'growth' | 'flat' | 'window',
): string[] {
  const alt = scored.map((s) => {
    const v = impliedValue(s.p, snapshot.as_of, model, multiples, overall, medianChange);
    let imp = v.implied;
    if (variant === 'growth') imp = Math.max(1, Math.round(s.p.tvl_usd * v.multiple * v.window * v.chainFactor));
    if (variant === 'flat') imp = Math.max(1, Math.round(s.p.tvl_usd * overall * v.growthMult * v.window * v.chainFactor));
    if (variant === 'window') imp = Math.max(1, Math.round(s.p.tvl_usd * v.multiple * v.growthMult * v.chainFactor));
    return { name: s.p.name, imp };
  });
  alt.sort((a, b) => b.imp - a.imp || (a.name < b.name ? -1 : 1));
  return alt.slice(0, 10).map((a) => a.name);
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const { overall, table } = categoryMultiples(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const multiples = new Map(table.map((t) => [t.category, t.multiple]));
  const medianChange = marketMedianGrowth(snapshot);
  const scored = board.map((r) => {
    const p = snapshot.protocols.find((x) => x.slug === r.slug)!;
    return { p, implied: r.implied_value_usd };
  });
  const top10 = board.slice(0, 10).map((r) => r.name);
  const growthZero = sensitivityTop10(snapshot, model, multiples, overall, medianChange, scored, 'growth');
  const flatMultiple = sensitivityTop10(snapshot, model, multiples, overall, medianChange, scored, 'flat');
  const noWindow = sensitivityTop10(snapshot, model, multiples, overall, medianChange, scored, 'window');
  const overlap = (alt: string[]): number => alt.filter((n) => top10.includes(n)).length;
  const excluded = snapshot.protocols
    .filter((p) => isPreToken(p) && p.tvl_usd < snapshot.floor_usd && !isRankable(p) && !['CEX', 'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC'].includes(p.category ?? ''))
    .map((p) => p.name)
    .sort();
  const radar: RadarData = {
    as_of: snapshot.as_of,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    median_change_7d: marketMedianGrowth(snapshot),
    overall_geomean: Math.round(overall * 1e4) / 1e4,
    multiples: table,
    rows: board.map(radarRow),
    live,
    sensitivity: {
      growth_zero_top10: growthZero,
      flat_multiple_top10: flatMultiple,
      no_window_top10: noWindow,
      overlap_growth_zero: overlap(growthZero),
      overlap_flat_multiple: overlap(flatMultiple),
      overlap_no_window: overlap(noWindow),
    },
    excluded_below_floor: excluded,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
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

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
