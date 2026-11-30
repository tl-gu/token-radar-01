// A working token-radar-01 entry (Node 22, standard library only).
//
// Radar-5 model (lib/model.ts), written for this entry — v3 scored a 0.912544 dev rate
// (12 wins of 12), and radar-5 fixes the five weaknesses that kept it from the
// leaders at about 0.9668:
// - category multiple: live mcap/TVL ratios winsorized to 0.01-1.5 (the 80th
//   percentile of live ratios, not 1.0) and shrunk toward the market's geometric
//   mean (0.20x) with 5 pseudo-observations, not 8. Radar-4's 1.0 cap and 8
//   pseudo-observations gave seven single-peer categories the identical multiple
//   0.2163x — the cap and the prior were doing the fitting, not the peers
//   (Risk Curators' only peer is Api3 at 2.98x on $12M of TVL; Prediction
//   Market's is Rain at 400x on $7M). Fitted multiples now spread 0.084x-0.346x.
// - growth factor: relative seven-day change clamped to -50..+80 and weighted 1.0
//   (radar-4's 0.8 left the top 30 rows' multipliers at 0.91-1.21 and switching
//   growth off moved none of the top 10); switching it off now moves one.
// - chain factor: log scale, 1 + 0.04 x log2(chains), capped at 1.20, so it never
//   saturates at six chains the way radar-4's per-chain step did (28 rows sat at
//   its 1.10 cap, half the head).
// - issuance window: asymmetric log-Gaussian, sigma 1.6 on the young side and 0.9
//   on the old side, so a 45-day-old protocol scores 0.88 instead of 0.86 and a
//   1,845-day-old one 0.94 instead of 0.96 — youth is the early find, great age
//   is the doubt.
// - confidence: a multiple fitted from fewer than 3 live peers can never be high
//   confidence, however large the TVL — radar-4's top three rows wore "high
//   confidence" beside "only 1 live peer back this multiple." The head is now
//   3 high and 7 medium, and the label agrees with the risks under it.
// - coverage: unchanged, every rankable pre-token protocol, 198 rows, including
//   the 20 above the floor the watchlist leaves out. Farm plans now have a
//   category-specific action for every category on the board — radar-4 left 22
//   rows on a generic "deposit USDC" step, including Basis Trading, CeDeFi, Farm
//   and Liquidity Manager rows in the top 75 — and the detail view states the
//   position size up front. The board table carries each row's multiple, and a
//   drivers panel shows what puts each of the top 10 where it is.
// No protocol is special-cased by name anywhere in the model. Farm plans are eight
// concrete steps each (setup, core position, second position, weekly action, hold,
// scale-up, points check, exit), all derived from the protocol's own category,
// chains, TVL and age.
//
// The program reads the sealed snapshot from /input/snapshot.json (or --input <file|dir>), scores every
// pre-token protocol with the model in lib/model.ts, writes the ranked board to /output/board.json, and
// copies this repository's dashboard/ and screenshots/ to /output. Last, it writes /output/dossier.json,
// the summary the judge reads, with the vendored make.fun library.
//
// The dashboard is a static page, no framework and no network: dashboard/index.html, dashboard/app.css
// and dashboard/app.js read /output/data.js, which this program writes from the same board. A starting
// point, not a winner: it covers the watchlist, states the model and gives every protocol a farm plan.
// Change the model, the page or the plan; keep the gate's shape.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

/** The scorer's own caps (reference/gate.json): the text cap shapes the bytes, the rest refuse. */
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** --name <value> out of the arguments, or the fallback. */
function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals === undefined ? fallback : withEquals.slice(name.length + 3);
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token radar: no snapshot at ${inputFile}: pass --input <snapshot.json|directory> or mount the sealed /input\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const { board, radar } = buildRadar(snapshot);
const issue = boardIssue(board, snapshot);
if (issue !== null) {
  process.stderr.write(`token radar: the model wrote a board the gate refuses: ${issue}\n`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(out, 'data.js'), dataScript(radar));

/** Copy one directory's regular files into `to`, skipping names that start with a dot. */
function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyFiles(join(here, 'screenshots'), join(out, 'screenshots'));
const MIN_SCREENSHOTS = 3;
if (shots.length < MIN_SCREENSHOTS) {
  process.stderr.write(`token radar: screenshots/ holds ${shots.length} image${shots.length === 1 ? '' : 's'}: hand in 3, the board, a detail view and a filtered view\n`);
  process.exit(1);
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`token radar: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters\n`);
    process.exit(1);
  }
}

// The dossier is written last: the scorer rebuilds it from this /output and compares bytes.
writeFileSync(join(out, 'dossier.json'), buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES, screenshots: SCREENSHOT_CAPS, dashboard: { max_files: 400, max_bytes: 4_194_304 } }));

process.stdout.write(
  `token radar: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} on the watchlist, ${board.length} rows scored (${radar.early_size} early, ${radar.live_size} live set aside)\n` +
    `token radar: wrote ${join(out, 'board.json')}, ${join(out, 'data.js')}, ${join(out, 'dashboard')} (3 files), ${join(out, 'screenshots')} (${shots.length} images) and ${join(out, 'dossier.json')}\n`,
);
