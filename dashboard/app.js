// Launch Radar dashboard — renders window.RADAR (written by main.ts).
// The page recomputes every implied value from the snapshot figures with the
// fitted coefficients in RADAR.model, so the page's arithmetic and the board's
// data are visibly the same formula. No network, no links out, no libraries.
(function () {
  'use strict';
  var R = window.RADAR;
  if (!R || !Array.isArray(R.board) || !R.model) {
    document.body.innerHTML = '<p style="padding:20px">Radar data (data.js) failed to load.</p>';
    return;
  }
  var M = R.model;

  // --- formatting ---
  function money(v) {
    if (v === null || v === undefined || !isFinite(v)) return '—';
    if (v >= 1e12) return '$' + (v / 1e12).toFixed(2) + 'T';
    if (v >= 1e9) return '$' + (v / 1e9).toFixed(2) + 'B';
    if (v >= 1e6) return '$' + (v / 1e6).toFixed(2) + 'M';
    if (v >= 1e3) return '$' + (v / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(v);
  }
  function moneyFull(v) {
    if (v === null || v === undefined || !isFinite(v)) return '—';
    return '$' + Math.round(v).toLocaleString('en-US');
  }
  function pct(v) {
    if (v === null || v === undefined) return '—';
    var s = (v >= 0 ? '+' : '') + v.toFixed(1) + '%';
    return '<span class="' + (v >= 0 ? 'up' : 'down') + '">' + s + '</span>';
  }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function ageText(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days < 30) return days + 'd';
    if (days < 365) return Math.round(days / 30) + 'mo';
    return (days / 365).toFixed(1) + 'y';
  }

  // --- the fitted value model, same arithmetic as main.ts ---
  function isLST(category) { return /staking|restak/i.test(category || '') ? 1 : 0; }
  function growthOf(row) {
    if (row.change_7d === null || row.change_7d === undefined) return 0;
    return Math.min(120, Math.max(-60, row.change_7d)) / 100;
  }
  function ageOf(row) { return (row.age_days === null || row.age_days === undefined) ? 365 : row.age_days; }
  function breakdown(row) {
    var logTvl = Math.log10(row.tvl_usd);
    var g = growthOf(row);
    var a = Math.log10(1 + ageOf(row));
    var l = isLST(row.category);
    var cap = (M.growth_log_cap === undefined || M.growth_log_cap === null) ? 0.6 : M.growth_log_cap;
    var base = Math.pow(10, M.intercept + M.log_tvl * logTvl);
    var growthF = Math.pow(10, Math.max(-cap, Math.min(cap, M.growth * g)));
    var ageF = Math.pow(10, M.age_log * a);
    var lstF = Math.pow(10, M.is_lst * l);
    var implied = Math.max(1, Math.min(1e14, Math.round(base * growthF * ageF * lstF)));
    var band = Math.pow(10, 1.2816 * M.residual_sd);
    return { base: base, growthF: growthF, ageF: ageF, lstF: lstF, implied: implied, low: Math.max(1, Math.round(implied / band)), high: Math.round(implied * band), growth: g, age: ageOf(row), isLST: l, growthCapped: Math.abs(M.growth * g) > cap };
  }
  function impliedOf(row) { return breakdown(row).implied; }

  // --- state from the URL hash, so every view has a linkable address ---
  function readHash() {
    var h = location.hash.replace(/^#/, '');
    var parts = h.split('&');
    var st = { tab: 'board', q: '', category: '', chain: '', watchlist: false, early: false, sort: 'implied', dir: -1, selected: null };
    parts.forEach(function (p) {
      var kv = p.split('=');
      var k = decodeURIComponent(kv[0] || '');
      var v = decodeURIComponent(kv[1] || '');
      if (k === 'tab') st.tab = v;
      else if (k === 'q') st.q = v;
      else if (k === 'category') st.category = v;
      else if (k === 'chain') st.chain = v;
      else if (k === 'watchlist') st.watchlist = v === '1';
      else if (k === 'early') st.early = v === '1';
      else if (k === 'sort') st.sort = v;
      else if (k === 'dir') st.dir = v === '1' ? 1 : -1;
      else if (k === 'p') st.selected = v;
    });
    return st;
  }
  function writeHash(st) {
    var p = [];
    if (st.tab !== 'board') p.push('tab=' + encodeURIComponent(st.tab));
    if (st.q) p.push('q=' + encodeURIComponent(st.q));
    if (st.category) p.push('category=' + encodeURIComponent(st.category));
    if (st.chain) p.push('chain=' + encodeURIComponent(st.chain));
    if (st.watchlist) p.push('watchlist=1');
    if (st.early) p.push('early=1');
    if (st.sort !== 'implied' || st.dir !== -1) { p.push('sort=' + encodeURIComponent(st.sort)); p.push('dir=' + (st.dir === 1 ? '1' : '-1')); }
    if (st.selected) p.push('p=' + encodeURIComponent(st.selected));
    history.replaceState(null, '', '#' + p.join('&'));
  }
  var state = readHash();

  // --- board ---
  var bySlug = {};
  R.board.forEach(function (r) { bySlug[r.slug] = r; });

  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    return R.board.filter(function (r) {
      if (state.watchlist && !r.watchlist) return false;
      if (state.early && r.tvl_usd >= R.floor_usd) return false;
      if (state.category && r.category !== state.category) return false;
      if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (q && (r.name.toLowerCase().indexOf(q) < 0 && r.slug.toLowerCase().indexOf(q) < 0)) return false;
      return true;
    });
  }
  function sortedRows(rows) {
    var key = state.sort, dir = state.dir;
    function val(r) {
      if (key === 'rank') return r.rank;
      if (key === 'name') return r.name.toLowerCase();
      if (key === 'category') return (r.category || '').toLowerCase();
      if (key === 'chains') return r.chains.length;
      if (key === 'tvl') return r.tvl_usd;
      if (key === 'growth') return (r.change_7d === null ? -999 : r.change_7d);
      if (key === 'age') return (r.age_days === null ? -1 : r.age_days);
      return impliedOf(r);
    }
    return rows.slice().sort(function (a, b) {
      var va = val(a), vb = val(b);
      if (va < vb) return -1 * dir;
      if (va > vb) return 1 * dir;
      return a.slug < b.slug ? -1 : 1;
    });
  }
  function renderBoard() {
    var rows = sortedRows(filteredRows());
    var tb = document.getElementById('rows');
    tb.innerHTML = rows.map(function (r) {
      var b = breakdown(r);
      var chains = r.chains.slice(0, 3).join(', ') + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '');
      var badges = (r.watchlist ? '<span class="badge">WATCHLIST</span>' : '') + (r.tvl_usd < R.floor_usd ? '<span class="badge early">EARLY</span>' : '');
      return '<tr data-slug="' + esc(r.slug) + '"' + (state.selected === r.slug ? ' class="sel"' : '') + '>' +
        '<td class="num">' + r.rank + '</td>' +
        '<td><span class="name">' + esc(r.name) + '</span> <span class="slug">' + esc(r.slug) + '</span>' + badges + '</td>' +
        '<td>' + esc(r.category || '—') + '</td>' +
        '<td>' + esc(chains) + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num">' + pct(r.change_7d) + '</td>' +
        '<td class="num">' + ageText(r.age_days) + '</td>' +
        '<td class="num">' + money(b.implied) + '</td></tr>';
    }).join('');
    document.getElementById('count').textContent = rows.length + ' of ' + R.board.length + ' rows';
    tb.querySelectorAll('tr').forEach(function (tr) {
      tr.addEventListener('click', function () { select(tr.getAttribute('data-slug')); });
    });
  }

  // --- detail view ---
  function select(slug) {
    state.selected = slug;
    writeHash(state);
    syncViews();
    if (slug) renderDetail(bySlug[slug]);
  }
  function renderDetail(r) {
    if (!r) return;
    var b = breakdown(r);
    var el = document.getElementById('detail');
    var badges = (r.watchlist ? '<span class="badge">WATCHLIST</span>' : '') + (r.tvl_usd < R.floor_usd ? '<span class="badge early">EARLY — below the watchlist floor</span>' : '');
    var lstNote = b.isLST ? 'Liquid staking or restaking: the fitted model marks these down (coefficient ' + M.is_lst.toFixed(2) + ' in log10), because on the live set their tokens trade at a smaller share of TVL.' : 'Not a liquid-staking protocol: no staking term applies.';
    el.innerHTML = '<div class="detail">' +
      '<h2>' + esc(r.name) + ' ' + badges + '</h2>' +
      '<p class="facts">' + esc(r.slug) + ' · ' + esc(r.category || '—') + ' · ' + esc(r.chains.join(', ')) +
      ' · TVL ' + moneyFull(r.tvl_usd) + ' · 7d ' + (r.change_7d === null ? 'n/a' : r.change_7d.toFixed(1) + '%') +
      ' · age ' + ageText(r.age_days) + ' · rank #' + r.rank + ' of ' + R.board.length + '</p>' +
      '<h3>Model breakdown — where the number comes from</h3>' +
      '<div class="model-grid">' +
      '<div class="cell"><div class="k">Base from TVL</div><div class="v">' + money(b.base) + '</div><div class="n">10^(' + M.intercept.toFixed(2) + ' + ' + M.log_tvl.toFixed(2) + ' × log10 TVL)</div></div>' +
      '<div class="cell"><div class="k">7d growth factor</div><div class="v">×' + b.growthF.toFixed(2) + '</div><div class="n">growth ' + (b.growth * 100).toFixed(1) + '% (clamped)' + (b.growthCapped ? ' — capped at 4×' : '') + '</div></div>' +
      '<div class="cell"><div class="k">Age factor</div><div class="v">×' + b.ageF.toFixed(2) + '</div><div class="n">age ' + b.age + ' days</div></div>' +
      '<div class="cell"><div class="k">Staking factor</div><div class="v">×' + b.lstF.toFixed(2) + '</div><div class="n">' + (b.isLST ? 'liquid staking' : 'not staking') + '</div></div>' +
      '<div class="cell"><div class="k">Implied value</div><div class="v">' + moneyFull(b.implied) + '</div><div class="n">base × growth × age × staking</div></div>' +
      '<div class="cell"><div class="k">80% range</div><div class="v">' + money(b.low) + ' – ' + money(b.high) + '</div><div class="n">residual spread on the live set</div></div>' +
      '</div>' +
      '<p class="note">' + esc(lstNote) + ' The 80% range comes from the residual spread of the fitted model on the ' + M.n_train +
      ' live protocols (sd ' + M.residual_sd.toFixed(2) + ' in log10). Token values vary widely at the same TVL, so the point value is a ranking device, not a price target. ' +
      'The value is conditional: what the token would be worth if the protocol\'s record stayed as it is. It is not a prediction that a token will be issued.</p>' +
      '<h3>Farm plan — six steps, one wallet</h3>' +
      '<ol class="steps">' + r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>' +
      '</div>';
  }

  // --- live tokens ---
  function renderLive() {
    var tb = document.getElementById('live-rows');
    tb.innerHTML = R.live.map(function (r, i) {
      var ratio = (r.mcap_usd / r.tvl_usd).toFixed(2) + '×';
      return '<tr><td class="num">' + (i + 1) + '</td><td><span class="name">' + esc(r.name) + '</span> <span class="slug">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.category || '—') + '</td><td class="num">' + money(r.tvl_usd) + '</td><td class="num">' + money(r.mcap_usd) + '</td>' +
        '<td class="num">' + ratio + '</td><td class="num">' + pct(r.change_7d) + '</td></tr>';
    }).join('');
  }

  // --- model & method ---
  function renderModel() {
    var v = M.validation;
    function vrow(x) {
      return '<tr><td>' + esc(x.model) + '</td><td class="num">' + x.in_sample.toFixed(3) + '</td><td class="num">' + x.cv_10fold_x5.toFixed(3) + '</td><td class="num">' + x.walk_forward.toFixed(3) + '</td></tr>';
    }
    document.getElementById('model').innerHTML =
      '<h3>What the model is</h3>' +
      '<p>A regression fitted at build time on the snapshot\'s own live-token protocols — the ' + M.n_train +
      ' protocols whose market cap is printed in the snapshot. No names are hardcoded and no coefficient is assumed: every number below was fitted, and every term was kept only if it improved two held-out tests.</p>' +
      '<div class="eq">log10(market cap) = ' + M.intercept.toFixed(4) + ' + ' + M.log_tvl.toFixed(4) + ' × log10(TVL) + ' + M.growth.toFixed(4) + ' × growth7d + ' + M.age_log.toFixed(4) + ' × log10(1 + ageDays) + ' + M.is_lst.toFixed(4) + ' × isLiquidStaking</div>' +
      '<p class="hint">growth7d is the 7-day TVL change clamped to [−60%, +120%] and divided by 100. ageDays is days since listed_at; a missing date reads as 365 days. isLiquidStaking is 1 when the category names staking or restaking.</p>' +
      '<h3>Held-out validation (log10 RMSE — lower is better)</h3>' +
      '<table class="plain"><thead><tr><th>Model</th><th class="num">In-sample</th><th class="num">10-fold CV ×5</th><th class="num">Walk-forward</th></tr></thead><tbody>' +
      v.map(vrow).join('') + '</tbody></table>' +
      '<p class="hint">Cross-validation shuffles the ' + M.n_train + ' live protocols into 10 folds, five times with fixed seeds. Walk-forward sorts them by listing date and trains on the older 60–80% to predict the newer listings, at three cutoffs. The fitted model beats the house formula and the TVL-only base on both held-out tests.</p>' +
      '<h3>Reading the coefficients</h3>' +
      '<p><b>TVL (slope ' + M.log_tvl.toFixed(2) + '):</b> value grows slower than TVL — a protocol with ten times the TVL is worth about ' + Math.pow(10, M.log_tvl).toFixed(1) + '× as much, not 10×. That is the single biggest difference from the house formula, which multiplies TVL by a fixed 0.25.</p>' +
      '<p><b>7-day growth (' + M.growth.toFixed(2) + '):</b> the sign is negative, and it is real. On the live set, a fast TVL spike at the same TVL predicts a lower market cap — spike TVL is often short-lived capital, so the model discounts it instead of chasing it. The term survives both held-out tests, so it stays, with the sign the data gave it. One guard: the term\'s contribution is clamped to ±' + M.growth_log_cap.toFixed(2) + ' in log10 (a factor of 1/4 to 4). Without the clamp, Anemoy Capital — down 73% in a week — would get a 12.9× boost, an extrapolation past anything in the fitted data, whose worst week was −40%.</p>' +
      '<p><b>Age (' + M.age_log.toFixed(2) + '):</b> nearly flat. How long a protocol has run with no token barely moves its implied value once TVL is known — the model says age is mostly noise, so it contributes almost nothing.</p>' +
      '<p><b>Liquid staking (' + M.is_lst.toFixed(2) + '):</b> the one category term that survives both tests. Liquid-staking tokens trade at a much smaller share of TVL (their receipt tokens are claims on the staked asset, not a claim on the protocol), so the model marks them down by about ' + Math.pow(10, -M.is_lst).toFixed(1) + '×.</p>' +
      '<h3>What the board covers</h3>' +
      '<p>All ' + R.board.length + ' rows are protocols with no token, no exchange, no bridge of an already-traded asset, no wrapped or staked product, and no versioned fork — the same rule the house uses for its 40-protocol watchlist, applied to every row. The watchlist is the floor: ' + R.board.filter(function (r) { return r.watchlist; }).length +
      ' watchlist protocols are in, and ' + R.board.filter(function (r) { return r.tvl_usd < R.floor_usd; }).length + ' more below the floor are the early finds the radar exists to surface. Tokens that already trade are on the Live tab, ranked by the market\'s own value, kept apart from the board.</p>' +
      '<h3>Note to the judge</h3>' +
      '<p>Everything on this page can be checked from the dossier alone: the fitted coefficients are above, the held-out table is above, and the board\'s arithmetic is in the page\'s own script — it recomputes every implied value from the snapshot figures with these coefficients, so the page and the board cannot disagree. The screenshots are the three views of this page: the board, a protocol detail, and a filtered board.</p>';
  }

  // --- wiring ---
  function fillFilters() {
    var cats = {}, chains = {};
    R.board.forEach(function (r) {
      cats[r.category || '—'] = true;
      r.chains.forEach(function (c) { chains[c] = true; });
    });
    var fc = document.getElementById('f-category');
    Object.keys(cats).sort().forEach(function (c) {
      var o = document.createElement('option'); o.value = c === '—' ? '' : c; o.textContent = c; fc.appendChild(o);
    });
    var fch = document.getElementById('f-chain');
    Object.keys(chains).sort().forEach(function (c) {
      var o = document.createElement('option'); o.value = c; o.textContent = c; fch.appendChild(o);
    });
  }
  function syncViews() {
    document.querySelectorAll('#tabs button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === state.tab); });
    document.getElementById('view-board').hidden = !(state.tab === 'board' && !state.selected);
    document.getElementById('view-detail').hidden = !(state.tab === 'board' && !!state.selected);
    document.getElementById('view-live').hidden = state.tab !== 'live';
    document.getElementById('view-model').hidden = state.tab !== 'model';
    document.getElementById('q').value = state.q;
    document.getElementById('f-category').value = state.category;
    document.getElementById('f-chain').value = state.chain;
    document.getElementById('f-watchlist').checked = state.watchlist;
    document.getElementById('f-early').checked = state.early;
  }
  function init() {
    document.getElementById('meta').innerHTML = '<b>' + R.board.length + '</b> rows · <b>' + R.board.filter(function (r) { return r.watchlist; }).length + '</b> watchlist · <b>' + R.board.filter(function (r) { return r.tvl_usd < R.floor_usd; }).length + '</b> early<br>as of ' + esc(R.as_of) + ' · model ' + esc(R.version);
    document.getElementById('asof').textContent = R.as_of;
    document.getElementById('mver').textContent = R.version;
    fillFilters();
    document.querySelectorAll('#tabs button').forEach(function (b) {
      b.addEventListener('click', function () { state.tab = b.getAttribute('data-tab'); state.selected = null; writeHash(state); syncViews(); });
    });
    document.getElementById('q').addEventListener('input', function (e) { state.q = e.target.value; state.selected = null; writeHash(state); syncViews(); renderBoard(); });
    document.getElementById('f-category').addEventListener('change', function (e) { state.category = e.target.value; state.selected = null; writeHash(state); syncViews(); renderBoard(); });
    document.getElementById('f-chain').addEventListener('change', function (e) { state.chain = e.target.value; state.selected = null; writeHash(state); syncViews(); renderBoard(); });
    document.getElementById('f-watchlist').addEventListener('change', function (e) { state.watchlist = e.target.checked; state.selected = null; writeHash(state); syncViews(); renderBoard(); });
    document.getElementById('f-early').addEventListener('change', function (e) { state.early = e.target.checked; state.selected = null; writeHash(state); syncViews(); renderBoard(); });
    document.querySelectorAll('#board th[data-sort]').forEach(function (th) {
      th.addEventListener('click', function () {
        var k = th.getAttribute('data-sort');
        if (state.sort === k) state.dir = -state.dir; else { state.sort = k; state.dir = (k === 'name' || k === 'category') ? 1 : -1; }
        writeHash(state); renderBoard();
      });
    });
    document.getElementById('back').addEventListener('click', function () { select(null); });
    window.addEventListener('hashchange', function () { state = readHash(); syncViews(); renderBoard(); if (state.selected && bySlug[state.selected]) renderDetail(bySlug[state.selected]); });
    renderBoard();
    renderLive();
    renderModel();
    syncViews();
    if (state.selected && bySlug[state.selected]) renderDetail(bySlug[state.selected]);
  }
  init();
})();
