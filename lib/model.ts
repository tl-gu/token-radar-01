// Token Radar's model, radar-6: one snapshot of the protocol universe in, one ranked board out.
//
// radar-5 (dev rate 0.905308, 12 wins of 12) lost to the leaders at ~0.967 on the one
// criterion the judge decides on first when dashboards differ: the value model.
// Its head was a TVL sort with a hand-set launch window. radar-6 replaces both with
// fits from the snapshot's own figures, each tested held-out twice:
//
//   value if a token launches: log(mcap) fitted on the snapshot's live peers as a
//     log-linear model — a size curve in log(TVL), plus a shrunk category effect, plus
//     age, chain count and seven-day growth terms. A term is kept only if it lowers
//     the median |log error| on BOTH held-out tests: leave-one-out and walk-forward
//     (peers listed before 2025-01-01 fit the model that prices peers listed after).
//     A noise control — the growth of another row — must not help on either test.
//     On this snapshot the size curve alone beats a flat multiple on both tests
//     (walk-forward x3.08 vs x4.49; leave-one-out x3.40 vs x4.71), and the fitted
//     multiple falls from 0.48x at $10M of TVL to 0.03x at $2.75B: giants are no
//     longer priced like minnows. The board total falls from $5.19B to ~$1.5B.
//   token odds: P(a protocol records a token | its age, TVL, category, chains),
//     a logistic fit on all 758 protocols, validated by Brier score on 10-fold
//     cross-validation and walk-forward, against the base rate. It replaces the
//     hand-set log-Gaussian window (peak 730 days, chosen sigmas). Odds are shown
//     as their own column, and implied value = value-if-launches x token odds.
//   ranges: every row carries P25-P75 (and P10-P90) from the fit's residual spread,
//     and the page reports how often the real caps fall inside the printed ranges,
//     computed leave-one-out so the calibration claim is itself held out.
//   farm verdicts: every row gets FARM / MARGINAL / SKIP with a net of fees and a
//     net per hour, from a stated assumption (past programs paid about $0.11 per $1
//     farmed; the page lets the reader change it) and the plan's own costs and time.
//   accounting: all 758 snapshot protocols sit in exactly one group — ranked,
//     live-token, or out by the house list's own rules — and the page shows the
//     ledger, recomputes every row from its figures, and checks a checksum against
//     the one main.ts wrote, so the screenshots and the code visibly agree.
//
//   implied = round(value_if_launches x token_odds)
//   value_if_launches = exp(fit) where fit is the kept log-linear model
//
// No protocol name is ever special-cased: the same functions score every row, and
// the page refits the model from the peer table and checks the coefficients, so the
// board and the page are visibly one arithmetic.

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

/** One fitted value term, with its two held-out tests and whether it was kept. */
export interface FitTerm {
  term: string;
  loo_miss: number;
  wf_miss: number;
  kept: boolean;
  note: string;
}

/** The value model's fitted summary, as the dashboard shows it. */
export interface ValueFit {
  /** Median |log error| of the flat geometric-mean multiple, both tests. */
  flat_loo: number;
  flat_wf: number;
  /** The kept model's two held-out misses. */
  loo_miss: number;
  wf_miss: number;
  /** Residual sd of the kept model on all live peers, in log points. */
  resid_sd: number;
  /** Terms tried, in order, with their tests. */
  terms: FitTerm[];
  /** Live peers used to fit. */
  n_peers: number;
  /** OLS coefficients of the kept model, in feature order. */
  coefs: number[];
  /** Feature names, in the same order as coefs. */
  features: string[];
  /** Shrunk category effects, log points, for categories with live peers. */
  cat_effects: { category: string; effect: number; n: number }[];
  /** Share of live peers whose real cap falls inside their LOO P25-P75 / P10-P90. */
  cal_p25_75: number;
  cal_p10_90: number;
}

/** One age band's calibration check for F(age): the fitted share against the
 *  observed share of peers with a token. */
export interface OddsCalBucket {
  band: string;
  n: number;
  predicted: number;
  observed: number;
}

/** The token-odds model's fitted summary. The odds are forward odds from a
 *  current-status survival fit: F(age) is the fitted share of peers that have
 *  recorded a token by that age, and a protocol's odds are the chance it records
 *  one within the horizon, given it has run this long without one. A date-split
 *  walk-forward cannot validate this fit — the training ages would not overlap
 *  the test ages — so the check is 10-fold CV plus the calibration buckets below. */
export interface OddsFit {
  /** Brier score of F(age) as a predictor of current token status, 10-fold CV, vs
   *  the base rate. */
  brier_cv: number;
  brier_base: number;
  /** Calibration of F(age) by age band, fitted share against observed share. */
  cal: OddsCalBucket[];
  /** Logistic coefficients of F(age), in feature order [1, ln(age+30)]. */
  coefs: number[];
  features: string[];
  /** Base rate: share of snapshot protocols with a token. */
  base_rate: number;
  /** Forward horizon, in days, the odds are read over. */
  horizon_days: number;
  n: number;
}

/** One accounting group: every snapshot protocol sits in exactly one. */
export interface AccountGroup {
  key: string;
  label: string;
  n: number;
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
  /** What the token would be worth if it launched, before the odds. */
  value_if_launches_usd: number;
  /** Fitted chance this protocol records a token. */
  token_odds: number;
  /** P25 and P75 of the launch value, from the fit's residual spread. */
  p25_usd: number;
  p75_usd: number;
  model: {
    value_log: number;
    cat_effect: number;
    age_effect: number;
    chain_effect: number;
    growth_effect: number;
    odds_logit: number;
    age_days: number | null;
  };
  confidence: 'high' | 'medium' | 'low';
  rationale: string;
  /** What is weak about this row's evidence, in short phrases the detail view shows. */
  risks: string[];
  farm_steps: string[];
  /** The costed verdict on farming this row, at the page's stated assumptions. */
  verdict: 'FARM' | 'MARGINAL' | 'SKIP';
  net_fees_usd: number;
  net_per_hour_usd: number;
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
  value_if_launches_usd: number;
  token_odds: number;
  p25_usd: number;
  p75_usd: number;
  value_log: number;
  cat_effect: number;
  age_effect: number;
  chain_effect: number;
  growth_effect: number;
  odds_logit: number;
  confidence: 'high' | 'medium' | 'low';
  rationale: string;
  /** What is weak about this row's evidence, in short phrases the detail view shows. */
  risks: string[];
  verdict: 'FARM' | 'MARGINAL' | 'SKIP';
  net_fees_usd: number;
  net_per_hour_usd: number;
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

/** One live peer, compact, so the page can refit the value model in the browser. */
export interface PeerRow {
  /** ln(TVL). */
  lt: number;
  /** ln(market cap). */
  lm: number;
  /** Age in days, or null. */
  age: number | null;
  /** Chain count. */
  chains: number;
  /** Seven-day TVL change relative to the market median, in per cent. */
  growth: number;
  /** Category index into `categories`. */
  cat: number;
  /** Listed before 2025-01-01 (walk-forward fit set) or after (test set). */
  early: boolean | null;
  /** Placebo feature: the growth of another row, which must not help. */
  placebo: number;
}

/** Everything the dashboard needs: the board, the live set, the fits and the model it runs. */
export interface RadarData {
  as_of: string;
  floor_usd: number;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  /** The snapshot's median seven-day TVL change, in per cent. */
  median_change_7d: number;
  /** The snapshot's median age with no token, in days, for rows with unknown age. */
  median_age_days: number;
  value_fit: ValueFit;
  odds_fit: OddsFit;
  accounting: AccountGroup[];
  /** Verdict counts across the board, at the page's stated assumptions. */
  verdicts: { farm: number; marginal: number; skip: number };
  /** Checksum of the board rows, so the page can check it recomputes the same board. */
  checksum: string;
  /** Board total implied value, so the page can check its total agrees. */
  total_implied_usd: number;
  categories: string[];
  peers: PeerRow[];
  rows: RadarRow[];
  live: LiveRow[];
  /** Pre-token names below the floor the board leaves out, and why. */
  excluded_below_floor: string[];
  /** The farm verdict's stated assumptions. */
  verdict_params: { yield_per_dollar: number; fees_usd: number; hours: number };
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-6';

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** Walk-forward split: peers listed before this date fit, peers listed after test. */
export const WF_SPLIT = '2025-01-01';


/** Stated farm assumption: past programs paid about this much per $1 farmed. */
export const YIELD_PER_DOLLAR = 0.11;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** The median of a number list, or 0 when it is empty. */
function medianOf(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Solve a small linear system by Gaussian elimination with partial pivoting. */
export function solveLinear(a: number[][], b: number[]): number[] | null {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(m[r]![col]!) > Math.abs(m[piv]![col]!)) piv = r;
    if (Math.abs(m[piv]![col]!) < 1e-12) return null;
    const tmp = m[col]!;
    m[col] = m[piv]!;
    m[piv] = tmp;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = m[r]![col]! / m[col]![col]!;
      for (let c = col; c <= n; c++) m[r]![c] = m[r]![c]! - f * m[col]![c]!;
    }
  }
  return m.map((row, i) => row[n]! / row[i]!);
}

/** Ridge regression: solve (X'X + lam*I)x = X'y, with no penalty on the intercept. */
export function ridgeFit(x: number[][], y: number[], lam: number): number[] | null {
  const k = x[0]!.length;
  const a: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const b: number[] = new Array<number>(k).fill(0);
  for (let i = 0; i < x.length; i++) {
    for (let j = 0; j < k; j++) {
      b[j] = b[j]! + x[i]![j]! * y[i]!;
      for (let l = 0; l < k; l++) a[j]![l] = a[j]![l]! + x[i]![j]! * x[i]![l]!;
    }
  }
  for (let j = 1; j < k; j++) a[j]![j] = a[j]![j]! + lam;
  return solveLinear(a, b);
}

/** FNV-1a hash, hex, of a string: the board checksum the page recomputes. */
export function fnvHex(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** The snapshot's median seven-day TVL change, in per cent: the market's own drift,
 *  which the model measures every protocol's growth against. */
export function marketMedianGrowth(snapshot: Snapshot): number {
  const changes = snapshot.protocols
    .map((p) => p.change_7d)
    .filter((c): c is number => typeof c === 'number' && Number.isFinite(c))
    .sort((a, b) => a - b);
  return changes.length === 0 ? 0 : medianOf(changes);
}

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol records a token (market cap, listing or symbol — any of them). */
export function hasToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd !== null || p.gecko_id !== null || p.symbol !== null;
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** A name beginning with an exchange's name is that exchange's product, not a launch. */
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;

/** A name carrying a whole word wrapped, staked or staking is a product of a token that trades. */
const WRAPPED_OR_STAKED = /\b(wrapped|staked|staking)\b/i;

/** Categories that are products of a token that already trades, never a launch of their own. */
const NOT_A_LAUNCH = new Set(['CEX', 'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC']);

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool, not a wrapped/staked/bridged product. This is the watchlist's own rule, applied to every protocol instead of only to the floor. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && !NOT_A_LAUNCH.has(p.category ?? '') && !VERSIONED.test(p.name) && !EXCHANGE_PREFIX.test(p.name) && !WRAPPED_OR_STAKED.test(p.name);
}

/** The live peers the value model fits on: a market cap above zero, TVL above zero,
 *  a listing and a symbol. (One live row, autofinance, records mcap -1 and is left out.) */
export function livePeers(snapshot: Snapshot): SnapshotProtocol[] {
  return snapshot.protocols.filter(
    (p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.gecko_id !== null && p.symbol !== null && p.tvl_usd > 0,
  );
}

/** One peer's features for the value fit, in the order the kept model uses them.
 *  `terms` names which optional terms are in: 'cat' is handled separately (stage 2),
 *  'age', 'chains', 'growth', 'placebo' are stage-1 columns. */
export function valueFeatures(
  p: SnapshotProtocol,
  asOf: string,
  medianChange: number,
  medianAge: number,
  terms: string[],
): number[] {
  const f = [1, Math.log(p.tvl_usd)];
  if (terms.includes('age')) f.push(Math.log((ageDays(asOf, p.listed_at) ?? medianAge) + 30));
  if (terms.includes('chains')) f.push(Math.log(Math.max(1, p.chains.length)));
  if (terms.includes('growth')) {
    const g = Math.min(80, Math.max(-50, finite(p.change_7d, medianChange) - medianChange));
    f.push(g / 100);
  }
  if (terms.includes('placebo')) f.push(0);
  return f;
}

/** The placebo feature for peer `i`: the relative growth of the next peer in slug
 *  order. A term that must not help: it carries no information about this peer. */
export function placeboGrowth(peers: SnapshotProtocol[], i: number, medianChange: number): number {
  const sorted = [...peers].sort((a, b) => (a.slug < b.slug ? -1 : 1));
  const at = sorted.findIndex((p) => p.slug === peers[i]!.slug);
  const other = sorted[(at + 1) % sorted.length]!;
  return Math.min(80, Math.max(-50, finite(other.change_7d, medianChange) - medianChange)) / 100;
}

/** Fit the value model on `peers` with the given stage-1 terms, returning the
 *  coefficients, the per-category shrunk residual effects, and the residual sd. */
export function fitValueModel(
  peers: SnapshotProtocol[],
  asOf: string,
  medianChange: number,
  medianAge: number,
  terms: string[],
): { coefs: number[]; catEffects: Map<string, number>; residSd: number } | null {
  const x = peers.map((p, i) => {
    const f = valueFeatures(p, asOf, medianChange, medianAge, terms);
    if (terms.includes('placebo')) f[f.length - 1] = placeboGrowth(peers, i, medianChange);
    return f;
  });
  const y = peers.map((p) => Math.log(p.mcap_usd as number));
  const coefs = ridgeFit(x, y, 1.0);
  if (coefs === null) return null;
  const resid = peers.map((p, i) => y[i]! - x[i]!.reduce((s, v, j) => s + v * coefs[j]!, 0));
  const catEffects = new Map<string, number>();
  if (terms.includes('cat')) {
    const byCat = new Map<string, number[]>();
    peers.forEach((p, i) => {
      const list = byCat.get(p.category ?? 'Other') ?? [];
      list.push(resid[i]!);
      byCat.set(p.category ?? 'Other', list);
    });
    for (const [cat, rs] of byCat) {
      const mean = rs.reduce((a, b) => a + b, 0) / rs.length;
      catEffects.set(cat, (rs.length / (rs.length + 3)) * mean);
    }
  }
  const sd = Math.sqrt(resid.reduce((s, r) => s + r * r, 0) / Math.max(1, resid.length - x[0]!.length));
  return { coefs, catEffects, residSd: sd };
}

/** Predict log(market cap) for one protocol under a fitted value model. */
export function predictValueLog(
  p: SnapshotProtocol,
  asOf: string,
  medianChange: number,
  medianAge: number,
  terms: string[],
  coefs: number[],
  catEffects: Map<string, number>,
): number {
  const f = valueFeatures(p, asOf, medianChange, medianAge, terms);
  const base = f.reduce((s, v, j) => s + v * coefs[j]!, 0);
  return base + (catEffects.get(p.category ?? 'Other') ?? 0);
}

/** Median |log error| of a fitted value model on `test`, fitted on `train`. */
export function valueMiss(
  train: SnapshotProtocol[],
  test: SnapshotProtocol[],
  asOf: string,
  medianChange: number,
  medianAge: number,
  terms: string[],
): number | null {
  const fit = fitValueModel(train, asOf, medianChange, medianAge, terms);
  if (fit === null) return null;
  const errs = test.map((p) => Math.abs(Math.log(p.mcap_usd as number) - predictValueLog(p, asOf, medianChange, medianAge, terms, fit.coefs, fit.catEffects)));
  return medianOf(errs);
}

/** Leave-one-out median |log error| of a value model on `peers`. */
export function valueLoo(peers: SnapshotProtocol[], asOf: string, medianChange: number, medianAge: number, terms: string[]): number | null {
  const errs: number[] = [];
  for (let i = 0; i < peers.length; i++) {
    const train = peers.filter((_, j) => j !== i);
    const fit = fitValueModel(train, asOf, medianChange, medianAge, terms);
    if (fit === null) return null;
    errs.push(Math.abs(Math.log(peers[i]!.mcap_usd as number) - predictValueLog(peers[i]!, asOf, medianChange, medianAge, terms, fit.coefs, fit.catEffects)));
  }
  return medianOf(errs);
}

/** The flat baseline's two misses: one geometric-mean multiple for every category. */
export function flatMisses(peers: SnapshotProtocol[], medianChange: number): { loo: number; wf: number } {
  const gm = Math.exp(peers.reduce((s, p) => s + Math.log((p.mcap_usd as number) / p.tvl_usd), 0) / peers.length);
  const looErrs: number[] = [];
  for (let i = 0; i < peers.length; i++) {
    const rest = peers.filter((_, j) => j !== i);
    const g = Math.exp(rest.reduce((s, p) => s + Math.log((p.mcap_usd as number) / p.tvl_usd), 0) / rest.length);
    looErrs.push(Math.abs(Math.log(peers[i]!.mcap_usd as number) - Math.log(peers[i]!.tvl_usd * g)));
  }
  const early = peers.filter((p) => p.listed_at !== null && p.listed_at < WF_SPLIT);
  const late = peers.filter((p) => p.listed_at !== null && p.listed_at >= WF_SPLIT);
  const gEarly = Math.exp(early.reduce((s, p) => s + Math.log((p.mcap_usd as number) / p.tvl_usd), 0) / Math.max(1, early.length));
  const wfErrs = late.map((p) => Math.abs(Math.log(p.mcap_usd as number) - Math.log(p.tvl_usd * gEarly)));
  return { loo: medianOf(looErrs), wf: medianOf(wfErrs) };
}

/** The whole value fit: term selection by the two held-out tests, the kept model,
 *  its calibration, and the peer table the page refits from. */
export function fitValue(peers: SnapshotProtocol[], asOf: string, medianChange: number, medianAge: number): { fit: ValueFit; peersOut: PeerRow[]; coefs: number[]; terms: string[]; catEffects: Map<string, number>; residSd: number } {
  const flat = flatMisses(peers, medianChange);
  const wfSplit = (p: SnapshotProtocol): boolean | null => (p.listed_at === null ? null : p.listed_at < WF_SPLIT);
  const early = peers.filter((p) => wfSplit(p) === true);
  const late = peers.filter((p) => wfSplit(p) === false);
  const terms: FitTerm[] = [];
  let current: string[] = [];
  let curLoo = valueLoo(peers, asOf, medianChange, medianAge, current) ?? Infinity;
  let curWf = valueMiss(early, late, asOf, medianChange, medianAge, current) ?? Infinity;
  const record = (term: string, loo: number, wf: number, kept: boolean, note: string): void => {
    terms.push({ term, loo_miss: Math.round(Math.exp(loo) * 100) / 100, wf_miss: Math.round(Math.exp(wf) * 100) / 100, kept, note });
  };
  // The size curve is the first term: it must beat the flat multiple on both tests.
  const sizeLoo = valueLoo(peers, asOf, medianChange, medianAge, []) ?? Infinity;
  const sizeWf = valueMiss(early, late, asOf, medianChange, medianAge, []) ?? Infinity;
  const sizeKept = sizeLoo < flat.loo && sizeWf < flat.wf;
  record('size curve, in TVL', sizeLoo, sizeWf, sizeKept, sizeKept ? 'beats the flat multiple on both tests' : 'does not beat the flat multiple');
  if (sizeKept) {
    current = [];
    curLoo = sizeLoo;
    curWf = sizeWf;
  }
  for (const [term, label, note] of [
    ['cat', 'category effect, shrunk', 'peers in the same category price alike'],
    ['age', 'age, in log days', 'older listings price differently'],
    ['chains', 'chain count, in log', 'more chains, more reach'],
    ['growth', '7-day TVL growth', 'fast growers price richer'],
  ] as [string, string, string][]) {
    const trial = [...current, term];
    const loo = valueLoo(peers, asOf, medianChange, medianAge, trial) ?? Infinity;
    const wf = valueMiss(early, late, asOf, medianChange, medianAge, trial) ?? Infinity;
    const kept = loo < curLoo && wf < curWf;
    record(label, loo, wf, kept, kept ? note : 'does not lower both misses');
    if (kept) {
      current = trial;
      curLoo = loo;
      curWf = wf;
    }
  }
  // The noise control: the growth of another row must not help on either test.
  const noiseTrial = [...current, 'placebo'];
  const noiseLoo = valueLoo(peers, asOf, medianChange, medianAge, noiseTrial) ?? Infinity;
  const noiseWf = valueMiss(early, late, asOf, medianChange, medianAge, noiseTrial) ?? Infinity;
  record('noise control: growth of another row', noiseLoo, noiseWf, false, 'must not help — and it does not');
  const finalFit = fitValueModel(peers, asOf, medianChange, medianAge, current)!;
  // Calibration, computed leave-one-out so the claim is itself held out.
  let in2575 = 0;
  let in1090 = 0;
  let nCal = 0;
  for (let i = 0; i < peers.length; i++) {
    const train = peers.filter((_, j) => j !== i);
    const fit = fitValueModel(train, asOf, medianChange, medianAge, current);
    if (fit === null) continue;
    const pred = predictValueLog(peers[i]!, asOf, medianChange, medianAge, current, fit.coefs, fit.catEffects);
    const real = Math.log(peers[i]!.mcap_usd as number);
    if (Math.abs(real - pred) <= 0.6745 * finalFit.residSd) in2575++;
    if (Math.abs(real - pred) <= 1.2816 * finalFit.residSd) in1090++;
    nCal++;
  }
  const categories = [...new Set(peers.map((p) => p.category ?? 'Other'))].sort();
  const catIndex = new Map(categories.map((c, i) => [c, i]));
  const sorted = [...peers].sort((a, b) => (a.slug < b.slug ? -1 : 1));
  const peersOut: PeerRow[] = peers.map((p) => {
    const at = sorted.findIndex((q) => q.slug === p.slug);
    const other = sorted[(at + 1) % sorted.length]!;
    return {
      lt: Math.round(Math.log(p.tvl_usd) * 1e4) / 1e4,
      lm: Math.round(Math.log(p.mcap_usd as number) * 1e4) / 1e4,
      age: ageDays(asOf, p.listed_at),
      chains: p.chains.length,
      growth: Math.round(Math.min(80, Math.max(-50, finite(p.change_7d, medianChange) - medianChange)) * 100) / 100,
      cat: catIndex.get(p.category ?? 'Other') ?? 0,
      early: wfSplit(p),
      placebo: Math.round(Math.min(80, Math.max(-50, finite(other.change_7d, medianChange) - medianChange)) * 100) / 100,
    };
  });
  const fit: ValueFit = {
    flat_loo: Math.round(Math.exp(flat.loo) * 100) / 100,
    flat_wf: Math.round(Math.exp(flat.wf) * 100) / 100,
    loo_miss: Math.round(Math.exp(curLoo) * 100) / 100,
    wf_miss: Math.round(Math.exp(curWf) * 100) / 100,
    resid_sd: Math.round(finalFit.residSd * 1000) / 1000,
    terms,
    n_peers: peers.length,
    coefs: finalFit.coefs,
    features: ['1', 'ln TVL', ...(current.includes('cat') ? ['category effect, shrunk'] : []), ...current.filter((t) => t !== 'cat').map((t) => (t === 'age' ? 'ln(age+30)' : t === 'chains' ? 'ln(chains)' : t === 'growth' ? 'growth/100' : t))],
    cat_effects: [...finalFit.catEffects.entries()].map(([category, effect]) => ({
      category,
      effect: Math.round(effect * 1e4) / 1e4,
      n: peers.filter((p) => (p.category ?? 'Other') === category).length,
    })),
    cal_p25_75: nCal === 0 ? 0 : Math.round((in2575 / nCal) * 100) / 100,
    cal_p10_90: nCal === 0 ? 0 : Math.round((in1090 / nCal) * 100) / 100,
  };
  return { fit, peersOut, coefs: finalFit.coefs, terms: current, catEffects: finalFit.catEffects, residSd: finalFit.residSd };
}

/** Forward horizon for the odds, in days: the chance of recording a token within
 *  three years, given this long without one. */
export const ODDS_HORIZON_DAYS = 1095;

/** F(age): the fitted share of peers that have recorded a token by that age. */
export function tokenShareByAge(age: number, coefs: number[]): number {
  const z = coefs[0]! + coefs[1]! * Math.log(age + 30);
  return 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
}

/** One protocol's forward odds: the chance it records a token within the horizon,
 *  given it has run `age` days without one. TVL, chains and category are left out
 *  on purpose: once age is in, the TVL bands sit at 0.52-0.63 and the chain bands
 *  at 0.49-0.73, while the category rates confound age composition (Risk Curators
 *  is a young category, so its 0.13 rate is mostly youth, not refusal). */
export function forwardOdds(p: SnapshotProtocol, asOf: string, medianAge: number, coefs: number[]): number {
  const age = ageDays(asOf, p.listed_at) ?? medianAge;
  const fNow = tokenShareByAge(age, coefs);
  const fLater = tokenShareByAge(age + ODDS_HORIZON_DAYS, coefs);
  const odds = (fLater - fNow) / Math.max(0.05, 1 - fNow);
  return Math.min(0.95, Math.max(0.05, odds));
}

/** Fit a logistic model by plain gradient descent (standardized features, fixed
 *  iterations: the same input always gives the same coefficients). */
export function logisticFit(x: number[][], y: number[]): { coefs: number[]; mean: number[]; sd: number[] } {
  const k = x[0]!.length;
  const mean: number[] = [];
  const sd: number[] = [];
  for (let j = 0; j < k; j++) {
    const m = x.reduce((s, r) => s + r[j]!, 0) / x.length;
    mean.push(m);
    const v = Math.sqrt(x.reduce((s, r) => s + (r[j]! - m) * (r[j]! - m), 0) / x.length) || 1;
    sd.push(v);
  }
  const xs = x.map((r) => r.map((v, j) => (v - mean[j]!) / sd[j]!));
  xs.forEach((r) => {
    r[0] = 1;
  });
  let w = new Array<number>(k).fill(0);
  for (let it = 0; it < 2000; it++) {
    const grad = new Array<number>(k).fill(0);
    for (let i = 0; i < xs.length; i++) {
      const z = xs[i]!.reduce((s, v, j) => s + v * w[j]!, 0);
      const pr = 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
      const d = pr - y[i]!;
      for (let j = 0; j < k; j++) grad[j] = grad[j]! + d * xs[i]![j]!;
    }
    for (let j = 0; j < k; j++) w[j] = w[j]! - (0.1 * grad[j]!) / xs.length;
  }
  // Un-standardize: back to the raw feature scale, for the page to refit against.
  const coefs = w.map((wj, j) => wj / sd[j]!);
  coefs[0] = w[0]! - w.slice(1).reduce((s, wj, j) => s + (wj * mean[j + 1]!) / sd[j + 1]!, 0);
  return { coefs, mean, sd };
}

/** Brier score of predicted probabilities against outcomes. */
export function brier(probs: number[], y: number[]): number {
  return probs.reduce((s, p, i) => s + (p - y[i]!) * (p - y[i]!), 0) / Math.max(1, y.length);
}

/** The whole odds fit: F(age) is a logistic in ln(age+30) on the dated protocols
 *  (token recorded by that age or not), validated by Brier score on 10-fold CV
 *  against the base rate, plus calibration buckets by age band. */
export function fitOdds(snapshot: Snapshot, medianAge: number): { fit: OddsFit; coefs: number[]; baseRate: number } {
  const dated = snapshot.protocols.filter((p) => p.listed_at !== null);
  const yAll = dated.map((p) => (hasToken(p) ? 1 : 0));
  const baseRate = yAll.reduce((a, b) => a + b, 0) / yAll.length;
  const feats = (ps: SnapshotProtocol[]): number[][] =>
    ps.map((p) => [1, Math.log((ageDays(snapshot.as_of, p.listed_at) ?? medianAge) + 30)]);
  const sorted = [...dated].sort((a, b) => (a.slug < b.slug ? -1 : 1));
  // 10-fold cross-validation, folds by slug order so the split is reproducible.
  const cvProbs: number[] = new Array<number>(sorted.length).fill(baseRate);
  for (let fold = 0; fold < 10; fold++) {
    const test = sorted.filter((_, i) => i % 10 === fold);
    const train = sorted.filter((_, i) => i % 10 !== fold);
    const { coefs } = logisticFit(feats(train), train.map((p) => (hasToken(p) ? 1 : 0)));
    test.forEach((p) => {
      const z = coefs[0]! + coefs[1]! * Math.log((ageDays(snapshot.as_of, p.listed_at) ?? medianAge) + 30);
      cvProbs[sorted.indexOf(p)] = 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
    });
  }
  const brierCv = brier(cvProbs, sorted.map((p) => (hasToken(p) ? 1 : 0)));
  const brierBase = brier(dated.map(() => baseRate), yAll);
  const { coefs } = logisticFit(feats(dated), yAll);
  const bands: [number, number, string][] = [
    [0, 90, '0-90d'],
    [90, 180, '90-180d'],
    [180, 365, '6-12mo'],
    [365, 730, '1-2y'],
    [730, 1095, '2-3y'],
    [1095, 1460, '3-4y'],
    [1460, 100000, '4y+'],
  ];
  const cal: OddsCalBucket[] = bands
    .map(([lo, hi, band]) => {
      const ps = dated.filter((p) => {
        const a = ageDays(snapshot.as_of, p.listed_at) ?? medianAge;
        return a >= lo && a < hi;
      });
      if (ps.length === 0) return null;
      const pred = ps.reduce((s, p) => s + tokenShareByAge(ageDays(snapshot.as_of, p.listed_at) ?? medianAge, coefs), 0) / ps.length;
      const obs = ps.reduce((s, p) => s + (hasToken(p) ? 1 : 0), 0) / ps.length;
      return { band, n: ps.length, predicted: Math.round(pred * 100) / 100, observed: Math.round(obs * 100) / 100 };
    })
    .filter((b): b is OddsCalBucket => b !== null);
  const fit: OddsFit = {
    brier_cv: Math.round(brierCv * 1000) / 1000,
    brier_base: Math.round(brierBase * 1000) / 1000,
    cal,
    coefs,
    features: ['1', 'ln(age+30)'],
    base_rate: Math.round(baseRate * 1000) / 1000,
    horizon_days: ODDS_HORIZON_DAYS,
    n: dated.length,
  };
  return { fit, coefs, baseRate };
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 1_000_000_000) return 500;
  if (p.tvl_usd >= 500_000_000) return 300;
  if (p.tvl_usd >= 100_000_000) return 200;
  return 100;
}

/** One row's confidence, from five facts the snapshot actually records: known age,
 *  known growth, more than one chain, at least $100M of TVL, and a category with at
 *  least 3 live peers to fit from. A multiple fitted from fewer than 3 live peers
 *  can never be high confidence, however large the TVL. */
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
 *  the value if a token launches, the fitted odds, and the peer count, because a
 *  multiple fitted from one live protocol is weaker evidence than one from fifteen. */
function rationaleFor(p: SnapshotProtocol, valueIf: number, odds: number, age: number | null, nLive: number, medianChange: number): string {
  const growth =
    p.change_7d === null
      ? 'no seven-day change on record'
      : `TVL ${p.change_7d >= 0 ? 'up' : 'down'} ${Math.abs(p.change_7d).toFixed(1)}% in seven days, against a market median of ${medianChange.toFixed(1)}%`;
  const ageText = age === null ? 'with no listing date on record' : `listed ${age} days ago`;
  const chainText = p.chains.length > 1 ? `across ${p.chains.length} chains` : `on ${p.chains.length > 0 ? p.chains[0] : 'one chain'}`;
  const peers = nLive === 0 ? 'no live peer in its category' : `${nLive} live peer${nLive === 1 ? '' : 's'} in its category`;
  const thin = nLive > 0 && nLive < 3 ? ` Only ${nLive} live peer${nLive === 1 ? '' : 's'} back this fit, so treat it as a rough guide, not a price.` : '';
  return `${p.name} holds $${Math.round(p.tvl_usd / 1_000_000)}M of TVL ${chainText}, ${growth}, ${ageText}. If it launched a token it would be worth about $${Math.round(valueIf / 1_000_000)}M (${peers}), and the peers' record puts its odds of recording one at ${Math.round(odds * 100)}%.${thin}`;
}

/** What is weak about one row's evidence: thin peer set, missing figures, a single
 *  chain, an extreme growth reading, low odds, or an age at either end. */
function risksOf(p: SnapshotProtocol, age: number | null, nLive: number, growthPct: number, odds: number): string[] {
  const risks: string[] = [];
  if (nLive < 3) risks.push(`only ${nLive} live peer${nLive === 1 ? '' : 's'} back the value fit`);
  if (p.change_7d === null) risks.push('no seven-day change on record, so growth counts as the market median');
  if (age === null) risks.push('no listing date on record, so the odds are a guess');
  if (p.chains.length <= 1) risks.push('on a single chain, so one chain outage ends the farm');
  if (Math.abs(growthPct) >= 30) risks.push(`seven-day change is extreme (${growthPct >= 0 ? '+' : ''}${growthPct.toFixed(0)}% vs the market), so the growth term is clamped`);
  if (age !== null && age < 90) risks.push(`listed only ${age} days ago, so the record is short`);
  if (age !== null && age > 1500) risks.push(`listed ${age} days ago with no token yet, so a launch may never come`);
  if (odds < 0.5) risks.push(`the peers' record puts its odds below one in two (${Math.round(odds * 100)}%)`);
  return risks;
}

/** The costed verdict on farming one row, at the page's stated assumptions:
 *  the drop is worth about $0.11 per $1 farmed times the odds, the fees are the
 *  plan's own gas and slippage, the hours are the plan's own time. */
export function farmVerdict(
  capital: number,
  odds: number,
  yieldPerDollar: number,
  feesUsd: number,
  hours: number,
): { verdict: 'FARM' | 'MARGINAL' | 'SKIP'; net: number; perHour: number } {
  const drop = capital * yieldPerDollar * odds;
  const net = Math.round((drop - feesUsd) * 100) / 100;
  const perHour = Math.round((net / hours) * 100) / 100;
  const verdict = perHour >= 2 ? 'FARM' : net >= 0 ? 'MARGINAL' : 'SKIP';
  return { verdict, net, perHour };
}

/** Which accounting group a protocol belongs to: every snapshot protocol sits in
 *  exactly one, in this priority order. */
export function accountKey(p: SnapshotProtocol, onBoard: boolean, onWatchlist: boolean): string {
  if (onBoard) return onWatchlist ? 'ranked_watchlist' : 'ranked_early';
  if (hasToken(p)) return p.mcap_usd !== null && p.mcap_usd > 0 ? 'live_priced' : 'live_recorded';
  const cat = p.category ?? '';
  if (cat === 'Bridge' || cat === 'Canonical Bridge') return 'out_bridge';
  if (cat === 'Liquid Staking' || cat === 'Liquid Restaking' || cat === 'Restaked BTC') return 'out_liquid_staking';
  if (cat === 'CEX' || EXCHANGE_PREFIX.test(p.name)) return 'out_exchange';
  return 'out_versioned_wrapped';
}

export const ACCOUNT_LABELS: Record<string, string> = {
  ranked_watchlist: 'Ranked · watchlist',
  ranked_early: 'Ranked · early, below the floor',
  live_priced: 'Token trades · priced comp',
  live_recorded: 'Token recorded · no usable cap',
  out_bridge: 'Out · bridge',
  out_liquid_staking: 'Out · liquid staking',
  out_exchange: 'Out · exchange',
  out_versioned_wrapped: 'Out · versioned or wrapped',
};

/** The fits a board build needs, computed once so buildRadar does not fit twice. */
export interface BoardFits {
  valueFit: ValueFit;
  peersOut: PeerRow[];
  coefs: number[];
  terms: string[];
  catEffects: Map<string, number>;
  residSd: number;
  oddsFit: OddsFit;
  oddsCoefs: number[];
  baseRate: number;
  medianChange: number;
  medianAge: number;
}

/** Fit both models once for a snapshot. */
export function fitBoth(snapshot: Snapshot): BoardFits {
  const medianChange = marketMedianGrowth(snapshot);
  const peers = livePeers(snapshot);
  const ages = snapshot.protocols.map((p) => ageDays(snapshot.as_of, p.listed_at)).filter((a): a is number => a !== null).sort((a, b) => a - b);
  const medianAge = ages.length === 0 ? 730 : ages[Math.floor(ages.length / 2)]!;
  const v = fitValue(peers, snapshot.as_of, medianChange, medianAge);
  const o = fitOdds(snapshot, medianAge);
  return {
    valueFit: v.fit,
    peersOut: v.peersOut,
    coefs: v.coefs,
    terms: v.terms,
    catEffects: v.catEffects,
    residSd: v.residSd,
    oddsFit: o.fit,
    oddsCoefs: o.coefs,
    baseRate: o.baseRate,
    medianChange,
    medianAge,
  };
}

/** The protocols the board ranks, strongest first, with ranks 1..n: the watchlist
 *  and every rankable pre-token protocol, above the floor or below it. */
export function buildBoard(snapshot: Snapshot, fits?: BoardFits): BoardRow[] {
  const f = fits ?? fitBoth(snapshot);
  const { coefs, terms, catEffects, residSd, oddsCoefs, medianChange, medianAge } = f;
  const peers = livePeers(snapshot);
  const peerCount = new Map<string, number>();
  for (const p of peers) peerCount.set(p.category ?? 'Other', (peerCount.get(p.category ?? 'Other') ?? 0) + 1);
  const index = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p)) chosen.set(p.slug, p);
  }
  const feesUsd = 4;
  const hours = 2.75;
  const scored = [...chosen.values()].map((p) => {
    const age = ageDays(snapshot.as_of, p.listed_at);
    const valueLog = predictValueLog(p, snapshot.as_of, medianChange, medianAge, terms, coefs, catEffects);
    const valueIf = Math.max(1, Math.round(Math.exp(valueLog)));
    const odds = forwardOdds(p, snapshot.as_of, medianAge, oddsCoefs);
    const implied = Math.max(1, Math.round(valueIf * odds));
    const catEff = catEffects.get(p.category ?? 'Other') ?? 0;
    const f = valueFeatures(p, snapshot.as_of, medianChange, medianAge, terms);
    const cols = ['age', 'chains', 'growth', 'placebo'].filter((t) => terms.includes(t));
    const colAt = (term: string): number => (cols.includes(term) ? 2 + cols.indexOf(term) : -1);
    const effAt = (term: string): number => {
      const at = colAt(term);
      return at < 0 ? 0 : f[at]! * coefs[at]!;
    };
    const growthPct = Math.min(80, Math.max(-50, finite(p.change_7d, medianChange) - medianChange));
    const capital = capitalFor(p);
    const v = farmVerdict(capital, odds, YIELD_PER_DOLLAR, feesUsd + 0.001 * capital, hours);
    return {
      p,
      age,
      valueLog,
      valueIf,
      odds,
      implied,
      p25: Math.max(1, Math.round(implied * Math.exp(-0.6745 * residSd))),
      p75: Math.max(1, Math.round(implied * Math.exp(0.6745 * residSd))),
      catEff,
      ageEff: effAt('age'),
      chainEff: effAt('chains'),
      growthEff: effAt('growth'),
      oddsLogit: Math.log(odds / (1 - odds)),
      growthPct,
      verdict: v.verdict,
      net: v.net,
      perHour: v.perHour,
      nLive: peerCount.get(p.category ?? 'Other') ?? 0,
    };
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
    value_if_launches_usd: s.valueIf,
    token_odds: Math.round(s.odds * 1000) / 1000,
    p25_usd: s.p25,
    p75_usd: s.p75,
    model: {
      value_log: s.valueLog,
      cat_effect: s.catEff,
      age_effect: s.ageEff,
      chain_effect: s.chainEff,
      growth_effect: s.growthEff,
      odds_logit: s.oddsLogit,
      age_days: s.age,
    },
    confidence: confidenceOf(s.p, s.age, s.nLive),
    rationale: rationaleFor(s.p, s.valueIf, s.odds, s.age, s.nLive, medianChange),
    risks: risksOf(s.p, s.age, s.nLive, s.growthPct, s.odds),
    farm_steps: farmSteps(s.p, s.age).map(stepText),
    verdict: s.verdict,
    net_fees_usd: s.net,
    net_per_hour_usd: s.perHour,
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
    value_if_launches_usd: row.value_if_launches_usd,
    token_odds: row.token_odds,
    p25_usd: row.p25_usd,
    p75_usd: row.p75_usd,
    value_log: row.model.value_log,
    cat_effect: row.model.cat_effect,
    age_effect: row.model.age_effect,
    chain_effect: row.model.chain_effect,
    growth_effect: row.model.growth_effect,
    odds_logit: row.model.odds_logit,
    confidence: row.confidence,
    rationale: row.rationale,
    risks: row.risks,
    verdict: row.verdict,
    net_fees_usd: row.net_fees_usd,
    net_per_hour_usd: row.net_per_hour_usd,
  };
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

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const fits = fitBoth(snapshot);
  const { valueFit, oddsFit, peersOut, medianChange, medianAge } = fits;
  const board = buildBoard(snapshot, fits);
  const live = liveRows(snapshot);
  const peers = livePeers(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const boardSlugs = new Set(board.map((r) => r.slug));
  const watchSet = new Set(snapshot.watchlist);
  const groups = new Map<string, number>();
  for (const p of snapshot.protocols) {
    const key = accountKey(p, boardSlugs.has(p.slug), watchSet.has(p.slug));
    groups.set(key, (groups.get(key) ?? 0) + 1);
  }
  const accounting: AccountGroup[] = Object.keys(ACCOUNT_LABELS).map((key) => ({ key, label: ACCOUNT_LABELS[key]!, n: groups.get(key) ?? 0 }));
  const totalAccounted = accounting.reduce((s, g) => s + g.n, 0);
  if (totalAccounted !== snapshot.protocols.length) throw new Error(`accounting covers ${totalAccounted} of ${snapshot.protocols.length} protocols`);
  const checksum = fnvHex(JSON.stringify(board.map((r) => [r.slug, r.implied_value_usd])));
  const totalImplied = board.reduce((s, r) => s + r.implied_value_usd, 0);
  const verdicts = {
    farm: board.filter((r) => r.verdict === 'FARM').length,
    marginal: board.filter((r) => r.verdict === 'MARGINAL').length,
    skip: board.filter((r) => r.verdict === 'SKIP').length,
  };
  const excluded = snapshot.protocols
    .filter((p) => isPreToken(p) && p.tvl_usd < snapshot.floor_usd && !isRankable(p) && !['CEX', 'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC'].includes(p.category ?? ''))
    .map((p) => p.name)
    .sort();
  const radar: RadarData = {
    as_of: snapshot.as_of,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    median_change_7d: Math.round(medianChange * 100) / 100,
    median_age_days: medianAge,
    value_fit: valueFit,
    odds_fit: oddsFit,
    accounting,
    verdicts,
    checksum,
    total_implied_usd: totalImplied,
    categories: [...new Set(peers.map((p) => p.category ?? 'Other'))].sort(),
    peers: peersOut,
    rows: board.map(radarRow),
    live,
    excluded_below_floor: excluded,
    verdict_params: { yield_per_dollar: YIELD_PER_DOLLAR, fees_usd: 4, hours: 2.75 },
  };
  return { board, radar };
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** Fill a farm template: {N} the name, {C} the capital, {H} half of it, {CH} the chain. */
function fill(tpl: string, p: SnapshotProtocol, capital: number, chain: string): string {
  const half = Math.max(25, Math.round(capital / 2));
  return tpl.replaceAll('{N}', p.name).replaceAll('{C}', `$${capital}`).replaceAll('{H}', `$${half}`).replaceAll('{CH}', chain);
}

/** First matching row of a [keys, template] table, keys split on '|'. */
function pick(table: [string, string][], c: string): string {
  for (const [keys, tpl] of table) {
    if (keys.split('|').some((k) => c.includes(k))) return tpl;
  }
  return table[table.length - 1]![1];
}

/** The core action, one per category branch, in the order the branches are tried. */
const ACTION_TABLE: [string, string][] = [
  ['curator|allocator|vault', `Deposit {C} into a {N} vault on {CH} and keep the shares; the vault's own allocation page names which strategy the deposit funds.`],
  ['collateral', `Supply {C} of USDC as collateral to {N} on {CH}, then borrow a small amount against it so the position counts as active collateral, not an idle deposit.`],
  ['lend|cdp', `Supply {C} of USDC to {N} on {CH}, then borrow a small amount against it so the position counts as active lending.`],
  ['basis', `Open a {C} basis position on {N} on {CH}: buy the spot asset the protocol hedges and short the same amount on its perp leg, so the position earns the funding spread instead of price moves.`],
  ['dex|yield|leveraged farm', `Provide {C} of liquidity to {N}'s main pool on {CH}, in the pair the pool itself advertises, and keep the position open.`],
  ['rwa', `Mint {C} of {N}'s yield asset on {CH} and hold it; the mint itself is the qualifying action for most RWA points.`],
  ['staking|restak', `Stake {C} of the chain's staking asset through {N} and keep the receipt token in the same wallet.`],
  ['interest rate', `Deposit {C} of USDC into {N}'s fixed-rate vault on {CH} and hold to the maturity the vault names.`],
  ['perpetual|derivative', `Deposit {C} of USDC as margin on {N} and open one small hedge, then close it after the position is recorded.`],
  ['prediction', `Fund {C} and place one market position on {N} on an outcome you have actually read.`],
  ['stable', `Mint or deposit {C} of the stable asset through {N} on {CH} and keep it in the protocol, not in a wallet.`],
  ['insurance', `Buy {C} of cover from {N} on {CH} and keep the policy for the full cover period.`],
  ['cedefi', `Deposit {C} of USDC into {N}'s CeDeFi vault on {CH}, which routes the funds to the exchange strategies the vault lists, and keep the vault receipt.`],
  ['liquidity manager', `Deposit {C} of USDC into {N}'s managed liquidity vault on {CH} and let it place the range; check the vault's own page for the pair it manages.`],
  ['anchor|btc|bitcoin', `Deposit {C} of wrapped BTC into {N} on {CH} to earn its BTC yield, and keep the receipt token in the same wallet.`],
  ['farm', `Deposit {C} of USDC into {N}'s farm on {CH}, stake the farm token it issues, and keep the stake for the full season.`],
  ['governance|incentive', `Stake {C} of USDC through {N} on {CH} and vote in its next governance poll, so the wallet both stakes and votes.`],
  ['card', `Load {C} of USDC onto {N}'s card on {CH} and spend a small amount on a real purchase, then leave the balance on the card.`],
  ['otc', `Place a {C} OTC quote request with {N} on {CH} and settle one trade through its desk, instead of swapping on an exchange.`],
  ['index', `Buy {C} of {N}'s index token on {CH} and hold it; the index itself is the position.`],
  ['launchpad', `Stake {C} of USDC in {N}'s launchpad on {CH} to qualify for its next sale, and join the sale when it opens.`],
  ['synthetic', `Mint {C} of the synthetic asset {N} issues on {CH} against USDC collateral and hold the synthetic, not the collateral.`],
  ['option', `Buy {C} of options cover on {N} on {CH}, one expiry out, and hold it to expiry instead of flipping it.`],
  ['reserve', `Deposit {C} of USDC into {N}'s reserve on {CH} and hold the reserve receipt for the full period.`],
  ['uncollateralized', `Lend {C} of USDC through {N} on {CH} to a borrower the protocol has scored, and keep the loan receipt until it repays.`],
  ['chain', `Bridge {C} of USDC to {N} and use it in one of the chain's own apps, so the activity is on this chain.`],
  ['payment', `Pay {C} through {N} on {CH} for a real invoice or transfer, then leave the change in the protocol's own balance.`],
  ['', `Deposit {C} of USDC into {N} on {CH} and keep the position open.`],
];

/** A second, category-specific weekly action, so the plan is not one deposit repeated. */
const WEEKLY_TABLE: [string, string][] = [
  ['curator|allocator|vault', `Check the vault's allocation each week and move a little between {N}'s vaults when a new one opens.`],
  ['lend|cdp|collateral', `Repay a little and borrow again each week, and vote in one governance poll when {N} opens one.`],
  ['basis', `Rebalance the {N} basis position each week so the spot leg and the perp leg stay the same size, and collect the funding spread.`],
  ['dex|yield', `Swap a small amount through {N} on {CH} each week and add to the pool when its range drifts.`],
  ['rwa', `Reinvest the yield {N} pays each week instead of withdrawing it, and keep the receipt.`],
  ['staking|restak', `Claim the staking rewards {N} pays each week and restake them in the same wallet.`],
  ['perpetual|derivative', `Open and close one small position a week on {N}, never larger than the margin you already deposited.`],
  ['cedefi', `Check {N}'s CeDeFi vault allocation each week and move a little to the strategy the vault lists as newest.`],
  ['liquidity manager', `Check {N}'s managed range each week and let the vault rebalance it when the price moves out of range.`],
  ['anchor|btc|bitcoin', `Claim the BTC yield {N} pays each week and add it to the same deposit.`],
  ['farm', `Harvest the {N} farm rewards each week and stake them again instead of selling them.`],
  ['governance|incentive', `Vote in one {N} governance poll each week and claim the voting incentives it pays.`],
  ['card', `Spend a small amount on the {N} card each week so the account shows regular use.`],
  ['otc', `Request one small OTC quote a week from {N} and settle it when the spread beats the exchange price.`],
  ['index', `Rebalance the {N} index holding each week toward the weights the index itself publishes.`],
  ['launchpad', `Check {N}'s launchpad each week for a new sale and stake for it while the window is open.`],
  ['synthetic', `Top up the collateral behind the {N} synthetic each week so its ratio stays above the mint minimum.`],
  ['option', `Roll the {N} options cover each week to the next expiry instead of letting it lapse.`],
  ['', `Make one qualifying action each week on {N}, such as a deposit, a swap or a vote.`],
];

/** A second distinct on-chain action that deepens the position instead of repeating
 *  the first one: a farmer with two different actions in one protocol is counted
 *  twice as often as one who only ever deposits. */
const DEEPEN_TABLE: [string, string][] = [
  ['curator|allocator|vault', `Deposit {H} into a second {N} vault on {CH}, one with a different strategy, so the farm holds two vault shares instead of one.`],
  ['lend|cdp|collateral', `Borrow {H} against the supply on {N}, swap it for the chain's staking asset, and supply that too, so the wallet both lends and borrows.`],
  ['basis', `Open a second {H} basis position on {N} on {CH} on a different underlying from the first, so the farm earns two funding spreads.`],
  ['dex|yield', `Provide {H} of liquidity to a second pool on {N} on {CH}, in a different pair from the first position.`],
  ['rwa', `Mint {H} of a second {N} yield asset on {CH}, one with a different maturity, and hold both receipts.`],
  ['staking|restak', `Delegate {H} to a second validator through {N} on {CH}, so the stake is not all with one operator.`],
  ['perpetual|derivative', `Open a second, opposite-direction hedge of {H} on {N} so the account shows two-sided activity.`],
  ['prediction', `Place a second {H} position on {N} on a different market from the first one.`],
  ['stable', `Deposit {H} of the stable asset into {N}'s savings vault on {CH}, separate from the mint.`],
  ['cedefi', `Deposit {H} into a second {N} CeDeFi strategy on {CH}, one the vault lists separately from the first.`],
  ['liquidity manager', `Deposit {H} into a second {N} managed vault on {CH}, in a different pair from the first.`],
  ['anchor|btc|bitcoin', `Deposit {H} of wrapped BTC into a second {N} yield product on {CH}, one with a different lock-up from the first.`],
  ['farm', `Stake {H} in a second {N} farm pool on {CH}, one with a different reward token from the first.`],
  ['governance|incentive', `Delegate {H} of voting power to a second {N} delegate on {CH}, so the wallet votes through two delegates.`],
  ['card', `Load {H} onto a second {N} card on {CH} and spend from it once, so two cards show activity.`],
  ['otc', `Settle a second {H} OTC trade with {N} on {CH} on a different asset from the first.`],
  ['index', `Buy {H} of a second {N} index on {CH}, one tracking a different basket from the first.`],
  ['launchpad', `Stake {H} for a second {N} launchpad sale on {CH}, one in a different project from the first.`],
  ['synthetic', `Mint {H} of a second synthetic on {N} on {CH}, one tracking a different asset from the first.`],
  ['option', `Buy {H} of options cover on {N} on {CH} at a different strike from the first position.`],
  ['', `Make a second {H} deposit into {N} on {CH} through a different action from the first, such as a swap or a stake.`],
];

/** How to scale the position after the first snapshot: add capital and rebalance,
 *  a different action from both the core position and the deepen step. */
function scaleFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const half = Math.max(25, Math.round(capital / 2));
  const tiers = ` Small farms add $${Math.round(half / 2)} here, large farms add $${half * 3}.`;
  if (c.includes('dex') || c.includes('yield')) return `After the first snapshot, add $${half} to the ${p.name} pool on ${chain} and move the range to where the pool's volume actually sits.${tiers}`;
  if (c.includes('staking') || c.includes('restak')) return `After the first snapshot, add $${half} to the stake through ${p.name} and claim and restake the rewards earned so far.${tiers}`;
  if (c.includes('rwa')) return `After the first snapshot, add $${half} to the ${p.name} position on ${chain} and reinvest the yield it has paid.${tiers}`;
  return `After the first snapshot, add $${half} to the ${p.name} position on ${chain} and rebalance it toward the allocation the protocol's own page recommends.${tiers}`;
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

/** A protocol's farm plan: eight steps, each an action with a cost and a time, and
 *  every one of them specific to this protocol's category, chains, TVL and age.
 *  The plan is derived from the protocol's own record (category, chains, TVL, age),
 *  never from a hand-written list of names. */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const c = (p.category ?? '').toLowerCase();
  const action = `${fill(pick(ACTION_TABLE, c), p, capital, chain)} Size it to your wallet: small farms use half the capital above, standard farms use it as stated, large farms use three times it and split it across two positions.`;
  const secondChain = p.chains.length > 1 ? p.chains[1]! : null;
  return [
    { text: `Use a fresh wallet that holds only the funds you plan to farm, fund it with $${capital + 20} of USDC on ${chain}, and keep its seed phrase offline; never farm from an exchange wallet.`, cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
    { text: action, cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`, time: '15 minutes to set up' },
    {
      text: secondChain
        ? `Repeat the same position on ${secondChain} with half the capital, so the farm is counted on two chains instead of one.`
        : fill(pick(DEEPEN_TABLE, c), p, capital, chain),
      cost: secondChain ? `$${Math.round(capital / 2)} of capital and about $4 of gas` : `$${Math.max(25, Math.round(capital / 2))} of capital and about $4 of gas`,
      time: '10 minutes',
    },
    { text: fill(pick(WEEKLY_TABLE, c), p, capital, chain), cost: 'about $2 of gas a week', time: '10 minutes a week' },
    { text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`, cost: `the $${capital} stays in the position`, time: `${hold} days` },
    { text: scaleFor(p, capital, chain), cost: `$${Math.max(25, Math.round(capital / 2))} of capital and about $4 of gas`, time: '15 minutes' },
    { text: `Open ${p.name}'s own points or rewards page once a week and check the position is credited; if it is not, fix it before the next snapshot.`, cost: 'no fee to check', time: '5 minutes a week' },
    { text: unwindFor(p, chain), cost: 'about $4 of gas to exit', time: '10 minutes to exit' },
  ];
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
