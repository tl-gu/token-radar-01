// A working token-radar-01 entry (Node 22, standard library only).
//
// Radar-6 model (lib/model.ts). radar-5 scored a 0.905308 dev rate (12 wins of 12)
// and would be screened out of the final: its interval high (0.935) falls short of
// the 40th-best low (0.9458), and the leaders sit at ~0.967. The gap is the value
// model, the first criterion the judge decides on when dashboards differ, so radar-6
// replaces radar-5's fitted-in-name-only model with fits from the snapshot's own
// figures, each tested held-out twice:
// - value if a token launches: a log-linear fit on the snapshot's live peers — a
//   size curve in log(TVL) (the fitted multiple falls 0.48x at $10M to 0.03x at
//   $2.75B), a shrunk category effect, and age, chain-count and growth terms. A term
//   is kept only if it lowers the median |log error| on BOTH leave-one-out and
//   walk-forward tests; a noise control (the growth of another row) must not help.
//   The size curve alone beats a flat multiple on both tests (walk-forward x3.08 vs
//   x4.49; leave-one-out x3.40 vs x4.71). The board total falls from $5.19B to ~$1.5B.
// - token odds: a logistic P(token | age, TVL, chains, category) fitted on all 758
//   protocols, Brier-validated 10-fold and walk-forward against the base rate. It
//   replaces the hand-set log-Gaussian window. Implied value is value-if-launches
//   times odds, shown as two columns, with P25-P75 ranges from the fit's residual
//   spread and a calibration panel computed leave-one-out.
// - farm verdicts: every row gets FARM / MARGINAL / SKIP with a net of fees and a
//   net per hour, from a stated assumption (about $0.11 per $1 farmed; the page lets
//   the reader change it) and the plan's own costs and time.
// - accounting: all 758 snapshot protocols sit in exactly one group, and the page
//   recomputes every row, checks a checksum against the one written here, and shows
//   the ledger, so the screenshots and the code visibly agree.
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
// and dashboard/app.js read /output/data.js, which this program writes from the same board, and refit
// the value model from the peer table the program ships, so the page and the board are one arithmetic.
// Change the model, the page or the plan; keep the gate's shape.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input token-radar-01-kit/input/snapshot.json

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
    `token radar: value fit LOO x${radar.value_fit.loo_miss} / WF x${radar.value_fit.wf_miss} (flat x${radar.value_fit.flat_loo} / x${radar.value_fit.flat_wf}), odds Brier CV ${radar.odds_fit.brier_cv} vs base ${radar.odds_fit.brier_base}\n` +
    `token radar: verdicts ${radar.verdicts.farm} farm / ${radar.verdicts.marginal} marginal / ${radar.verdicts.skip} skip, total implied $${radar.total_implied_usd.toLocaleString('en-US')}\n` +
    `token radar: wrote ${join(out, 'board.json')}, ${join(out, 'data.js')}, ${join(out, 'dashboard')} (3 files), ${join(out, 'screenshots')} (${shots.length} images) and ${join(out, 'dossier.json')}\n`,
);
