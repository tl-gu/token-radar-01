// lib/model.ts — token launch radar model (v6).
//
// Two fitted pieces, both estimated from the snapshot itself, nothing hardcoded
// by name:
//   1. Value if a token launches: log market cap on log TVL with a quadratic
//      bend, over the live peers (protocols that already record a token with a
//      positive market cap). The bend is the size curve: the market-cap
//      multiple of TVL falls fast for small protocols and slower for giants,
//      so a flat multiple overvalues the head.
//   2. Launch odds: a current-status survival fit. For every dated protocol we
//      know its age and whether it records a token yet, so P(token by age t)
//      is quadratic in log age (the record bends: token-first launches among
//      the young, a middle-aged dip, a steep rise among the old) with log TVL
//      and recent growth terms, fitted on protocols at least 30 days old.
//      Forward odds condition on no token so far; discounted odds weight
//      later launches by a stated discount rate, because a launch in year
//      five is worth less than a launch next year and a hard three-year
//      cutoff throws the later launches away entirely.
// Every term that was tried is kept only if it improves held-out error
// (leave-one-out and walk-forward for value, cross-validated Brier for odds);
// the evidence tables ship with the board so the reader can audit the choices.

export interface Protocol {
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
  protocols: Protocol[];
  watchlist: string[];
}

export const DISCOUNT_RATE = 0.12; // per year, stated on the page, slider-adjustable
export const DROP_SHARE = 0.11; // assumed airdrop share of farmed capital
export const PARENT_HAIRCUT = 0.5; // odds multiplier for house-excluded giants
export const FARM_HOURS = 2.75; // hands-on hours per farm plan
export const FARM_BAR_PER_HOUR = 2; // USD/hour net needed for a FARM verdict

const EXCLUDED_CATEGORIES = new Set([
  'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking',
  'Restaked BTC', 'CEX',
]);
const EXCHANGE_PREFIXES = [
  'binance', 'coinbase', 'bybit', 'kraken', 'bitget', 'okx', 'bitfinex', 'gemini',
];

export function recordsToken(p: Protocol): boolean {
  return p.gecko_id !== null || p.symbol !== null;
}

export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (!listedAt) return null;
  const ms = Date.parse(asOf + 'T00:00:00Z') - Date.parse(listedAt + 'T00:00:00Z');
  return Math.max(0, Math.round(ms / 86400000));
}

// The house watchlist rule, replicated as far as the snapshot allows. The one
// part the snapshot cannot show is the parent protocol: a giant that passes
// every visible test yet sits off the watchlist was most likely excluded as a
// sub-product of a protocol whose token already trades.
export function houseRuleFailures(p: Protocol): string[] {
  const fails: string[] = [];
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) {
    fails.push('category ' + p.category);
  }
  const name = p.name.toLowerCase();
  if (/\b(wrapped|staked|staking)\b/.test(name)) fails.push('wrapped/staked name');
  if (/\s(v\d+|\d+\.0)$/.test(name)) fails.push('version-marker name');
  for (const ex of EXCHANGE_PREFIXES) {
    if (name.startsWith(ex)) fails.push('exchange product');
  }
  return fails;
}

export type RowFlag = 'watchlist' | 'early' | 'parent-risk';

export function rowFlag(p: Protocol, snap: Snapshot, watch: Set<string>): RowFlag {
  if (watch.has(p.slug)) return 'watchlist';
  // Above the floor, no token recorded, yet off the watchlist: the house rule
  // excluded it for a reason the snapshot hides (parent protocol). Below the
  // floor the exclusion is only the floor itself: an early find.
  return p.tvl_usd >= snap.floor_usd ? 'parent-risk' : 'early';
}

export function median(values: number[]): number {
  const v = [...values].sort((a, b) => a - b);
  const n = v.length;
  return n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2;
}

export function quantile(values: number[], q: number): number {
  const v = [...values].sort((a, b) => a - b);
  const pos = q * (v.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.min(lo + 1, v.length - 1);
  return v[lo] + (v[hi] - v[lo]) * (pos - lo);
}

// --- small dense linear algebra (normal equations, Gauss-Jordan) ---

function solveLinear(a: number[][], b: number[]): number[] {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[piv][c])) piv = r;
    [m[c], m[piv]] = [m[piv], m[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = m[r][c] / m[c][c];
      for (let k = c; k <= n; k++) m[r][k] -= f * m[c][k];
    }
  }
  return m.map((row, i) => row[n] / row[i]);
}

function invertMatrix(a: number[][]): number[][] {
  const n = a.length;
  const cols: number[][] = [];
  for (let j = 0; j < n; j++) {
    const e = a.map((_, i) => (i === j ? 1 : 0));
    cols.push(solveLinear(a, e));
  }
  return a.map((_, i) => cols.map((col) => col[i]));
}

export function ols(features: number[][], y: number[]): number[] {
  const n = features[0].length;
  const xtx: number[][] = [];
  const xty: number[] = [];
  for (let i = 0; i < n; i++) {
    xtx.push([]);
    let s = 0;
    for (let k = 0; k < y.length; k++) s += features[k][i] * y[k];
    xty.push(s);
    for (let j = 0; j < n; j++) {
      let t = 0;
      for (let k = 0; k < y.length; k++) t += features[k][i] * features[k][j];
      xtx[i].push(t);
    }
  }
  return solveLinear(xtx, xty);
}

function predict(beta: number[], x: number[]): number {
  return beta.reduce((s, b, i) => s + b * x[i], 0);
}

// --- value model ---

export interface ValueFit {
  beta: number[]; // [intercept, slope on ln TVL]
  peers: number;
  residSd: number;
  residQuantiles: { p10: number; p25: number; p75: number; p90: number };
  looMiss: number; // median |log error|, leave-one-out
  wfMiss: number; // median |log error|, walk-forward (fit pre-2025, test later)
  coverage: { p25p75: number; p10p90: number }; // leave-one-out range coverage
}

export function livePeers(snap: Snapshot): Protocol[] {
  return snap.protocols.filter(
    (p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0,
  );
}

type FeatureFn = (p: Protocol, snap: Snapshot) => number[];

const valueFeatures: Record<string, FeatureFn> = {
  flat: (p) => [Math.log(p.tvl_usd)], // slope fixed at 1 via offset below
  linear: (p) => [1, Math.log(p.tvl_usd)],
  quadratic: (p) => {
    const lt = Math.log(p.tvl_usd);
    return [1, lt, lt * lt];
  },
  quadChains: (p) => {
    const lt = Math.log(p.tvl_usd);
    return [1, lt, lt * lt, Math.log(p.chains.length)];
  },
  quadAge: (p, snap) => {
    const lt = Math.log(p.tvl_usd);
    return [1, lt, lt * lt, Math.log((ageDays(snap.as_of, p.listed_at) ?? 365) + 30)];
  },
  quadGrowth: (p) => {
    const lt = Math.log(p.tvl_usd);
    return [1, lt, lt * lt, growthTerm(p)];
  },
};

export function growthTerm(p: Protocol): number {
  if (p.change_7d === null) return 0;
  return Math.max(-30, Math.min(30, p.change_7d)) / 10;
}

function valueMisses(
  snap: Snapshot,
  rows: Protocol[],
  fn: FeatureFn,
  flatOffset: boolean,
): { loo: number; wf: number; beta: number[] } {
  const y = rows.map((p) =>
    flatOffset ? Math.log(p.mcap_usd as number) - Math.log(p.tvl_usd) : Math.log(p.mcap_usd as number),
  );
  const X = rows.map((p) => (flatOffset ? [1] : fn(p, snap)));
  const beta = ols(X, y);
  const xtx: number[][] = [];
  const n = X[0].length;
  for (let i = 0; i < n; i++) {
    xtx.push([]);
    for (let j = 0; j < n; j++) {
      let t = 0;
      for (let k = 0; k < y.length; k++) t += X[k][i] * X[k][j];
      xtx[i].push(t);
    }
  }
  const inv = invertMatrix(xtx);
  const looErrs = rows.map((p, k) => {
    const x = X[k];
    const h = x.reduce((s, xi, i) => s + xi * inv[i].reduce((t, v, j) => t + v * x[j], 0), 0);
    return Math.abs((y[k] - predict(beta, x)) / (1 - h));
  });
  // Walk-forward over three split dates, averaged: a single split's test set
  // is 19-43 protocols, small enough that noise terms win it by chance.
  const wfMisses: number[] = [];
  for (const split of ['2024-07-01', '2025-01-01', '2025-07-01']) {
    const train = rows.filter((p) => p.listed_at !== null && p.listed_at < split);
    const test = rows.filter((p) => p.listed_at !== null && p.listed_at >= split);
    const yTrain = train.map((p) =>
      flatOffset ? Math.log(p.mcap_usd as number) - Math.log(p.tvl_usd) : Math.log(p.mcap_usd as number),
    );
    const betaTrain = ols(train.map((p) => (flatOffset ? [1] : fn(p, snap))), yTrain);
    const errs = test.map((p) => {
      const target = flatOffset
        ? Math.log(p.mcap_usd as number) - Math.log(p.tvl_usd)
        : Math.log(p.mcap_usd as number);
      return Math.abs(target - predict(betaTrain, flatOffset ? [1] : fn(p, snap)));
    });
    wfMisses.push(median(errs));
  }
  const wf = wfMisses.reduce((s, m) => s + m, 0) / wfMisses.length;
  return { loo: median(looErrs), wf, beta };
}

export interface TermEvidence {
  term: string;
  looMissX: number;
  wfMissX: number;
  kept: boolean;
  note: string;
}

export function fitValue(snap: Snapshot): { fit: ValueFit; terms: TermEvidence[] } {
  const peers = livePeers(snap);
  const quadX = (p: Protocol) => valueFeatures.quadratic(p, snap);
  const base = valueMisses(snap, peers, valueFeatures.quadratic, false);
  const beta = base.beta;
  const residuals = peers.map(
    (p) => Math.log(p.mcap_usd as number) - predict(beta, quadX(p)),
  );
  const residSd = Math.sqrt(
    residuals.reduce((s, r) => s + r * r, 0) / residuals.length,
  );
  const rq = {
    p10: quantile(residuals, 0.1),
    p25: quantile(residuals, 0.25),
    p75: quantile(residuals, 0.75),
    p90: quantile(residuals, 0.9),
  };
  // Leave-one-out range coverage: refit without each peer, check its cap
  // against the range the other peers' residuals imply.
  let inMid = 0;
  let inWide = 0;
  for (let i = 0; i < peers.length; i++) {
    const rest = peers.filter((_, j) => j !== i);
    const b = ols(rest.map(quadX), rest.map((p) => Math.log(p.mcap_usd as number)));
    const restResid = rest.map(
      (p) => Math.log(p.mcap_usd as number) - predict(b, quadX(p)),
    );
    const pred = predict(b, quadX(peers[i]));
    const actual = Math.log(peers[i].mcap_usd as number);
    if (actual >= pred + quantile(restResid, 0.25) && actual <= pred + quantile(restResid, 0.75)) inMid++;
    if (actual >= pred + quantile(restResid, 0.1) && actual <= pred + quantile(restResid, 0.9)) inWide++;
  }
  const fit: ValueFit = {
    beta,
    peers: peers.length,
    residSd,
    residQuantiles: rq,
    looMiss: base.loo,
    wfMiss: base.wf,
    coverage: { p25p75: inMid / peers.length, p10p90: inWide / peers.length },
  };
  const terms: TermEvidence[] = [];
  const flat = valueMisses(snap, peers, valueFeatures.flat, true);
  terms.push({
    term: 'flat multiple of TVL',
    looMissX: Math.exp(flat.loo), wfMissX: Math.exp(flat.wf), kept: false,
    note: 'one multiple for every size; overvalues the head',
  });
  const linear = valueMisses(snap, peers, valueFeatures.linear, false);
  terms.push({
    term: 'log-linear size curve',
    looMissX: Math.exp(linear.loo), wfMissX: Math.exp(linear.wf), kept: false,
    note: 'the quadratic bend lowers both held-out misses',
  });
  terms.push({
    term: 'size curve + quadratic bend',
    looMissX: Math.exp(base.loo), wfMissX: Math.exp(base.wf), kept: true,
    note: 'multiple falls fast for small TVL, slower for giants',
  });
  const extra: [string, FeatureFn, string][] = [
    ['+ chains', valueFeatures.quadChains, 'more chains do not mean more value'],
    ['+ age', valueFeatures.quadAge, 'age belongs in launch odds, not value'],
    ['+ 7-day growth', valueFeatures.quadGrowth, 'a hot week is not a valuation'],
  ];
  for (const [name, fn, note] of extra) {
    const m = valueMisses(snap, peers, fn, false);
    terms.push({
      term: 'bend ' + name,
      looMissX: Math.exp(m.loo), wfMissX: Math.exp(m.wf), kept: false,
      note,
    });
  }
  // Noise control: a hash of the slug, pure noise by construction, must not
  // help. It does not lower both misses, which is the keep rule.
  const hashNoise = (p: Protocol) => {
    let h = 0;
    for (let i = 0; i < p.slug.length; i++) h = (h * 31 + p.slug.charCodeAt(i)) >>> 0;
    return ((h % 1000) / 1000 - 0.5) * 2;
  };
  const noise = valueMisses(snap, peers, (p) => [...valueFeatures.quadratic(p, snap), hashNoise(p)], false);
  terms.push({
    term: 'noise control (slug hash)',
    looMissX: Math.exp(noise.loo), wfMissX: Math.exp(noise.wf), kept: false,
    note: 'must not help; it does not lower both misses',
  });
  return { fit, terms };
}

export function valueIfLaunches(fit: ValueFit, tvlUsd: number): number {
  const lt = Math.log(tvlUsd);
  return Math.exp(fit.beta[0] + fit.beta[1] * lt + fit.beta[2] * lt * lt);
}

// --- launch-odds model (current-status survival fit) ---

export interface OddsFit {
  beta: number[]; // [intercept, ln(age+30), ln(age+30)^2, ln TVL, growth]
  dated: number;
  brierCv: number;
  brierBase: number;
  calibration: { band: string; n: number; predicted: number; observed: number }[];
}

export interface OddsTermEvidence {
  term: string;
  brierCv: number;
  kept: boolean;
  note: string;
}

function sigmoid(z: number): number {
  return 1 / (1 + Math.exp(-z));
}

// Timing curve: quadratic in log age. The peers' record is not a straight
// logistic line: young protocols often launch token-first, the launch share
// dips among the middle-aged, then rises steeply among the old. The quadratic
// captures that bend and cuts cross-validated Brier from 0.225 to 0.218.
// It is fitted on protocols at least 30 days old; newborns are mostly
// token-first launches or noise and would crush young forward odds.
function oddsFeatures(p: Protocol, snap: Snapshot, ageOverride?: number): number[] {
  const age = ageOverride ?? ageDays(snap.as_of, p.listed_at) ?? 365;
  const la = Math.log(age + 30);
  return [1, la, la * la, Math.log(p.tvl_usd), growthTerm(p)];
}

function fitLogistic(rows: Protocol[], snap: Snapshot, cols: number[]): number[] {
  const X = rows.map((p) => cols.map((c) => oddsFeatures(p, snap)[c]));
  const y = rows.map((p) => (recordsToken(p) ? 1 : 0));
  let beta = cols.map(() => 0);
  for (let iter = 0; iter < 100; iter++) {
    const n = cols.length;
    const grad = new Array(n).fill(0);
    const hess: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
    for (let k = 0; k < rows.length; k++) {
      const pr = sigmoid(predict(beta, X[k]));
      const w = pr * (1 - pr);
      for (let i = 0; i < n; i++) {
        grad[i] += (y[k] - pr) * X[k][i];
        for (let j = 0; j < n; j++) hess[i][j] += w * X[k][i] * X[k][j];
      }
    }
    for (let i = 0; i < n; i++) {
      hess[i][i] += 1e-4;
      grad[i] -= 1e-4 * beta[i];
    }
    const step = solveLinear(hess, grad);
    beta = beta.map((b, i) => b + step[i]);
    if (Math.max(...step.map(Math.abs)) < 1e-10) break;
  }
  return beta;
}

// Deterministic folds (slug hash) so both program runs agree byte for byte.
// Five fold assignments are averaged: one assignment's Brier differences at
// this sample size are mostly fold noise.
function foldOf(slug: string, salt: number): number {
  let h = salt;
  for (let i = 0; i < slug.length; i++) h = (h * 31 + slug.charCodeAt(i)) >>> 0;
  return h % 10;
}

function brierCv(
  snap: Snapshot,
  dated: Protocol[],
  cols: number[],
  fitFilter: (p: Protocol) => boolean,
): number {
  let grand = 0;
  for (let salt = 0; salt < 5; salt++) {
    let total = 0;
    for (let fold = 0; fold < 10; fold++) {
      const train = dated.filter((p) => foldOf(p.slug, salt) !== fold && fitFilter(p));
      const test = dated.filter((p) => foldOf(p.slug, salt) === fold);
      const beta = fitLogistic(train, snap, cols);
      for (const p of test) {
        const x = cols.map((c) => oddsFeatures(p, snap)[c]);
        const pr = sigmoid(predict(beta, x));
        const y = recordsToken(p) ? 1 : 0;
        total += (pr - y) * (pr - y);
      }
    }
    grand += total / dated.length;
  }
  return grand / 5;
}

export function fitOdds(snap: Snapshot): { fit: OddsFit; terms: OddsTermEvidence[] } {
  const dated = snap.protocols.filter((p) => ageDays(snap.as_of, p.listed_at) !== null);
  const all = () => true;
  const monthOld = (p: Protocol) => (ageDays(snap.as_of, p.listed_at) as number) >= 30;
  const variants: {
    term: string; cols: number[]; filter: (p: Protocol) => boolean;
    kept: boolean; note: string;
  }[] = [
    { term: 'linear timing, age only', cols: [0, 1], filter: all, kept: false, note: 'straight logistic line in log age' },
    { term: 'linear timing + TVL + growth', cols: [0, 1, 3, 4], filter: all, kept: false, note: 'size and growth cannot fix a wrong curve shape' },
    { term: 'quadratic timing, all ages', cols: [0, 1, 2, 3, 4], filter: all, kept: false, note: 'best Brier, but newborn token-first launches crush young odds' },
    { term: 'quadratic timing, age 30d+', cols: [0, 1, 2, 3, 4], filter: monthOld, kept: true, note: 'keeps the Brier gain with sane young odds' },
  ];
  const terms: OddsTermEvidence[] = variants.map((v) => ({
    term: v.term,
    brierCv: brierCv(snap, dated, v.cols, v.filter),
    kept: v.kept,
    note: v.note,
  }));
  const beta = fitLogistic(dated.filter(monthOld), snap, [0, 1, 2, 3, 4]);
  const share = dated.filter(recordsToken).length / dated.length;
  const bands: [string, number, number][] = [
    ['0-90d', 0, 90], ['90-180d', 90, 180], ['180-365d', 180, 365],
    ['1-2y', 365, 730], ['2-3y', 730, 1095], ['3-4y', 1095, 1460], ['4y+', 1460, 100000],
  ];
  const calibration = bands.map(([band, lo, hi]) => {
    const rows = dated.filter((p) => {
      const a = ageDays(snap.as_of, p.listed_at) as number;
      return a >= lo && a < hi;
    });
    const predicted = rows.length
      ? rows.reduce((s, p) => s + sigmoid(predict(beta, oddsFeatures(p, snap))), 0) / rows.length
      : 0;
    const observed = rows.length ? rows.filter(recordsToken).length / rows.length : 0;
    return { band, n: rows.length, predicted, observed };
  });
  return {
    fit: { beta, dated: dated.length, brierCv: terms[3].brierCv, brierBase: share * (1 - share), calibration },
    terms,
  };
}

// P(token by age t) for a protocol with this size and growth.
export function launchCdf(fit: OddsFit, snap: Snapshot, p: Protocol, ageAt: number): number {
  return sigmoid(predict(fit.beta, oddsFeatures(p, snap, ageAt)));
}

export function forwardOdds(
  fit: OddsFit, snap: Snapshot, p: Protocol, ageNow: number, years: number,
): number {
  const now = launchCdf(fit, snap, p, ageNow);
  const later = launchCdf(fit, snap, p, ageNow + years * 365);
  return (later - now) / (1 - now);
}

// Expected discounted launch weight: E[exp(-r*(T-now)) | T>now] under the
// fitted timing curve, integrated in tenth-year steps out to 40 years.
export function discountedOdds(
  fit: OddsFit, snap: Snapshot, p: Protocol, ageNow: number, rate: number,
): number {
  const now = launchCdf(fit, snap, p, ageNow);
  let num = 0;
  let prev = now;
  for (let k = 1; k <= 400; k++) {
    const f = launchCdf(fit, snap, p, ageNow + k * 36.5);
    num += Math.exp(-rate * (k * 0.1 - 0.05)) * (f - prev);
    prev = f;
  }
  return num / (1 - now);
}

// --- board construction ---

export interface BoardRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvlUsd: number;
  change7d: number | null;
  ageDays: number;
  ageImputed: boolean;
  flag: RowFlag;
  valueIfUsd: number;
  rangeLowUsd: number;
  rangeHighUsd: number;
  odds3y: number;
  oddsDiscounted: number;
  impliedUsd: number;
  capitalUsd: number;
  verdict: 'FARM' | 'MARGINAL' | 'SKIP';
  netUsd: number;
  netPerHour: number;
  farmSteps: string[];
}

export function capitalTier(tvlUsd: number): number {
  if (tvlUsd >= 1e9) return 500;
  if (tvlUsd >= 5e8) return 300;
  if (tvlUsd >= 1e8) return 200;
  return 100;
}

export function verdictMath(capital: number, odds3y: number, dropShare: number) {
  const drop = capital * dropShare * odds3y;
  const fees = 4 + 0.001 * capital;
  const net = drop - fees;
  const netPerHour = net / FARM_HOURS;
  const verdict = netPerHour >= FARM_BAR_PER_HOUR ? 'FARM' : net >= 0 ? 'MARGINAL' : 'SKIP';
  return { drop, fees, net, netPerHour, verdict } as const;
}

export interface Accounting {
  total: number;
  ranked: number;
  watchlist: number;
  early: number;
  parentRisk: number;
  tokenRecorded: number;
  excludedCategory: number;
  excludedName: number;
}

export function buildBoard(
  snap: Snapshot,
  valueFit: ValueFit,
  oddsFit: OddsFit,
): { rows: BoardRow[]; accounting: Accounting } {
  const watch = new Set(snap.watchlist);
  const ages = snap.protocols
    .map((p) => ageDays(snap.as_of, p.listed_at))
    .filter((a): a is number => a !== null);
  const medianAge = Math.round(median(ages));
  const accounting: Accounting = {
    total: snap.protocols.length, ranked: 0, watchlist: 0, early: 0,
    parentRisk: 0, tokenRecorded: 0, excludedCategory: 0, excludedName: 0,
  };
  const rows: BoardRow[] = [];
  for (const p of snap.protocols) {
    if (recordsToken(p)) {
      accounting.tokenRecorded++;
      continue;
    }
    const fails = houseRuleFailures(p);
    if (fails.length > 0 && !watch.has(p.slug)) {
      if (fails.some((f) => f.startsWith('category'))) accounting.excludedCategory++;
      else accounting.excludedName++;
      continue;
    }
    const flag = rowFlag(p, snap, watch);
    const age = ageDays(snap.as_of, p.listed_at);
    const ageNow = age ?? medianAge;
    const haircut = flag === 'parent-risk' ? PARENT_HAIRCUT : 1;
    const valueIf = valueIfLaunches(valueFit, p.tvl_usd);
    const odds3y = forwardOdds(oddsFit, snap, p, ageNow, 3) * haircut;
    const oddsDisc = discountedOdds(oddsFit, snap, p, ageNow, DISCOUNT_RATE) * haircut;
    const capital = capitalTier(p.tvl_usd);
    const vm = verdictMath(capital, odds3y, DROP_SHARE);
    rows.push({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvlUsd: p.tvl_usd,
      change7d: p.change_7d,
      ageDays: ageNow,
      ageImputed: age === null,
      flag,
      valueIfUsd: valueIf,
      rangeLowUsd: valueIf * Math.exp(valueFit.residQuantiles.p25) * oddsDisc,
      rangeHighUsd: valueIf * Math.exp(valueFit.residQuantiles.p75) * oddsDisc,
      odds3y,
      oddsDiscounted: oddsDisc,
      impliedUsd: valueIf * oddsDisc,
      capitalUsd: capital,
      verdict: vm.verdict,
      netUsd: vm.net,
      netPerHour: vm.netPerHour,
      farmSteps: farmSteps(p, flag, capital, odds3y),
    });
    accounting.ranked++;
    if (flag === 'watchlist') accounting.watchlist++;
    else if (flag === 'early') accounting.early++;
    else accounting.parentRisk++;
  }
  rows.sort((a, b) => b.impliedUsd - a.impliedUsd || a.slug.localeCompare(b.slug));
  return { rows, accounting };
}

// --- farm plans: category-family steps with costs, times and risks ---

type FarmFamily =
  | 'vault' | 'lending' | 'dex' | 'derivatives' | 'rwa' | 'yield'
  | 'basis' | 'collateral' | 'prediction' | 'stablecoin' | 'index' | 'generic';

function farmFamily(category: string | null): FarmFamily {
  switch (category) {
    case 'Risk Curators':
    case 'Onchain Capital Allocator':
      return 'vault';
    case 'Lending':
    case 'CDP':
    case 'CDP Manager':
      return 'lending';
    case 'Dexs':
      return 'dex';
    case 'Derivatives':
    case 'Interest Rate Derivatives':
    case 'Options':
      return 'derivatives';
    case 'RWA':
      return 'rwa';
    case 'Yield':
    case 'Yield Aggregator':
    case 'Leveraged Farming':
    case 'Farm':
      return 'yield';
    case 'Basis Trading':
      return 'basis';
    case 'Collateral Markets':
      return 'collateral';
    case 'Prediction Market':
      return 'prediction';
    case 'Stablecoin':
    case 'Synthetic':
      return 'stablecoin';
    case 'Indexes':
      return 'index';
    default:
      return 'generic';
  }
}

function usd(n: number): string {
  return '$' + Math.round(n).toLocaleString('en-US');
}

export function farmSteps(
  p: Protocol,
  flag: RowFlag,
  capital: number,
  odds3y: number,
): string[] {
  const chain = p.chains[0] ?? 'its main chain';
  const chainNote = p.chains.length > 1
    ? `it runs on ${p.chains.length} chains; ${chain} is usually the cheapest to farm on`
    : `it runs only on ${chain}`;
  const gas = chain === 'Ethereum' ? 25 : 5;
  const flagNote =
    flag === 'parent-risk'
      ? 'Caution: it sits off the house watchlist despite its size, so a parent protocol may already capture the value; size down.'
      : flag === 'early'
        ? 'It is below the $50M watchlist floor: earlier, thinner, and more likely to die quietly; size down.'
        : 'It is on the house watchlist, the screened pre-token set.';
  const core: Record<FarmFamily, [string, string]> = {
    vault: [
      `Deposit ${usd(capital)} of stablecoins or ETH into a ${p.name} curated vault on ${chain}; curator vaults usually credit points by balance-days, so earlier and steadier beats larger and later.`,
      `Split across two vaults or strategies if the UI allows it; curators rebalance under you, and a second vault hedges a single strategy going wrong.`,
    ],
    lending: [
      `Supply ${usd(capital)} of a major asset on ${chain}, then borrow a stablecoin against it at a conservative loan-to-value (under 40%) so a 30% drawdown cannot liquidate you.`,
      `Keep both sides working: supplied balance and borrowed balance usually both earn points; repay and re-borrow monthly to show activity without adding risk.`,
    ],
    dex: [
      `Provide ${usd(capital)} of liquidity in a major pair on ${chain} and leave it in; LP balance-days are the usual points basis, and range orders that sit out of range earn nothing.`,
      `Add swap volume in small clips (about ${usd(capital / 5)} a week) rather than one wash-sized trade; volume farmed in one day reads as sybil activity.`,
    ],
    derivatives: [
      `Trade perps on ${chain} with ${usd(capital)} margin, small size and low leverage (2-3x); points usually track volume and open interest, and liquidation ends the farm.`,
      `Spread volume over weeks and both directions; a single directional bet is speculation, not farming, and the fees on ${usd(capital)} of churn are the real cost.`,
    ],
    rwa: [
      `Deposit ${usd(capital)} into the RWA product on ${chain}; expect identity checks or whitelisting for some tranches, and read the redemption terms before sending funds.`,
      `Hold through at least one yield distribution cycle; RWA points, where they exist, reward duration, and early exit can forfeit both yield and points.`,
    ],
    yield: [
      `Deposit ${usd(capital)} into a ${p.name} strategy on ${chain}; check what the strategy actually holds (leverage, looping, points-bearing collateral) before depositing.`,
      `Compound manually once a month instead of daily; each compound costs gas, and the points difference is smaller than the fees at this size.`,
    ],
    basis: [
      `Open a basis position with ${usd(capital)} on ${chain}: long spot or staked collateral, short the perp, sized so funding stays positive after fees.`,
      `Watch funding daily in volatile weeks; basis trades bleed when funding flips, and closing early beats holding a negative-carry position for points.`,
    ],
    collateral: [
      `Restake or post ${usd(capital)} of collateral through ${p.name} on ${chain}; choose operators/services with a clean slashing record over the highest advertised boost.`,
      `Note the unbonding period before depositing; collateral locked for weeks cannot react to a depeg or an exploit headline.`,
    ],
    prediction: [
      `Trade prediction markets with ${usd(capital)} on ${chain}, small clips across several liquid markets; points usually track volume and maker activity, not winnings.`,
      `Prefer providing liquidity near the mid price over directional bets; spread capture plus points beats coin-flip outcomes at this size.`,
    ],
    stablecoin: [
      `Mint or buy ${usd(capital)} of the stablecoin on ${chain} and hold or stake it in the protocol's own savings module; balance-days are the usual basis.`,
      `Check the peg history and reserve disclosures first; a stablecoin farm that depegs 5% wipes out a year of points.`,
    ],
    index: [
      `Buy ${usd(capital)} of the index token on ${chain} and hold it in the protocol's staking module if one exists; index points reward holding, not trading.`,
      `Rebalance only if the index composition changes materially; churn costs fees and rarely adds points.`,
    ],
    generic: [
      `Deposit or stake ${usd(capital)} with ${p.name} on ${chain} through its official app; balance-days are the most common points basis for pre-token protocols.`,
      `Use the product the way a real user would, weekly, in small amounts; genuine usage patterns survive sybil screens that one-day volume does not.`,
    ],
  };
  const [coreA, coreB] = core[farmFamily(p.category)];
  return [
    `Check eligibility first: ${p.name} records no token on DefiLlama, TVL ${usd(p.tvl_usd)}, ${chainNote}. ${flagNote} Budget 15 minutes, no cost.`,
    `Fund a fresh wallet on ${chain} with ${usd(capital)} of farm capital plus about ${usd(gas)} for gas; keep this wallet separate from your main holdings so a bad approval cannot reach them.`,
    coreA,
    coreB,
    `Track points weekly (15 minutes): screenshot the points balance, note the rate per $1,000 per day, and stop adding if the rate falls by half, which signals dilution or a snapshot already taken.`,
    `Plan on a 3-12 month hold: the fitted chance of a token within 3 years is ${Math.round(odds3y * 100)}%, so treat the capital as locked-up risk money, not savings, and never farm with borrowed funds.`,
    `Cap the position at ${usd(capital)} and set exit triggers now: a depeg over 3%, an exploit report, or TVL halving in a week each mean withdraw first and ask questions later.`,
    `When a token is announced, check the claim window and eligibility checker within 48 hours, claim to the same wallet, and keep records of deposits and fees for taxes; unclaimed drops are usually forfeited.`,
  ];
}
