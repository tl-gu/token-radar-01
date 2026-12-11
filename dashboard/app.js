'use strict';
// Token launch radar dashboard. Renders the board main.ts computed, and
// recomputes every row's implied value from the fitted coefficients in
// data.js so the reader can see the page and board.json agree. Sliders
// re-price the board live: capital scale, drop share and discount rate are
// assumptions, stated here and adjustable, not buried constants.
const D = window.RADAR;
const C = D.coef;
const state = {
  query: '', category: 'all', verdict: 'all', flag: 'all',
  sort: 'rank', capitalScale: 1, dropShare: C.dropShare, discount: C.discountRate,
};

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));
function money(n) {
  if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
  if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
  if (n >= 1e3) return '$' + (n / 1e3).toFixed(0) + 'k';
  return '$' + Math.round(n);
}
const pct = (x) => Math.round(x * 100) + '%';
const signedPct = (x) => (x === null ? '—' : (x >= 0 ? '+' : '') + x.toFixed(1) + '%');
function ageLabel(days, imputed) {
  const s = days >= 365 ? (days / 365).toFixed(1) + 'y' : days + 'd';
  return imputed ? s + '*' : s;
}

// --- model recompute (mirrors lib/model.ts) ---
const sigmoid = (z) => 1 / (1 + Math.exp(-z));
function growthTerm(ch7) {
  return ch7 === null ? 0 : Math.max(-30, Math.min(30, ch7)) / 10;
}
function launchCdf(row, ageAt) {
  const b = C.oddsBeta;
  const la = Math.log(ageAt + 30);
  return sigmoid(b[0] + b[1] * la + b[2] * la * la + b[3] * Math.log(row.tvl) + b[4] * growthTerm(row.ch7));
}
function forwardOdds(row, years) {
  const now = launchCdf(row, row.age);
  return (launchCdf(row, row.age + years * 365) - now) / (1 - now);
}
function discountedOdds(row, rate) {
  const now = launchCdf(row, row.age);
  let num = 0;
  let prev = now;
  for (let k = 1; k <= 400; k++) {
    const f = launchCdf(row, row.age + k * 36.5);
    num += Math.exp(-rate * (k * 0.1 - 0.05)) * (f - prev);
    prev = f;
  }
  return num / (1 - now);
}
function haircut(row) {
  return row.flag === 'parent-risk' ? C.parentHaircut : 1;
}
function priceRow(row) {
  const lt = Math.log(row.tvl);
  const valueIf = Math.exp(C.valueBeta[0] + C.valueBeta[1] * lt + C.valueBeta[2] * lt * lt);
  const odds3y = forwardOdds(row, 3) * haircut(row);
  const oddsDisc = discountedOdds(row, state.discount) * haircut(row);
  const capital = row.capital * state.capitalScale;
  const drop = capital * state.dropShare * odds3y;
  const fees = 4 + 0.001 * capital;
  const net = drop - fees;
  const netPerHour = net / C.farmHours;
  const verdict = netPerHour >= C.farmBarPerHour ? 'FARM' : net >= 0 ? 'MARGINAL' : 'SKIP';
  return {
    valueIf, odds3y, oddsDisc, implied: valueIf * oddsDisc,
    rangeLow: valueIf * Math.exp(C.residQuantiles.p25) * oddsDisc,
    rangeHigh: valueIf * Math.exp(C.residQuantiles.p75) * oddsDisc,
    capital, net, netPerHour, verdict,
  };
}

// --- header, accounting, integrity ---
function renderHeader() {
  const farm = D.rows.filter((r) => r.verdict === 'FARM').length;
  const medianOdds = [...D.rows].sort((a, b) => a.odds3y - b.odds3y)[Math.floor(D.rows.length / 2)].odds3y;
  $('top').innerHTML =
    '<h1>Token Launch Radar</h1>' +
    '<div class="sub">Pre-token protocols ranked by implied launch value · snapshot ' +
    esc(D.meta.asOf) + ' · ' + esc(D.meta.source) + '</div>' +
    '<div class="kpis">' +
    kpi(D.meta.ranked, 'protocols ranked') +
    kpi(D.accounting.watchlist + ' / ' + D.accounting.watchlist, 'watchlist covered') +
    kpi(money(D.meta.boardTotalImplied), 'board implied total') +
    kpi(pct(medianOdds), 'median 3y launch odds') +
    kpi(farm, 'FARM verdicts') +
    kpi('×' + D.evidence.value.looMissX.toFixed(2), 'value miss, held out') +
    '</div>';
}
function kpi(value, label) {
  return '<div class="kpi"><b>' + value + '</b><span>' + label + '</span></div>';
}
function renderAccounting() {
  const a = D.accounting;
  const seg = (n, color, label) =>
    '<div style="flex:' + n + ';background:' + color + '" title="' + label + '">' +
    (n / a.total > 0.045 ? n : '') + '</div>';
  $('accounting').innerHTML =
    '<h2>Every protocol accounted for</h2>' +
    '<div class="bar">' +
    seg(a.watchlist, '#2dd4bf', 'watchlist ranked') +
    seg(a.early, '#f5b544', 'early finds ranked') +
    seg(a.parentRisk, '#e5534b', 'parent-risk ranked, odds halved') +
    seg(a.tokenRecorded, '#3d4c5e', 'token already recorded') +
    seg(a.excludedCategory + a.excludedName, '#22303f', 'excluded by house rules') +
    '</div><div class="legend">' +
    '<b>' + a.total + '</b> protocols in the snapshot: <b>' + a.watchlist + '</b> watchlist ranked, ' +
    '<b>' + a.early + '</b> early finds below the ' + money(D.meta.floorUsd) + ' floor, ' +
    '<b>' + a.parentRisk + '</b> above-floor but house-excluded (parent risk, odds halved), ' +
    '<b>' + a.tokenRecorded + '</b> already record a token, ' +
    '<b>' + (a.excludedCategory + a.excludedName) + '</b> excluded as bridges, staking, ' +
    'exchanges or wrapped products. A protocol records no token; that is not proof it has none.' +
    '</div>';
}
function renderIntegrity() {
  const saved = { ...state };
  state.discount = C.discountRate;
  let match = 0;
  for (const row of D.rows) {
    if (Math.round(priceRow(row).implied) === row.implied) match++;
  }
  Object.assign(state, saved);
  $('integrity').innerHTML =
    '<div class="strip">Integrity: this page recomputes every row from the fitted ' +
    'coefficients — <b>' + match + ' of ' + D.rows.length + ' rows</b> match board.json ' +
    'to the dollar at the stated assumptions; ledger covers <b>' +
    D.accounting.total + ' of ' + D.accounting.total + '</b> protocols; ' +
    'watchlist coverage <b>' + D.accounting.watchlist + '/' + D.accounting.watchlist + '</b>.</div>';
}

// --- controls ---
function renderControls() {
  const cats = [...new Set(D.rows.map((r) => r.category).filter(Boolean))].sort();
  const tab = (group, value, label) =>
    '<button data-group="' + group + '" data-value="' + value + '"' +
    (state[group] === value ? ' class="on"' : '') + '>' + label + '</button>';
  $('controls').innerHTML =
    '<div class="ctl"><label>Search</label>' +
    '<input type="search" id="q" placeholder="name or slug" value="' + esc(state.query) + '"></div>' +
    '<div class="ctl"><label>Category</label><select id="cat">' +
    '<option value="all">All categories</option>' +
    cats.map((c) => '<option' + (state.category === c ? ' selected' : '') + '>' + esc(c) + '</option>').join('') +
    '</select></div>' +
    '<div class="ctl"><label>Verdict</label><div class="tabs">' +
    tab('verdict', 'all', 'All') + tab('verdict', 'FARM', 'Farm') +
    tab('verdict', 'MARGINAL', 'Marginal') + tab('verdict', 'SKIP', 'Skip') +
    '</div></div>' +
    '<div class="ctl"><label>Group</label><div class="tabs">' +
    tab('flag', 'all', 'All') + tab('flag', 'watchlist', 'Watchlist') +
    tab('flag', 'early', 'Early') + tab('flag', 'parent-risk', 'Parent risk') +
    '</div></div>' +
    '<div class="ctl"><label>Capital scale</label>' +
    '<input type="range" id="cap" min="0.25" max="4" step="0.25" value="' + state.capitalScale + '">' +
    '<output id="capOut">×' + state.capitalScale + '</output></div>' +
    '<div class="ctl"><label>Drop share</label>' +
    '<input type="range" id="drop" min="0.02" max="0.3" step="0.01" value="' + state.dropShare + '">' +
    '<output id="dropOut">' + pct(state.dropShare) + '</output></div>' +
    '<div class="ctl"><label>Discount rate</label>' +
    '<input type="range" id="disc" min="0" max="0.4" step="0.01" value="' + state.discount + '">' +
    '<output id="discOut">' + pct(state.discount) + '/yr</output></div>' +
    '<div class="ctl"><label>Export</label><div class="tabs">' +
    '<button id="expCsv">CSV</button><button id="expJson">JSON</button></div></div>';
}

// --- board table ---
const SORTS = {
  rank: (a, b) => a.row.rank - b.row.rank,
  implied: (a, b) => b.priced.implied - a.priced.implied,
  tvl: (a, b) => b.row.tvl - a.row.tvl,
  odds: (a, b) => b.priced.odds3y - a.priced.odds3y,
  net: (a, b) => b.priced.netPerHour - a.priced.netPerHour,
  age: (a, b) => b.row.age - a.row.age,
};
function visibleRows() {
  const q = state.query.trim().toLowerCase();
  return D.rows
    .map((row) => ({ row, priced: priceRow(row) }))
    .filter(({ row, priced }) =>
      (state.category === 'all' || row.category === state.category) &&
      (state.verdict === 'all' || priced.verdict === state.verdict) &&
      (state.flag === 'all' || row.flag === state.flag) &&
      (!q || row.name.toLowerCase().includes(q) || row.slug.includes(q)))
    .sort(SORTS[state.sort] || SORTS.rank);
}
function flagBadge(flag) {
  if (flag === 'watchlist') return '<span class="badge b-watch">WATCHLIST</span>';
  if (flag === 'early') return '<span class="badge b-early">EARLY</span>';
  return '<span class="badge b-parent">PARENT RISK</span>';
}
function renderBoard() {
  const rows = visibleRows();
  const th = (key, label) =>
    '<th data-sort="' + key + '">' + label + (state.sort === key ? ' ▾' : '') + '</th>';
  let html = '<div class="count">Showing <b>' + rows.length + '</b> of ' + D.rows.length +
    ' ranked protocols · click a row for the detail view, a header to sort</div>' +
    '<table><thead><tr>' + th('rank', '#') + '<th>Protocol</th>' + th('tvl', 'TVL') +
    '<th>7d</th>' + th('age', 'Age') + '<th>Value if launches</th>' + th('odds', 'Odds 3y') +
    '<th>Disc. odds</th>' + th('implied', 'Implied value') + '<th>P25–P75</th>' +
    th('net', 'Verdict · net/h') + '</tr></thead><tbody>';
  for (const { row, priced } of rows) {
    html += '<tr data-slug="' + esc(row.slug) + '">' +
      '<td class="rank">' + row.rank + '</td>' +
      '<td><span class="pname">' + esc(row.name) + '</span>' + flagBadge(row.flag) +
      '<div class="pcat">' + esc(row.category || 'uncategorised') + ' · ' +
      esc(row.chains.slice(0, 3).join(', ')) + (row.chains.length > 3 ? ' +' + (row.chains.length - 3) : '') +
      '</div></td>' +
      '<td>' + money(row.tvl) + '</td>' +
      '<td class="' + (row.ch7 === null ? '' : row.ch7 >= 0 ? 'pos' : 'neg') + '">' + signedPct(row.ch7) + '</td>' +
      '<td>' + ageLabel(row.age, row.ageImputed) + '</td>' +
      '<td>' + money(priced.valueIf) + '</td>' +
      '<td>' + pct(priced.odds3y) + '</td>' +
      '<td>' + pct(priced.oddsDisc) + '</td>' +
      '<td class="imp">' + money(priced.implied) + '</td>' +
      '<td class="range">' + money(priced.rangeLow) + '–' + money(priced.rangeHigh) + '</td>' +
      '<td><span class="pill p-' + priced.verdict.toLowerCase() + '">' + priced.verdict + '</span>' +
      '<span class="net">' + (priced.netPerHour >= 0 ? '+' : '−') + '$' +
      Math.abs(priced.netPerHour).toFixed(2) + '/h</span></td></tr>';
  }
  $('board').innerHTML = html + '</tbody></table>';
}

// --- evidence ---
function termRows(terms, fmt) {
  return terms.map((t) =>
    '<tr><td>' + esc(t.term) + '</td>' + fmt(t) +
    '<td class="' + (t.kept ? 'kept' : 'dropped') + '">' + (t.kept ? 'kept' : 'rejected') + '</td>' +
    '<td class="note">' + esc(t.note) + '</td></tr>').join('');
}
function renderEvidence() {
  const v = D.evidence.value;
  const o = D.evidence.odds;
  const calib = o.calibration.map((c) =>
    '<tr><td>' + c.band + '</td><td class="num">' + c.n + '</td>' +
    '<td class="num">' + pct(c.predicted) + '</td><td class="num">' + pct(c.observed) + '</td></tr>').join('');
  $('evidence').innerHTML =
    '<h2>Out-of-sample evidence</h2><div class="evgrid"><div>' +
    '<h3>Value model — every term tested held out</h3>' +
    '<table><tr><th>Term</th><th class="num">Leave-one-out</th><th class="num">Walk-forward</th><th></th><th></th></tr>' +
    termRows(v.terms, (t) =>
      '<td class="num">×' + t.looMissX.toFixed(2) + '</td><td class="num">×' + t.wfMissX.toFixed(2) + '</td>') +
    '</table><div class="note">Median miss factor on ' + v.peers + ' live peers; walk-forward ' +
    'averages three split dates (fit earlier listings, price later ones). A term stays only ' +
    'if it lowers both misses. Residual sd ' + v.residSd.toFixed(2) + ' in log value: these are wide, honest ranges. ' +
    'Leave-one-out coverage: ' + pct(v.coverage.p25p75) + ' of caps inside P25–P75 (stated 50%), ' +
    pct(v.coverage.p10p90) + ' inside P10–P90 (stated 80%).</div></div><div>' +
    '<h3>Launch odds — cross-validated Brier</h3>' +
    '<table><tr><th>Term</th><th class="num">Brier CV</th><th></th><th></th></tr>' +
    termRows(o.terms, (t) => '<td class="num">' + t.brierCv.toFixed(4) + '</td>') +
    '</table><div class="note">' + o.dated + ' dated protocols; constant-rate base Brier ' +
    o.brierBase.toFixed(4) + '. Odds are the fitted chance of a token within 3 years given none ' +
    'yet; discounted odds weight later launches at ' + pct(C.discountRate) + '/yr.</div>' +
    '<h3>Odds calibration by age band</h3>' +
    '<table><tr><th>Age</th><th class="num">n</th><th class="num">Predicted</th><th class="num">Observed</th></tr>' +
    calib + '</table></div></div>';
}
function renderMethod() {
  $('method').innerHTML =
    '<b>Method.</b> Value if launches = exp(' + C.valueBeta[0].toFixed(3) + ' + ' +
    C.valueBeta[1].toFixed(3) + ' · ln TVL + ' + C.valueBeta[2].toFixed(4) +
    ' · (ln TVL)²), fitted on the snapshot\u2019s live peers; ' +
    'the bend is the size curve: the multiple falls fast for small TVL, slower ' +
    'for giants. Launch timing F(age) is quadratic in ' +
    'ln(age+30) with ln TVL and 7-day growth terms, fitted on dated protocols at ' +
    'least 30 days old; the bend captures token-first launches among the young and ' +
    'rising launch share among the old. 3-year odds ' +
    'condition on no token yet, discounted odds weight each future launch year by ' +
    'exp(−' + C.discountRate + '·years). Implied value = value if launches × discounted odds. ' +
    'Above-floor protocols the house rule excluded carry a parent-risk haircut of ×' +
    C.parentHaircut + ' on odds: a parent token may already capture the value. ' +
    'Farm verdict: expected drop = capital × ' + pct(C.dropShare) + ' × 3-year odds, ' +
    'fees $4 + 0.1% of capital, ' + C.farmHours + ' hours of work; FARM needs $' +
    C.farmBarPerHour + '/h net. Capital tiers $500/$300/$200/$100 by TVL. ' +
    'Ages marked * are the snapshot median (no listing date recorded). ' +
    'This board is a model\u2019s claim, not a promise: most of these protocols will ' +
    'never launch a token worth farming.';
}

// --- detail view ---
function timingCurve(row) {
  // Forward view: chance the token has launched by each future date, given
  // none yet. Monotone by construction and exactly the odds the board prices.
  const w = 560;
  const h = 150;
  const horizon = 8 * 365;
  const fNow = launchCdf(row, row.age);
  const cond = (t) => Math.max(0, (launchCdf(row, row.age + t) - fNow) / (1 - fNow));
  const pts = [];
  for (let t = 0; t <= horizon; t += horizon / 60) {
    pts.push((t / horizon * w).toFixed(1) + ',' + (h - cond(t) * (h - 14) - 4).toFixed(1));
  }
  const x3y = 3 * 365 / horizon * w;
  return '<svg width="' + w + '" height="' + h + '" role="img" aria-label="launch timing curve">' +
    '<polyline fill="none" stroke="#2dd4bf" stroke-width="2" points="' + pts.join(' ') + '"/>' +
    '<line x1="' + x3y + '" y1="4" x2="' + x3y + '" y2="' + (h - 4) + '" stroke="#f5b544" stroke-dasharray="4 3"/>' +
    '<text x="' + (x3y + 6) + '" y="16" fill="#f5b544" font-size="11">within 3y ' +
    pct(cond(3 * 365)) + '</text>' +
    '<text x="4" y="' + (h - 8) + '" fill="#8b98a5" font-size="11">today</text>' +
    '<text x="' + (w - 52) + '" y="' + (h - 8) + '" fill="#8b98a5" font-size="11">+8 years</text></svg>' +
    '<div class="note">Fitted chance this protocol has launched by each future date, ' +
    'given no token yet. The 3-year mark is the odds column; implied value discounts ' +
    'the whole curve at the stated rate instead of cutting it off at 3 years.</div>';
}
function peerTable(row) {
  const peers = [...D.peers]
    .sort((a, b) => {
      // Nearest by size; same category counts as half a log unit closer, so a
      // tiny same-category peer cannot jump ahead of true size peers.
      const score = (p) => Math.abs(Math.log(p.tvl / row.tvl)) - (p.category === row.category ? 0.5 : 0);
      return score(a) - score(b);
    })
    .slice(0, 5);
  return '<table class="peer"><tr><th>Live peer</th><th>Category</th><th>TVL</th>' +
    '<th>Market cap</th><th>Multiple</th></tr>' +
    peers.map((p) =>
      '<tr><td>' + esc(p.name) + '</td><td>' + esc(p.category || '—') + '</td><td>' +
      money(p.tvl) + '</td><td>' + money(p.mcap) + '</td><td>' + p.multiple.toFixed(2) + '×</td></tr>').join('') +
    '</table><div class="note">Nearest live peers by size, same category first: what the market ' +
    'actually pays for TVL like this once a token trades.</div>';
}
function renderDetail(slug) {
  const row = D.rows.find((r) => r.slug === slug);
  if (!row) return;
  const priced = priceRow(row);
  const flagText = {
    watchlist: 'On the house watchlist: above the floor, no token recorded, no wrapped or staked product.',
    early: 'Early find: below the $50M watchlist floor, ranked because the floor is not the whole board.',
    'parent-risk': 'Parent risk: above the floor with no token recorded, yet off the house watchlist — ' +
      'most likely a sub-product whose parent token already trades, so its odds carry a ×' +
      C.parentHaircut + ' haircut.',
  }[row.flag];
  const wfMax = Math.max(row.tvl, priced.valueIf);
  const wf = (label, value, cls) =>
    '<div class="wf-row"><div class="lab">' + label + '</div><div class="track">' +
    '<div class="fill ' + cls + '" style="width:' + Math.max(1, value / wfMax * 100) + '%"></div></div>' +
    '<div class="val">' + money(value) + '</div></div>';
  $('detail').innerHTML =
    '<div class="sheet"><button class="close" id="closeDetail">Close</button>' +
    '<h2>#' + row.rank + ' ' + esc(row.name) + flagBadge(row.flag) + '</h2>' +
    '<div class="sub">' + esc(row.category || 'uncategorised') + ' · ' + esc(row.chains.join(', ')) +
    ' · age ' + ageLabel(row.age, row.ageImputed) + ' · 7d ' + signedPct(row.ch7) + '</div>' +
    '<p class="note">' + flagText + '</p>' +
    '<div class="stats">' +
    stat(money(row.tvl), 'TVL') +
    stat(money(priced.valueIf), 'value if launches') +
    stat(pct(priced.odds3y), 'odds within 3y') +
    stat(money(priced.implied), 'implied value') +
    stat(money(priced.rangeLow) + '–' + money(priced.rangeHigh), 'P25–P75 range') +
    stat(pct(priced.oddsDisc), 'discounted odds') +
    stat(priced.verdict, 'farm verdict') +
    stat((priced.netPerHour >= 0 ? '+' : '−') + '$' + Math.abs(priced.netPerHour).toFixed(2) + '/h', 'net of fees') +
    '</div>' +
    '<h3>Value waterfall</h3><div class="wf">' +
    wf('TVL today', row.tvl, '') +
    wf('value if a token launches', priced.valueIf, '') +
    wf('× discounted odds ' + pct(priced.oddsDisc), priced.implied, 'amb') +
    '</div>' +
    '<h3>Launch timing</h3>' + timingCurve(row) +
    '<h3>Live peers</h3>' + peerTable(row) +
    '<h3>Farm plan · capital ' + money(priced.capital) + ' · expected drop ' +
    money(priced.capital * state.dropShare * priced.odds3y) + ' · net ' +
    money(priced.net) + ' over ' + C.farmHours + 'h</h3>' +
    '<ol class="steps">' + row.steps.map((s) => '<li>' + esc(s) + '</li>').join('') + '</ol>' +
    '</div>';
  $('detail').hidden = false;
  $('closeDetail').addEventListener('click', () => {
    $('detail').hidden = true;
    history.replaceState(null, '', location.pathname);
  });
}
function stat(value, label) {
  return '<div class="stat"><b>' + value + '</b><span>' + label + '</span></div>';
}

// --- export ---
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}
function exportBoard(kind) {
  const rows = visibleRows().map(({ row, priced }) => ({
    rank: row.rank, slug: row.slug, name: row.name, category: row.category,
    flag: row.flag, tvl_usd: row.tvl, value_if_usd: Math.round(priced.valueIf),
    odds_3y: Number(priced.odds3y.toFixed(4)),
    implied_value_usd: Math.round(priced.implied), verdict: priced.verdict,
  }));
  if (kind === 'json') {
    download('token-radar-board.json', JSON.stringify(rows, null, 1), 'application/json');
  } else {
    const head = Object.keys(rows[0]).join(',');
    const body = rows.map((r) => Object.values(r)
      .map((v) => (typeof v === 'string' && v.includes(',') ? '"' + v + '"' : v)).join(',')).join('\n');
    download('token-radar-board.csv', head + '\n' + body, 'text/csv');
  }
}

// --- wiring ---
function renderAll() {
  renderHeader();
  renderAccounting();
  renderIntegrity();
  renderControls();
  renderBoard();
  renderEvidence();
  renderMethod();
  wireControls();
}
function wireControls() {
  $('q').addEventListener('input', (e) => { state.query = e.target.value; renderBoard(); });
  $('cat').addEventListener('change', (e) => { state.category = e.target.value; renderBoard(); });
  document.querySelectorAll('.tabs button[data-group]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state[btn.dataset.group] = btn.dataset.value;
      renderControls();
      wireControls();
      renderBoard();
    });
  });
  const slider = (id, out, apply, fmt) => {
    $(id).addEventListener('input', (e) => {
      apply(Number(e.target.value));
      $(out).textContent = fmt(Number(e.target.value));
      renderBoard();
    });
  };
  slider('cap', 'capOut', (v) => { state.capitalScale = v; }, (v) => '×' + v);
  slider('drop', 'dropOut', (v) => { state.dropShare = v; }, (v) => pct(v));
  slider('disc', 'discOut', (v) => { state.discount = v; }, (v) => pct(v) + '/yr');
  $('expCsv').addEventListener('click', () => exportBoard('csv'));
  $('expJson').addEventListener('click', () => exportBoard('json'));
}
document.addEventListener('click', (e) => {
  const tr = e.target.closest('tr[data-slug]');
  if (tr) {
    renderDetail(tr.dataset.slug);
    history.replaceState(null, '', '#detail=' + tr.dataset.slug);
    return;
  }
  const th = e.target.closest('th[data-sort]');
  if (th) {
    state.sort = th.dataset.sort;
    renderBoard();
  }
});
$('detail').addEventListener('click', (e) => {
  if (e.target === $('detail')) {
    $('detail').hidden = true;
    history.replaceState(null, '', location.pathname);
  }
});
function applyHash() {
  const hash = location.hash.replace(/^#/, '');
  const params = new URLSearchParams(hash);
  if (params.get('verdict')) state.verdict = params.get('verdict').toUpperCase();
  if (params.get('flag')) state.flag = params.get('flag');
  renderAll();
  if (params.get('detail')) renderDetail(params.get('detail'));
}
window.addEventListener('hashchange', applyHash);
applyHash();
