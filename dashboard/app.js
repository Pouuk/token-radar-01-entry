// Token Radar v2 — the dashboard. Reads window.RADAR (written beside
// dashboard/ by main.ts) and renders the board, the detail view, the
// 758-protocol ledger and the method. No network: every byte it shows is
// in data.js. The integrity strip recomputes every row's expected value
// from the fitted constants with the same arithmetic main.ts uses, so the
// page and board.json cannot disagree without the strip saying so.
(function () {
  'use strict';
  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { view: 'board', q: '', category: 'all', verdict: 'all', wl: false, sort: 'expected', dir: -1, selected: null, auditQ: '' };

  var usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return usd0.format(n);
  }
  function fmtMoney(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    var sign = n < 0 ? '-' : '';
    var abs = Math.abs(n);
    if (abs < 100) return sign + '$' + abs.toFixed(2);
    return sign + usd0.format(abs);
  }
  function fmtPct(n, d) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + (n * 100).toFixed(d === undefined ? 1 : d) + '%';
  }
  function fmtGrowth(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(1) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function clamp(x, lo, hi) { return Math.min(hi, Math.max(lo, x)); }

  // ---- the model, recomputed in the page from the fitted constants ----
  function curveVal(tvl) { return Math.pow(10, DATA.curve.intercept + DATA.curve.slope * Math.log10(Math.max(1, tvl))); }
  function ageBucket(age) {
    var b = [[0, 180], [181, 365], [366, 730], [731, 1100], [1101, Infinity]];
    for (var i = 0; i < b.length; i++) if (age >= b[i][0] && age <= b[i][1]) return i;
    return 4;
  }
  function tableOdds(row) {
    var age = row.age_days === null || row.age_days === undefined ? 365 : row.age_days;
    var b = ageBucket(age);
    var br = DATA.odds.bucket_rates[b];
    var cat = row.category || 'Other';
    var cell = null;
    for (var i = 0; i < DATA.odds.cells.length; i++) {
      var c = DATA.odds.cells[i];
      if (c[0] === b && c[1] === cat) { cell = c; break; }
    }
    if (!cell) return clamp(br, 0.05, 0.95);
    return clamp((cell[3] + 5 * br) / (cell[2] + 5), 0.05, 0.95);
  }
  function logisticOdds(row) {
    var age = row.age_days === null || row.age_days === undefined ? 365 : row.age_days;
    var g = clamp(row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d, -60, 120) / 100;
    var f = [Math.log(row.tvl_usd), Math.log(1 + age), g, Math.log(1 + row.chains.length)];
    var z = [1];
    for (var j = 0; j < 4; j++) z.push((f[j] - DATA.odds.logistic_means[j]) / DATA.odds.logistic_sds[j]);
    var s = 0;
    for (var k = 0; k < 5; k++) s += z[k] * DATA.odds.logistic_beta[k];
    return 1 / (1 + Math.exp(-s));
  }
  function oddsOf(row) {
    var t = tableOdds(row);
    if (!DATA.odds.use_blend) return t;
    return clamp(0.5 * t + 0.5 * logisticOdds(row), 0.05, 0.95);
  }
  function expectedOf(row) { return curveVal(row.tvl_usd) * oddsOf(row); }

  // ---- integrity strip: the page checks itself against board.json ----
  function integrity() {
    var checks = [];
    var lanes = DATA.ledger.lanes;
    var laneSum = 0; for (var i = 0; i < lanes.length; i++) laneSum += lanes[i].count;
    checks.push({ name: 'ledger sums to 758', pass: laneSum === 758, detail: laneSum + '/758 filed' });
    var wlRanked = DATA.rows.filter(function (r) { return r.watchlist; }).length;
    checks.push({ name: 'watchlist covered', pass: wlRanked === DATA.watchlist_size, detail: wlRanked + '/' + DATA.watchlist_size + ' ranked' });
    var stepsOk = DATA.rows.every(function (r) { return r.farm_steps && r.farm_steps.length === 7; });
    checks.push({ name: 'every row has a 7-step farm plan', pass: stepsOk, detail: DATA.rows.length + ' rows' });
    var worst = 0, worstSlug = '';
    for (var j = 0; j < DATA.rows.length; j++) {
      var r = DATA.rows[j];
      var err = Math.abs(expectedOf(r) - r.implied_value_usd) / Math.max(1, r.implied_value_usd);
      if (err > worst) { worst = err; worstSlug = r.slug; }
    }
    checks.push({ name: 'page recomputes every expected value', pass: worst < 0.001, detail: 'worst error ' + (worst * 100).toFixed(3) + '% (' + worstSlug + ')' });
    var ranksOk = true;
    for (var k = 0; k < DATA.rows.length; k++) if (DATA.rows[k].rank !== k + 1) ranksOk = false;
    checks.push({ name: 'ranks are exactly 1..N', pass: ranksOk, detail: DATA.rows.length + ' rows' });
    var sortedOk = true;
    for (var m = 1; m < DATA.rows.length; m++) if (DATA.rows[m].implied_value_usd > DATA.rows[m - 1].implied_value_usd) sortedOk = false;
    checks.push({ name: 'implied value does not rise with rank', pass: sortedOk, detail: 'rank 1 ' + fmtUsd(DATA.rows[0].implied_value_usd) });
    var vc = { FARM: 0, THIN: 0, SKIP: 0 };
    DATA.rows.forEach(function (r) { vc[r.verdict]++; });
    checks.push({ name: 'verdict counts match the rows', pass: vc.FARM === DATA.verdict_counts.FARM && vc.THIN === DATA.verdict_counts.THIN && vc.SKIP === DATA.verdict_counts.SKIP, detail: vc.FARM + ' FARM / ' + vc.THIN + ' THIN / ' + vc.SKIP + ' SKIP' });
    var excl = lanes.filter(function (l) { return l.key === 'excluded'; })[0];
    checks.push({ name: 'every excluded protocol is named in the audit', pass: DATA.ledger.audit.length === (excl ? excl.count : -1), detail: DATA.ledger.audit.length + ' named' });
    var passed = checks.filter(function (c) { return c.pass; }).length;
    return { checks: checks, passed: passed, total: checks.length, worst: worst };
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
    var p = new URLSearchParams(hash);
    if (p.get('view')) state.view = p.get('view');
    if (p.get('q') !== null) state.q = p.get('q');
    if (p.get('cat')) state.category = p.get('cat');
    if (p.get('ver')) state.verdict = p.get('ver');
    if (p.get('wl')) state.wl = p.get('wl') === '1';
    if (p.get('sort')) state.sort = p.get('sort');
    if (p.get('p')) state.selected = p.get('p');
    if (p.get('aq') !== null) state.auditQ = p.get('aq');
  }
  function writeHash() {
    var p = new URLSearchParams();
    if (state.view !== 'board') p.set('view', state.view);
    if (state.q) p.set('q', state.q);
    if (state.category !== 'all') p.set('cat', state.category);
    if (state.verdict !== 'all') p.set('ver', state.verdict);
    if (state.wl) p.set('wl', '1');
    if (state.sort !== 'expected') p.set('sort', state.sort);
    if (state.selected) p.set('p', state.selected);
    if (state.auditQ) p.set('aq', state.auditQ);
    var next = p.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  // ---- cover: ledger, self-check line, headline validation ----
  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' })
      )
    );
  }
  function lede() {
    var v = DATA.validation;
    var curve = null, house = null;
    v.value_table.forEach(function (t) { if (t.spec === 'curve') curve = t; if (t.spec === 'house') house = t; });
    var lanes = DATA.ledger.lanes;
    function lane(key) { for (var i = 0; i < lanes.length; i++) if (lanes[i].key === key) return lanes[i]; return { count: 0, tvl_usd: 0 }; }
    return el('section', { class: 'lede' },
      el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by expected value — fitted size × launch odds' }),
      el('p', { text: 'Expected value = the size curve on TVL × the odds a token ever lists. The board ranks by the expected value (board.json carries it as implied_value_usd); the pre-odds fitted value, the odds and the P10 low end are on every row. Implied value is a model, not a promise — and most rows are not worth farming.' }),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Ranked' }), el('b', { text: String(DATA.board_size) }), el('small', { text: DATA.watchlist_size + ' watchlist + ' + DATA.early_size + ' early' })),
        el('div', { class: 'fact' }, el('span', { text: 'Live tokens set aside' }), el('b', { text: String(lane('live-capped').count + lane('live-uncapped').count) }), el('small', { text: lane('live-capped').count + ' with a market cap' })),
        el('div', { class: 'fact' }, el('span', { text: 'Excluded by rule' }), el('b', { text: String(lane('excluded').count) }), el('small', { text: 'every one named in the audit' })),
        el('div', { class: 'fact' }, el('span', { text: 'Farm verdicts' }), el('b', { text: DATA.verdict_counts.FARM + ' FARM' }), el('small', { text: DATA.verdict_counts.THIN + ' THIN / ' + DATA.verdict_counts.SKIP + ' SKIP' })),
        el('div', { class: 'fact' }, el('span', { text: 'Value: blind miss (LOO)' }), el('b', { text: '×' + v.blind_miss.loo.curve.toFixed(2) }), el('small', { text: 'vs ×' + v.blind_miss.loo.house.toFixed(2) + ' for the house formula' })),
        el('div', { class: 'fact' }, el('span', { text: 'Odds: Brier (LOO)' }), el('b', { text: v.odds_blend_brier.loo.toFixed(3) }), el('small', { text: 'vs ' + v.odds_base_brier.loo.toFixed(3) + ' base rate' }))
      )
    );
  }
  function strip() {
    var integ = integrity();
    var v = DATA.validation;
    var ok = integ.passed === integ.total;
    return el('div', { class: 'strip' },
      el('b', { class: ok ? 'pass' : 'fail', text: 'Self-check ' + integ.passed + '/' + integ.total + (ok ? ' PASS' : ' FAIL') }),
      el('span', { text: ' — ' + integ.checks.map(function (c) { return (c.pass ? '✓ ' : '✗ ') + c.detail; }).join(' · ') }),
      el('div', { class: 'sub', text: 'Value model held out: 10-fold CV ' + v.value_table.filter(function (t) { return t.spec === 'curve'; })[0].cv.toFixed(3) + ' / walk-forward ' + v.value_table.filter(function (t) { return t.spec === 'curve'; })[0].walk_forward.toFixed(3) + ' log10 RMSE vs house ' + v.value_table.filter(function (t) { return t.spec === 'house'; })[0].cv.toFixed(3) + ' / ' + v.value_table.filter(function (t) { return t.spec === 'house'; })[0].walk_forward.toFixed(3) + '. The page recomputed every row above from the fitted constants.' })
    );
  }
  function tabs() {
    function tab(view, label) {
      return el('button', { type: 'button', 'aria-pressed': state.view === view ? 'true' : 'false', text: label, onclick: function () { state.view = view; writeHash(); render(); } });
    }
    return el('div', { class: 'tabs' },
      tab('board', 'Board'),
      tab('ledger', 'Ledger & audit'),
      tab('method', 'Model & method')
    );
  }

  // ---- board view ----
  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
      if (state.verdict !== 'all' && r.verdict !== state.verdict) return false;
      if (state.wl && !r.watchlist) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    var vrank = { FARM: 0, THIN: 1, SKIP: 2 };
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'fitted') { av = a.fitted_value_usd; bv = b.fitted_value_usd; }
      else if (key === 'odds') { av = a.odds; bv = b.odds; }
      else if (key === 'net') { av = a.net_usd; bv = b.net_usd; }
      else if (key === 'netph') { av = a.net_per_hour_usd; bv = b.net_per_hour_usd; }
      else if (key === 'verdict') { av = vrank[a.verdict]; bv = vrank[b.verdict]; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }
  function sortHeader(key, label) {
    return el('th', { scope: 'col', class: (key === 'tvl' || key === 'growth' || key === 'age' || key === 'fitted' || key === 'odds' || key === 'expected' || key === 'net' || key === 'netph') ? 'num' : '' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = key === 'name' ? 1 : -1; } writeHash(); render(); } },
        label, state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }
  function boardControls() {
    var cats = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var catSel = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      cats.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    catSel.addEventListener('change', function () { state.category = catSel.value; writeHash(); render(); });
    var verSel = el('select', { id: 'verdict', 'aria-label': 'Filter by farm verdict' },
      el('option', { value: 'all', text: 'All verdicts' }),
      ['FARM', 'THIN', 'SKIP'].map(function (v) { return el('option', { value: v, text: v, selected: v === state.verdict ? 'selected' : null }); })
    );
    verSel.addEventListener('change', function () { state.verdict = verSel.value; writeHash(); render(); });
    var wlBox = el('input', { type: 'checkbox', id: 'wl', checked: state.wl ? 'checked' : null });
    wlBox.addEventListener('change', function () { state.wl = wlBox.checked; writeHash(); render(); });
    var csvBtn = el('button', { class: 'button', type: 'button', text: 'Export CSV', onclick: function () { exportCsv(); } });
    var jsonBtn = el('button', { class: 'button', type: 'button', text: 'Export JSON', onclick: function () { exportJson(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), catSel),
      el('div', { class: 'field' }, el('label', { for: 'verdict', text: 'Verdict' }), verSel),
      el('label', { class: 'check', for: 'wl' }, wlBox, 'Watchlist only'),
      csvBtn, jsonBtn,
      el('span', { class: 'count', text: filteredRows().length + ' of ' + DATA.rows.length + ' rows shown' })
    );
  }
  function download(name, text, type) {
    var blob = new Blob([text], { type: type });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 100);
  }
  function exportCsv() {
    var head = ['rank', 'slug', 'name', 'category', 'tvl_usd', 'fitted_value_usd', 'odds', 'implied_value_usd', 'net_usd', 'net_per_hour_usd', 'verdict'];
    var lines = [head.join(',')];
    sortedRows(filteredRows()).forEach(function (r) {
      lines.push([r.rank, r.slug, '"' + r.name.replace(/"/g, '""') + '"', '"' + (r.category || '').replace(/"/g, '""') + '"', r.tvl_usd, r.fitted_value_usd, r.odds.toFixed(4), r.implied_value_usd, r.net_usd.toFixed(2), r.net_per_hour_usd.toFixed(2), r.verdict].join(','));
    });
    download('token-radar-board.csv', lines.join('\n') + '\n', 'text/csv');
  }
  function exportJson() {
    download('token-radar-board.json', JSON.stringify({ rows: sortedRows(filteredRows()) }, null, 2) + '\n', 'application/json');
  }
  function boardTable() {
    var list = sortedRows(filteredRows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.verdict = 'all'; state.wl = false; writeHash(); render(); } })
      ));
    }
    var max = list[0].implied_value_usd || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtGrowth(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var netClass = r.net_usd >= 0 ? 'pos' : 'neg';
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', { class: 'name' }, el('b', { text: r.name + (r.watchlist ? '' : '') }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') + (r.watchlist ? ' · watchlist' : '') })),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', { class: 'num', text: fmtUsd(r.fitted_value_usd) }),
        el('td', { class: 'num', text: (r.odds * 100).toFixed(0) + '%' }),
        el('td', null, el('div', null,
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', { class: 'num ' + netClass, text: fmtMoney(r.net_usd) }),
        el('td', { class: 'num ' + netClass, text: fmtMoney(r.net_per_hour_usd) + '/h' }),
        el('td', null, el('span', { class: 'badge ' + r.verdict, text: r.verdict }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { text: 'Pre-token protocols, strongest expected value first. Select a row for its costed farm plan, waterfall and sensitivity. Expected = fitted × odds; net is the point-estimate farm net after gas, time and T-bill.' }),
          el('thead', null, el('tr', null,
            sortHeader('expected', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('fitted', 'Fitted'),
            sortHeader('odds', 'Odds'),
            sortHeader('expected', 'Expected'),
            sortHeader('net', 'Net'),
            sortHeader('netph', 'Net/hr'),
            sortHeader('verdict', 'Verdict')
          )),
          tbody
        )
      )
    );
  }

  // ---- detail view: one protocol, whole arithmetic ----
  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function sensitivityNet(row, capital, poolShare) {
    var share = Math.min((25 * capital) / row.tvl_usd, 0.05);
    var gross = row.implied_value_usd * poolShare * share;
    var tbill = capital * 0.04 * (row.hold_days / 365);
    return gross - row.gas_total_usd - row.time_cost_usd - tbill;
  }
  function plotSvg(row) {
    var W = 560, H = 320, L = 46, B = 30, T = 12, R = 12;
    var x0 = 6.7, x1 = 10.6, y0 = 5.0, y1 = 9.8;
    function X(lt) { return L + ((lt - x0) / (x1 - x0)) * (W - L - R); }
    function Y(lm) { return H - B - ((lm - y0) / (y1 - y0)) * (H - T - B); }
    var dots = '';
    DATA.curve_comps.forEach(function (c) {
      var lt = Math.log10(c[0]), lm = Math.log10(c[1]);
      if (lt < x0 || lt > x1 || lm < y0 || lm > y1) return;
      dots += '<circle cx="' + X(lt).toFixed(1) + '" cy="' + Y(lm).toFixed(1) + '" r="2.2" fill="#6fd3c3" opacity="0.45"/>';
    });
    var line = '';
    for (var lt = x0; lt <= x1 + 0.001; lt += 0.1) {
      var lm = DATA.curve.intercept + DATA.curve.slope * lt;
      line += (line ? ' ' : '') + X(lt).toFixed(1) + ',' + Y(lm).toFixed(1);
    }
    var rx = X(Math.log10(row.tvl_usd)), ry = Y(Math.log10(row.fitted_value_usd));
    var ticks = '';
    [[7, '$10M'], [8, '$100M'], [9, '$1B'], [10, '$10B']].forEach(function (t) {
      ticks += '<text x="' + X(t[0]).toFixed(1) + '" y="' + (H - 8) + '" fill="#93a5c0" font-size="11" text-anchor="middle">' + t[1] + '</text>';
      ticks += '<line x1="' + X(t[0]).toFixed(1) + '" y1="' + (H - B) + '" x2="' + X(t[0]).toFixed(1) + '" y2="' + T + '" stroke="#1e2c47"/>';
    });
    [[6, '$1M'], [7, '$10M'], [8, '$100M'], [9, '$1B']].forEach(function (t) {
      ticks += '<text x="' + (L - 6) + '" y="' + (Y(t[0]) + 4).toFixed(1) + '" fill="#93a5c0" font-size="11" text-anchor="end">' + t[1] + '</text>';
    });
    return '<svg class="plot" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Size curve: market cap against TVL, log scales">' + ticks + dots +
      '<polyline points="' + line + '" fill="none" stroke="#f2b544" stroke-width="2"/>' +
      '<circle cx="' + rx.toFixed(1) + '" cy="' + ry.toFixed(1) + '" r="6" fill="#f2b544" stroke="#0c1424" stroke-width="2"/>' +
      '<text x="' + Math.min(rx + 10, W - 130).toFixed(1) + '" y="' + Math.max(ry - 10, 16).toFixed(1) + '" fill="#e8eef7" font-size="12">' + row.name.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</text></svg>';
  }
  function openDetail(slug) {
    var row = null;
    DATA.rows.forEach(function (r) { if (r.slug === slug) row = r; });
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var v = DATA.validation;
    var hw = v.conformal_half_width_log10;
    var bandLo = row.fitted_value_usd * Math.pow(10, -hw) * row.odds;
    var bandHi = row.fitted_value_usd * Math.pow(10, hw) * row.odds;
    var biggestCost = row.time_cost_usd >= row.gas_total_usd && row.time_cost_usd >= row.tbill_cost_usd ? 'time (' + fmtMoney(row.time_cost_usd) + ' at $10/h)' : row.gas_total_usd >= row.tbill_cost_usd ? 'gas (' + fmtMoney(row.gas_total_usd) + ' over ' + row.tx_count + ' transactions)' : 'T-bill (' + fmtMoney(row.tbill_cost_usd) + ')';
    function wfRow(label, value, cls) {
      return el('div', { class: 'wf-row' }, el('span', { text: label }), el('b', { class: cls || '', text: value }));
    }
    var caps = [50, 100, 250, 1000];
    var shares = [0.05, 0.1, 0.2];
    var sensHead = el('tr', null, el('th', { scope: 'col', text: 'Capital' }), shares.map(function (s) { return el('th', { scope: 'col', class: 'num', text: 'Pool ' + (s * 100).toFixed(0) + '%' }); }));
    var sensBody = el('tbody');
    caps.forEach(function (cap) {
      var cells = [el('td', { class: 'num', text: fmtMoney(cap) })];
      shares.forEach(function (s) {
        var net = sensitivityNet(row, cap, s);
        cells.push(el('td', { class: 'num ' + (net >= 0 ? 'pos' : 'neg'), text: fmtMoney(net) }));
      });
      sensBody.appendChild(el('tr', null, cells));
    });
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'sub', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + (row.watchlist ? ' · on the house watchlist' : '') }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    var body = el('div', { class: 'detail-body' });
    body.appendChild(el('section', null,
      el('h3', { text: 'Expected value — what moves it' }),
      el('div', { class: 'kv' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { text: fmtGrowth(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Fitted value (curve)' }), el('b', { text: fmtUsd(row.fitted_value_usd) })),
        el('div', null, el('span', { text: 'Launch odds' }), el('b', { text: (row.odds * 100).toFixed(1) + '%' })),
        el('div', null, el('span', { text: 'Expected value' }), el('b', { text: fmtUsd(row.implied_value_usd) }))
      ),
      el('p', { class: 'sub', text: 'Size: TVL ' + fmtUsd(row.tvl_usd) + ' puts this protocol on the curve at ' + fmtUsd(row.fitted_value_usd) + '. Odds: the age-matched table says ' + (row.odds_table * 100).toFixed(0) + '% and the logistic says ' + (row.odds_logistic * 100).toFixed(0) + '%, blended 50/50 to ' + (row.odds * 100).toFixed(1) + '%. The fitted range (bootstrap P10–P90, parameter uncertainty only) is ' + fmtUsd(row.p10_value_usd) + '–' + fmtUsd(row.p90_value_usd) + '; the wider 80% predictive band on the expected value is ' + fmtUsd(bandLo) + '–' + fmtUsd(bandHi) + ', and ' + (v.conformal_coverage * 100).toFixed(0) + '% of held-out market caps fall inside such a band. The biggest farm cost is ' + biggestCost + '.' })
    ));
    body.appendChild(el('section', null,
      el('h3', { text: 'Net waterfall — fitted value to farm net' }),
      el('div', { class: 'waterfall' },
        wfRow('Fitted value (size curve)', fmtUsd(row.fitted_value_usd)),
        wfRow('× launch odds ' + (row.odds * 100).toFixed(1) + '% (table ' + (row.odds_table * 100).toFixed(0) + '% / logistic ' + (row.odds_logistic * 100).toFixed(0) + '%)', fmtUsd(row.implied_value_usd)),
        wfRow('Airdrop pool: 10% of expected value', fmtUsd(row.implied_value_usd * 0.1)),
        wfRow('× farmer’s share: 25× $' + row.capital_usd + ' / ' + fmtUsd(row.tvl_usd) + ' (capped 5%)', fmtUsd(row.gross_usd)),
        wfRow('− gas: ' + row.tx_count + ' transactions on ' + row.farm_chain, '−' + fmtMoney(row.gas_total_usd), 'down'),
        wfRow('− time: ' + row.time_hours.toFixed(1) + ' hours at $10/h', '−' + fmtMoney(row.time_cost_usd), 'down'),
        wfRow('− T-bill: 4% on $' + row.capital_usd + ' over ' + row.hold_days + ' days', '−' + fmtMoney(row.tbill_cost_usd), 'down'),
        wfRow('= Net (' + fmtMoney(row.net_per_hour_usd) + ' an hour)', fmtMoney(row.net_usd), row.net_usd >= 0 ? 'up' : 'down')
      ),
      el('p', { class: 'sub', text: 'Verdict ' + row.verdict + ': P10 expected value ' + fmtUsd(row.p10_expected_usd) + ' (P10 ' + fmtUsd(row.p10_value_usd) + ' × odds). SKIP when gas exceeds the capital or P10 is under $1M; THIN when gas is over half the capital, P10 is under $10M, or the point-estimate net is negative; FARM otherwise. Break-even share of launch value: ' + (row.break_even_share * 100 < 0.01 ? (row.break_even_share * 100).toFixed(4) : (row.break_even_share * 100).toFixed(2)) + '%. Minimum viable capital (gas at most half the capital): $' + row.min_capital_usd + '.' })
    ));
    body.appendChild(el('section', null,
      el('h3', { text: 'Sensitivity — net at other capitals and pool shares' }),
      el('div', { class: 'table-wrap' }, el('table', null,
        el('caption', { text: 'Net in dollars, recomputed live from this row’s gas, time and hold. The row’s own tier is $' + row.capital_usd + ' at a 10% pool.' }),
        el('thead', null, sensHead), sensBody
      ))
    ));
    body.appendChild(el('section', null,
      el('h3', { text: 'On the size curve' }),
      el('div', { html: plotSvg(row) }),
      el('p', { class: 'legend', text: 'Each dot is a live-token protocol the curve was fitted on (128 comps); the gold line is log10(mcap) = ' + DATA.curve.intercept.toFixed(4) + ' + ' + DATA.curve.slope.toFixed(4) + ' × log10(TVL); the gold dot is this protocol at its fitted value. Log scales on both axes.' })
    ));
    body.appendChild(el('section', null,
      el('h3', { text: 'Farm plan — 7 steps, as board.json states them' }),
      el('ol', { class: 'steps' }, row.farm_steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    dialog.appendChild(body);
    if (typeof dialog.showModal === 'function') { if (!dialog.open) dialog.showModal(); }
    else dialog.setAttribute('open', '');
  }

  // ---- ledger & audit view ----
  function ledgerView() {
    var lanes = DATA.ledger.lanes;
    var laneCards = lanes.map(function (l) {
      return el('div', { class: 'lane' },
        el('span', { text: l.label }),
        el('b', { text: String(l.count) }),
        el('small', { text: fmtUsd(l.tvl_usd) + ' of TVL · ' + ((l.count / 758) * 100).toFixed(1) + '% of the snapshot' })
      );
    });
    var q = state.auditQ.trim().toLowerCase();
    var audit = DATA.ledger.audit.filter(function (a) {
      if (!q) return true;
      return (a.name + ' ' + a.slug + ' ' + (a.category || '') + ' ' + a.rule).toLowerCase().indexOf(q) >= 0;
    });
    var search = el('input', { type: 'search', placeholder: 'Search the set-aside list', value: state.auditQ, 'aria-label': 'Search the set-aside list' });
    search.addEventListener('input', function () { state.auditQ = search.value; writeHash(); render(); });
    var auditBody = el('tbody');
    audit.forEach(function (a) {
      auditBody.appendChild(el('tr', null,
        el('td', null, el('b', { text: a.name }), el('span', { class: 'sub', text: a.slug })),
        el('td', { text: a.category || '—' }),
        el('td', { class: 'num', text: fmtUsd(a.tvl_usd) }),
        el('td', { text: a.rule })
      ));
    });
    var liveBody = el('tbody');
    DATA.live.forEach(function (r) {
      liveBody.appendChild(el('tr', null,
        el('td', null, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') })),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtGrowth(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) })
      ));
    });
    return el('div', null,
      el('section', { class: 'panel' },
        el('h2', { text: 'The 758-protocol ledger' }),
        el('p', { class: 'sub', text: 'Every protocol in the snapshot is filed in exactly one lane. The board ranks 198; the other 560 are set aside with a stated reason, not dropped silently.' }),
        el('div', { class: 'lanes' }, laneCards)
      ),
      el('section', { class: 'panel' },
        el('h2', { text: 'Set aside — every excluded protocol and its rule' }),
        el('p', { class: 'sub', text: 'The rule is the house watchlist’s own, applied to every row: no Bridge / Canonical Bridge / Liquid Staking / Liquid Restaking / Restaked BTC / CEX category, no versioned-pool name, no wrapped / staked / staking word, no exchange-prefixed name. A wrapped or staked form of a token that already trades is not a token that does not exist yet.' }),
        el('div', { class: 'controls' }, el('div', { class: 'field' }, el('label', { text: 'Search' }), search), el('span', { class: 'count', text: audit.length + ' of ' + DATA.ledger.audit.length + ' shown' })),
        el('div', { class: 'table-wrap' }, el('table', null,
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'Category' }), el('th', { scope: 'col', class: 'num', text: 'TVL' }), el('th', { scope: 'col', text: 'Rule that excluded it' }))),
          auditBody
        ))
      ),
      el('section', { class: 'panel' },
        el('h2', { text: 'Live tokens — the market’s own values' }),
        el('p', { class: 'sub', text: 'The 24 largest live-token protocols by market cap. These are the comps the size curve was fitted on; they are never mixed into the pre-token ranking.' }),
        el('div', { class: 'table-wrap' }, el('table', null,
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', class: 'num', text: 'TVL' }), el('th', { scope: 'col', class: 'num', text: '7d' }), el('th', { scope: 'col', class: 'num', text: 'Market cap' }))),
          liveBody
        ))
      )
    );
  }

  // ---- model & method view ----
  function methodView() {
    var v = DATA.validation;
    function numTable(head, rows) {
      var thead = el('thead', null, el('tr', null, head.map(function (h, i) { return el('th', { scope: 'col', class: i > 0 ? 'num' : '', text: h }); })));
      var tbody = el('tbody');
      rows.forEach(function (r) {
        tbody.appendChild(el('tr', null, r.map(function (c, i) { return el('td', { class: i > 0 ? 'num' : '', text: c }); })));
      });
      return el('div', { class: 'table-wrap' }, el('table', null, thead, tbody));
    }
    var valueRows = v.value_table.map(function (t) {
      return [t.label, t.in_sample.toFixed(4), t.cv.toFixed(4), t.walk_forward.toFixed(4)];
    });
    valueRows.push([v.placebo.label, v.placebo.in_sample.toFixed(4), v.placebo.cv.toFixed(4), v.placebo.walk_forward.toFixed(4)]);
    var brierRows = [
      ['Age-matched category table', v.odds_table_brier.loo.toFixed(4), v.odds_table_brier.walk_forward.toFixed(4)],
      ['Logistic regression', v.odds_logistic_brier.loo.toFixed(4), v.odds_logistic_brier.walk_forward.toFixed(4)],
      ['Blend 50/50 (shipped)', v.odds_blend_brier.loo.toFixed(4), v.odds_blend_brier.walk_forward.toFixed(4)],
      ['Base rate', v.odds_base_brier.loo.toFixed(4), v.odds_base_brier.walk_forward.toFixed(4)],
    ];
    var bucketRows = DATA.odds.bucket_labels.map(function (label, i) {
      return [label, String(DATA.odds.bucket_n[i]), (DATA.odds.bucket_rates[i] * 100).toFixed(1) + '%'];
    });
    var b = DATA.odds.logistic_beta, m = DATA.odds.logistic_means, s = DATA.odds.logistic_sds;
    return el('div', null,
      el('section', { class: 'panel' },
        el('h2', { text: 'How the value is computed' }),
        el('div', { class: 'formula', text: 'log10(mcap) = ' + DATA.curve.intercept.toFixed(4) + ' + ' + DATA.curve.slope.toFixed(4) + ' × log10(TVL)      fitted at runtime on ' + v.value_comps + ' live-token comps' }),
        el('p', { class: 'sub', text: 'Expected value = fitted value × launch odds. The odds are a cohort rate: the share of protocols like this one that already record a token — an age-matched category table blended 50/50 with a logistic regression on log TVL, log age, 7-day growth and log chain count.' }),
        el('h3', { text: 'Value model, held out twice (log10 RMSE, lower is better)' }),
        numTable(['Construction', 'In-sample', '10-fold CV ×5', 'Walk-forward'], valueRows),
        el('p', { class: 'sub', text: 'The fitted model (TVL + growth + age + liquid-staking dummy) loses both held-out tests to the curve alone — walk-forward 1.161 vs 0.926 — and the age term is what breaks it: it wrecks the walk-forward in every scheme tried (five cutoffs, three seeds). Growth and the liquid-staking dummy improve both tests but by less than the 0.01 noise margin, so they are not kept as price terms. Age and growth enter the model through the odds instead, where they pass. The placebo — another protocol’s growth in place of the protocol’s own — fails both tests (CV 0.933, walk-forward 1.078), as a noise control must.' }),
        el('h3', { text: 'Blind miss — median absolute log error as a multiple' }),
        el('div', { class: 'kv' },
          el('div', null, el('span', { text: 'Curve, leave-one-out' }), el('b', { text: '×' + v.blind_miss.loo.curve.toFixed(2) })),
          el('div', null, el('span', { text: 'House, leave-one-out' }), el('b', { text: '×' + v.blind_miss.loo.house.toFixed(2) })),
          el('div', null, el('span', { text: 'Curve, walk-forward' }), el('b', { text: '×' + v.blind_miss.walk_forward.curve.toFixed(2) })),
          el('div', null, el('span', { text: 'House, walk-forward' }), el('b', { text: '×' + v.blind_miss.walk_forward.house.toFixed(2) }))
        ),
        el('p', { class: 'sub', text: 'The 80% predictive band (conformal, from leave-one-out residuals, half-width ' + v.conformal_half_width_log10.toFixed(2) + ' log10) covers ' + (v.conformal_coverage * 100).toFixed(0) + '% of held-out market caps — honest is about four fifths. The farm verdict’s P10 is the narrower bootstrap P10 of the fitted value (parameter uncertainty only); the detail view shows the wider predictive band beside it.' })
      ),
      el('section', { class: 'panel' },
        el('h2', { text: 'How the odds are computed' }),
        el('h3', { text: 'Brier score, out of sample (lower is better)' }),
        numTable(['Odds design', 'Leave-one-out', 'Walk-forward (median of 5)'], brierRows),
        el('p', { class: 'sub', text: 'The blend beats the table alone on both out-of-sample tests, so the blend ships. Single signals, leave-one-out: age bucket alone ' + v.odds_age_only_brier_loo.toFixed(4) + ' (the strongest single signal), category alone ' + v.odds_category_only_brier_loo.toFixed(4) + ' (not kept on its own). Pool: ' + v.odds_pool + ' dated protocols, ' + (v.odds_token_rate * 100).toFixed(1) + '% record a token.' }),
        el('h3', { text: 'Token rate by age — the table’s backbone' }),
        numTable(['Age bucket', 'Protocols', 'Already have a token'], bucketRows),
        el('p', { class: 'sub', text: 'The token rate rises with age: a protocol that has run three years with no token is far more likely to be a protocol that will eventually list one than a three-month-old one is. Within a bucket the rate varies by category — the cell rate is shrunk five protocols’ worth toward its bucket rate and clamped to 5%…95%, so a thin cell cannot swing the board on one protocol. Logistic coefficients (intercept, then standardised log TVL, log age, growth, log chains): ' + b.map(function (x) { return x.toFixed(3); }).join(', ') + '. Growth enters with a negative weight (' + b[3].toFixed(2) + '): at the same TVL, a fast 7-day spike predicts a lower chance of a token, the same sign the value test found.' })
      ),
      el('section', { class: 'panel' },
        el('h2', { text: 'How the farm plans are costed' }),
        el('p', { class: 'sub', text: 'One scenario, stated up front: the airdrop pool is 10% of the row’s expected value; an active farmer’s points are worth 25× a passive deposit of the same size, so the farmer’s share of the pool is 25 × capital / TVL, capped at 5%; the cost is every transaction’s gas over the hold (2 to set up, 1 a week, 1 to exit) plus the time at $10 an hour plus the 4% T-bill return the deployed capital would have earned over the hold. Capital by TVL: $250 at $1B+, $150 at $250M+, $100 at $75M+, else $50. Gas by cheapest chain: Ethereum ~$12, Solana ~$0.05, major L2s ~$1, other chains ~$0.50 a transaction. Hold: 60 days under 6 months old, 45 days under a year, 30 days above.' }),
        el('p', { class: 'sub', text: 'Verdict, computed at the P10 of the row’s value range: SKIP when gas alone exceeds the capital or the P10 expected value is under $1M; THIN when gas is over half the capital, the P10 is under $10M, or the point-estimate net is negative; FARM otherwise. The net condition is the one addition to the plain P10 rule: a row that clears the P10 thresholds while its own arithmetic loses money — the giants, where a $250 position is a rounding error of the TVL — is THIN, not FARM. Only ' + DATA.verdict_counts.FARM + ' of ' + DATA.board_size + ' rows are FARM; the board says don’t farm the rest.' }),
        el('div', { class: 'note' }, el('b', { text: 'What this board does not claim. ' }), el('span', { text: 'No airdrop yield is invented anywhere: the net is the farmer’s share of a stated 10% pool at stated points, minus stated costs. The odds are a cohort rate, never a launch date — the snapshot carries no launch dates, so no launch clock is built and none is claimed. A protocol “records no token”, never “has none”: its DefiLlama record may simply not carry one.' }))
      )
    );
  }

  // ---- render ----
  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(strip());
    shell.appendChild(tabs());
    if (state.view === 'ledger') shell.appendChild(ledgerView());
    else if (state.view === 'method') shell.appendChild(methodView());
    else {
      shell.appendChild(boardControls());
      shell.appendChild(boardTable());
    }
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
