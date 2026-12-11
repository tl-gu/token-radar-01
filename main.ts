// main.ts — token launch radar entry (v6).
//
// Reads the sealed snapshot, fits the value and launch-odds models from the
// snapshot's own record (see lib/model.ts), ranks every pre-token protocol
// that passes the house name/category rules, and writes:
//   board.json    ranked rows with implied values and farm plans
//   data.js       everything the dashboard renders, coefficients included so
//                 the page can recompute every row and check it against
//                 board.json in front of the reader
//   dashboard/    the static page, copied as-is
//   screenshots/  staged renders of the page, copied as-is
//   dossier.json  buildDossier over the output directory
// Deterministic: no clock, no randomness; two runs write identical bytes.

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-board.ts';
import {
  DISCOUNT_RATE, DROP_SHARE, FARM_BAR_PER_HOUR, FARM_HOURS, PARENT_HAIRCUT,
  buildBoard, fitOdds, fitValue, livePeers,
} from './lib/model.ts';
import type { Snapshot } from './lib/model.ts';

const here = dirname(fileURLToPath(import.meta.url));

function argValue(flag: string): string | null {
  const i = process.argv.indexOf(flag);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : null;
}

const inputPath = argValue('--input') ?? '/input/snapshot.json';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const snap = JSON.parse(readFileSync(inputPath, 'utf8')) as Snapshot;
const { fit: valueFit, terms: valueTerms } = fitValue(snap);
const { fit: oddsFit, terms: oddsTerms } = fitOdds(snap);
const { rows, accounting } = buildBoard(snap, valueFit, oddsFit);

// board.json: whole-dollar implied values, non-increasing with rank. Rounding
// can only tie neighbours, never invert them, once each row is clamped to the
// row above it.
let ceiling = Number.POSITIVE_INFINITY;
const boardRows = rows.map((row, i) => {
  const implied = Math.max(1, Math.min(ceiling, Math.round(row.impliedUsd)));
  ceiling = implied;
  return {
    slug: row.slug,
    name: row.name,
    rank: i + 1,
    implied_value_usd: implied,
    farm_steps: row.farmSteps,
    category: row.category,
    flag: row.flag,
    tvl_usd: row.tvlUsd,
    odds_3y: Number(row.odds3y.toFixed(4)),
    verdict: row.verdict,
  };
});

mkdirSync(outputDir, { recursive: true });
writeFileSync(
  join(outputDir, 'board.json'),
  JSON.stringify({ rows: boardRows }, null, 1) + '\n',
);

const peers = livePeers(snap)
  .map((p) => ({
    name: p.name,
    category: p.category,
    tvl: p.tvl_usd,
    mcap: p.mcap_usd as number,
    multiple: (p.mcap_usd as number) / p.tvl_usd,
  }))
  .sort((a, b) => b.tvl - a.tvl);

const data = {
  meta: {
    asOf: snap.as_of,
    source: snap.source,
    floorUsd: snap.floor_usd,
    boardTotalImplied: boardRows.reduce((s, r) => s + r.implied_value_usd, 0),
    ranked: rows.length,
  },
  coef: {
    valueBeta: valueFit.beta,
    oddsBeta: oddsFit.beta,
    residQuantiles: valueFit.residQuantiles,
    discountRate: DISCOUNT_RATE,
    dropShare: DROP_SHARE,
    parentHaircut: PARENT_HAIRCUT,
    farmHours: FARM_HOURS,
    farmBarPerHour: FARM_BAR_PER_HOUR,
  },
  evidence: {
    value: {
      peers: valueFit.peers,
      residSd: valueFit.residSd,
      looMissX: Math.exp(valueFit.looMiss),
      wfMissX: Math.exp(valueFit.wfMiss),
      coverage: valueFit.coverage,
      terms: valueTerms,
    },
    odds: {
      dated: oddsFit.dated,
      brierCv: oddsFit.brierCv,
      brierBase: oddsFit.brierBase,
      calibration: oddsFit.calibration,
      terms: oddsTerms,
    },
  },
  accounting,
  rows: rows.map((row, i) => ({
    rank: i + 1,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl: row.tvlUsd,
    ch7: row.change7d,
    age: row.ageDays,
    ageImputed: row.ageImputed,
    flag: row.flag,
    valueIf: row.valueIfUsd,
    rangeLow: row.rangeLowUsd,
    rangeHigh: row.rangeHighUsd,
    odds3y: row.odds3y,
    oddsDisc: row.oddsDiscounted,
    implied: boardRows[i].implied_value_usd,
    capital: row.capitalUsd,
    verdict: row.verdict,
    net: row.netUsd,
    netPerHour: row.netPerHour,
    steps: row.farmSteps,
  })),
  peers,
};

writeFileSync(
  join(outputDir, 'data.js'),
  'window.RADAR = ' + JSON.stringify(data) + ';\n',
);

// Copy the dashboard and screenshots into the output, then build the dossier
// from exactly what was written there.
function copyTree(from: string, to: string): void {
  mkdirSync(to, { recursive: true });
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const src = join(from, entry.name);
    const dst = join(to, entry.name);
    if (entry.isDirectory()) copyTree(src, dst);
    else if (entry.isFile()) copyFileSync(src, dst);
  }
}

for (const dir of ['dashboard', 'screenshots']) {
  const src = join(here, dir);
  if (existsSync(src)) copyTree(src, join(outputDir, dir));
}

const dossier = buildDossier(outputDir, { text_max_bytes: 65536 });
writeFileSync(join(outputDir, 'dossier.json'), dossier);

const head = boardRows.slice(0, 5)
  .map((r) => `#${r.rank} ${r.name} $${(r.implied_value_usd / 1e6).toFixed(1)}M`)
  .join(' · ');
console.log(`ranked ${rows.length} rows (watchlist ${accounting.watchlist}/${snap.watchlist.length}, ` +
  `early ${accounting.early}, parent-risk ${accounting.parentRisk})`);
console.log(`value fit: ${valueFit.peers} peers, LOO x${Math.exp(valueFit.looMiss).toFixed(2)}, ` +
  `WF x${Math.exp(valueFit.wfMiss).toFixed(2)}; odds Brier CV ${oddsFit.brierCv.toFixed(4)} ` +
  `vs base ${oddsFit.brierBase.toFixed(4)}`);
console.log('head: ' + head);
console.log(`wrote board.json, data.js, dossier.json (${dossier.length} bytes) to ${outputDir}`);
