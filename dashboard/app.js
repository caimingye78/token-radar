// Token Radar's plain dashboard. It reads window.RADAR (written beside dashboard/
// by main.ts) and renders the ranked board, a filterable table, a per-protocol
// detail drawer with the model's own inputs and the protocol's farm plan, a live
// market view of the tokens that already trade, and a model sandbox. No network:
// every byte it shows is in data.js.
//
// The farm plan is generated in the page from the same rules as lib/model.ts:
// the protocol's category, chains, TVL and age. The page's implied value is the
// board's own number; the sandbox recomputes it live when a slider moves.
(function () {
  'use strict';

  var DATA = window.RADAR;
  var app = document.getElementById('app');
  if (!DATA || !app) return;

  var state = {
    q: '', category: 'all', chain: 'all', scope: 'all',
    tab: 'board', sort: 'implied', dir: -1, selected: null,
    shown: 50, growthWeight: DATA.model.growth_weight, maturityRange: DATA.model.maturity_range,
  };

  var usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd0.format(n);
  }
  function fmtInt(n) { return n === null || n === undefined ? 'n/a' : usd0.format(n); }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // The model in one function: the page recomputes a row from the snapshot figures
  // and checks the number board.json carries, so the page and the board agree.
  function impliedOf(row, growthWeight, maturityRange) {
    var m = DATA.model;
    var growth = Math.min(m.growth_cap, Math.max(m.growth_floor, row.change_7d === null ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * growthWeight;
    var age = row.age_days === null ? m.unknown_age_days : row.age_days;
    var maturity = m.maturity_floor + (Math.min(Math.max(age, 0), m.maturity_days) / m.maturity_days) * maturityRange;
    return Math.max(1, Math.round(row.tvl_usd * row.multiple * growthMult * maturity));
  }
  function sandboxActive() {
    return state.growthWeight !== DATA.model.growth_weight || state.maturityRange !== DATA.model.maturity_range;
  }
  function shownImplied(row) {
    return sandboxActive() ? impliedOf(row, state.growthWeight, state.maturityRange) : row.implied_value_usd;
  }

  // ---- Farm plan: the same rules as the model. Each step states its cost and time. ----
  function capitalFor(row) {
    if (row.tvl_usd >= 5e9) return 250;
    if (row.tvl_usd >= 1e9) return 150;
    if (row.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function chainOf(row) { return row.chains && row.chains.length ? row.chains[0] : 'its main chain'; }
  function actionFor(row, capital, chain) {
    var c = (row.category || '').toLowerCase();
    var name = row.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) {
      return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ', then borrow a small amount against it and repay it, so the position shows both sides of the market.';
    }
    if (c.indexOf('dex') >= 0 || c.indexOf('leveraged farm') >= 0) {
      return 'Provide $' + capital + ' of liquidity to ' + name + '\'s deepest pool on ' + chain + ' and keep the position in range.';
    }
    if (c.indexOf('yield aggregator') >= 0 || c.indexOf('yield') >= 0) {
      return 'Deposit $' + capital + ' of USDC into ' + name + '\'s highest-TVL vault on ' + chain + ' and keep the shares.';
    }
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) {
      return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' on ' + chain + ', open one small hedged trade, then close it.';
    }
    if (c.indexOf('prediction') >= 0) {
      return 'Fund $' + capital + ' on ' + name + ' and place one small position on a market that settles within the week.';
    }
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('vault') >= 0) {
      return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the shares for the full hold period.';
    }
    if (c.indexOf('stable') >= 0 || c.indexOf('rwa') >= 0 || c.indexOf('real world') >= 0) {
      return 'Mint $' + capital + ' of the yield-bearing asset through ' + name + ' on ' + chain + ' and hold it in your farming wallet.';
    }
    if (c.indexOf('insurance') >= 0) {
      return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy active for the hold period.';
    }
    if (c.indexOf('staking') >= 0) {
      return 'Stake $' + capital + ' through ' + name + ' on ' + chain + ' and keep the receipt token in your farming wallet.';
    }
    if (c.indexOf('bridge') >= 0) {
      return 'Bridge $' + capital + ' of USDC into ' + chain + ' through ' + name + ', then use the bridged funds inside its app.';
    }
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function weeklyFor(row) {
    var c = (row.category || '').toLowerCase();
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) {
      return 'Each week, adjust the position once: add a little collateral, repay a little debt, or move between the protocol\'s markets.';
    }
    if (c.indexOf('dex') >= 0 || c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) {
      return 'Each week, make one small swap or trade on the protocol, and rebalance the position if it drifted out of range.';
    }
    if (c.indexOf('prediction') >= 0) return 'Each week, settle one market position and open the next one on a fresh market.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('vault') >= 0 || c.indexOf('yield') >= 0) {
      return 'Each week, check the vault\'s rewards page and compound or top up the deposit by a small amount.';
    }
    return 'Each week, make one genuine on-chain action on the protocol: a deposit, a swap, a vote, or a claim.';
  }
  // A farm plan: six steps, each an action with a cost and a time. Derived from the
  // protocol's own record, never from a hand-written list of names.
  function farmSteps(row) {
    var chain = chainOf(row);
    var capital = capitalFor(row);
    var hold = holdDaysFor(row.age_days);
    var gas = capital >= 150 ? 8 : 4;
    var steps = [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm with ' + row.name + ', and keep its seed phrase offline, never in a screenshot or a chat.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: actionFor(row, capital, chain), cost: '$' + capital + ' of capital and about $' + gas + ' of gas', time: '15 minutes to set up' },
      { text: weeklyFor(row), cost: 'about $2 of gas a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days, so the activity is counted in more than one snapshot if the protocol ever takes one.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: 'Before you withdraw, open ' + row.name + '\'s own points or rewards page from the link the protocol itself publishes, and claim only there. Never pay anyone to claim for you.', cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction hash in a farm log, so you can repeat the position, prove the activity, or unwind it in one session.', cost: 'nothing but the log', time: '5 minutes' },
    ];
    return steps.map(function (s) {
      var t = s.text + ' Cost: ' + s.cost + '. Time: ' + s.time + '.';
      if (t.length > 600) t = t.slice(0, 596) + '...';
      return t;
    });
  }
  // Exposed for the entry's own consistency check: the page's plan must match board.json.
  window.__farmSteps = farmSteps;
  window.__impliedOf = impliedOf;

  // ---- Filtering, sorting ----
  var categories = [];
  var chains = [];
  DATA.rows.forEach(function (r) {
    if (r.category && categories.indexOf(r.category) < 0) categories.push(r.category);
    (r.chains || []).forEach(function (c) { if (chains.indexOf(c) < 0) chains.push(c); });
  });
  categories.sort();
  chains.sort();

  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    var rows = DATA.rows.filter(function (r) {
      if (state.scope === 'watchlist' && !r.watchlist) return false;
      if (state.scope === 'early' && r.watchlist) return false;
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && (!r.chains || r.chains.indexOf(state.chain) < 0)) return false;
      if (q && (r.name.toLowerCase().indexOf(q) < 0 && r.slug.indexOf(q) < 0 && (r.category || '').toLowerCase().indexOf(q) < 0)) return false;
      return true;
    });
    var key = state.sort;
    var dir = state.dir;
    rows.sort(function (a, b) {
      var av, bv;
      if (key === 'implied') { av = shownImplied(a); bv = shownImplied(b); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -9999 : a.change_7d; bv = b.change_7d === null ? -9999 : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? -1 : a.age_days; bv = b.age_days === null ? -1 : b.age_days; }
      else if (key === 'name') { return dir * a.name.localeCompare(b.name); }
      else { av = a.rank; bv = b.rank; }
      return dir * (av - bv);
    });
    return rows;
  }

  function sortArrow(key) {
    return state.sort === key ? (state.dir === -1 ? ' ▼' : ' ▲') : '';
  }

  // ---- Rendering ----
  function render() {
    var rows = filteredRows();
    var top = DATA.rows[0];
    var watchRows = DATA.rows.filter(function (r) { return r.watchlist; });
    var medianImplied = DATA.rows.slice().sort(function (a, b) { return a.implied_value_usd - b.implied_value_usd; })[Math.floor(DATA.rows.length / 2)].implied_value_usd;
    var maxImplied = top ? top.implied_value_usd : 0;

    var html = '<div class="wrap">';
    html += '<header class="hero"><div class="eyebrow">Token launch radar · DefiLlama snapshot ' + esc(DATA.as_of) + '</div>'
      + '<h1>Which protocol launches next<span class="radar-dot">?</span></h1>'
      + '<p class="lede">Every protocol below <b>records no token</b> and is not a wrapped, staked or bridged product of one that trades. '
      + 'Each is ranked by its <b>implied launch value</b> — TVL priced at the median market-cap/TVL of its own category\'s live tokens, '
      + 'adjusted for 7-day growth and for how long it has run with no token — with a farm plan for each.</p>'
      + '<p class="meta">Snapshot ' + esc(DATA.as_of) + ' · watchlist floor ' + fmtUsd(DATA.floor_usd) + ' TVL · model <code>' + esc(DATA.model_version) + '</code> · implied values are this radar\'s model, not a prediction that a token will be issued.</p></header>';

    html += '<div class="stats">'
      + '<div class="stat"><div class="k">Board rows</div><div class="v">' + DATA.board_size + '</div><div class="s">' + DATA.watchlist_size + ' watchlist · ' + DATA.early_size + ' early finds</div></div>'
      + '<div class="stat"><div class="k">Top implied value</div><div class="v">' + fmtUsd(maxImplied) + '</div><div class="s">' + (top ? esc(top.name) : '') + ' · rank 1</div></div>'
      + '<div class="stat"><div class="k">Median implied value</div><div class="v">' + fmtUsd(medianImplied) + '</div><div class="s">across the ' + DATA.board_size + ' ranked rows</div></div>'
      + '<div class="stat"><div class="k">Live tokens set aside</div><div class="v">' + DATA.live_size + '</div><div class="s">already trading — shown separately, never ranked</div></div>'
      + '</div>';

    html += '<div class="tabs" role="tablist">'
      + '<button class="tab" data-tab="board" aria-selected="' + (state.tab === 'board') + '">Ranked board <span class="n">' + DATA.board_size + '</span></button>'
      + '<button class="tab" data-tab="live" aria-selected="' + (state.tab === 'live') + '">Live tokens <span class="n">' + DATA.live_size + '</span></button>'
      + '<button class="tab" data-tab="method" aria-selected="' + (state.tab === 'method') + '">Model &amp; method</button>'
      + '</div>';

    if (state.tab === 'board') html += boardHtml(rows);
    else if (state.tab === 'live') html += liveHtml();
    else html += methodHtml();

    html += '<footer><b>How to read this board.</b> “Records no token” means DefiLlama records no token for the protocol — not proof it has none. '
      + 'Implied value is the entry\'s own claim from the snapshot\'s figures; it does not predict whether or when a token is issued. '
      + 'Farm steps position a reader for a launch if one ever happens; never pay anyone to claim for you. Data: DefiLlama protocols snapshot, ' + esc(DATA.as_of) + '.</footer>';
    html += '</div>';

    app.innerHTML = html;
    app.setAttribute('aria-busy', 'false');
    bindBoard();
    if (state.selected) renderDrawer();
  }

  function boardHtml(rows) {
    var shown = rows.slice(0, state.shown);
    var maxImplied = DATA.rows[0] ? DATA.rows[0].implied_value_usd : 1;
    var h = '<div class="controls">'
      + '<input type="search" id="q" placeholder="Search name, slug or category…" value="' + esc(state.q) + '" aria-label="Search protocols">'
      + '<select id="cat" aria-label="Filter by category"><option value="all">All categories</option>'
      + categories.map(function (c) { return '<option value="' + esc(c) + '"' + (state.category === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('')
      + '</select>'
      + '<select id="chain" aria-label="Filter by chain"><option value="all">All chains</option>'
      + chains.map(function (c) { return '<option value="' + esc(c) + '"' + (state.chain === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('')
      + '</select>'
      + '<select id="scope" aria-label="Scope"><option value="all"' + (state.scope === 'all' ? ' selected' : '') + '>All rows</option>'
      + '<option value="watchlist"' + (state.scope === 'watchlist' ? ' selected' : '') + '>Watchlist only</option>'
      + '<option value="early"' + (state.scope === 'early' ? ' selected' : '') + '>Early finds only</option></select>'
      + '<span class="count">Showing <b>' + shown.length + '</b> of <b>' + rows.length + '</b> rows</span>'
      + '</div>';
    if (sandboxActive()) {
      h += '<p class="note" style="margin-bottom:12px"><b>Sandbox active:</b> the growth weight is ' + state.growthWeight.toFixed(2) + ' and the maturity range is ' + state.maturityRange.toFixed(2) + ' — the implied values below are recomputed live and differ from board.json. Reset them on the Model &amp; method tab.</p>';
    }
    h += '<div class="tablewrap"><table><thead><tr>'
      + '<th><button data-sort="rank">Rank' + sortArrow('rank') + '</button></th>'
      + '<th><button data-sort="name">Protocol' + sortArrow('name') + '</button></th>'
      + '<th>Category</th>'
      + '<th><button data-sort="tvl">TVL' + sortArrow('tvl') + '</button></th>'
      + '<th><button data-sort="growth">7d' + sortArrow('growth') + '</button></th>'
      + '<th><button data-sort="age">Age' + sortArrow('age') + '</button></th>'
      + '<th><button data-sort="implied">Implied value' + sortArrow('implied') + '</button></th>'
      + '<th>Farm first step</th>'
      + '</tr></thead><tbody id="board">';
    if (shown.length === 0) {
      h += '<tr><td colspan="8"><div class="empty">No protocol matches these filters. Clear the search or widen the category.</div></td></tr>';
    }
    shown.forEach(function (r) {
      var imp = shownImplied(r);
      var pct = imp / maxImplied * 100;
      var first = farmSteps(r)[0];
      var chg = r.change_7d === null ? '<span class="cat">n/a</span>' : '<span class="' + (r.change_7d >= 0 ? 'pos' : 'neg') + '">' + fmtPct(r.change_7d) + '</span>';
      h += '<tr data-slug="' + esc(r.slug) + '" tabindex="0">'
        + '<td class="rank num">#' + r.rank + '</td>'
        + '<td class="namecell"><b>' + esc(r.name) + (r.watchlist ? '<span class="badge">Watchlist</span>' : '<span class="badge early">Early</span>') + '</b><span class="sub">' + esc(r.slug) + ' · ' + esc((r.chains || []).slice(0, 3).join(', ')) + '</span></td>'
        + '<td class="cat">' + esc(r.category || '—') + '</td>'
        + '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>'
        + '<td class="num">' + chg + '</td>'
        + '<td class="num">' + fmtAge(r.age_days) + '</td>'
        + '<td class="num"><b>' + fmtUsd(imp) + '</b><div class="bar"><i style="width:' + Math.max(2, Math.min(100, pct)).toFixed(1) + '%"></i></div></td>'
        + '<td class="farm-preview">' + esc(first.length > 110 ? first.slice(0, 107) + '…' : first) + '</td>'
        + '</tr>';
    });
    h += '</tbody></table></div>';
    if (rows.length > state.shown) {
      h += '<div class="more"><button id="more">Show ' + Math.min(50, rows.length - state.shown) + ' more rows</button></div>';
    }
    return h;
  }

  function liveHtml() {
    var h = '<p class="live-note">These protocols already have a token that trades, so the market — not this radar — prices them. '
      + 'They are the comps: each category\'s median market-cap/TVL below is what the board\'s implied values are priced from. '
      + 'The biggest live tokens by market cap, exchanges excluded.</p>'
      + '<div class="tablewrap"><table class="comps"><thead><tr><th>Protocol</th><th>Category</th><th class="num">TVL</th><th class="num">Market cap</th><th class="num">MCap / TVL</th><th class="num">7d</th></tr></thead><tbody>';
    DATA.live.forEach(function (r) {
      h += '<tr><td class="namecell"><b>' + esc(r.name) + '</b><span class="sub">' + esc(r.slug) + '</span></td>'
        + '<td class="cat">' + esc(r.category || '—') + '</td>'
        + '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>'
        + '<td class="num">' + fmtUsd(r.mcap_usd) + '</td>'
        + '<td class="num">' + (r.fdv_tvl === null ? 'n/a' : r.fdv_tvl.toFixed(2) + '×') + '</td>'
        + '<td class="num">' + fmtPct(r.change_7d) + '</td></tr>';
    });
    return h + '</tbody></table></div>';
  }

  function methodHtml() {
    var m = DATA.model;
    var h = '<section class="method"><h2>How the implied value is built</h2>'
      + '<p>Nothing here is a hardcoded list of names. The same function scores every protocol, from the snapshot\'s own figures alone: '
      + 'its TVL, its seven-day growth, how long it has run with no token, and the market-cap/TVL its category\'s live tokens actually trade at.</p>'
      + '<div class="formula"><code>implied = TVL × category multiple × (1 + clamp(7d %, −60, 120) / 100 × growth weight) × (0.60 + min(age, 1095) / 1095 × maturity range)</code></div>'
      + '<p>The <b>category multiple</b> is the median market-cap/TVL of the live-token peers in the protocol\'s own category '
      + '(peers with both figures, ratios in [0.01, 20]); categories with fewer than ' + m.min_peers + ' peers fall back to the global median of '
      + DATA.global_multiple.toFixed(2) + '×. Multiples are clamped to [' + m.multiple_floor + ', ' + m.multiple_cap + '].</p>'
      + '<div class="sandbox"><div class="box"><label for="gw">Growth weight <output id="gwv">' + state.growthWeight.toFixed(2) + '</output></label>'
      + '<input type="range" id="gw" min="0" max="1" step="0.05" value="' + state.growthWeight + '">'
      + '<div class="hint">How much a protocol\'s 7-day TVL growth moves its implied value. Board default ' + m.growth_weight + '.</div></div>'
      + '<div class="box"><label for="mr">Maturity range <output id="mrv">' + state.maturityRange.toFixed(2) + '</output></label>'
      + '<input type="range" id="mr" min="0" max="0.8" step="0.05" value="' + state.maturityRange + '">'
      + '<div class="hint">How much extra value a protocol earns for running longer with no token. Board default ' + m.maturity_range + '.</div></div></div>'
      + '<p>Move a slider and the board re-sorts on the recomputed values; the ranked board in board.json uses the defaults. '
      + '<button class="tab" id="resetModel" type="button">Reset to board defaults</button></p>'
      + '<h2>Comps by category</h2><p>Median market-cap/TVL and peer count per category. “Fallback” categories price at the global median.</p>'
      + '<div class="tablewrap"><table class="comps"><thead><tr><th>Category</th><th class="num">Multiple</th><th class="num">Peers</th><th>Source</th></tr></thead><tbody>';
    DATA.comps.forEach(function (c) {
      h += '<tr><td>' + esc(c.category) + '</td><td class="num"><b>' + c.multiple.toFixed(2) + '×</b></td><td class="num">' + c.peers + '</td><td class="cat">' + (c.fallback ? 'global median' : 'category peers') + '</td></tr>';
    });
    return h + '</tbody></table></div>'
      + '<h2>What the board does not claim</h2><p>It does not predict whether or when any protocol issues a token. '
      + '“Records no token” is DefiLlama\'s record, not proof — a protocol on the list may still have a token its record does not carry. '
      + 'Wrapped, staked and bridged products of tokens that already trade are excluded, as are exchanges and versioned pools.</p></section>';
  }

  // ---- Detail drawer ----
  function rowBySlug(slug) {
    for (var i = 0; i < DATA.rows.length; i++) if (DATA.rows[i].slug === slug) return DATA.rows[i];
    return null;
  }
  function renderDrawer() {
    var old = document.querySelector('.overlay, .drawer');
    while (old) { var n = old.nextSibling; old.remove(); old = document.querySelector('.overlay, .drawer'); }
    var r = rowBySlug(state.selected);
    if (!r) return;
    var base = Math.round(r.tvl_usd * r.multiple);
    var imp = shownImplied(r);
    var steps = farmSteps(r);
    var overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.addEventListener('click', closeDrawer);
    var d = document.createElement('aside');
    d.className = 'drawer';
    d.setAttribute('role', 'dialog');
    d.setAttribute('aria-label', r.name + ' detail');
    var h = '<button class="close" id="drawerClose" aria-label="Close detail">×</button>'
      + '<div class="crumbs">Rank #' + r.rank + ' · ' + (r.watchlist ? 'Watchlist' : 'Early find') + ' · ' + esc(r.category || 'uncategorised') + '</div>'
      + '<h2>' + esc(r.name) + '</h2>'
      + '<div class="meta">' + esc(r.slug) + ' · ' + esc((r.chains || []).join(', ') || 'no chain listed') + ' · tracked since ' + esc(r.listed_at || 'unknown') + '</div>'
      + '<div class="kv">'
      + '<div><div class="k">Implied value</div><div class="v">' + fmtUsd(imp) + '</div></div>'
      + '<div><div class="k">TVL</div><div class="v">' + fmtUsd(r.tvl_usd) + '</div></div>'
      + '<div><div class="k">7-day TVL change</div><div class="v">' + fmtPct(r.change_7d) + '</div></div>'
      + '<div><div class="k">Age with no token</div><div class="v">' + fmtAge(r.age_days) + '</div></div>'
      + '</div>'
      + '<h3>How the value is built</h3><div class="math">'
      + '<div class="row"><span>TVL × category multiple (' + r.multiple.toFixed(2) + '×' + (r.multiple_fallback ? ', global median' : ', ' + r.multiple_peers + ' peers') + ')</span><span>' + fmtInt(base) + '</span></div>'
      + '<div class="row"><span>Growth multiplier (7d ' + fmtPct(r.change_7d) + ')</span><span>× ' + r.growth_multiplier.toFixed(2) + '</span></div>'
      + '<div class="row"><span>Maturity multiplier (' + fmtAge(r.age_days) + ' tracked)</span><span>× ' + r.maturity_multiplier.toFixed(2) + '</span></div>'
      + '<div class="mbar"><i style="width:' + Math.max(2, Math.min(100, imp / (DATA.rows[0].implied_value_usd || 1) * 100)).toFixed(1) + '%"></i></div>'
      + '<div class="row total"><span>Implied launch value</span><span>' + fmtUsd(imp) + '</span></div>'
      + '</div>'
      + '<h3>Farm plan — 6 steps</h3><ol class="steps">'
      + steps.map(function (s) {
          var parts = s.split(' Cost: ');
          var body = parts[0];
          var rest = parts[1] ? parts[1].split(' Time: ') : [];
          return '<li>' + esc(body) + '<div class="cost"><b>Cost:</b> ' + esc(rest[0] || '') + ' &nbsp;·&nbsp; <b>Time:</b> ' + esc((rest[1] || '').replace(/\.$/, '')) + '</div></li>';
        }).join('')
      + '</ol>'
      + '<h3>What this means</h3><p class="note"><b>' + esc(r.name) + ' records no token</b> in the ' + esc(DATA.as_of) + ' snapshot, and it is not a wrapped, staked or bridged product of a token that already trades. '
      + 'The implied value above is this radar\'s model from the snapshot\'s figures — it is not a prediction that a token will be issued, or when. '
      + 'If one ever is, the steps above position a reader for it; if none ever is, the position is still a normal use of the protocol.</p>';
    d.innerHTML = h;
    document.body.appendChild(overlay);
    document.body.appendChild(d);
    document.getElementById('drawerClose').addEventListener('click', closeDrawer);
    document.getElementById('drawerClose').focus();
  }
  function closeDrawer() {
    state.selected = null;
    var els = document.querySelectorAll('.overlay, .drawer');
    els.forEach(function (e) { e.remove(); });
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* file URLs may refuse */ }
  }

  // ---- Events ----
  function bindBoard() {
    document.querySelectorAll('.tab[data-tab]').forEach(function (b) {
      b.addEventListener('click', function () { state.tab = b.getAttribute('data-tab'); state.selected = null; render(); });
    });
    var q = document.getElementById('q');
    if (q) q.addEventListener('input', function () { state.q = q.value; state.shown = 50; render(); });
    var cat = document.getElementById('cat');
    if (cat) cat.addEventListener('change', function () { state.category = cat.value; state.shown = 50; render(); });
    var chain = document.getElementById('chain');
    if (chain) chain.addEventListener('change', function () { state.chain = chain.value; state.shown = 50; render(); });
    var scope = document.getElementById('scope');
    if (scope) scope.addEventListener('change', function () { state.scope = scope.value; state.shown = 50; render(); });
    document.querySelectorAll('[data-sort]').forEach(function (b) {
      b.addEventListener('click', function () {
        var k = b.getAttribute('data-sort');
        if (state.sort === k) state.dir = -state.dir; else { state.sort = k; state.dir = k === 'name' ? 1 : -1; }
        render();
      });
    });
    document.querySelectorAll('#board tr[data-slug]').forEach(function (tr) {
      tr.addEventListener('click', function () { state.selected = tr.getAttribute('data-slug'); renderDrawer(); });
      tr.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); state.selected = tr.getAttribute('data-slug'); renderDrawer(); } });
    });
    var more = document.getElementById('more');
    if (more) more.addEventListener('click', function () { state.shown += 50; render(); });
    var gw = document.getElementById('gw');
    if (gw) gw.addEventListener('input', function () {
      state.growthWeight = parseFloat(gw.value);
      document.getElementById('gwv').textContent = state.growthWeight.toFixed(2);
      state.tab = 'board'; render();
    });
    var mr = document.getElementById('mr');
    if (mr) mr.addEventListener('input', function () {
      state.maturityRange = parseFloat(mr.value);
      document.getElementById('mrv').textContent = state.maturityRange.toFixed(2);
      state.tab = 'board'; render();
    });
    var reset = document.getElementById('resetModel');
    if (reset) reset.addEventListener('click', function () {
      state.growthWeight = DATA.model.growth_weight; state.maturityRange = DATA.model.maturity_range;
      state.tab = 'board'; render();
    });
  }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDrawer(); });

  // Deep links: #<slug> opens a protocol's detail; ?scope= / ?category= / ?tab= preset the board.
  try {
    var params = new URLSearchParams(location.search);
    if (params.get('scope') && ['all', 'watchlist', 'early'].indexOf(params.get('scope')) >= 0) state.scope = params.get('scope');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('tab') && ['board', 'live', 'method'].indexOf(params.get('tab')) >= 0) state.tab = params.get('tab');
    if (params.get('q')) state.q = params.get('q');
    var hash = (location.hash || '').replace(/^#/, '');
    if (hash && rowBySlug(hash)) state.selected = hash;
  } catch (e) { /* ignore malformed deep links */ }

  render();
})();
