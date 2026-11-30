// Token Radar's model, radar-3: one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and every
// rankable pre-token protocol below the floor: the early radar exists to find launches the floor
// misses. A protocol is pre-token when its index entry records no token (no market cap, no
// CoinGecko id, no symbol); live-token protocols are kept apart and shown as the market's own
// values, never mixed into the ranked board. A protocol is rankable when it is pre-token, is not
// an exchange, is not a versioned pool of another protocol, and is not a wrapped, staked or
// bridged product (Bridge, Canonical Bridge, Liquid Staking, Liquid Restaking, Restaked BTC):
// those are products of a token that already trades, not a launch of their own.
//
// Implied value is fitted from the snapshot itself, not from a hand-picked constant. radar-3
// changes three things radar-2 got wrong, each visible in the v1 board:
//
//   category multiple: radar-2 took a plain median of live market-cap/TVL ratios and shrank
//     it linearly toward the market median with 8 pseudo-observations. One live peer with an
//     extreme ratio (a single Risk Curator at 2.97x, a Prediction Market at 400x) then set a
//     whole category's multiple, and a category whose live peers trade near zero (Onchain
//     Capital Allocator at 0.006x) was lifted 29x toward the market. radar-3 winsorizes every
//     live ratio to [0.001, 3.0] first, then shrinks in log space: log(multiple) is the
//     peer-count-weighted mean of log(category median) and log(market median) with 4
//     pseudo-observations. An extreme peer can no longer dominate, and a thin peer set
//     (fewer than 3 live protocols) is pulled most of the way to the market median, which
//     the multiples table shows by printing the peer count beside every multiple.
//     Clamped to [0.03, 1.0].
//   growth: radar-2 clamped the raw seven-day change to [-50, +100] at weight 0.6, so a
//     +4448% spike on one small protocol (Shift DeFi) scored like a +100% boom, and the
//     market's own drift (median change -8.2% this snapshot) counted as a penalty for
//     every protocol. radar-3 measures growth relative to the snapshot's median
//     seven-day change, clamps the relative change to [-30, +50] at weight 0.5, and treats
//     a missing change as the market median (relative 0), not as zero growth.
//   launch window: radar-2 used a step function (0.80/0.92/1.00) with hard cliffs at
//     90/365/1095/1825 days, so two protocols a day apart in age could differ by 12%.
//     radar-3 uses a smooth curve in log-age, a Gaussian peaking at 730 days (two
//     years, the age a launch most often lands in) with sigma 0.9 in log space, floored
//     at 0.80 and peaking at 1.00; unknown age stays 0.85.
//
//   implied = round(tvl_usd x category_multiple x (1 + relative_growth/100 x 0.5)
//                   x launch_window x chain_factor)
//   chain factor = 1 + 0.02 per chain beyond the first, capped at 1.10 (reach, not size)
//
// No protocol name is ever special-cased: the same function scores every row, and the page
// recomputes each row from the same figures, so the board and the page are visibly one arithmetic.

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
  chain_step: number;
  chain_cap: number;
  unknown_age_window: number;
  /** Age in days where the launch window peaks. */
  age_peak_days: number;
  /** Width of the launch window in log-age. */
  age_sigma_log: number;
  /** Live market-cap/TVL ratios are winsorized to this range before any median is taken. */
  ratio_floor: number;
  ratio_cap: number;
}

export const MODEL: ModelConstants = {
  growth_weight: 0.5,
  growth_floor: -30,
  growth_cap: 50,
  shrink_pseudo: 4,
  multiple_floor: 0.03,
  multiple_cap: 1.0,
  chain_step: 0.02,
  chain_cap: 1.1,
  unknown_age_window: 0.85,
  age_peak_days: 730,
  age_sigma_log: 0.9,
  ratio_floor: 0.001,
  ratio_cap: 3.0,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-3';

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** One category's fitted multiple, with the peer set that produced it. */
export interface CategoryMultiple {
  category: string;
  n_live: number;
  median_live: number | null;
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
  multiples: CategoryMultiple[];
  rows: RadarRow[];
  live: LiveRow[];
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
 *  log-age: it rises from 0.80 for a protocol listed days ago to 1.00 at two years, then
 *  falls back toward 0.80 for one listed many years ago with no token yet. No cliffs:
 *  two protocols a day apart in age score within a fraction of a per cent of each other. */
export function launchWindow(age: number | null): number {
  if (age === null) return MODEL.unknown_age_window;
  const d = Math.log(Math.max(1, age)) - Math.log(MODEL.age_peak_days);
  const w = 0.8 + 0.2 * Math.exp(-(d * d) / (2 * MODEL.age_sigma_log * MODEL.age_sigma_log));
  return Math.round(w * 1e4) / 1e4;
}

/** The median of a sorted number list, or null when it is empty. */
function medianOf(sorted: number[]): number | null {
  if (sorted.length === 0) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** A live market-cap/TVL ratio, winsorized: a 400x outlier and a 0.000x stub are both
 *  pulled to the edge of the range instead of being allowed to set a category's median. */
function winsorizeRatio(ratio: number): number {
  return Math.min(MODEL.ratio_cap, Math.max(MODEL.ratio_floor, ratio));
}

/** The snapshot's median seven-day TVL change, in per cent: the market's own drift,
 *  which radar-3 measures every protocol's growth against. */
export function marketMedianGrowth(snapshot: Snapshot): number {
  const changes = snapshot.protocols
    .map((p) => p.change_7d)
    .filter((c): c is number => typeof c === 'number' && Number.isFinite(c))
    .sort((a, b) => a - b);
  return medianOf(changes) ?? 0;
}

/** Every category's fitted multiple, from the snapshot's own live protocols.
 *  In log space: log(multiple) is the peer-count-weighted mean of log(category median)
 *  and log(market median), so one extreme peer cannot dominate a category and a thin
 *  peer set is pulled most of the way to the market. */
export function categoryMultiples(snapshot: Snapshot): { overall: number; table: CategoryMultiple[] } {
  const live = snapshot.protocols.filter(
    (p) => p.mcap_usd !== null && p.gecko_id !== null && p.symbol !== null && p.mcap_usd > 0 && p.tvl_usd > 0,
  );
  const ratios = live.map((p) => winsorizeRatio((p.mcap_usd as number) / p.tvl_usd)).sort((a, b) => a - b);
  const overall = medianOf(ratios) ?? 0.205;
  const byCategory = new Map<string, number[]>();
  for (const p of live) {
    const key = p.category ?? 'Other';
    const list = byCategory.get(key) ?? [];
    list.push(winsorizeRatio((p.mcap_usd as number) / p.tvl_usd));
    byCategory.set(key, list);
  }
  const categories = [...new Set(snapshot.protocols.map((p) => p.category ?? 'Other'))].sort();
  const table: CategoryMultiple[] = categories.map((category) => {
    const peers = (byCategory.get(category) ?? []).sort((a, b) => a - b);
    const med = medianOf(peers);
    const multiple =
      med === null
        ? Math.min(MODEL.multiple_cap, Math.max(MODEL.multiple_floor, overall))
        : Math.min(
            MODEL.multiple_cap,
            Math.max(
              MODEL.multiple_floor,
              Math.exp(
                (peers.length * Math.log(med) + MODEL.shrink_pseudo * Math.log(overall)) / (peers.length + MODEL.shrink_pseudo),
              ),
            ),
          );
    return { category, n_live: peers.length, median_live: med === null ? null : Math.round(med * 1e4) / 1e4, multiple: Math.round(multiple * 1e4) / 1e4 };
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
  const chainFactor = Math.min(model.chain_cap, 1 + model.chain_step * Math.max(0, Math.min(5, protocol.chains.length - 1)));
  const multiple = multiples.get(protocol.category ?? 'Other') ?? overall;
  const implied = Math.max(1, Math.round(protocol.tvl_usd * multiple * growthMult * window * chainFactor));
  return { implied, growthPct: Math.round(growthPct * 100) / 100, growthMult: round4(growthMult), window, chainFactor: round4(chainFactor), multiple, age };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Categories that are products of a token that already trades, never a launch of their own. */
const NOT_A_LAUNCH = new Set(['CEX', 'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC']);

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool, not a wrapped/staked/bridged product. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && !NOT_A_LAUNCH.has(p.category ?? '') && !VERSIONED.test(p.name);
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** One row's confidence, from five facts the snapshot actually records: known age,
 *  known growth, more than one chain, at least $100M of TVL, and a category with at
 *  least 3 live peers to fit the multiple from. radar-2 scored 3 of 4 and called
 *  almost every top row high; radar-3 needs 4 of 5 for high, so the label means
 *  something again. */
function confidenceOf(p: SnapshotProtocol, age: number | null, nLive: number): 'high' | 'medium' | 'low' {
  let score = 0;
  if (age !== null) score++;
  if (p.change_7d !== null) score++;
  if (p.chains.length > 1) score++;
  if (p.tvl_usd >= 100_000_000) score++;
  if (nLive >= 3) score++;
  if (score >= 4) return 'high';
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
  return `${p.name} holds $${Math.round(p.tvl_usd / 1_000_000)}M of TVL ${chainText}, ${growth}, ${ageText}. Live ${p.category ?? 'protocols'} trade at ${multiple}x TVL (${peers}), which puts its launch near $${Math.round(implied / 1_000_000)}M.`;
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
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
    if (!chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd) chosen.set(p.slug, p);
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

/** The category's one action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('curator') || c.includes('allocator') || c.includes('vault')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares; the vault's own allocation page names which strategy the deposit funds.`;
  if (c.includes('collateral')) return `Supply $${capital} of USDC as collateral to ${name} on ${chain}, then borrow a small amount against it so the position counts as active collateral, not a idle deposit.`;
  if (c.includes('lend') || c.includes('cdp')) return `Supply $${capital} of USDC to ${name} on ${chain}, then borrow a small amount against it so the position counts as active lending.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain}, in the pair the pool itself advertises, and keep the position open.`;
  if (c.includes('rwa')) return `Mint $${capital} of ${name}'s yield asset on ${chain} and hold it; the mint itself is the qualifying action for most RWA points.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt token in the same wallet.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge, then close it after the position is recorded.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name} on an outcome you have actually read.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and keep it in the protocol, not in a wallet.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy for the full cover period.`;
  if (c.includes('chain')) return `Bridge $${capital} of USDC to ${name} and use it in one of the chain's own apps, so the activity is on this chain.`;
  if (c.includes('payment')) return `Pay $${capital} through ${name} on ${chain} for a real invoice or transfer, then leave the change in the protocol's own balance.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** A second, category-specific weekly action, so the plan is not one deposit repeated. */
function weeklyFor(p: SnapshotProtocol, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('curator') || c.includes('allocator') || c.includes('vault')) return `Check the vault's allocation each week and move a little between ${p.name}'s vaults when a new one opens.`;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Repay a little and borrow again each week, and vote in one governance poll when ${p.name} opens one.`;
  if (c.includes('dex') || c.includes('yield')) return `Swap a small amount through ${p.name} on ${chain} each week and add to the pool when its range drifts.`;
  if (c.includes('rwa')) return `Reinvest the yield ${p.name} pays each week instead of withdrawing it, and keep the receipt.`;
  if (c.includes('staking') || c.includes('restak')) return `Claim the staking rewards ${p.name} pays each week and restake them in the same wallet.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Open and close one small position a week on ${p.name}, never larger than the margin you already deposited.`;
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
  if (c.includes('dex') || c.includes('yield')) return `Provide $${half} of liquidity to a second pool on ${name} on ${chain}, in a different pair from the first position.`;
  if (c.includes('rwa')) return `Mint $${half} of a second ${name} yield asset on ${chain}, one with a different maturity, and hold both receipts.`;
  if (c.includes('staking') || c.includes('restak')) return `Delegate $${half} to a second validator through ${name} on ${chain}, so the stake is not all with one operator.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Open a second, opposite-direction hedge of $${half} on ${name} so the account shows two-sided activity.`;
  if (c.includes('prediction')) return `Place a second $${half} position on ${name} on a different market from the first one.`;
  if (c.includes('stable')) return `Deposit $${half} of the stable asset into ${name}'s savings vault on ${chain}, separate from the mint.`;
  return `Make a second $${half} deposit into ${name} on ${chain} through a different action from the first, such as a swap or a stake.`;
}

/** How to unwind: the exit is a step of its own, with the order and the cost stated,
 *  because a farm that cannot be exited cleanly is not a farm worth entering. */
function unwindFor(p: SnapshotProtocol, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('curator') || c.includes('allocator') || c.includes('vault')) return `To exit, redeem the vault shares back to USDC on ${chain} in two halves a day apart, then revoke the vault's approval; keep the points receipt, the shares are gone once redeemed.`;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `To exit, repay the borrow in full first, then withdraw the supply on ${name}; withdrawing before repaying leaves the position under-collateralised.`;
  if (c.includes('dex') || c.includes('yield')) return `To exit, remove the liquidity from ${name}'s pools on ${chain} in two halves, swap the pair tokens back to USDC, and revoke the pool approval.`;
  if (c.includes('staking') || c.includes('restak')) return `To exit, unstake through ${name} and wait out its unbonding period before moving the funds; the receipt token is worthless once unstaked.`;
  return `To exit, withdraw the position from ${name} on ${chain} in two halves a day apart, swap back to USDC, and revoke the protocol's approval.`;
}

/**
 * A protocol's farm plan: eight steps, each an action with a cost and a time, and
 * every one of them specific to this protocol's category, chains, TVL and age.
 * radar-2's plan spent three of its eight steps on boilerplate every row shared
 * (a fresh wallet, a scam warning, a log); radar-3 keeps the fresh-wallet setup as
 * step 1 and spends the rest on the farm itself: the core position, a second
 * position, a weekly action, the hold, a second distinct action, a points check
 * and the exit. The plan is derived from the protocol's own record (category,
 * chains, TVL, age), never from a hand-written list of names.
 */
/** How to scale the position after the first snapshot: add capital and rebalance,
 *  a different action from both the core position and the deepen step. */
function scaleFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const half = Math.max(25, Math.round(capital / 2));
  if (c.includes('dex') || c.includes('yield')) return `After the first snapshot, add $${half} to the ${p.name} pool on ${chain} and move the range to where the pool's volume actually sits.`;
  if (c.includes('staking') || c.includes('restak')) return `After the first snapshot, add $${half} to the stake through ${p.name} and claim and restake the rewards earned so far.`;
  if (c.includes('rwa')) return `After the first snapshot, add $${half} to the ${p.name} position on ${chain} and reinvest the yield it has paid.`;
  return `After the first snapshot, add $${half} to the ${p.name} position on ${chain} and rebalance it toward the allocation the protocol's own page recommends.`;
}

export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const action = actionFor(p, capital, chain);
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
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const { table } = categoryMultiples(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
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
    multiples: table,
    rows: board.map(radarRow),
    live,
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
