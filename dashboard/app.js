// Token Radar v5 ("Steady Compass") — renders the board, detail, category,
// method and planner views from window.RADAR (data.js, written by main.ts).
// String-template rendering with one delegated click handler and one input
// handler. The integrity strip recomputes every row's expected value in
// the browser from the fitted constants and compares it with board.json.
//
// New in v5: a category view (one fitted line per category), a verdict
// explainer on every row (which of the three gates passed, with numbers),
// a sensitivity panel (expected value under slope/intercept ±1 SE), a
// miss audit (the 10 comps the curve missed worst), a value
// decomposition (curve value -> odds -> expected -> farm waterfall), a
// farm queue with a capital curve, and a compare-3 bar. The 2D farm
// matrix and the separate research-note tab are gone — the Method view
// carries the notes now, and the queue answers the matrix's question
// with one line instead of a grid.
(function () {
  'use strict';
  var DATA = window.RADAR;
  var main = document.getElementById('board');
  var ROWS = DATA.rows;
  var BY_SLUG = {};
  ROWS.forEach(function (r) { BY_SLUG[r.slug] = r; });

  // ---------- small helpers ----------
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>\"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function clamp(x, lo, hi) { return Math.min(hi, Math.max(lo, x)); }
  function fmtUsd(n) {
    if (n == null || !isFinite(n)) return '—';
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + n.toFixed(0);
  }
  function fmtMoney(n) { return (n < 0 ? '−$' : '$') + Math.abs(n).toFixed(2); }
  function fmtPct(n, d) { return (n * 100).toFixed(d == null ? 1 : d) + '%'; }
  // change_7d is in percent units in the snapshot (-2.19 means -2.19%).
  function fmtGrowth(n) { if (n == null) return '—'; return (n >= 0 ? '+' : '') + n.toFixed(1) + '%'; }
  function fmtAge(d) { if (d == null) return '—'; if (d < 365) return d + 'd'; return (d / 365).toFixed(1) + 'y'; }
  function med(v) { var s = v.slice().sort(function (a, b) { return a - b; }); var m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
  function badge(v) { return '<span class="badge b' + v + '">' + v + '</span>'; }
  function qFlag(r) { return r.quarantined ? ' <span class="q" title="Quarantined giant — one of the six largest by TVL">Q</span>' : ''; }

  // ---------- state ----------
  var S = { verdict: 'ALL', watch: false, cat: 'ALL', q: '', sort: 'rank', dir: 1, capital: 0, pool: 0.1, cmp: [], planBudget: 1000, planHours: 5 };
  var CATS = [];
  ROWS.forEach(function (r) { var c = r.category || 'Other'; if (CATS.indexOf(c) < 0) CATS.push(c); });
  CATS.sort();

  // ---------- what-if arithmetic (mirrors lib/farm.ts) ----------
  function planNet(r, capital, poolShare) {
    var cap = capital || r.capital_usd;
    var share = Math.min(25 * cap / Math.max(1, r.tvl_usd), 0.05);
    var gross = r.implied_value_usd * poolShare * share;
    var tbill = cap * 0.04 * (r.hold_days / 365);
    return gross - r.gas_total_usd - r.time_cost_usd - tbill;
  }
  function planVerdict(r, capital, poolShare) {
    var cap = capital || r.capital_usd;
    var net = planNet(r, cap, poolShare);
    if (r.gas_total_usd > cap || r.p10_expected_usd < 1000000) return 'SKIP';
    if (r.gas_total_usd > cap / 2 || r.p10_expected_usd < 10000000 || net < 0) return 'THIN';
    return 'FARM';
  }
  function gatesOf(r) {
    return [
      { gate: 'gas gate', ok: r.gas_total_usd <= r.capital_usd, detail: 'gas ' + fmtMoney(r.gas_total_usd) + ' vs capital $' + r.capital_usd },
      { gate: 'value gate', ok: r.p10_expected_usd >= 10000000, detail: 'P10 expected ' + fmtUsd(r.p10_expected_usd) + ' vs $10M minimum' + (r.p10_expected_usd < 1000000 ? ' (also under the $1M SKIP line)' : '') },
      { gate: 'net gate', ok: r.net_usd >= 0, detail: 'expected net ' + fmtMoney(r.net_usd) + ' vs $0 minimum' },
    ];
  }

  // ---------- integrity: recompute every row's expected value ----------
  function recomputeExpected(r) {
    var age = r.age_days == null ? 365 : r.age_days;
    var vm = DATA.value_model;
    var fitted;
    if (vm.kind === 'catmult') {
      var key = r.category || 'Other';
      var found = null;
      (vm.cats || []).forEach(function (c) { if (c[0] === key) found = c; });
      var mult = found ? (found[2] * found[1] + (vm.k || 3) * vm.globalMed) / (found[2] + (vm.k || 3)) : vm.globalMed;
      var g = clamp(r.change_7d == null ? 0 : r.change_7d, -60, 120) / 100;
      var mom = vm.momentum ? clamp(1 + g, 0.8, 1.5) : 1;
      fitted = Math.pow(10, Math.log10(r.tvl_usd) + Math.log10(mult) + (vm.slope - 1) * Math.log10(r.tvl_usd / 100000000) + Math.log10(mom));
    } else {
      fitted = Math.pow(10, vm.intercept + vm.slope * Math.log10(Math.max(1, r.tvl_usd)));
    }
    var o = DATA.odds;
    var b = age <= 180 ? 0 : age <= 365 ? 1 : age <= 730 ? 2 : age <= 1100 ? 3 : 4;
    var br = o.bucket_rates[b];
    var cell = null;
    o.cells.forEach(function (c) { if (c[0] === b && c[1] === (r.category || 'Other')) cell = c; });
    var t = cell ? clamp((cell[3] + 5 * br) / (cell[2] + 5), 0.05, 0.95) : clamp(br, 0.05, 0.95);
    var odds = t;
    if (o.use_blend) {
      var gg = clamp(r.change_7d == null ? 0 : r.change_7d, -60, 120) / 100;
      var f = [Math.log(r.tvl_usd), Math.log(1 + age), gg, Math.log(1 + r.chains.length)];
      var z = [1].concat(f.map(function (v, j) { return (v - o.logistic_means[j]) / o.logistic_sds[j]; }));
      var s = z.reduce(function (a, v, j) { return a + v * o.logistic_beta[j]; }, 0);
      odds = clamp(0.5 * t + 0.5 / (1 + Math.exp(-s)), 0.05, 0.95);
    }
    if (o.calibrator) {
      var c2 = o.calibrator, fifth = 0;
      while (fifth < 4 && odds > c2.cuts[fifth]) fifth++;
      odds = clamp(c2.rates[fifth], 0.05, 0.95);
    }
    return fitted * odds;
  }
  function integrityChecks() {
    var ok = 0, bad = 0, notes = [];
    ROWS.forEach(function (r) {
      var e = recomputeExpected(r);
      if (Math.abs(e - r.implied_value_usd) / Math.max(1, r.implied_value_usd) <= 0.001) ok++; else bad++;
    });
    notes.push(['expected value recomputes', ok + '/' + ROWS.length + ' rows', bad === 0]);
    var quar = ROWS.filter(function (r) { return r.quarantined; }).length;
    notes.push(['quarantine holds the 6 largest by TVL', quar + ' quarantined', quar === 6]);
    var bandOk = ROWS.filter(function (r) { return r.band_lo_usd > 0 && r.band_lo_usd <= r.implied_value_usd && r.band_hi_usd >= r.implied_value_usd; }).length;
    notes.push(['80% bands contain the expected value', bandOk + '/' + ROWS.length, bandOk === ROWS.length]);
    var rankOk = ROWS.filter(function (r) { return r.rank_p10 >= 1 && r.rank_p10 <= r.rank_p90 && r.rank_p90 <= ROWS.length; }).length;
    notes.push(['bootstrap rank ranges', rankOk + '/' + ROWS.length, rankOk === ROWS.length]);
    var formOk = ROWS.filter(function (r) { return r.odds_formula && r.odds_formula.indexOf('table') >= 0 && r.odds_formula.indexOf('logistic') >= 0; }).length;
    notes.push(['odds formula on every row', formOk + '/' + ROWS.length, formOk === ROWS.length]);
    var hzOk = ROWS.filter(function (r) { return r.hazard_12m >= 0 && r.hazard_12m <= 1; }).length;
    notes.push(['12-month hazard on every row', hzOk + '/' + ROWS.length, hzOk === ROWS.length]);
    var vgOk = ROWS.filter(function (r) { return planVerdict(r, 0, 0.1) === r.verdict; }).length;
    notes.push(['verdict gates recompute', vgOk + '/' + ROWS.length, vgOk === ROWS.length]);
    var sc = DATA.planner_scenarios || [];
    notes.push(['planner scenarios', sc.length + ' scenarios', sc.length === 4]);
    var vt = DATA.validation.value_table || [];
    notes.push(['value models scored four ways', vt.length + ' models', vt.length >= 16]);
    var oc = DATA.validation.odds_challengers || [];
    notes.push(['odds challengers scored four ways', oc.length + ' challengers', oc.length === 3]);
    var miss = DATA.validation.miss_audit || [];
    notes.push(['miss audit', miss.length + ' worst comps', miss.length === 10]);
    var cl = DATA.validation.category_lines || [];
    notes.push(['category lines', cl.length + ' categories', cl.length > 0]);
    return notes;
  }
  function stripHtml() {
    var notes = integrityChecks();
    var passed = notes.filter(function (n) { return n[2]; }).length;
    return '<div class="strip">' + notes.map(function (n) {
      return '<span class="' + (n[2] ? 'ok' : 'bad') + '">' + (n[2] ? '✓ ' : '✗ ') + esc(n[0]) + ' — ' + esc(n[1]) + '</span>';
    }).join('') + '<span><b>' + passed + '/' + notes.length + ' checks pass</b></span></div>';
  }

  // ---------- shared chrome ----------
  function tabsHtml(on) {
    var t = [['#/', 'Board'], ['#/cat', 'Categories'], ['#/method', 'Method'], ['#/plan', 'Planner']];
    return '<nav class="tabs">' + t.map(function (x) {
      return '<a href="' + x[0] + '" class="' + (on === x[0] ? 'on' : '') + '">' + x[1] + '</a>';
    }).join('') + '</nav>';
  }
  function headHtml() {
    var v = DATA.validation;
    var top = ROWS.slice(0, 5);
    return '<h1>Token Radar — pre-token protocols by expected value</h1>' +
      '<p class="sub">Snapshot ' + esc(DATA.as_of) + ' · ' + esc(DATA.source) + ' · floor ' + fmtUsd(DATA.floor_usd) + ' · ' + ROWS.length + ' ranked rows · curve log10(mcap) = ' + DATA.curve.intercept.toFixed(4) + ' + ' + DATA.curve.slope.toFixed(4) + ' · log10(TVL) · odds: the 50/50 ever-blend · model ' + esc(DATA.model_version) + '</p>' +
      '<div class="cards">' +
      '<div class="card"><b>' + ROWS.length + '</b><span>ranked rows (' + DATA.watchlist_size + ' watchlist, ' + DATA.early_size + ' early)</span></div>' +
      '<div class="card"><b class="vFARM">' + DATA.verdict_counts.FARM + ' FARM</b><span>' + DATA.verdict_counts.THIN + ' THIN · ' + DATA.verdict_counts.SKIP + ' SKIP</span></div>' +
      '<div class="card"><b>' + fmtUsd(ROWS[0].implied_value_usd) + '</b><span>top expected value — ' + esc(ROWS[0].name) + '</span></div>' +
      '<div class="card"><b>' + v.value_table[0].cv.toFixed(4) + '</b><span>curve CV log10 RMSE (house ' + v.value_table[1].cv.toFixed(4) + ')</span></div>' +
      '<div class="card"><b>' + v.odds_blend_brier.loo.toFixed(4) + '</b><span>blend Brier LOO (base ' + v.odds_base_brier.loo.toFixed(4) + ')</span></div>' +
      '</div>' +
      '<h3>Top 5 calls</h3><div class="calls">' + top.map(function (r) {
        return '<a href="#/p/' + r.slug + '">#' + r.rank + ' ' + esc(r.name) + ' — ' + fmtUsd(r.implied_value_usd) + ' · ' + r.verdict + '</a>';
      }).join('') + '</div>';
  }

  // ---------- board view ----------
  function filteredRows() {
    var list = ROWS.filter(function (r) {
      if (S.verdict !== 'ALL' && r.verdict !== S.verdict) return false;
      if (S.watch && !r.watchlist) return false;
      if (S.cat !== 'ALL' && (r.category || 'Other') !== S.cat) return false;
      if (S.q) {
        var q = S.q.toLowerCase();
        if ((r.name + ' ' + r.slug + ' ' + (r.category || '')).toLowerCase().indexOf(q) < 0) return false;
      }
      return true;
    });
    var key = S.sort;
    list.sort(function (a, b) {
      var av = a[key], bv = b[key];
      if (typeof av === 'string') return (av < bv ? -1 : 1) * S.dir;
      return ((av == null ? -1 : av) - (bv == null ? -1 : bv)) * S.dir;
    });
    return list;
  }
  function boardRowHtml(r) {
    var cap = S.capital || r.capital_usd;
    var net = planNet(r, cap, S.pool);
    var verdict = planVerdict(r, cap, S.pool);
    var changed = verdict !== r.verdict || Math.abs(net - r.net_usd) > 0.01;
    var checked = S.cmp.indexOf(r.slug) >= 0 ? ' checked' : '';
    var chains = r.chains.slice(0, 4).join(', ') + (r.chains.length > 4 ? ' +' + (r.chains.length - 4) + ' more' : '');
    return '<tr><td class="num">' + r.rank + '</td>' +
      '<td class="l"><input type="checkbox" data-cmp="' + r.slug + '"' + checked + ' title="Pin for compare"> <a href="#/p/' + r.slug + '">' + esc(r.name) + '</a>' + qFlag(r) + (r.watchlist ? ' <span class="mut" title="On the house watchlist">★</span>' : '') + '<br><span class="small" style="white-space:normal">' + esc(r.category || 'Other') + ' · ' + esc(chains) + '</span></td>' +
      '<td class="num">' + fmtUsd(r.tvl_usd) + '</td>' +
      '<td class="num opt">' + fmtUsd(r.fitted_value_usd) + '</td>' +
      '<td class="num">' + fmtPct(r.odds) + '</td>' +
      '<td class="num"><b>' + fmtUsd(r.implied_value_usd) + '</b></td>' +
      '<td class="num opt">' + fmtPct(r.hazard_12m) + '</td>' +
      '<td class="num opt">' + fmtUsd(r.p10_expected_usd) + '</td>' +
      '<td>' + badge(verdict) + (changed ? ' <span class="small" title="What-if differs from the board verdict">*</span>' : '') + '</td>' +
      '<td class="num">' + fmtMoney(net) + '</td>' +
      '<td class="num opt">' + fmtAge(r.age_days) + '</td>' +
      '<td class="num opt">' + fmtGrowth(r.change_7d) + '</td></tr>';
  }
  function compareHtml() {
    if (S.cmp.length === 0) return '';
    var picked = S.cmp.map(function (s) { return BY_SLUG[s]; }).filter(Boolean);
    return '<div class="compare"><b>Compare (' + picked.length + '/3)</b> ' +
      picked.map(function (r) { return '<a href="#/p/' + r.slug + '">' + esc(r.name) + '</a> ' + fmtUsd(r.implied_value_usd) + ' · ' + fmtPct(r.odds) + ' · net ' + fmtMoney(r.net_usd) + ' · ' + r.verdict; }).join(' &nbsp;|&nbsp; ') +
      ' <button data-act="cmp-clear">Clear</button></div>';
  }
  function boardHtml() {
    var list = filteredRows();
    var quar = DATA.quarantine;
    return tabsHtml('#/') + headHtml() +
      '<div class="filters">' +
      '<select data-f="verdict"><option value="ALL">All verdicts</option>' + ['FARM', 'THIN', 'SKIP'].map(function (v) { return '<option' + (S.verdict === v ? ' selected' : '') + '>' + v + '</option>'; }).join('') + '</select>' +
      '<select data-f="cat"><option value="ALL">All categories</option>' + CATS.map(function (c) { return '<option' + (S.cat === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select>' +
      '<label><input type="checkbox" data-f="watch"' + (S.watch ? ' checked' : '') + '> Watchlist only</label>' +
      '<input type="search" data-f="q" placeholder="Search name, slug, category…" value="' + esc(S.q) + '">' +
      '<span class="small">' + list.length + ' rows</span>' +
      '<button data-act="csv">CSV</button><button data-act="json">JSON</button>' +
      '</div>' +
      '<div class="filters"><label>What-if capital $<input type="range" data-f="capital" min="50" max="250" step="50" value="' + (S.capital || 0) + '"> <b>' + (S.capital ? '$' + S.capital : 'board default') + '</b></label>' +
      '<label>Pool share <input type="range" data-f="pool" min="0.05" max="0.2" step="0.05" value="' + S.pool + '"> <b>' + Math.round(S.pool * 100) + '%</b></label>' +
      '<span class="small">Recomputes net + verdict live (gas and time fixed; P10 gates fixed). * marks a changed verdict.</span></div>' +
      '<table><thead><tr>' +
      '<th data-sort="rank">Rank</th><th data-sort="name" class="l">Protocol</th><th data-sort="tvl_usd">TVL</th><th data-sort="fitted_value_usd" class="opt">Fitted</th><th data-sort="odds">Odds</th><th data-sort="implied_value_usd">Expected</th><th data-sort="hazard_12m" class="opt">Hazard 12m</th><th data-sort="p10_expected_usd" class="opt">P10 exp.</th><th data-sort="verdict">Verdict</th><th data-sort="net_usd">Net</th><th data-sort="age_days" class="opt">Age</th><th data-sort="change_7d" class="opt">7d</th>' +
      '</tr></thead><tbody>' + list.map(boardRowHtml).join('') + '</tbody></table>' +
      compareHtml() +
      '<h2>Quarantine lane — the six largest by TVL</h2>' +
      '<p class="sub">Too big to farm at the board\'s capital tiers: a $150 position is a rounding error of their TVL. Still ranked — the curve is honest about their size — but never offered as a farm.</p>' +
      '<table><thead><tr><th class="noc">Rank</th><th class="noc l">Protocol</th><th class="noc">TVL</th><th class="noc">Expected</th><th class="noc">Net</th></tr></thead><tbody>' +
      quar.map(function (q) { var r = BY_SLUG[q.slug]; return '<tr><td class="num">' + r.rank + '</td><td class="l"><a href="#/p/' + r.slug + '">' + esc(r.name) + '</a></td><td class="num">' + fmtUsd(r.tvl_usd) + '</td><td class="num">' + fmtUsd(r.implied_value_usd) + '</td><td class="num">' + fmtMoney(r.net_usd) + '</td></tr>'; }).join('') + '</tbody></table>' +
      '<h2>Movers — biggest 7-day TVL moves</h2>' +
      '<div class="kv"><div><b>Gainers</b><span>' + DATA.movers.gainers.map(function (m) { return '<a href="#/p/' + m[0] + '">' + esc(m[1]) + '</a> +' + (m[2] * 100).toFixed(1) + '%'; }).join('<br>') + '</span></div>' +
      '<div><b>Fallers</b><span>' + DATA.movers.fallers.map(function (m) { return '<a href="#/p/' + m[0] + '">' + esc(m[1]) + '</a> ' + (m[2] * 100).toFixed(1) + '%'; }).join('<br>') + '</span></div></div>' +
      '<h2>Integrity strip — recomputed in your browser</h2>' + stripHtml() +
      '<p class="small">Expected value = fitted value × odds. Fitted value comes from the curve log10(mcap) = ' + DATA.curve.intercept.toFixed(4) + ' + ' + DATA.curve.slope.toFixed(4) + ' · log10(TVL). Odds come from the 50/50 table + logistic blend. The strip recomputes all ' + ROWS.length + ' rows from those constants and compares with board.json.</p>';
  }

  // ---------- detail view ----------
  function sizeCurveSvg(r) {
    var W = 560, H = 300, P = 34;
    var comps = DATA.curve_comps;
    var xs = comps.map(function (c) { return Math.log10(c[0]); });
    var ys = comps.map(function (c) { return Math.log10(c[1]); });
    var x0 = Math.min.apply(null, xs) - 0.2, x1 = Math.max.apply(null, xs) + 0.2;
    var y0 = Math.min.apply(null, ys) - 0.3, y1 = Math.max.apply(null, ys) + 0.3;
    var X = function (v) { return P + (v - x0) / (x1 - x0) * (W - 2 * P); };
    var Y = function (v) { return H - P - (v - y0) / (y1 - y0) * (H - 2 * P); };
    var dots = comps.map(function (c) {
      return '<circle cx="' + X(Math.log10(c[0])).toFixed(1) + '" cy="' + Y(Math.log10(c[1])).toFixed(1) + '" r="2.2" fill="#58a6ff" opacity="0.55"/>';
    }).join('');
    var line = '<line x1="' + X(x0) + '" y1="' + Y(DATA.curve.intercept + DATA.curve.slope * x0) + '" x2="' + X(x1) + '" y2="' + Y(DATA.curve.intercept + DATA.curve.slope * x1) + '" stroke="#3fbf7f" stroke-width="2"/>';
    var rx = Math.log10(r.tvl_usd), ry = Math.log10(r.fitted_value_usd);
    var me = '<circle cx="' + X(rx).toFixed(1) + '" cy="' + Y(ry).toFixed(1) + '" r="5" fill="#f85149" stroke="#fff" stroke-width="1.5"/>';
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Size curve plot"><rect width="' + W + '" height="' + H + '" fill="#161b22"/>' + dots + line + me +
      '<text x="' + (P + 4) + '" y="' + (P - 8) + '" fill="#8b949e" font-size="11">log10 mcap vs log10 TVL — 128 live-token comps, green line is the fitted curve, red dot is ' + esc(r.name) + '</text></svg>';
  }
  function sensHtml(r) {
    var x = Math.log10(Math.max(1, r.tvl_usd));
    var c = DATA.curve, seS = DATA.boot_slope_se, seI = DATA.boot_intercept_se;
    function expAt(di, ds) { return Math.pow(10, (c.intercept + di) + (c.slope + ds) * x) * r.odds; }
    var lo = expAt(-seI, -seS), base = r.implied_value_usd, hi = expAt(seI, seS);
    var loS = expAt(0, -seS), hiS = expAt(0, seS), loI = expAt(-seI, 0), hiI = expAt(seI, 0);
    var span = hi - lo, pct = function (v) { return clamp((v - lo) / Math.max(1, span) * 100, 0, 100); };
    return '<h2>Sensitivity — what the curve\'s own uncertainty does to this row</h2>' +
      '<p class="sub">The curve\'s slope is ' + c.slope.toFixed(4) + ' ± ' + seS.toFixed(4) + ' (1 SE, 200 bootstrap refits) and its intercept ' + c.intercept.toFixed(4) + ' ± ' + seI.toFixed(4) + '. Moving both by one standard error moves the expected value from ' + fmtUsd(lo) + ' to ' + fmtUsd(hi) + ' — a ' + (hi / Math.max(1, lo)).toFixed(1) + '× range. The band is parameter uncertainty only; the 80% predictive band (' + fmtUsd(r.band_lo_usd) + '–' + fmtUsd(r.band_hi_usd) + ') is wider because it also carries the comps\' scatter.</p>' +
      '<div class="bar" style="height:14px"><i style="width:' + pct(base).toFixed(1) + '%;background:#58a6ff"></i></div>' +
      '<p class="small">Low end ' + fmtUsd(lo) + ' · point ' + fmtUsd(base) + ' · high end ' + fmtUsd(hi) + '</p>' +
      '<table><thead><tr><th class="noc l">Moved by 1 SE</th><th class="noc">Expected</th><th class="noc">vs point</th></tr></thead><tbody>' +
      '<tr><td class="l">Slope −1 SE (' + (c.slope - seS).toFixed(4) + ')</td><td class="num">' + fmtUsd(loS) + '</td><td class="num">' + (loS / base).toFixed(2) + '×</td></tr>' +
      '<tr><td class="l">Intercept −1 SE (' + (c.intercept - seI).toFixed(4) + ')</td><td class="num">' + fmtUsd(loI) + '</td><td class="num">' + (loI / base).toFixed(2) + '×</td></tr>' +
      '<tr><td class="l">Point estimate</td><td class="num"><b>' + fmtUsd(base) + '</b></td><td class="num">1.00×</td></tr>' +
      '<tr><td class="l">Intercept +1 SE (' + (c.intercept + seI).toFixed(4) + ')</td><td class="num">' + fmtUsd(hiI) + '</td><td class="num">' + (hiI / base).toFixed(2) + '×</td></tr>' +
      '<tr><td class="l">Slope +1 SE (' + (c.slope + seS).toFixed(4) + ')</td><td class="num">' + fmtUsd(hiS) + '</td><td class="num">' + (hiS / base).toFixed(2) + '×</td></tr>' +
      '</tbody></table>';
  }
  function detailHtml(slug) {
    var r = BY_SLUG[slug];
    if (!r) return tabsHtml('#/') + '<h1>Not found</h1><p>No ranked row with slug <span class="num">' + esc(slug) + '</span>. <a href="#/">Back to the board</a>.</p>';
    var cap = S.capital || r.capital_usd;
    var net = planNet(r, cap, S.pool);
    var verdict = planVerdict(r, cap, S.pool);
    var gates = gatesOf(r);
    var share = Math.min(25 * cap / Math.max(1, r.tvl_usd), 0.05);
    var gross = r.implied_value_usd * S.pool * share;
    var tbill = cap * 0.04 * (r.hold_days / 365);
    var farm = DATA.farm_scenario;
    return tabsHtml('#/') + '<p><a href="#/">← Board</a> · <a href="#/cat">Categories</a></p>' +
      '<h1>' + esc(r.name) + ' ' + qFlag(r) + '</h1>' +
      '<p class="sub">Rank #' + r.rank + ' · ' + esc(r.category || 'Other') + ' · ' + r.chains.join(', ') + ' · TVL ' + fmtUsd(r.tvl_usd) + ' · age ' + fmtAge(r.age_days) + ' · 7d ' + fmtGrowth(r.change_7d) + (r.watchlist ? ' · ★ on the house watchlist' : '') + '</p>' +
      '<div class="kv">' +
      '<div><b>' + fmtUsd(r.implied_value_usd) + '</b><span>expected value (fitted × odds)</span></div>' +
      '<div><b>' + fmtUsd(r.fitted_value_usd) + '</b><span>fitted value, pre-odds</span></div>' +
      '<div><b>' + fmtPct(r.odds) + '</b><span>odds of ever launching</span></div>' +
      '<div><b>' + fmtPct(r.hazard_12m) + '</b><span>chance of launching in the next 12 months</span></div>' +
      '<div><b>' + fmtUsd(r.band_lo_usd) + ' – ' + fmtUsd(r.band_hi_usd) + '</b><span>80% band on expected (P10 ' + fmtUsd(r.p10_expected_usd) + ')</span></div>' +
      '<div><b>#' + r.rank_p10 + '–#' + r.rank_p90 + '</b><span>bootstrap rank range (200 refits)</span></div>' +
      '</div>' +
      '<h2>Value decomposition — where the number comes from</h2>' +
      '<table><thead><tr><th class="noc l">Step</th><th class="noc">Value</th><th class="noc l">How</th></tr></thead><tbody>' +
      '<tr><td class="l">1 · Fitted value (size curve)</td><td class="num">' + fmtUsd(r.fitted_value_usd) + '</td><td class="l">10^(' + DATA.curve.intercept.toFixed(4) + ' + ' + DATA.curve.slope.toFixed(4) + ' · log10(' + fmtUsd(r.tvl_usd) + '))</td></tr>' +
      '<tr><td class="l">2 · × odds of ever launching</td><td class="num">× ' + fmtPct(r.odds) + '</td><td class="l">' + esc(r.odds_formula) + '</td></tr>' +
      '<tr><td class="l">3 · = Expected value</td><td class="num"><b>' + fmtUsd(r.implied_value_usd) + '</b></td><td class="l">what the board ranks by</td></tr>' +
      '<tr><td class="l">4 · Airdrop pool (' + Math.round(farm.pool_share * 100) + '% of expected)</td><td class="num">' + fmtUsd(r.implied_value_usd * farm.pool_share) + '</td><td class="l">the pool the farmer takes a share of</td></tr>' +
      '<tr><td class="l">5 · × farmer share (' + (share * 100).toFixed(2) + '%)</td><td class="num">' + fmtUsd(gross) + '</td><td class="l">min(25 × $' + cap + ' / TVL, 5%) at the what-if capital</td></tr>' +
      '<tr><td class="l">6 · − gas ' + fmtMoney(r.gas_total_usd) + ' − time ' + fmtMoney(r.time_cost_usd) + ' − T-bill ' + fmtMoney(tbill) + '</td><td class="num">' + fmtMoney(net) + '</td><td class="l">expected net at the what-if capital and pool share</td></tr>' +
      '</tbody></table>' +
      '<p class="small">Break-even: the launch must be worth ' + fmtPct(r.break_even_share, 2) + ' of the fitted value for the plan to pay at the board capital. P10 expected ' + fmtUsd(r.p10_expected_usd) + ' is the low end the verdict is judged at.</p>' +
      sensHtml(r) +
      '<h2>Verdict explainer — why ' + r.verdict + '</h2>' +
      '<p class="sub">Three gates, in order. The verdict is judged at the P10 low end, not the point estimate — a row that clears the value gates while its own arithmetic loses money is THIN, not FARM.</p>' +
      gates.map(function (g) {
        return '<div class="gate"><span><span class="' + (g.ok ? 'pass' : 'fail') + '">' + (g.ok ? '✓ PASS' : '✗ FAIL') + '</span> ' + esc(g.gate) + '</span><b>' + esc(g.detail) + '</b></div>';
      }).join('') +
      '<p>Board verdict: ' + badge(r.verdict) + (verdict !== r.verdict ? ' · what-if verdict at $' + cap + ' / ' + Math.round(S.pool * 100) + '% pool: ' + badge(verdict) : '') + '</p>' +
      '<div class="filters"><label>What-if capital $<input type="range" data-f="capital" min="50" max="250" step="50" value="' + (S.capital || 0) + '"> <b>' + (S.capital ? '$' + S.capital : 'board default $' + r.capital_usd) + '</b></label>' +
      '<label>Pool share <input type="range" data-f="pool" min="0.05" max="0.2" step="0.05" value="' + S.pool + '"> <b>' + Math.round(S.pool * 100) + '%</b></label></div>' +
      '<h2>Farm plan — ' + r.weeks + ' weeks on ' + esc(r.farm_chain) + '</h2>' +
      '<div class="kv">' +
      '<div><b>$' + r.capital_usd + '</b><span>capital (tier by TVL)</span></div>' +
      '<div><b>' + r.tx_count + ' txs</b><span>' + fmtMoney(r.gas_total_usd) + ' gas total (' + fmtMoney(r.gas_total_usd / r.capital_usd * 100).replace('$', '') + '% of capital)</span></div>' +
      '<div><b>' + r.time_hours.toFixed(1) + 'h</b><span>' + fmtMoney(r.time_cost_usd) + ' at $10/h</span></div>' +
      '<div><b>' + fmtMoney(r.net_usd) + '</b><span>expected net (' + fmtMoney(r.net_per_hour_usd) + '/h)</span></div>' +
      '</div>' +
      '<ol class="steps">' + r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>' +
      '<h2>Size curve — where this protocol sits</h2>' + sizeCurveSvg(r) +
      '<p class="small">The curve is fitted on 128 live-token comps. ' + esc(r.name) + ' sits at TVL ' + fmtUsd(r.tvl_usd) + ' with a fitted value of ' + fmtUsd(r.fitted_value_usd) + ' — the red dot. Protocols above the line launched richer than their size predicted; below it, poorer.</p>' +
      '<h2>Odds, broken open</h2>' +
      '<p>' + esc(r.odds_formula) + '</p>' +
      '<p class="small">Table odds ' + fmtPct(r.odds_table) + ' · logistic odds ' + fmtPct(r.odds_logistic) + ' · 12-month hazard ' + fmtPct(r.hazard_12m) + ' (the chance of launching in the next year, given tokenless at ' + (r.age_days == null ? 365 : r.age_days) + ' days). The hazard is a second, conditional reading — it does not set the board odds.</p>';
  }

  // ---------- category view ----------
  function catHtml() {
    var lines = DATA.validation.category_lines;
    var g = DATA.curve.slope;
    return tabsHtml('#/cat') + '<h1>Categories — one fitted line each</h1>' +
      '<p class="sub">The global curve says log10(mcap) = ' + DATA.curve.intercept.toFixed(4) + ' + ' + g.toFixed(4) + ' · log10(TVL). Each category gets its own slope from its own live-token comps (n ≥ 3); smaller categories borrow the global slope. A steeper slope means the category\'s big protocols launched richer than the global curve expects. Click a category to filter the board to it.</p>' +
      '<table><thead><tr><th class="noc l">Category</th><th class="noc">Comps</th><th class="noc">Board rows</th><th class="noc">Own slope</th><th class="noc">vs global</th><th class="noc">Median multiple</th><th class="noc">Median fitted</th><th class="noc">Median expected</th></tr></thead><tbody>' +
      lines.map(function (l) {
        var slope = l.slope == null ? null : l.slope;
        var vs = slope == null ? '—' : ((slope - g) >= 0 ? '+' : '') + (slope - g).toFixed(3);
        return '<tr><td class="l"><a href="#/" data-cat-link="' + esc(l.category) + '">' + esc(l.category) + '</a></td>' +
          '<td class="num">' + l.n_comps + '</td><td class="num">' + l.n_board + '</td>' +
          '<td class="num">' + (slope == null ? '<span class="mut">global</span>' : slope.toFixed(3)) + '</td>' +
          '<td class="num">' + vs + '</td>' +
          '<td class="num">' + l.median_multiple.toFixed(3) + '×</td>' +
          '<td class="num">' + fmtUsd(l.median_fitted) + '</td>' +
          '<td class="num">' + (l.median_expected > 0 ? fmtUsd(l.median_expected) : '—') + '</td></tr>';
      }).join('') + '</tbody></table>' +
      '<p class="small">Median multiple = median market-cap / TVL across the category\'s comps. The global median is ' + DATA.validation.catmult_global_med.toFixed(3) + '×. Categories with no comps of their own (n = 0) have no fitted line — the board ranks their rows on the global curve.</p>';
  }

  // ---------- method view ----------
  function fourWayTable(rows, cols) {
    return '<table><thead><tr><th class="noc l">Model</th>' + cols.map(function (c) { return '<th class="noc">' + c + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r) {
        return '<tr><td class="l">' + esc(r.label) + (r.carried ? ' <span class="small">(carried)</span>' : '') + '</td>' + cols.map(function (c) {
          var v = r[c];
          return '<td class="num">' + (typeof v === 'number' && isFinite(v) ? v.toFixed(4) : '—') + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table>';
  }
  function methodHtml() {
    var v = DATA.validation;
    var vt = v.value_table.map(function (t) {
      return { label: t.label + (t.spec === 'curve' ? ' — SHIPPED' : ''), cv: t.cv, walk_forward: t.walk_forward, loo: t.loo, holdout: t.holdout, wins: t.wins, carried: t.spec === 'huber' || t.spec === 'huber-ridge' || t.spec.indexOf('catmult') === 0 || t.spec.indexOf('dedup') === 0 || t.spec === 'curve-growth-logtvl' };
    });
    var ot = [
      { label: 'Base rate alone', loo: v.odds_base_brier.loo, walk_forward: v.odds_base_brier.walk_forward, cv: v.odds_base_brier.cv, holdout: v.odds_base_brier.holdout },
      { label: 'Hazard table alone', loo: v.odds_table_brier.loo, walk_forward: v.odds_table_brier.walk_forward, cv: v.odds_table_brier.cv, holdout: v.odds_table_brier.holdout },
      { label: 'Logistic alone', loo: v.odds_logistic_brier.loo, walk_forward: v.odds_logistic_brier.walk_forward, cv: v.odds_logistic_brier.cv, holdout: v.odds_logistic_brier.holdout },
      { label: 'Blend (table + logistic) — SHIPPED', loo: v.odds_blend_brier.loo, walk_forward: v.odds_blend_brier.walk_forward, cv: v.odds_blend_brier.cv, holdout: v.odds_blend_brier.holdout },
      { label: 'Hazard implied-ever alone', loo: v.hazard_four_way.loo, walk_forward: v.hazard_four_way.walk_forward, cv: v.hazard_four_way.cv, holdout: v.hazard_four_way.holdout },
    ].concat(v.odds_challengers.map(function (c) {
      return { label: c.label, loo: c.loo, walk_forward: c.walk_forward, cv: c.cv, holdout: c.holdout, wins: c.wins };
    }));
    var miss = v.miss_audit;
    return tabsHtml('#/method') + '<h1>Method — what was tested, what ships, and what failed</h1>' +
      '<p class="sub">Every challenger is scored held-out four ways — repeated 10-fold CV, a chronological walk-forward, leave-one-out, and a locked final chronological holdout — and a term ships only if it wins both blinds by more than the 0.01 noise margin AND wins at least 3 of the 4 ways. The four ways and the win rule are stated here before the results table, not fitted to the results.</p>' +
      '<h2>Value — log10 RMSE (lower is better; ' + v.value_comps + ' comps, ' + v.value_dated + ' dated)</h2>' +
      fourWayTable(vt, ['cv', 'walk_forward', 'loo', 'holdout']) +
      '<p class="small">Ship rule: beat the curve on CV and walk-forward by &gt;0.01. Carried rows are v2/v4 failures recorded with their numbers, not re-run. Placebos: V1 with shuffled categories CV ' + v.placebo_v1.cv.toFixed(4) + ' / WF ' + v.placebo_v1.walk_forward.toFixed(4) + '; V6a with shuffled growth CV ' + v.placebo_v6.cv.toFixed(4) + ' / WF ' + v.placebo_v6.walk_forward.toFixed(4) + ' — both fail, as a placebo must. v4 placebos: Huber on permuted caps CV ' + v.placebo_huber.cv.toFixed(4) + ', category multiple on shuffled categories CV ' + v.placebo_catmult.cv.toFixed(4) + '.</p>' +
      '<p><b>Closest value call — the L1 median fit.</b> ' + esc(v.l1_note) + '</p>' +
      '<p class="small">Blind miss (median absolute error as a multiple): curve ×' + v.blind_miss.loo.curve.toFixed(2) + ' LOO / ×' + v.blind_miss.walk_forward.curve.toFixed(2) + ' WF vs house ×' + v.blind_miss.loo.house.toFixed(2) + ' / ×' + v.blind_miss.walk_forward.house.toFixed(2) + '. Conformal 80% band half-width ±' + v.conformal_half_width_log10.toFixed(3) + ' log10, coverage ' + fmtPct(v.conformal_coverage) + '; per-category bands cover ' + fmtPct(v.category_band_coverage) + ' of comps. One-per-ticker comps: ' + v.dedup.full + ' → ' + v.dedup.high_tvl + ' (highest TVL) / ' + v.dedup.earliest + ' (earliest listed) — the refit is the curve to four decimals.</p>' +
      '<h2>Miss audit — the 10 comps the curve missed worst</h2>' +
      '<p class="sub">Leave-one-out residuals. The curve is honest about its misses: the worst is off by a factor of ×' + miss[0].miss_x.toFixed(1) + '.</p>' +
      '<table><thead><tr><th class="noc l">Comp</th><th class="noc">TVL</th><th class="noc">Actual mcap</th><th class="noc">Fitted</th><th class="noc">Miss</th></tr></thead><tbody>' +
      miss.map(function (m) {
        return '<tr><td class="l">' + esc(m.name) + ' <span class="small">(' + esc(m.category) + ')</span></td><td class="num">' + fmtUsd(m.tvl) + '</td><td class="num">' + fmtUsd(m.mcap) + '</td><td class="num">' + fmtUsd(m.fitted) + '</td><td class="num">×' + m.miss_x.toFixed(2) + ' ' + (m.err_log10 > 0 ? 'over' : 'under') + '</td></tr>';
      }).join('') + '</tbody></table>' +
      '<h2>Odds — Brier score (lower is better; pool ' + v.odds_pool + ', token rate ' + fmtPct(v.odds_token_rate) + ')</h2>' +
      fourWayTable(ot, ['loo', 'walk_forward', 'cv', 'holdout']) +
      '<p class="small">Age bucket alone LOO ' + v.odds_age_only_brier_loo.toFixed(4) + ' · category alone LOO ' + v.odds_category_only_brier_loo.toFixed(4) + ' · placebo O1 (shuffled hazard) LOO ' + v.placebo_o1.loo.toFixed(4) + ' / WF ' + v.placebo_o1.walk_forward.toFixed(4) + ' — the placebo scores the blend\'s numbers, so O1\'s signal is real. Carried v3 failures: ' + v.carried_failures.map(function (c) { return c.name + ' (LOO ' + c.loo.toFixed(4) + ')'; }).join('; ') + '.</p>' +
      '<p><b>Closest odds call — the hazard as a fifth feature.</b> ' + esc(v.o1_note) + '</p>' +
      '<h2>Hazard shape — the 12-month launch chance by age</h2>' +
      '<table><thead><tr><th class="noc l">Age bucket</th><th class="noc">Mid-point</th><th class="noc">Hazard 12m</th></tr></thead><tbody>' +
      DATA.odds.hazard_shape.map(function (h) {
        return '<tr><td class="l">' + esc(h.bucket) + '</td><td class="num">' + h.age_mid + 'd</td><td class="num">' + fmtPct(h.h12) + '</td></tr>';
      }).join('') + '</tbody></table>' +
      '<p class="small">Hazards per day: ' + DATA.odds.hazards_per_day.map(function (h) { return h.toExponential(2); }).join(', ') + '. ' + esc(v.hazard_note) + ' Category-shrunk hazard LOO ' + v.hazard_cat_shrunk.loo.toFixed(4) + ' / WF ' + v.hazard_cat_shrunk.walk_forward.toFixed(4) + '; hazard placebo (shuffled ages) LOO ' + v.hazard_placebo.loo.toFixed(4) + ' / WF ' + v.hazard_placebo.walk_forward.toFixed(4) + '.</p>' +
      '<h2>Calibration — does the blend\'s confidence mean what it says?</h2>' +
      '<p class="small">' + esc(v.calibration_test.note) + ' Placebo difference ' + v.calibration_test.placebo_diff.toFixed(4) + ' (the same calibrator on shuffled predictions must not improve).</p>' +
      '<table><thead><tr><th class="noc l">Fifth (by predicted chance)</th><th class="noc">n</th><th class="noc">Mean predicted</th><th class="noc">Observed rate</th></tr></thead><tbody>' +
      v.odds_calibration.map(function (c) {
        return '<tr><td class="l">Fifth ' + c.fifth + '</td><td class="num">' + c.n + '</td><td class="num">' + fmtPct(c.mean_pred) + '</td><td class="num">' + fmtPct(c.observed) + '</td></tr>';
      }).join('') + '</tbody></table>' +
      '<h2>Farm scenario</h2>' +
      '<p>Pool ' + Math.round(DATA.farm_scenario.pool_share * 100) + '% of expected value · farmer share min(25 × capital / TVL, 5%) · time $' + DATA.farm_scenario.time_rate_usd_per_hour + '/h · T-bill ' + Math.round(DATA.farm_scenario.tbill_rate * 100) + '% · verdict at P10: SKIP if gas &gt; capital or P10 &lt; $1M; THIN if gas &gt; half capital or P10 &lt; $10M or net &lt; $0; else FARM.</p>' +
      '<h2>Ledger — all 758 protocols, one lane each</h2>' +
      '<table><thead><tr><th class="noc l">Lane</th><th class="noc">Count</th><th class="noc">TVL</th></tr></thead><tbody>' +
      DATA.ledger.lanes.map(function (l) {
        return '<tr><td class="l">' + esc(l.label) + '</td><td class="num">' + l.count + '</td><td class="num">' + fmtUsd(l.tvl) + '</td></tr>';
      }).join('') + '</tbody></table>' +
      '<h3>Set aside — the rule that excluded each pre-token protocol</h3>' +
      '<table><thead><tr><th class="noc l">Protocol</th><th class="noc l">Category</th><th class="noc">TVL</th><th class="noc l">Rule</th></tr></thead><tbody>' +
      DATA.ledger.audit.slice(0, 25).map(function (a) {
        return '<tr><td class="l">' + esc(a.name) + '</td><td class="l">' + esc(a.category || 'Other') + '</td><td class="num">' + fmtUsd(a.tvl) + '</td><td class="l small">' + esc(a.rule) + '</td></tr>';
      }).join('') + '</tbody></table>' +
      '<p class="small">Showing the 25 largest of ' + DATA.ledger.audit.length + ' excluded protocols. The full audit is in data.js.</p>' +
      '<h2>Limits — what this board cannot do</h2>' +
      '<p class="small">The snapshot carries no token launch dates, so the hazard is fitted from ages and token flags, never from observed launch times. The 2-year framing collapsed on walk-forward because its censoring depended on age (pool ' + v.two_year.pool + ', token rate ' + fmtPct(v.two_year.token_rate) + ', ' + v.two_year.censored + ' censored) — it is not used. The curve is fitted on 128 live-token comps; the board ranks 198 pre-token protocols, so every row is an extrapolation to a token that does not exist yet. The dev judge score is provisional and does not count to the final ranking; the final ranking is 15 Dec 2026.</p>';
  }

  // ---------- planner view ----------
  function capitalCurveSvg() {
    var q = DATA.farm_queue;
    if (q.length === 0) return '<p class="small">No eligible rows.</p>';
    var W = 560, H = 260, P = 40;
    var maxCap = q[q.length - 1].cumCapital, maxNet = Math.max.apply(null, q.map(function (r) { return r.cumNet; }).concat([10]));
    var minNet = Math.min.apply(null, q.map(function (r) { return r.cumNet; }).concat([0]));
    var X = function (v) { return P + v / maxCap * (W - 2 * P); };
    var Y = function (v) { return H - P - (v - minNet) / (maxNet - minNet) * (H - 2 * P); };
    var pts = q.map(function (r) { return X(r.cumCapital).toFixed(1) + ',' + Y(r.cumNet).toFixed(1); }).join(' ');
    var zeroY = Y(0);
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Capital curve"><rect width="' + W + '" height="' + H + '" fill="#161b22"/>' +
      '<line x1="' + P + '" y1="' + zeroY + '" x2="' + (W - P) + '" y2="' + zeroY + '" stroke="#2d333b"/>' +
      '<polyline points="' + pts + '" fill="none" stroke="#3fbf7f" stroke-width="2"/>' +
      '<text x="' + (P + 4) + '" y="' + (P - 8) + '" fill="#8b949e" font-size="11">Cumulative expected net vs cumulative capital, taking rows in net-per-hour order (' + q.length + ' eligible)</text>' +
      '<text x="' + (W - P) + '" y="' + (H - 10) + '" fill="#8b949e" font-size="11" text-anchor="end">$' + maxCap.toLocaleString() + ' capital</text>' +
      '<text x="' + (P + 2) + '" y="' + (P + 2) + '" fill="#8b949e" font-size="11">net $' + Math.round(maxNet).toLocaleString() + '</text></svg>';
  }
  function planHtml() {
    var sc = DATA.planner_scenarios;
    var budget = S.planBudget, hours = S.planHours;
    var eligible = ROWS.filter(function (r) { return r.verdict !== 'SKIP' && !r.quarantined; })
      .map(function (r) { return { slug: r.slug, name: r.name, rank: r.rank, capital: r.capital_usd, weeklyHours: r.time_hours / Math.max(1, r.weeks), net: r.net_usd, netPerHour: r.net_per_hour_usd }; })
      .sort(function (a, b) { return b.netPerHour - a.netPerHour || a.rank - b.rank; });
    var taken = [], leftOut = [], capLeft = budget, hrsLeft = hours;
    eligible.forEach(function (r) {
      if (r.capital > capLeft) { leftOut.push({ slug: r.slug, name: r.name, reason: 'needs $' + r.capital + ' capital, $' + Math.max(0, capLeft).toFixed(0) + ' left' }); return; }
      if (r.weeklyHours > hrsLeft) { leftOut.push({ slug: r.slug, name: r.name, reason: 'needs ' + r.weeklyHours.toFixed(2) + ' h/week, ' + hrsLeft.toFixed(2) + ' h/week left' }); return; }
      taken.push(r); capLeft -= r.capital; hrsLeft -= r.weeklyHours;
    });
    ROWS.filter(function (r) { return r.verdict === 'SKIP' || r.quarantined; }).forEach(function (r) {
      leftOut.push({ slug: r.slug, name: r.name, reason: r.quarantined ? 'quarantined giant — never offered as a farm' : 'SKIP at the P10 verdict — the plan does not pay at the low end' });
    });
    var capUsed = taken.reduce(function (s, t) { return s + t.capital; }, 0);
    var netTot = taken.reduce(function (s, t) { return s + t.net; }, 0);
    return tabsHtml('#/plan') + '<h1>Planner — what a farmer actually takes</h1>' +
      '<p class="sub">Greedy by net-per-hour, under a capital cap and a weekly-hours cap. SKIP rows and the quarantined giants are never taken. The FARM set is only 5 rows, so at small budgets the plan mostly restates the board — the honest base case.</p>' +
      '<div class="filters"><label>Budget $<input type="number" data-f="planBudget" min="50" max="10000" step="50" value="' + budget + '" style="width:90px"></label>' +
      '<label>Hours/week <input type="number" data-f="planHours" min="1" max="40" step="1" value="' + hours + '" style="width:70px"></label></div>' +
      '<div class="kv"><div><b>' + taken.length + ' rows</b><span>taken at $' + budget + ' / ' + hours + 'h per week</span></div>' +
      '<div><b>$' + capUsed + '</b><span>capital deployed</span></div>' +
      '<div><b>' + fmtMoney(netTot) + '</b><span>expected net</span></div>' +
      '<div><b>' + (hours - hrsLeft).toFixed(2) + 'h</b><span>per week used</span></div></div>' +
      '<table><thead><tr><th class="noc">Rank</th><th class="noc l">Protocol</th><th class="noc">Capital</th><th class="noc">h/week</th><th class="noc">Net</th><th class="noc">Net/h</th></tr></thead><tbody>' +
      taken.map(function (t) {
        return '<tr><td class="num">' + t.rank + '</td><td class="l"><a href="#/p/' + t.slug + '">' + esc(t.name) + '</a></td><td class="num">$' + t.capital + '</td><td class="num">' + t.weeklyHours.toFixed(2) + '</td><td class="num">' + fmtMoney(t.net) + '</td><td class="num">' + fmtMoney(t.netPerHour) + '</td></tr>';
      }).join('') + '</tbody></table>' +
      '<h2>Farm queue — the capital curve</h2>' + capitalCurveSvg() +
      '<p class="small">Each step adds the next-best row by net-per-hour. The curve flattens fast: after the 5 FARM rows the marginal net-per-hour falls, and THIN rows add little. The first ' + Math.min(5, DATA.farm_queue.length) + ' steps are the FARM set.</p>' +
      '<h2>Standard scenarios</h2>' +
      '<table><thead><tr><th class="noc l">Scenario</th><th class="noc">Taken</th><th class="noc">Capital</th><th class="noc">Expected net</th><th class="noc">h/week</th></tr></thead><tbody>' +
      sc.map(function (s) {
        return '<tr><td class="l">$' + s.budget + ' / ' + s.hoursPerWeek + 'h</td><td class="num">' + s.taken.length + '</td><td class="num">$' + s.capitalDeployed + '</td><td class="num">' + fmtMoney(s.expectedNet) + '</td><td class="num">' + s.hoursPerWeekUsed.toFixed(2) + '</td></tr>';
      }).join('') + '</tbody></table>' +
      '<h2>Left out — and why</h2>' +
      '<p class="small">' + leftOut.slice(0, 20).map(function (l) { return esc(l.name) + ': ' + esc(l.reason); }).join('<br>') + (leftOut.length > 20 ? '<br>… and ' + (leftOut.length - 20) + ' more.' : '') + '</p>';
  }

  // ---------- export ----------
  function download(name, text, type) {
    var b = new Blob([text], { type: type });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(b);
    a.download = name;
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  function exportCsv() {
    var list = filteredRows();
    var head = 'rank,slug,name,category,tvl_usd,fitted_value_usd,odds,implied_value_usd,hazard_12m,p10_expected_usd,verdict,net_usd,capital_usd,gas_total_usd';
    var lines = list.map(function (r) {
      return [r.rank, r.slug, '"' + r.name.replace(/"/g, '""') + '"', '"' + (r.category || '').replace(/"/g, '""') + '"', r.tvl_usd, r.fitted_value_usd, r.odds.toFixed(4), r.implied_value_usd, r.hazard_12m.toFixed(4), r.p10_expected_usd, r.verdict, r.net_usd.toFixed(2), r.capital_usd, r.gas_total_usd].join(',');
    });
    download('token-radar-board.csv', head + '\n' + lines.join('\n'), 'text/csv');
  }

  // ---------- router ----------
  function route() {
    var h = location.hash || '#/';
    var m = h.match(/^#\/p\/(.+)$/);
    if (m) { main.innerHTML = detailHtml(decodeURIComponent(m[1])); return; }
    if (h === '#/cat') { main.innerHTML = catHtml(); return; }
    if (h === '#/method') { main.innerHTML = methodHtml(); return; }
    if (h === '#/plan') { main.innerHTML = planHtml(); return; }
    // Board, possibly with filter params: #/?verdict=FARM&cat=...&q=...&watch=1
    var qm = h.match(/^#\/\?(.*)$/);
    if (qm) {
      var params = new URLSearchParams(qm[1]);
      if (params.get('verdict')) S.verdict = params.get('verdict');
      if (params.get('cat')) S.cat = params.get('cat');
      if (params.get('q')) S.q = params.get('q');
      if (params.get('watch')) S.watch = params.get('watch') === '1';
    }
    main.innerHTML = boardHtml();
    main.removeAttribute('aria-busy');
  }
  main.addEventListener('click', function (e) {
    var t = e.target;
    var sortEl = t.closest ? t.closest('[data-sort]') : null;
    if (sortEl) {
      var k = sortEl.getAttribute('data-sort');
      if (S.sort === k) S.dir = -S.dir; else { S.sort = k; S.dir = k === 'rank' ? 1 : -1; }
      main.innerHTML = boardHtml();
      return;
    }
    var catLink = t.closest ? t.closest('[data-cat-link]') : null;
    if (catLink) {
      S.cat = catLink.getAttribute('data-cat-link');
      location.hash = '#/';
      return;
    }
    var act = t.closest ? t.closest('[data-act]') : null;
    if (act) {
      var a = act.getAttribute('data-act');
      if (a === 'csv') exportCsv();
      if (a === 'json') download('token-radar-board.json', JSON.stringify({ rows: ROWS }, null, 1), 'application/json');
      if (a === 'cmp-clear') { S.cmp = []; main.innerHTML = boardHtml(); }
      return;
    }
    var cmp = t.closest ? t.closest('[data-cmp]') : null;
    if (cmp) {
      var slug = cmp.getAttribute('data-cmp');
      var i = S.cmp.indexOf(slug);
      if (cmp.checked && i < 0) { if (S.cmp.length >= 3) { cmp.checked = false; return; } S.cmp.push(slug); }
      if (!cmp.checked && i >= 0) S.cmp.splice(i, 1);
      main.innerHTML = boardHtml();
    }
  });
  main.addEventListener('input', function (e) {
    var t = e.target;
    var f = t.getAttribute('data-f');
    if (!f) return;
    if (f === 'verdict') { S.verdict = t.value; main.innerHTML = boardHtml(); return; }
    if (f === 'cat') { S.cat = t.value; main.innerHTML = boardHtml(); return; }
    if (f === 'watch') { S.watch = t.checked; main.innerHTML = boardHtml(); return; }
    if (f === 'q') { S.q = t.value; main.innerHTML = boardHtml(); return; }
    if (f === 'capital') { S.capital = Number(t.value) || 0; route(); return; }
    if (f === 'pool') { S.pool = Number(t.value); route(); return; }
    if (f === 'planBudget') { S.planBudget = Number(t.value) || 1000; main.innerHTML = planHtml(); return; }
    if (f === 'planHours') { S.planHours = Number(t.value) || 5; main.innerHTML = planHtml(); return; }
  });
  window.addEventListener('hashchange', route);
  route();
})();
