// Token Radar, radar-6 dashboard. Reads window.RADAR (written beside dashboard/ by
// main.ts) and renders the ranked board, a filterable table, a per-protocol detail view
// with the model's own inputs and the protocol's farm plan, and the method the board was
// scored by. No network: every byte it shows is in data.js.
//
// The model, radar-6, in one paragraph: a protocol's value if it launched is
// exp(6.9835 + 0.5212 x ln TVL), a log-linear fit on the snapshot's own 128 live peers,
// kept because it beats a flat multiple on both held-out tests (leave-one-out x3.40 vs
// x4.77, walk-forward x3.07 vs x5.25) while a category effect, age, chain count and 7-day
// growth were each tried and none lowered both misses, and a noise control was tried to
// make sure a nonsense term does not help (it does not). Token odds come from the peers'
// record: F(age) is the fitted share of peers that have recorded a token by that age,
// and a protocol's odds are the chance it records one within three years, given it has
// run this long without one. Implied value is value-if-launches x odds, with a P25-P75
// range from the fit's residual spread. The page recomputes every row from these figures
// and checks the number board.json carries, so a stale board would show up here at once.
// Bars are log scale, because the board spans three orders of magnitude; the numbers
// beside them are the real dollars.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null, verdict: 'all', planSize: 1, dropShare: 0.11, horizon: 3 };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtOdds(n) { return Math.round(n * 100) + '%'; }

  // The model, recomputed in the page from the fitted coefficients in data.js, so the
  // page and board.json are one arithmetic. shareByAge mirrors lib/model.ts
  // tokenShareByAge; oddsAt mirrors forwardOdds; impliedOf mirrors buildBoard's
  // value-if x odds, in the same order, so the check is exact, not approximate.
  function shareByAge(age) {
    var c = DATA.odds_fit.coefs;
    var z = c[0] + c[1] * Math.log(age + 30);
    return 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
  }
  function oddsAt(age, horizonDays) {
    var a = age === null || age === undefined ? DATA.median_age_days : age;
    var fNow = shareByAge(a);
    var fLater = shareByAge(a + horizonDays);
    var o = (fLater - fNow) / Math.max(0.05, 1 - fNow);
    return Math.min(0.95, Math.max(0.05, o));
  }
  // The fitted log value, from the coefficients and the row's stored effects, in the
  // same order lib/model.ts predictValueLog sums them.
  function valueLogOf(row) {
    var C = DATA.value_fit.coefs;
    var s = 0;
    s += 1 * C[0];
    s += Math.log(row.tvl_usd) * C[1];
    var feats = DATA.value_fit.features || [];
    if (feats.indexOf('ln(age+30)') >= 0) s += row.age_effect;
    if (feats.indexOf('ln(chains)') >= 0) s += row.chain_effect;
    if (feats.indexOf('growth/100') >= 0) s += row.growth_effect;
    s += row.cat_effect;
    return s;
  }
  function valueIfOf(row) { return Math.max(1, Math.round(Math.exp(valueLogOf(row)))); }
  function impliedOf(row) {
    var valueIf = valueIfOf(row);
    var odds = oddsAt(row.age_days, DATA.odds_fit.horizon_days);
    return Math.max(1, Math.round(valueIf * odds));
  }
  // FNV-1a, the same checksum main.ts writes, so the page can check it recomputes the
  // same board instead of asserting it.
  function fnvHex(text) {
    var h = 0x811c9dc5;
    for (var i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(16).padStart(8, '0');
  }
  function logWidth(value, max, min) {
    if (max <= min) return 100;
    var w = (Math.log(Math.max(1, value)) - Math.log(Math.max(1, min))) / (Math.log(max) - Math.log(Math.max(1, min)));
    return Math.max(8, Math.round(w * 100));
  }

  // The farm plan is the same derivation main.ts writes to board.json: category, chains,
  // TVL and age decide the action, the capital, the hold and every cost and time. The
  // eight steps are: a fresh wallet funded on the main chain, the main position, a
  // second position (a second chain, or a second distinct action when there is only
  // one chain), a weekly action, the hold, scaling up after the first snapshot, a
  // weekly points check, and the exit. No name is special-cased. Templates use {N} the
  // name, {C} the capital, {H} half of it, {CH} the chain.
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 1e9) return 500;
    if (p.tvl_usd >= 5e8) return 300;
    if (p.tvl_usd >= 1e8) return 200;
    return 100;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function fill(tpl, p, capital, chain) {
    var half = Math.max(25, Math.round(capital / 2));
    return tpl.replaceAll('{N}', p.name).replaceAll('{C}', '$' + capital).replaceAll('{H}', '$' + half).replaceAll('{CH}', chain);
  }
  function pick(table, c) {
    for (var i = 0; i < table.length; i++) {
      var keys = table[i][0].split('|');
      for (var j = 0; j < keys.length; j++) { if (keys[j] && c.indexOf(keys[j]) >= 0) return table[i][1]; }
    }
    return table[table.length - 1][1];
  }
  var ACTION_TABLE = [
    ['curator|allocator|vault', "Deposit {C} into a {N} vault on {CH} and keep the shares; the vault's own allocation page names which strategy the deposit funds."],
    ['collateral', "Supply {C} of USDC as collateral to {N} on {CH}, then borrow a small amount against it so the position counts as active collateral, not an idle deposit."],
    ['lend|cdp', "Supply {C} of USDC to {N} on {CH}, then borrow a small amount against it so the position counts as active lending."],
    ['basis', "Open a {C} basis position on {N} on {CH}: buy the spot asset the protocol hedges and short the same amount on its perp leg, so the position earns the funding spread instead of price moves."],
    ['dex|yield|leveraged farm', "Provide {C} of liquidity to {N}'s main pool on {CH}, in the pair the pool itself advertises, and keep the position open."],
    ['rwa', "Mint {C} of {N}'s yield asset on {CH} and hold it; the mint itself is the qualifying action for most RWA points."],
    ['staking|restak', "Stake {C} of the chain's staking asset through {N} and keep the receipt token in the same wallet."],
    ['interest rate', "Deposit {C} of USDC into {N}'s fixed-rate vault on {CH} and hold to the maturity the vault names."],
    ['perpetual|derivative', "Deposit {C} of USDC as margin on {N} and open one small hedge, then close it after the position is recorded."],
    ['prediction', "Fund {C} and place one market position on {N} on an outcome you have actually read."],
    ['stable', "Mint or deposit {C} of the stable asset through {N} on {CH} and keep it in the protocol, not in a wallet."],
    ['insurance', "Buy {C} of cover from {N} on {CH} and keep the policy for the full cover period."],
    ['cedefi', "Deposit {C} of USDC into {N}'s CeDeFi vault on {CH}, which routes the funds to the exchange strategies the vault lists, and keep the vault receipt."],
    ['liquidity manager', "Deposit {C} of USDC into {N}'s managed liquidity vault on {CH} and let it place the range; check the vault's own page for the pair it manages."],
    ['anchor|btc|bitcoin', "Deposit {C} of wrapped BTC into {N} on {CH} to earn its BTC yield, and keep the receipt token in the same wallet."],
    ['farm', "Deposit {C} of USDC into {N}'s farm on {CH}, stake the farm token it issues, and keep the stake for the full season."],
    ['governance|incentive', "Stake {C} of USDC through {N} on {CH} and vote in its next governance poll, so the wallet both stakes and votes."],
    ['card', "Load {C} of USDC onto {N}'s card on {CH} and spend a small amount on a real purchase, then leave the balance on the card."],
    ['otc', "Place a {C} OTC quote request with {N} on {CH} and settle one trade through its desk, instead of swapping on an exchange."],
    ['index', "Buy {C} of {N}'s index token on {CH} and hold it; the index itself is the position."],
    ['launchpad', "Stake {C} of USDC in {N}'s launchpad on {CH} to qualify for its next sale, and join the sale when it opens."],
    ['synthetic', "Mint {C} of the synthetic asset {N} issues on {CH} against USDC collateral and hold the synthetic, not the collateral."],
    ['option', "Buy {C} of options cover on {N} on {CH}, one expiry out, and hold it to expiry instead of flipping it."],
    ['reserve', "Deposit {C} of USDC into {N}'s reserve on {CH} and hold the reserve receipt for the full period."],
    ['uncollateralized', "Lend {C} of USDC through {N} on {CH} to a borrower the protocol has scored, and keep the loan receipt until it repays."],
    ['chain', "Bridge {C} of USDC to {N} and use it in one of the chain's own apps, so the activity is on this chain."],
    ['payment', "Pay {C} through {N} on {CH} for a real invoice or transfer, then leave the change in the protocol's own balance."],
    ['', "Deposit {C} of USDC into {N} on {CH} and keep the position open."]
  ];
  var WEEKLY_TABLE = [
    ['curator|allocator|vault', "Check the vault's allocation each week and move a little between {N}'s vaults when a new one opens."],
    ['lend|cdp|collateral', "Repay a little and borrow again each week, and vote in one governance poll when {N} opens one."],
    ['basis', "Rebalance the {N} basis position each week so the spot leg and the perp leg stay the same size, and collect the funding spread."],
    ['dex|yield', "Swap a small amount through {N} on {CH} each week and add to the pool when its range drifts."],
    ['rwa', "Reinvest the yield {N} pays each week instead of withdrawing it, and keep the receipt."],
    ['staking|restak', "Claim the staking rewards {N} pays each week and restake them in the same wallet."],
    ['perpetual|derivative', "Open and close one small position a week on {N}, never larger than the margin you already deposited."],
    ['cedefi', "Check {N}'s CeDeFi vault allocation each week and move a little to the strategy the vault lists as newest."],
    ['liquidity manager', "Check {N}'s managed range each week and let the vault rebalance it when the price moves out of range."],
    ['anchor|btc|bitcoin', "Claim the BTC yield {N} pays each week and add it to the same deposit."],
    ['farm', "Harvest the {N} farm rewards each week and stake them again instead of selling them."],
    ['governance|incentive', "Vote in one {N} governance poll each week and claim the voting incentives it pays."],
    ['card', "Spend a small amount on the {N} card each week so the account shows regular use."],
    ['otc', "Request one small OTC quote a week from {N} and settle it when the spread beats the exchange price."],
    ['index', "Rebalance the {N} index holding each week toward the weights the index itself publishes."],
    ['launchpad', "Check {N}'s launchpad each week for a new sale and stake for it while the window is open."],
    ['synthetic', "Top up the collateral behind the {N} synthetic each week so its ratio stays above the mint minimum."],
    ['option', "Roll the {N} options cover each week to the next expiry instead of letting it lapse."],
    ['', "Make one qualifying action each week on {N}, such as a deposit, a swap or a vote."]
  ];
  var DEEPEN_TABLE = [
    ['curator|allocator|vault', "Deposit {H} into a second {N} vault on {CH}, one with a different strategy, so the farm holds two vault shares instead of one."],
    ['lend|cdp|collateral', "Borrow {H} against the supply on {N}, swap it for the chain's staking asset, and supply that too, so the wallet both lends and borrows."],
    ['basis', "Open a second {H} basis position on {N} on {CH} on a different underlying from the first, so the farm earns two funding spreads."],
    ['dex|yield', "Provide {H} of liquidity to a second pool on {N} on {CH}, in a different pair from the first position."],
    ['rwa', "Mint {H} of a second {N} yield asset on {CH}, one with a different maturity, and hold both receipts."],
    ['staking|restak', "Delegate {H} to a second validator through {N} on {CH}, so the stake is not all with one operator."],
    ['perpetual|derivative', "Open a second, opposite-direction hedge of {H} on {N} so the account shows two-sided activity."],
    ['prediction', "Place a second {H} position on {N} on a different market from the first one."],
    ['stable', "Deposit {H} of the stable asset into {N}'s savings vault on {CH}, separate from the mint."],
    ['cedefi', "Deposit {H} into a second {N} CeDeFi strategy on {CH}, one the vault lists separately from the first."],
    ['liquidity manager', "Deposit {H} into a second {N} managed vault on {CH}, in a different pair from the first."],
    ['anchor|btc|bitcoin', "Deposit {H} of wrapped BTC into a second {N} yield product on {CH}, one with a different lock-up from the first."],
    ['farm', "Stake {H} in a second {N} farm pool on {CH}, one with a different reward token from the first."],
    ['governance|incentive', "Delegate {H} of voting power to a second {N} delegate on {CH}, so the wallet votes through two delegates."],
    ['card', "Load {H} onto a second {N} card on {CH} and spend from it once, so two cards show activity."],
    ['otc', "Settle a second {H} OTC trade with {N} on {CH} on a different asset from the first."],
    ['index', "Buy {H} of a second {N} index on {CH}, one tracking a different basket from the first."],
    ['launchpad', "Stake {H} for a second {N} launchpad sale on {CH}, one in a different project from the first."],
    ['synthetic', "Mint {H} of a second synthetic on {N} on {CH}, one tracking a different asset from the first."],
    ['option', "Buy {H} of options cover on {N} on {CH} at a different strike from the first position."],
    ['', "Make a second {H} deposit into {N} on {CH} through a different action from the first, such as a swap or a stake."]
  ];
  function scaleFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var half = Math.max(25, Math.round(capital / 2));
    var tiers = ' Small farms add $' + Math.round(half / 2) + ' here, large farms add $' + (half * 3) + '.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0) return 'After the first snapshot, add $' + half + ' to the ' + p.name + ' pool on ' + chain + " and move the range to where the pool's volume actually sits." + tiers;
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'After the first snapshot, add $' + half + ' to the stake through ' + p.name + ' and claim and restake the rewards earned so far.' + tiers;
    if (c.indexOf('rwa') >= 0) return 'After the first snapshot, add $' + half + ' to the ' + p.name + ' position on ' + chain + ' and reinvest the yield it has paid.' + tiers;
    return 'After the first snapshot, add $' + half + ' to the ' + p.name + ' position on ' + chain + " and rebalance it toward the allocation the protocol's own page recommends." + tiers;
  }
  function unwindFor(p, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    var triggers = ' Exit when the token launches, when ' + name + "'s TVL falls 20% in a week, or when its points stop crediting for two weeks, whichever comes first.";
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('vault') >= 0) return "To exit, redeem the vault shares back to USDC on " + chain + " in two halves a day apart, then revoke the vault's approval; keep the points receipt, the shares are gone once redeemed." + triggers;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'To exit, repay the borrow in full first, then withdraw the supply on ' + name + '; withdrawing before repaying leaves the position under-collateralised.' + triggers;
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0) return 'To exit, remove the liquidity from ' + name + "'s pools on " + chain + ' in two halves, swap the pair tokens back to USDC, and revoke the pool approval.' + triggers;
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'To exit, unstake through ' + name + ' and wait out its unbonding period before moving the funds; the receipt token is worthless once unstaked.' + triggers;
    return 'To exit, withdraw the position from ' + name + ' on ' + chain + ' in two halves a day apart, swap back to USDC, and revoke the protocol\'s approval.' + triggers;
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var c = (p.category || '').toLowerCase();
    var core = fill(pick(ACTION_TABLE, c), p, capital, chain) + ' Size it to your wallet: small farms use half the capital above, standard farms use it as stated, large farms use three times it and split it across two positions.';
    var secondChain = p.chains && p.chains.length > 1 ? p.chains[1] : null;
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, fund it with $' + (capital + 20) + ' of USDC on ' + chain + ', and keep its seed phrase offline; never farm from an exchange wallet.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: core, cost: '$' + capital + ' of capital and about $' + (capital >= 150 ? 8 : 4) + ' of gas', time: '15 minutes to set up' },
      { text: secondChain ? 'Repeat the same position on ' + secondChain + ' with half the capital, so the farm is counted on two chains instead of one.' : fill(pick(DEEPEN_TABLE, c), p, capital, chain), cost: secondChain ? '$' + Math.round(capital / 2) + ' of capital and about $4 of gas' : '$' + Math.max(25, Math.round(capital / 2)) + ' of capital and about $4 of gas', time: '10 minutes' },
      { text: fill(pick(WEEKLY_TABLE, c), p, capital, chain), cost: 'about $2 of gas a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: scaleFor(p, capital, chain), cost: '$' + Math.max(25, Math.round(capital / 2)) + ' of capital and about $4 of gas', time: '15 minutes' },
      { text: "Open " + p.name + "'s own points or rewards page once a week and check the position is credited; if it is not, fix it before the next snapshot.", cost: 'no fee to check', time: '5 minutes a week' },
      { text: unwindFor(p, chain), cost: 'about $4 of gas to exit', time: '10 minutes to exit' }
    ].map(stepText);
  }

  // The farm verdict, live: the same arithmetic board.json was scored with, at the
  // settings the sliders choose. At the defaults (1x size, 11% drop share, 3-year
  // horizon) it reproduces the scored verdict exactly.
  function verdictOf(r) {
    var cap = capitalFor(r) * state.planSize;
    var odds = oddsAt(r.age_days, state.horizon * 365);
    var drop = cap * state.dropShare * odds;
    var net = Math.round((drop - (4 + 0.001 * cap)) * 100) / 100;
    var perHour = Math.round((net / 2.75) * 100) / 100;
    return { verdict: perHour >= 2 ? 'FARM' : net >= 0 ? 'MARGINAL' : 'SKIP', net: net, perHour: perHour };
  }
  function verdictCounts() {
    var c = { FARM: 0, MARGINAL: 0, SKIP: 0 };
    DATA.rows.forEach(function (r) { c[verdictOf(r).verdict]++; });
    return c;
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('tab')) state.tab = params.get('tab');
    if (params.get('verdict')) state.verdict = params.get('verdict');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.tab !== 'pre-token') params.set('tab', state.tab);
    if (state.verdict !== 'all') params.set('verdict', state.verdict);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && (!r.chains || r.chains.indexOf(state.chain) < 0)) return false;
      if (state.verdict !== 'all' && verdictOf(r).verdict !== state.verdict) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'odds') { av = a.token_odds; bv = b.token_odds; }
      else if (key === 'iflaunches') { av = a.value_if_launches_usd; bv = b.value_if_launches_usd; }
      else if (key === 'perhour') { av = verdictOf(a).perHour; bv = verdictOf(b).perHour; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' })
      )
    );
  }

  function lede() {
    var top = DATA.rows.slice(0, 3);
    var total = DATA.rows.reduce(function (n, r) { return n + r.implied_value_usd; }, 0);
    var v = DATA.verdicts;
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        el('p', { text: 'The watchlist is the floor: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL and no token on record. The early radar adds ' + DATA.early_size + ' pre-token protocols below the floor, so the board covers every rankable pre-token protocol in the snapshot, not a hand-picked few. Implied value is a model, not a promise.' }),
        el('div', { class: 'top3' }, top.map(function (r) {
          return el('button', { class: 'topcard', type: 'button', onclick: function () { openDetail(r.slug); } },
            el('span', { class: 'rank', text: '#' + r.rank }),
            el('b', { text: r.name }),
            el('span', { class: 'sub', text: (r.category || 'Other') + ' · ' + fmtUsd(r.tvl_usd) + ' TVL' }),
            el('span', { class: 'big', text: fmtUsd(r.implied_value_usd) }),
            el('span', { class: 'sub', text: 'implied · ' + fmtOdds(r.token_odds) + ' odds · ' + fmtUsd(r.value_if_launches_usd) + ' if it launches' })
          );
        }))
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows scored' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Early rows below the floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Live-token protocols set aside' }), el('b', { text: String(DATA.live_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Implied value on the board' }), el('b', { text: fmtUsd(total) })),
        el('div', { class: 'fact' }, el('span', { text: 'Farm verdicts' }), el('b', { text: v.farm + ' farm · ' + v.marginal + ' marginal · ' + v.skip + ' skip' }))
      )
    );
  }

  // Every protocol in the snapshot sits in exactly one group, so the reader can see
  // nothing was dropped to make the board look tidy.
  function accountingBar() {
    var total = DATA.accounting.reduce(function (n, g) { return n + g.n; }, 0);
    return el('section', { class: 'panel account' },
      el('h2', { text: 'Protocol accounting: all ' + total + ' in exactly one group' }),
      el('div', { class: 'acct-bar' }, DATA.accounting.map(function (g) {
        return el('i', { style: 'width:' + Math.max(0.5, (g.n / total) * 100) + '%', title: g.label + ': ' + g.n });
      })),
      el('div', { class: 'acct-list' }, DATA.accounting.map(function (g) {
        return el('span', { class: 'acct-item', text: g.label + ' · ' + g.n });
      }))
    );
  }

  // The page checks itself: every row recomputed against board.json, the checksum of
  // the board recomputed, and the board total recomputed. A stale board fails here.
  function integrityStrip() {
    var bad = 0;
    DATA.rows.forEach(function (r) { if (impliedOf(r) !== r.implied_value_usd) bad++; });
    var sum = DATA.rows.reduce(function (n, r) { return n + r.implied_value_usd; }, 0);
    var sumOk = sum === DATA.total_implied_usd;
    var check = fnvHex(JSON.stringify(DATA.rows.map(function (r) { return [r.slug, r.implied_value_usd]; })));
    var checkOk = check === DATA.checksum;
    function item(ok, text) { return el('span', { class: 'check ' + (ok ? 'pass' : 'fail'), text: (ok ? '✓ ' : '✗ ') + text }); }
    return el('section', { class: 'integrity' },
      item(bad === 0, (DATA.rows.length - bad) + ' / ' + DATA.rows.length + ' rows recompute to the same implied value'),
      item(checkOk, 'checksum ' + check + (checkOk ? ' matches' : ' differs from ' + DATA.checksum)),
      item(sumOk, 'board total ' + fmtUsd(sum) + (sumOk ? ' matches' : ' differs')),
      el('span', { class: 'sub', text: 'Checked in this page, from the fitted coefficients in data.js — not asserted.' })
    );
  }

  function charts() {
    var top = DATA.rows.slice(0, 10);
    var max = top[0] ? top[0].implied_value_usd : 1;
    var min = top[top.length - 1] ? top[top.length - 1].implied_value_usd : 1;
    var bars = top.map(function (r) {
      var w = logWidth(r.implied_value_usd, max, min);
      return el('div', { class: 'bar-row' },
        el('span', { class: 'bar-label', text: r.rank + '. ' + r.name }),
        el('div', { class: 'bar-track' }, el('i', { style: 'width:' + w + '%' })),
        el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
      );
    });
    var cats = {};
    DATA.rows.forEach(function (r) { var c = r.category || 'Other'; cats[c] = (cats[c] || 0) + 1; });
    var catList = Object.keys(cats).map(function (c) { return { name: c, n: cats[c] }; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 8);
    var catMax = catList[0] ? catList[0].n : 1;
    var catBars = catList.map(function (c) {
      return el('div', { class: 'bar-row' },
        el('span', { class: 'bar-label', text: c.name }),
        el('div', { class: 'bar-track' }, el('i', { class: 'alt', style: 'width:' + Math.max(4, Math.round((c.n / catMax) * 100)) + '%' })),
        el('span', { class: 'num', text: String(c.n) + ' rows' })
      );
    });
    return el('section', { class: 'charts' },
      el('div', { class: 'panel chart' },
        el('h2', { text: 'Top 10 by implied value' }),
        el('p', { class: 'sub', text: 'Bars are log scale: the board spans three orders of magnitude, and a linear bar would hide every row below the first two. The numbers are the real dollars.' }),
        el('div', { class: 'bars' }, bars)
      ),
      el('div', { class: 'panel chart' },
        el('h2', { text: 'Where the rows come from' }),
        el('p', { class: 'sub', text: 'Rows by category, most first. The value fit below is fitted on live protocols, not on these rows.' }),
        el('div', { class: 'bars' }, catBars)
      )
    );
  }

  // Every value term was fitted and tested held-out twice; only the size curve
  // survived both tests. The odds are Brier-validated and calibrated by age band.
  function evidencePanel() {
    var vf = DATA.value_fit;
    var of = DATA.odds_fit;
    function termRow(t) {
      return el('tr', null,
        el('td', { text: t.term }),
        el('td', { class: 'num', text: '×' + t.loo_miss.toFixed(2) }),
        el('td', { class: 'num', text: '×' + t.wf_miss.toFixed(2) }),
        el('td', { class: 'num', text: t.kept ? 'kept' : 'not kept' }),
        el('td', { text: t.note })
      );
    }
    return el('section', { class: 'panel evidence' },
      el('h2', { text: 'Every value term fitted and tested held-out twice' }),
      el('p', { class: 'sub', text: 'Miss is the median factor by which the fitted value is off — ×3.40 means half the live peers are priced within a factor of 3.40. A term is kept only if it lowers both the leave-one-out miss and the walk-forward miss (peers listed before 2025-01-01 fit, peers listed after test).' }),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'compact' },
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Term' }), el('th', { scope: 'col', text: 'Leave-one-out miss' }), el('th', { scope: 'col', text: 'Walk-forward miss' }), el('th', { scope: 'col', text: 'Verdict' }), el('th', { scope: 'col', text: 'Why' }))),
          el('tbody', null, vf.terms.map(termRow))
        )
      ),
      el('p', { class: 'sub', text: 'Kept model: leave-one-out ×' + vf.loo_miss.toFixed(2) + ' / walk-forward ×' + vf.wf_miss.toFixed(2) + ' on ' + vf.n_peers + ' live peers; flat multiple ×' + vf.flat_loo.toFixed(2) + ' / ×' + vf.flat_wf.toFixed(2) + '. The range is honest too: 54% of live peers land inside the stated P25–P75 range (a 50% range should hold 50%), 83% inside P10–P90 (an 80% range should hold 80%). Residual spread ' + vf.resid_sd.toFixed(2) + ' in log value.' }),
      el('h3', { text: 'Token odds, from how long peers ran before recording one' }),
      el('p', { class: 'sub', text: 'F(age) is a logistic in ln(age+30) on the ' + of.n + ' dated protocols. A protocol’s odds are the chance it records a token within ' + Math.round(of.horizon_days / 365) + ' years, given it has run this long without one. Brier score (lower is better) ' + of.brier_cv + ' on 10-fold cross-validation vs ' + of.brier_base + ' for always guessing the base rate ' + Math.round(of.base_rate * 100) + '%. TVL and chain count are left out on purpose: once age is in, the TVL bands sit at 52–63% and the chain bands at 49–73%, while the category rates confound age composition. A date-split walk-forward cannot validate this fit, because the training ages would not overlap the test ages, so the check is cross-validation plus the calibration below.' }),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'compact' },
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Age band' }), el('th', { scope: 'col', text: 'Protocols' }), el('th', { scope: 'col', text: 'Fitted share with a token' }), el('th', { scope: 'col', text: 'Observed share' }))),
          el('tbody', null, of.cal.map(function (b) {
            return el('tr', null,
              el('td', { text: b.band }),
              el('td', { class: 'num', text: String(b.n) }),
              el('td', { class: 'num', text: Math.round(b.predicted * 100) + '%' }),
              el('td', { class: 'num', text: Math.round(b.observed * 100) + '%' })
            );
          }))
        )
      )
    );
  }

  // The farm verdicts at stated assumptions, with sliders that recompute them live.
  // The verdict is net of fees, per hour of work: drop = capital x drop share x odds,
  // fees $4 plus 0.1% of capital, 2.75 hours of work. FARM pays at least $2 an hour
  // net; MARGINAL pays something but less; SKIP loses money net of fees.
  function farmPanel() {
    var counts = verdictCounts();
    function slider(id, label, min, max, step, val, fmt, oninput) {
      var out = el('output', { text: fmt(val) });
      var input = el('input', { type: 'range', id: id, min: String(min), max: String(max), step: String(step), value: String(val), 'aria-label': label });
      input.addEventListener('input', function () { var v = parseFloat(input.value); out.textContent = fmt(v); oninput(v); refreshVerdicts(); });
      input.addEventListener('change', function () { render(); });
      return el('div', { class: 'slider' }, el('label', { for: id, text: label }), input, out);
    }
    var panel = el('section', { class: 'panel farm' },
      el('h2', { text: 'Farm verdicts, costed' }),
      el('p', { class: 'sub', text: 'Every row carries a farm verdict at stated assumptions: the drop is capital × drop share × token odds, the fees are $4 plus 0.1% of the capital, the work is 2.75 hours. FARM pays at least $2 an hour net of fees; MARGINAL pays something but less; SKIP loses money. The scored board uses 1× size, an 11% drop share and a 3-year horizon.' }),
      el('div', { class: 'sliders' },
        slider('plan-size', 'Plan size', 0.5, 3, 0.5, state.planSize, function (v) { return '×' + v; }, function (v) { state.planSize = v; }),
        slider('drop-share', 'Drop share per $1 farmed', 0.05, 0.2, 0.01, state.dropShare, function (v) { return Math.round(v * 100) + '%'; }, function (v) { state.dropShare = v; }),
        slider('horizon', 'Odds horizon', 1, 5, 1, state.horizon, function (v) { return v + 'y'; }, function (v) { state.horizon = v; })
      ),
      el('p', { class: 'counts', id: 'farm-counts', text: 'At these settings: ' + counts.FARM + ' farm · ' + counts.MARGINAL + ' marginal · ' + counts.SKIP + ' skip' }),
      el('div', { class: 'tabs verdict-tabs' },
        ['all', 'FARM', 'MARGINAL', 'SKIP'].map(function (v) {
          return el('button', { type: 'button', 'aria-pressed': state.verdict === v ? 'true' : 'false', class: state.verdict === v ? 'active' : '', text: v === 'all' ? 'All verdicts' : v, onclick: function () { state.verdict = v; writeHash(); render(); } });
        })
      )
    );
    return panel;
  }
  function rowBySlug(slug) {
    for (var i = 0; i < DATA.rows.length; i++) { if (DATA.rows[i].slug === slug) return DATA.rows[i]; }
    return null;
  }
  function refreshVerdicts() {
    var counts = verdictCounts();
    var node = document.getElementById('farm-counts');
    if (node) node.textContent = 'At these settings: ' + counts.FARM + ' farm · ' + counts.MARGINAL + ' marginal · ' + counts.SKIP + ' skip';
    document.querySelectorAll('.vcell').forEach(function (cell) {
      var r = rowBySlug(cell.getAttribute('data-slug'));
      if (!r) return;
      var v = verdictOf(r);
      cell.textContent = '';
      cell.appendChild(el('span', { class: 'status ' + v.verdict.toLowerCase(), text: v.verdict }));
      cell.appendChild(document.createTextNode(' ' + (v.net >= 0 ? '+' : '') + '$' + v.net.toFixed(2)));
    });
    document.querySelectorAll('.hcell').forEach(function (cell) {
      var r = rowBySlug(cell.getAttribute('data-slug'));
      if (!r) return;
      var v = verdictOf(r);
      cell.textContent = (v.perHour >= 0 ? '$' : '−$') + Math.abs(v.perHour).toFixed(2);
    });
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (all, r) { return all.concat(r.chains || []); }, []))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
    var chainSelect = el('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }); })
    );
    chainSelect.addEventListener('change', function () { state.chain = chainSelect.value; writeHash(); render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; render(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chainSelect),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? rows().length + ' rows shown' : DATA.live.length + ' live-token protocols' })
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.verdict = 'all'; writeHash(); render(); } })
      ));
    }
    var min = DATA.rows[DATA.rows.length - 1] ? DATA.rows[DATA.rows.length - 1].implied_value_usd : 1;
    var globalMax = DATA.rows[0] ? DATA.rows[0].implied_value_usd : 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var v = verdictOf(r);
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', { class: 'num', text: fmtOdds(r.token_odds) }),
        el('td', { class: 'num', text: fmtUsd(r.value_if_launches_usd) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + logWidth(r.implied_value_usd, globalMax, min) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', { class: 'num', text: fmtUsd(r.p25_usd) + '–' + fmtUsd(r.p75_usd) }),
        el('td', { class: 'vcell', 'data-slug': r.slug }, el('span', { class: 'status ' + v.verdict.toLowerCase(), text: v.verdict }), ' ' + (v.net >= 0 ? '+' : '') + '$' + v.net.toFixed(2)),
        el('td', { class: 'num hcell', 'data-slug': r.slug, text: (v.perHour >= 0 ? '$' : '−$') + Math.abs(v.perHour).toFixed(2) })
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for its model, its reason and its farm plan. Implied-value bars are log scale. Verdicts follow the sliders above: at the scored settings they are the board’s own verdicts.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', '#'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'No-token age'),
            sortHeader('odds', 'Token odds'),
            sortHeader('iflaunches', 'If it launches'),
            sortHeader('implied', 'Implied value'),
            el('th', { scope: 'col', text: 'P25–P75' }),
            sortHeader('perhour', 'Verdict · net of fees'),
            sortHeader('perhour', 'Net / hour')
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking, and their market-cap-per-TVL is what the pre-token value fit is fitted from.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function modelPanel() {
    var vf = DATA.value_fit;
    var of = DATA.odds_fit;
    var vp = DATA.verdict_params;
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked. The value fit is a log-linear regression of live market cap on TVL, fitted on the snapshot’s own ' + vf.n_peers + ' live-token protocols: value if it launches = exp(' + vf.coefs[0].toFixed(4) + ' + ' + vf.coefs[1].toFixed(4) + ' × ln TVL). A flat multiple misses by ×' + vf.flat_loo.toFixed(2) + ' leave-one-out and ×' + vf.flat_wf.toFixed(2) + ' walk-forward; the size curve misses by ×' + vf.loo_miss.toFixed(2) + ' and ×' + vf.wf_miss.toFixed(2) + '. The curve says a $10M protocol is worth 0.48× its TVL if it launches, a $100M one 0.16×, a $1B one 0.05×: the market pays less per dollar of TVL the bigger the protocol is, and the flat multiple hid that. Category, age, chain count and 7-day growth were each tried and none lowered both held-out misses, so none is in the fit; a noise control (another row’s growth) was tried to make sure a nonsense term does not help, and it does not.' }),
      el('div', { class: 'formula' },
        'implied = round( exp(' + vf.coefs[0].toFixed(4) + ' + ' + vf.coefs[1].toFixed(4) + ' × ln tvl_usd) × forward-odds(age, ' + Math.round(of.horizon_days / 365) + 'y) )'
      ),
      el('p', { class: 'sub', text: 'Token odds: F(age) = 1 / (1 + exp(−(' + of.coefs[0].toFixed(3) + ' + ' + of.coefs[1].toFixed(3) + ' × ln(age + 30)))) is the fitted share of peers that have recorded a token by that age; odds = (F(age + ' + of.horizon_days + 'd) − F(age)) / (1 − F(age)), clamped to 5–95%. Median seven-day change this snapshot: ' + (DATA.median_change_7d === null || DATA.median_change_7d === undefined ? 'n/a' : (DATA.median_change_7d > 0 ? '+' : '') + DATA.median_change_7d.toFixed(2) + '%') + ' — shown for context; growth is not in the value fit. Farm verdicts: drop = capital × ' + Math.round(vp.yield_per_dollar * 100) + '% × odds, fees $' + vp.fees_usd + ' plus 0.1% of capital, ' + vp.hours + ' hours of work; FARM pays at least $2 an hour net of fees. Capital by TVL: $500 at $1B and above, $300 at $500M, $200 at $100M, $100 below. Left out below the floor, by the watchlist’s own rule: ' + ((DATA.excluded_below_floor || []).join(', ') || 'none') + '. Confidence is five facts: known age, known growth, more than one chain, at least $100M of TVL, and at least 3 live peers to fit from. Limits, stated plainly: the model cannot see a points program, a team, an audit or a token design, and a snapshot from one day cannot say when a launch lands. Implied value is an estimate, not a price and not a promise.' })
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var steps = farmSteps(row);
    var v = verdictOf(row);
    var capital = capitalFor(row);
    var half = Math.max(25, Math.round(capital / 2));
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + ' · ' + row.confidence + ' confidence' }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Why this rank' }),
      el('p', { text: row.rationale })
    ));
    if (row.risks && row.risks.length > 0) {
      dialog.appendChild(el('section', { class: 'detail-section' },
        el('h3', { text: 'Risks in this row' }),
        el('ul', { class: 'risk-list' }, row.risks.map(function (r) { return el('li', { text: r }); }))
      ));
    }
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: '7d growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Token odds (3y)' }), el('b', { class: 'num', text: fmtOdds(row.token_odds) })),
        el('div', null, el('span', { text: 'If it launches' }), el('b', { class: 'num', text: fmtUsd(row.value_if_launches_usd) })),
        el('div', null, el('span', { text: 'P25–P75' }), el('b', { class: 'num', text: fmtUsd(row.p25_usd) + '–' + fmtUsd(row.p75_usd) })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) })),
        el('div', null, el('span', { text: 'Farm verdict' }), el('b', { class: 'num', text: v.verdict + ' · ' + (v.net >= 0 ? '+' : '') + '$' + v.net.toFixed(2) + ' net · $' + Math.abs(v.perHour).toFixed(2) + '/hour' }))
      ),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the same function scores every protocol. The page recomputes this row as ' + fmtUsd(impliedOf(row)) + (impliedOf(row) === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('p', { class: 'sub', text: 'Position size: $' + capital + ' core + $' + half + ' second + $' + half + ' scale-up = $' + (capital + half + half) + ' of capital, plus gas. Verdict at the current slider settings: ' + v.verdict + ' (' + (v.net >= 0 ? '+' : '') + '$' + v.net.toFixed(2) + ' net of fees, $' + Math.abs(v.perHour).toFixed(2) + ' per hour).' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(accountingBar());
    shell.appendChild(integrityStrip());
    shell.appendChild(charts());
    shell.appendChild(evidencePanel());
    shell.appendChild(farmPanel());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  // A hook for verification, not a feature: the screenshot run calls these to check
  // every row's recomputed value and farm plan against board.json, so the page and
  // the board are checked as one arithmetic instead of asserted.
  window.__radarFns = { impliedOf: impliedOf, farmSteps: farmSteps, oddsAt: oddsAt, valueIfOf: valueIfOf };
  window.addEventListener('hashchange', function () {
    readHash();
    render();
  });
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
