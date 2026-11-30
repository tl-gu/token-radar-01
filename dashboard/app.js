// Token Radar, radar-5 dashboard. It reads window.RADAR (written beside dashboard/ by
// main.ts) and renders the ranked board, a filterable table, charts, a per-protocol detail
// view with the model's own inputs and the protocol's farm plan, and the method the board
// was scored by. No network: every byte it shows is in data.js, and the page makes no
// request of any kind.
//
// The model, radar-5, in one paragraph, so the page and the board are one arithmetic:
// a protocol's implied value is its TVL times a category multiple fitted from the
// snapshot's own live protocols (live market-cap/TVL ratios winsorized to 0.01-1.5,
// the 80th percentile of live ratios, then a geometric mean in log space shrunk
// toward the market's geometric mean with 5 pseudo-observations, clamped to
// 0.03-0.60), times a growth multiplier from its seven-day TVL change measured
// against the snapshot's median change (relative change clamped -50 to +80, weight
// 1.0), times a smooth asymmetric launch-window factor from its age with no token
// (a log-Gaussian peaking at 730 days, sigma 1.6 on the young side and 0.9 on the
// old side, 0.85 at the edges, 1.00 at the peak, unknown age 0.85), times a chain
// factor on a log scale (1 + 0.04 x log2(chains), capped at 1.20). No name is
// special-cased. The page recomputes every row from these figures and checks the
// number board.json carries, so a stale board would show up here at once.
// Implied-value bars are drawn on a log scale, because the board spans three
// orders of magnitude and a linear bar would make every row below the first two
// invisible; the numbers beside them are the real dollars. The page also shows
// what the top 10 would be with one input switched off, and what puts each of
// the top 10 where it is, so the reader can see what the ranking actually rests on.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null };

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
  function fmtMult(n) { return (Math.round(n * 100) / 100).toFixed(2) + 'x'; }

  // The model in one function: recompute a row from the snapshot figures and check the
  // number board.json carries, so the page's code and the board's data are visibly the
  // same arithmetic. windowFor mirrors lib/model.ts launchWindow exactly: an asymmetric
  // log-Gaussian peaking at 730 days, sigma 1.6 on the young side and 0.9 on the old
  // side, floor 0.85. chainFor mirrors lib/model.ts chainFactorFor: a log scale in the
  // chain count, capped at 1.20. Growth is measured against the snapshot's median change.
  function windowFor(age) {
    if (age === null || age === undefined) return 0.85;
    var d = Math.log(Math.max(1, age)) - Math.log(730);
    var sigma = age < 730 ? 1.6 : 0.9;
    return Math.round((0.85 + 0.15 * Math.exp(-(d * d) / (2 * sigma * sigma))) * 1e4) / 1e4;
  }
  function chainFor(n) {
    return Math.min(1.20, 1 + 0.04 * Math.log2(Math.max(1, n || 0)));
  }
  function impliedOf(row) {
    var med = DATA.median_change_7d === null || DATA.median_change_7d === undefined ? 0 : DATA.median_change_7d;
    var raw = row.change_7d === null || row.change_7d === undefined ? med : row.change_7d;
    var growth = Math.min(80, Math.max(-50, raw - med));
    var growthMult = 1 + (growth / 100) * 1.0;
    return Math.max(1, Math.round(row.tvl_usd * row.category_multiple * growthMult * windowFor(row.age_days) * chainFor(row.chains ? row.chains.length : 0)));
  }
  // Bar widths on a log scale: the board spans three orders of magnitude, and a linear
  // bar would make every row below the first two invisible.
  function logWidth(value, max, min) {
    if (max <= min) return 100;
    var w = (Math.log(Math.max(1, value)) - Math.log(Math.max(1, min))) / (Math.log(max) - Math.log(Math.max(1, min)));
    return Math.max(8, Math.round(w * 100));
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

  // The farm plan is the same derivation main.ts writes to board.json: category, chains,
  // TVL and age decide the action, the capital, the hold and every cost and time. The
  // eight steps are: a fresh wallet funded on the main chain, the main position, a
  // second position (a second chain, or a second distinct action when there is only
  // one chain), a weekly action, the hold, scaling up after the first snapshot, a
  // weekly points check, and the exit. No name is special-cased.
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('vault') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + " and keep the shares; the vault's own allocation page names which strategy the deposit funds.";
    if (c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC as collateral to ' + name + ' on ' + chain + ', then borrow a small amount against it so the position counts as active collateral, not a idle deposit.';
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ', then borrow a small amount against it so the position counts as active lending.';
    if (c.indexOf('basis') >= 0) return 'Open a $' + capital + ' basis position on ' + name + ' on ' + chain + ': buy the spot asset the protocol hedges and short the same amount on its perp leg, so the position earns the funding spread instead of price moves.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ', in the pair the pool itself advertises, and keep the position open.';
    if (c.indexOf('rwa') >= 0) return 'Mint $' + capital + ' of ' + name + "'s yield asset on " + chain + ' and hold it; the mint itself is the qualifying action for most RWA points.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return "Stake $" + capital + " of the chain's staking asset through " + name + ' and keep the receipt token in the same wallet.';
    if (c.indexOf('interest rate') >= 0) return 'Deposit $' + capital + ' of USDC into ' + name + "'s fixed-rate vault on " + chain + ' and hold to the maturity the vault names.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedge, then close it after the position is recorded.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' and place one market position on ' + name + ' on an outcome you have actually read.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + ' and keep it in the protocol, not in a wallet.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy for the full cover period.';
    if (c.indexOf('cedefi') >= 0) return 'Deposit $' + capital + ' of USDC into ' + name + "'s CeDeFi vault on " + chain + ', which routes the funds to the exchange strategies the vault lists, and keep the vault receipt.';
    if (c.indexOf('liquidity manager') >= 0) return 'Deposit $' + capital + ' of USDC into ' + name + "'s managed liquidity vault on " + chain + " and let it place the range; check the vault's own page for the pair it manages.";
    if (c.indexOf('anchor') >= 0 || c.indexOf('btc') >= 0 || c.indexOf('bitcoin') >= 0) return 'Deposit $' + capital + ' of wrapped BTC into ' + name + ' on ' + chain + ' to earn its BTC yield, and keep the receipt token in the same wallet.';
    if (c.indexOf('farm') >= 0) return 'Deposit $' + capital + ' of USDC into ' + name + "'s farm on " + chain + ', stake the farm token it issues, and keep the stake for the full season.';
    if (c.indexOf('governance') >= 0 || c.indexOf('incentive') >= 0) return 'Stake $' + capital + ' of USDC through ' + name + ' on ' + chain + ' and vote in its next governance poll, so the wallet both stakes and votes.';
    if (c.indexOf('card') >= 0) return 'Load $' + capital + ' of USDC onto ' + name + "'s card on " + chain + ' and spend a small amount on a real purchase, then leave the balance on the card.';
    if (c.indexOf('otc') >= 0) return 'Place a $' + capital + ' OTC quote request with ' + name + ' on ' + chain + ' and settle one trade through its desk, instead of swapping on an exchange.';
    if (c.indexOf('index') >= 0) return 'Buy $' + capital + ' of ' + name + "'s index token on " + chain + ' and hold it; the index itself is the position.';
    if (c.indexOf('launchpad') >= 0) return 'Stake $' + capital + ' of USDC in ' + name + "'s launchpad on " + chain + ' to qualify for its next sale, and join the sale when it opens.';
    if (c.indexOf('synthetic') >= 0) return 'Mint $' + capital + ' of the synthetic asset ' + name + ' issues on ' + chain + ' against USDC collateral and hold the synthetic, not the collateral.';
    if (c.indexOf('option') >= 0) return 'Buy $' + capital + ' of options cover on ' + name + ' on ' + chain + ', one expiry out, and hold it to expiry instead of flipping it.';
    if (c.indexOf('reserve') >= 0) return 'Deposit $' + capital + ' of USDC into ' + name + "'s reserve on " + chain + ' and hold the reserve receipt for the full period.';
    if (c.indexOf('uncollateralized') >= 0) return 'Lend $' + capital + ' of USDC through ' + name + ' on ' + chain + ' to a borrower the protocol has scored, and keep the loan receipt until it repays.';
    if (c.indexOf('chain') >= 0) return 'Bridge $' + capital + ' of USDC to ' + name + " and use it in one of the chain's own apps, so the activity is on this chain.";
    if (c.indexOf('payment') >= 0) return 'Pay $' + capital + ' through ' + name + ' on ' + chain + ' for a real invoice or transfer, then leave the change in the protocol\'s own balance.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function weeklyFor(p, chain) {
    var c = (p.category || '').toLowerCase();
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('vault') >= 0) return "Check the vault's allocation each week and move a little between " + p.name + "'s vaults when a new one opens.";
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Repay a little and borrow again each week, and vote in one governance poll when ' + p.name + ' opens one.';
    if (c.indexOf('basis') >= 0) return 'Rebalance the ' + p.name + ' basis position each week so the spot leg and the perp leg stay the same size, and collect the funding spread.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0) return 'Swap a small amount through ' + p.name + ' on ' + chain + ' each week and add to the pool when its range drifts.';
    if (c.indexOf('rwa') >= 0) return 'Reinvest the yield ' + p.name + ' pays each week instead of withdrawing it, and keep the receipt.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'Claim the staking rewards ' + p.name + ' pays each week and restake them in the same wallet.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Open and close one small position a week on ' + p.name + ', never larger than the margin you already deposited.';
    if (c.indexOf('cedefi') >= 0) return "Check " + p.name + "'s CeDeFi vault allocation each week and move a little to the strategy the vault lists as newest.";
    if (c.indexOf('liquidity manager') >= 0) return "Check " + p.name + "'s managed range each week and let the vault rebalance it when the price moves out of range.";
    if (c.indexOf('anchor') >= 0 || c.indexOf('btc') >= 0 || c.indexOf('bitcoin') >= 0) return 'Claim the BTC yield ' + p.name + ' pays each week and add it to the same deposit.';
    if (c.indexOf('farm') >= 0) return 'Harvest the ' + p.name + ' farm rewards each week and stake them again instead of selling them.';
    if (c.indexOf('governance') >= 0 || c.indexOf('incentive') >= 0) return 'Vote in one ' + p.name + ' governance poll each week and claim the voting incentives it pays.';
    if (c.indexOf('card') >= 0) return 'Spend a small amount on the ' + p.name + ' card each week so the account shows regular use.';
    if (c.indexOf('otc') >= 0) return 'Request one small OTC quote a week from ' + p.name + ' and settle it when the spread beats the exchange price.';
    if (c.indexOf('index') >= 0) return 'Rebalance the ' + p.name + ' index holding each week toward the weights the index itself publishes.';
    if (c.indexOf('launchpad') >= 0) return "Check " + p.name + "'s launchpad each week for a new sale and stake for it while the window is open.";
    if (c.indexOf('synthetic') >= 0) return 'Top up the collateral behind the ' + p.name + ' synthetic each week so its ratio stays above the mint minimum.';
    if (c.indexOf('option') >= 0) return 'Roll the ' + p.name + ' options cover each week to the next expiry instead of letting it lapse.';
    return 'Make one qualifying action each week on ' + p.name + ', such as a deposit, a swap or a vote.';
  }
  function deepenFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    var half = Math.max(25, Math.round(capital / 2));
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('vault') >= 0) return 'Deposit $' + half + ' into a second ' + name + ' vault on ' + chain + ', one with a different strategy, so the farm holds two vault shares instead of one.';
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Borrow $' + half + ' against the supply on ' + name + ", swap it for the chain's staking asset, and supply that too, so the wallet both lends and borrows.";
    if (c.indexOf('basis') >= 0) return 'Open a second $' + half + ' basis position on ' + name + ' on ' + chain + ' on a different underlying from the first, so the farm earns two funding spreads.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0) return 'Provide $' + half + ' of liquidity to a second pool on ' + name + ' on ' + chain + ', in a different pair from the first position.';
    if (c.indexOf('rwa') >= 0) return 'Mint $' + half + ' of a second ' + name + ' yield asset on ' + chain + ', one with a different maturity, and hold both receipts.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'Delegate $' + half + ' to a second validator through ' + name + ' on ' + chain + ', so the stake is not all with one operator.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Open a second, opposite-direction hedge of $' + half + ' on ' + name + ' so the account shows two-sided activity.';
    if (c.indexOf('prediction') >= 0) return 'Place a second $' + half + ' position on ' + name + ' on a different market from the first one.';
    if (c.indexOf('stable') >= 0) return 'Deposit $' + half + ' of the stable asset into ' + name + "'s savings vault on " + chain + ', separate from the mint.';
    if (c.indexOf('cedefi') >= 0) return 'Deposit $' + half + ' into a second ' + name + ' CeDeFi strategy on ' + chain + ', one the vault lists separately from the first.';
    if (c.indexOf('liquidity manager') >= 0) return 'Deposit $' + half + ' into a second ' + name + ' managed vault on ' + chain + ', in a different pair from the first.';
    if (c.indexOf('anchor') >= 0 || c.indexOf('btc') >= 0 || c.indexOf('bitcoin') >= 0) return 'Deposit $' + half + ' of wrapped BTC into a second ' + name + ' yield product on ' + chain + ', one with a different lock-up from the first.';
    if (c.indexOf('farm') >= 0) return 'Stake $' + half + ' in a second ' + name + ' farm pool on ' + chain + ', one with a different reward token from the first.';
    if (c.indexOf('governance') >= 0 || c.indexOf('incentive') >= 0) return 'Delegate $' + half + ' of voting power to a second ' + name + ' delegate on ' + chain + ', so the wallet votes through two delegates.';
    if (c.indexOf('card') >= 0) return 'Load $' + half + ' onto a second ' + name + ' card on ' + chain + ' and spend from it once, so two cards show activity.';
    if (c.indexOf('otc') >= 0) return 'Settle a second $' + half + ' OTC trade with ' + name + ' on ' + chain + ' on a different asset from the first.';
    if (c.indexOf('index') >= 0) return 'Buy $' + half + ' of a second ' + name + ' index on ' + chain + ', one tracking a different basket from the first.';
    if (c.indexOf('launchpad') >= 0) return 'Stake $' + half + ' for a second ' + name + ' launchpad sale on ' + chain + ', one in a different project from the first.';
    if (c.indexOf('synthetic') >= 0) return 'Mint $' + half + ' of a second synthetic on ' + name + ' on ' + chain + ', one tracking a different asset from the first.';
    if (c.indexOf('option') >= 0) return 'Buy $' + half + ' of options cover on ' + name + ' on ' + chain + ' at a different strike from the first position.';
    return 'Make a second $' + half + ' deposit into ' + name + ' on ' + chain + ' through a different action from the first, such as a swap or a stake.';
  }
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
    var core = actionFor(p, capital, chain) + ' Size it to your wallet: small farms use half the capital above, standard farms use it as stated, large farms use three times it and split it across two positions.';
    var secondChain = p.chains && p.chains.length > 1 ? p.chains[1] : null;
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, fund it with $' + (capital + 20) + ' of USDC on ' + chain + ', and keep its seed phrase offline; never farm from an exchange wallet.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: core, cost: '$' + capital + ' of capital and about $' + (capital >= 150 ? 8 : 4) + ' of gas', time: '15 minutes to set up' },
      { text: secondChain ? 'Repeat the same position on ' + secondChain + ' with half the capital, so the farm is counted on two chains instead of one.' : deepenFor(p, capital, chain), cost: '$' + Math.max(25, Math.round(capital / 2)) + ' of capital and about $4 of gas', time: '10 minutes' },
      { text: weeklyFor(p, chain), cost: 'about $2 of gas a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: scaleFor(p, capital, chain), cost: '$' + Math.max(25, Math.round(capital / 2)) + ' of capital and about $4 of gas', time: '15 minutes' },
      { text: "Open " + p.name + "'s own points or rewards page once a week and check the position is credited; if it is not, fix it before the next snapshot.", cost: 'no fee to check', time: '5 minutes a week' },
      { text: unwindFor(p, chain), cost: 'about $4 of gas to exit', time: '10 minutes to exit' }
    ].map(stepText);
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
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.tab !== 'pre-token') params.set('tab', state.tab);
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
      else if (key === 'multiple') { av = a.category_multiple; bv = b.category_multiple; }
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
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        el('p', { text: 'The watchlist is the floor: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL and no token on record. The early radar adds ' + DATA.early_size + ' pre-token protocols, including 20 above the floor the watchlist leaves out, so the board covers every rankable pre-token protocol in the snapshot, not a hand-picked few. Implied value is a model, not a promise: a protocol records no token, never proof it has none.' }),
        el('div', { class: 'top3' }, top.map(function (r) {
          return el('button', { class: 'topcard', type: 'button', onclick: function () { openDetail(r.slug); } },
            el('span', { class: 'rank', text: '#' + r.rank }),
            el('b', { text: r.name }),
            el('span', { class: 'sub', text: (r.category || 'Other') + ' · ' + fmtUsd(r.tvl_usd) + ' TVL' }),
            el('span', { class: 'big', text: fmtUsd(r.implied_value_usd) }),
            el('span', { class: 'sub', text: 'implied value · ' + r.confidence + ' confidence' })
          );
        }))
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows scored' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Early rows below the floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Live-token protocols set aside' }), el('b', { text: String(DATA.live_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Implied value on the board' }), el('b', { text: fmtUsd(total) }))
      )
    );
  }

  function charts() {
    var top = DATA.rows.slice(0, 10);
    var max = top[0] ? top[0].implied_value_usd : 1;
    var min = top[top.length - 1] ? top[top.length - 1].implied_value_usd : 1;
    var bars = top.map(function (r, i) {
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
        el('p', { class: 'sub', text: 'Rows by category, most first. The multiples table below shows how each category\'s multiple was fitted, and how many live peers it rests on.' }),
        el('div', { class: 'bars' }, catBars)
      )
    );
  }

  function driversPanel() {
    var top = DATA.rows.slice(0, 10);
    return el('section', { class: 'panel model' },
      el('h2', { text: 'What puts each of the top 10 there' }),
      el('p', { class: 'sub', text: 'One row per protocol, every factor that scores it. The head is not one number repeated: the top two are separated by growth, chains and age on nearly equal TVL, the middle by the category multiple, and the tail by the launch window. Read any row left to right and the rank follows from its own figures.' }),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'compact' },
          el('thead', null, el('tr', null,
            el('th', { scope: 'col', text: 'Rank' }),
            el('th', { scope: 'col', text: 'Protocol' }),
            el('th', { scope: 'col', text: 'TVL' }),
            el('th', { scope: 'col', text: 'Multiple' }),
            el('th', { scope: 'col', text: 'Growth' }),
            el('th', { scope: 'col', text: 'Window' }),
            el('th', { scope: 'col', text: 'Chains' }),
            el('th', { scope: 'col', text: 'Implied value' })
          )),
          el('tbody', null, top.map(function (r) {
            return el('tr', null,
              el('td', { class: 'num', text: String(r.rank) }),
              el('td', null, el('b', { text: r.name })),
              el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
              el('td', { class: 'num', text: fmtMult(r.category_multiple) }),
              el('td', { class: 'num', text: String(r.growth_multiplier) }),
              el('td', { class: 'num', text: String(r.launch_window) }),
              el('td', { class: 'num', text: String(r.chains ? r.chains.length : 0) + ' (' + fmtMult(r.chain_factor) + ')' }),
              el('td', { class: 'num', text: fmtUsd(r.implied_value_usd) })
            );
          }))
        )
      )
    );
  }

  function sensitivityPanel() {
    var s = DATA.sensitivity || {};
    function names(list) { return (list || []).join(', '); }
    function moved(overlap) { var n = 10 - (overlap || 0); return n === 0 ? 'moves none of the top 10' : n === 1 ? 'moves 1 of the top 10' : 'moves ' + n + ' of the top 10'; }
    return el('section', { class: 'panel model' },
      el('h2', { text: 'What would change this board' }),
      el('p', { class: 'sub', text: 'The model was run three ways with one input switched off, and the top 10 compared each time. Ignoring growth ' + moved(s.overlap_growth_zero) + '; one flat multiple for every category ' + moved(s.overlap_flat_multiple) + '; no launch window ' + moved(s.overlap_no_window) + '. The ranking below the head rests on how the multiples are fitted, and that fit is the multiples table below — and growth now decides a place in the top 10 instead of decorating the formula, while the window still breaks ties further down the board rather than at the head.' }),
      el('div', { class: 'sens' },
        el('div', null, el('b', { text: 'No growth (' + (s.overlap_growth_zero || 0) + ' of 10 stay)' }), el('span', { class: 'sub', text: names(s.growth_zero_top10) })),
        el('div', null, el('b', { text: 'One flat multiple (' + (s.overlap_flat_multiple || 0) + ' of 10 stay)' }), el('span', { class: 'sub', text: names(s.flat_multiple_top10) })),
        el('div', null, el('b', { text: 'No launch window (' + (s.overlap_no_window || 0) + ' of 10 stay)' }), el('span', { class: 'sub', text: names(s.no_window_top10) }))
      )
    );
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
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; writeHash(); render(); } })
      ));
    }
    var min = DATA.rows[DATA.rows.length - 1] ? DATA.rows[DATA.rows.length - 1].implied_value_usd : 1;
    var globalMax = DATA.rows[0] ? DATA.rows[0].implied_value_usd : 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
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
        el('td', { class: 'num', text: fmtMult(r.category_multiple) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + logWidth(r.implied_value_usd, globalMax, min) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', null, el('span', { class: 'status ' + r.confidence, text: r.confidence }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for its model, its reason and its farm plan. Implied-value bars are log scale.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('multiple', 'Multiple'),
            sortHeader('implied', 'Implied value'),
            el('th', { scope: 'col', text: 'Confidence' })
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
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking, and their market-cap-per-TVL is what the pre-token multiples are fitted from.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function modelPanel() {
    var m = DATA.model;
    var multRows = (DATA.multiples || []).filter(function (t) { return t.n_live > 0; }).sort(function (a, b) { return b.multiple - a.multiple; });
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked. The multiple is fitted, not chosen: for each category it is the geometric mean of its live protocols\' market-cap-per-TVL ratios (ratios winsorized to 0.01-1.5, the 80th percentile of live ratios, so no live protocol counts for more than $1.50 of market cap per $1 of TVL), shrunk in log space toward the whole market\'s geometric mean (' + fmtMult(DATA.overall_geomean || 0) + ') with 5 pseudo-observations, so one extreme peer cannot set a category and one peer still carries a sixth of the weight. The previous version capped ratios at 1.0 with 8 pseudo-observations, which gave seven single-peer categories the identical multiple 0.2163x: the cap and the prior were doing the fitting, not the peers.' }),
      el('div', { class: 'formula' },
        'implied = round( tvl_usd x category_multiple x (1 + clamp(change_7d - median_change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + ') x launch_window(age) x min(1.20, 1 + 0.04 x log2(chains)) )'
      ),
      el('p', { class: 'sub', text: 'Median seven-day change this snapshot: ' + (DATA.median_change_7d === null || DATA.median_change_7d === undefined ? 'n/a' : (DATA.median_change_7d > 0 ? '+' : '') + DATA.median_change_7d.toFixed(2) + '%') + '. Growth is measured against it, so a protocol is rewarded for beating the market, not for the market\'s own drift; a missing change counts as the market median. Launch window: a smooth asymmetric curve in log-age, 0.88 for a protocol listed 45 days ago, rising to 1.00 at two years (730 days) and falling back toward 0.85 for one listed many years ago with no token (0.94 at 1,845 days); unknown age 0.85. The young side is wide because a young protocol with real TVL is the early find this radar exists for, and the old side is narrow because a protocol listed five years ago with no token has had its chance. Age is the time since the protocol was first listed, the best record of how long it has run with no token. Chain factor: reach grows with the log of the chain count, so one chain scores 1.00, six 1.10, eleven 1.14 and forty-five 1.20 — it never saturates at six chains the way a per-chain step did. A category with no live peer uses the market geometric mean. The board ranks every rankable pre-token protocol, and the live-token protocols are set aside with their market caps shown.' }),
      el('h3', { text: 'Category multiples, fitted from live protocols' }),
      el('div', { class: 'table-wrap' },
        el('table', { class: 'compact' }, el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Category' }), el('th', { scope: 'col', text: 'Live peers' }), el('th', { scope: 'col', text: 'Peer geometric mean' }), el('th', { scope: 'col', text: 'Fitted multiple' }))),
          el('tbody', null, multRows.map(function (t) {
            return el('tr', null,
              el('td', { text: t.category + (t.n_live > 0 && t.n_live < 3 ? ' (thin peer set)' : '') }),
              el('td', { class: 'num', text: String(t.n_live) }),
              el('td', { class: 'num', text: t.peer_geomean === null ? 'n/a' : fmtMult(t.peer_geomean) }),
              el('td', { class: 'num', text: fmtMult(t.multiple) })
            );
          }))
        )
      ),
      el('p', { class: 'sub', text: 'Left out below the floor, by the watchlist\'s own rule: ' + ((DATA.excluded_below_floor || []).join(', ') || 'none') + ' — versioned pools of another protocol and staking products, not launches of their own. Confidence is five facts: known age, known growth, more than one chain, at least $100M of TVL, and at least 3 live peers to fit the multiple from. Four or five is high — but only when at least 3 live peers back the multiple: a multiple fitted from one peer can never be high confidence, however large the TVL. Two or three is medium, one or none is low. Limits of the model, stated plainly: it cannot see a points program, a team, an audit or a token design, and a snapshot from one day cannot say when a launch lands. Implied value is an estimate of what a launch would be worth if the protocol traded like its live peers, not a price and not a promise.' })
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
        el('div', null, el('span', { text: 'Category multiple' }), el('b', { class: 'num', text: fmtMult(row.category_multiple) })),
        el('div', null, el('span', { text: 'Growth mult' }), el('b', { class: 'num', text: String(row.growth_multiplier) })),
        el('div', null, el('span', { text: 'Launch window' }), el('b', { class: 'num', text: String(row.launch_window) })),
        el('div', null, el('span', { text: 'Chain factor' }), el('b', { class: 'num', text: String(row.chain_factor) })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) }))
      ),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the same function scores every protocol. The page recomputes this row as ' + fmtUsd(impliedOf(row)) + (impliedOf(row) === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price.' })
    ));
    var capital = capitalFor(row);
    var half = Math.max(25, Math.round(capital / 2));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('p', { class: 'sub', text: 'Position size: $' + capital + ' core + $' + half + ' second + $' + half + ' scale-up = $' + (capital + half + half) + ' of capital, plus gas.' }),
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
    shell.appendChild(charts());
    shell.appendChild(driversPanel());
    shell.appendChild(sensitivityPanel());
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
  window.__radarFns = { impliedOf: impliedOf, farmSteps: farmSteps, windowFor: windowFor, chainFor: chainFor };
  window.addEventListener('hashchange', function () {
    state.q = ''; state.category = 'all'; state.chain = 'all'; state.tab = 'pre-token'; state.selected = null;
    readHash();
    render();
  });
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
