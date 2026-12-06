// Token Radar v4 — renders the board, planner, ledger, method view and
// research note from window.RADAR (data.js, written by main.ts).
// String-template rendering with one delegated click handler. The
// integrity strip recomputes every row's expected value in the browser
// from the fitted constants and compares it with board.json.
//
// New in v4: portfolio planner, movers, 2D farm matrix, research-note
// tab, 12-month hazard on every row, bootstrap rank ranges, four-way
// validation. The live-tokens table is gone from the Ledger view — the
// planner needed the room, and the lanes already account for all 758.
(function () {
  'use strict';
  var DATA = window.RADAR;
  var main = document.getElementById('board');

  // ---------- small helpers ----------
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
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
  function fmtAge(d) {
    if (d == null) return 'unknown';
    if (d < 365) return d + 'd';
    return (d / 365).toFixed(1) + 'y';
  }
  function rowBySlug(slug) { for (var i = 0; i < DATA.rows.length; i++) if (DATA.rows[i].slug === slug) return DATA.rows[i]; return null; }

  // ---------- the model, recomputed in the browser ----------
  // The shipped value model is the size curve; the page recomputes every
  // row's fitted value from these two constants and compares with the board.
  function fittedOf(row) {
    var m = DATA.value_model;
    return Math.pow(10, m.intercept + m.slope * Math.log10(Math.max(1, row.tvl_usd)));
  }
  function ageBucket(age) {
    var b = [[0, 180], [181, 365], [366, 730], [731, 1100], [1101, Infinity]];
    for (var i = 0; i < b.length; i++) if (age >= b[i][0] && age <= b[i][1]) return i;
    return 4;
  }
  function tableOddsOf(row) {
    var age = row.age_days == null ? 365 : row.age_days, b = ageBucket(age), br = DATA.odds.bucket_rates[b];
    var cell = null;
    for (var i = 0; i < DATA.odds.cells.length; i++) { var c = DATA.odds.cells[i]; if (c[0] === b && c[1] === (row.category || 'Other')) { cell = c; break; } }
    if (!cell) return clamp(br, 0.05, 0.95);
    return clamp((cell[3] + 5 * br) / (cell[2] + 5), 0.05, 0.95);
  }
  function logisticOddsOf(row) {
    var age = row.age_days == null ? 365 : row.age_days;
    var g = clamp(row.change_7d == null ? 0 : row.change_7d, -60, 120) / 100;
    var f = [Math.log(row.tvl_usd), Math.log(1 + age), g, Math.log(1 + row.chains.length)];
    var z = [1], j;
    for (j = 0; j < 4; j++) z.push((f[j] - DATA.odds.logistic_means[j]) / DATA.odds.logistic_sds[j]);
    var s = 0;
    for (j = 0; j < 5; j++) s += z[j] * DATA.odds.logistic_beta[j];
    return 1 / (1 + Math.exp(-s));
  }
  function hazard12Of(age) {
    var buckets = [[0, 180], [181, 365], [366, 730], [731, 1100], [1101, Infinity]];
    function surv(a) {
      var H = 0;
      for (var b = 0; b < 5; b++) {
        var lo = buckets[b][0], hi = buckets[b][1];
        var t = a < lo ? 0 : Math.min(a, hi) - lo + 1;
        H += DATA.odds.hazards_per_day[b] * t;
      }
      return Math.exp(-H);
    }
    return 1 - surv(age + 365) / surv(age);
  }
  function oddsOf(row) {
    if (DATA.odds.shipped === 'hazard') return clamp(hazard12Of(row.age_days == null ? 365 : row.age_days), 0.05, 0.95);
    var o = DATA.odds.use_blend ? 0.5 * tableOddsOf(row) + 0.5 * logisticOddsOf(row) : tableOddsOf(row);
    if (DATA.odds.calibrator) {
      var c = DATA.odds.calibrator, fifth = 0;
      while (fifth < 4 && o > c.cuts[fifth]) fifth++;
      o = c.rates[fifth];
    }
    return clamp(o, 0.05, 0.95);
  }
  function expectedOf(row) { return fittedOf(row) * oddsOf(row); }
  function bandHw(row) {
    for (var i = 0; i < DATA.validation.category_bands.length; i++) {
      var b = DATA.validation.category_bands[i];
      if (b.category === (row.category || 'Other')) return b.half_width_log10;
    }
    return DATA.validation.conformal_half_width_log10;
  }

  // ---------- the farm plan, live (same arithmetic as lib/farm.ts) ----------
  function livePlan(row) {
    var cap = state.cap > 0 ? state.cap : row.capital_usd;
    var share = state.share;
    var farmerShare = Math.min(25 * cap / row.tvl_usd, 0.05);
    var gross = row.implied_value_usd * share * farmerShare;
    var tbill = cap * 0.04 * (row.hold_days / 365);
    var net = gross - row.gas_total_usd - row.time_cost_usd - tbill;
    var verdict = 'FARM';
    if (row.gas_total_usd > cap || row.p10_expected_usd < 1000000) verdict = 'SKIP';
    else if (row.gas_total_usd > cap / 2 || row.p10_expected_usd < 10000000 || net < 0) verdict = 'THIN';
    return { cap: cap, net: net, verdict: verdict, changed: cap !== row.capital_usd || Math.abs(share - 0.10) > 0.0001 };
  }
  function whatIfOn() { return state.cap > 0 || Math.abs(state.share - 0.10) > 0.0001; }

  // ---------- the planner, live (same greedy as lib/farm.ts) ----------
  function runPlanner(budget, hours) {
    var eligible = DATA.rows.filter(function (r) { return r.verdict !== 'SKIP' && !r.quarantined; })
      .sort(function (a, b) { return b.net_per_hour_usd - a.net_per_hour_usd || a.rank - b.rank; });
    var taken = [], leftOut = [], capLeft = budget, hrsLeft = hours;
    eligible.forEach(function (r) {
      var wh = r.time_hours / Math.max(1, r.weeks);
      if (r.capital_usd > capLeft) { leftOut.push({ slug: r.slug, name: r.name, reason: 'needs $' + r.capital_usd + ' capital, $' + capLeft.toFixed(0) + ' left' }); return; }
      if (wh > hrsLeft) { leftOut.push({ slug: r.slug, name: r.name, reason: 'needs ' + wh.toFixed(2) + ' h/week, ' + hrsLeft.toFixed(2) + ' h/week left' }); return; }
      taken.push(r);
      capLeft -= r.capital_usd;
      hrsLeft -= wh;
    });
    DATA.rows.forEach(function (r) {
      if (r.verdict === 'SKIP' || r.quarantined) leftOut.push({ slug: r.slug, name: r.name, reason: r.quarantined ? 'quarantined giant — never offered as a farm' : 'SKIP at the P10 verdict — the plan does not pay at the low end' });
    });
    var deployed = 0, net = 0, used = 0;
    taken.forEach(function (r) { deployed += r.capital_usd; net += r.net_usd; used += r.time_hours / Math.max(1, r.weeks); });
    return { budget: budget, hours: hours, taken: taken, leftOut: leftOut, deployed: deployed, net: net, used: used, eligible: eligible.length };
  }

  // ---------- integrity strip: 12 checks, recomputed here ----------
  function integrity() {
    var checks = [], lanes = DATA.ledger.lanes, total = 0;
    lanes.forEach(function (l) { total += l.count; });
    checks.push({ name: 'ledger sums to 758', pass: total === 758, detail: total + ' protocols' });
    var wl = DATA.rows.filter(function (r) { return r.watchlist; }).length;
    checks.push({ name: 'watchlist ranked', pass: wl === DATA.watchlist_size, detail: wl + '/' + DATA.watchlist_size });
    checks.push({ name: 'every row has a 7-step farm plan', pass: DATA.rows.every(function (r) { return r.farm_steps && r.farm_steps.length === 7; }), detail: DATA.rows.length + ' rows' });
    var worst = 0, worstSlug = '';
    DATA.rows.forEach(function (r) {
      var rel = Math.abs(expectedOf(r) - r.implied_value_usd) / Math.max(1, r.implied_value_usd);
      if (rel > worst) { worst = rel; worstSlug = r.slug; }
    });
    checks.push({ name: 'page recomputes every expected value', pass: worst < 0.001, detail: 'worst ' + (worst * 100).toFixed(3) + '% (' + worstSlug + ')' });
    var ranksOk = (function () { var s = DATA.rows.map(function (r) { return r.rank; }).sort(function (a, b) { return a - b; }); for (var i = 0; i < s.length; i++) if (s[i] !== i + 1) return false; return true; })();
    checks.push({ name: 'ranks exactly 1..N', pass: ranksOk, detail: DATA.rows.length + ' rows' });
    var sorted = true;
    for (var i = 1; i < DATA.rows.length; i++) if (DATA.rows[i].implied_value_usd > DATA.rows[i - 1].implied_value_usd) sorted = false;
    checks.push({ name: 'implied value non-increasing with rank', pass: sorted, detail: 'rank 1 ' + fmtUsd(DATA.rows[0].implied_value_usd) });
    var vc = { FARM: 0, THIN: 0, SKIP: 0 };
    DATA.rows.forEach(function (r) { vc[r.verdict]++; });
    checks.push({ name: 'verdict counts match the rows', pass: vc.FARM === DATA.verdict_counts.FARM && vc.THIN === DATA.verdict_counts.THIN && vc.SKIP === DATA.verdict_counts.SKIP, detail: vc.FARM + '/' + vc.THIN + '/' + vc.SKIP });
    var excl = null;
    lanes.forEach(function (l) { if (l.key === 'excluded') excl = l; });
    checks.push({ name: 'all excluded protocols named in the audit', pass: DATA.ledger.audit.length === (excl ? excl.count : -1), detail: DATA.ledger.audit.length + ' named' });
    var quar = DATA.rows.filter(function (r) { return r.quarantined; });
    var byTvl = DATA.rows.slice().sort(function (a, b) { return b.tvl_usd - a.tvl_usd; });
    checks.push({ name: 'quarantine is the 6 largest by TVL', pass: quar.length === 6 && byTvl.slice(0, 6).every(function (r) { return r.quarantined; }), detail: quar.map(function (r) { return r.name; }).join(', ') });
    var plan = runPlanner(500, 2), stored = null;
    DATA.planner_scenarios.forEach(function (s) { if (s.budget === 500 && s.hoursPerWeek === 2) stored = s; });
    var planOk = stored && stored.taken.map(function (t) { return t.slug; }).join() === plan.taken.map(function (r) { return r.slug; }).join();
    checks.push({ name: 'planner $500/2h matches the stored scenario', pass: !!planOk, detail: plan.taken.length + ' rows taken' });
    var withChange = DATA.rows.filter(function (r) { return r.change_7d != null; }).sort(function (a, b) { return b.change_7d - a.change_7d; });
    var movOk = DATA.movers.gainers.map(function (m) { return m[0]; }).join() === withChange.slice(0, 5).map(function (r) { return r.slug; }).join();
    checks.push({ name: 'movers match the rows', pass: movOk, detail: 'top gainer ' + DATA.movers.gainers[0][1] + ' ' + fmtGrowth(DATA.movers.gainers[0][2]) });
    var hWorst = 0;
    DATA.rows.forEach(function (r) { hWorst = Math.max(hWorst, Math.abs(hazard12Of(r.age_days == null ? 365 : r.age_days) - r.hazard_12m)); });
    checks.push({ name: 'hazard column matches the recompute', pass: hWorst < 0.001, detail: 'worst ' + hWorst.toFixed(4) });
    var passed = checks.filter(function (c) { return c.pass; }).length;
    return { checks: checks, passed: passed, worst: worst };
  }

  // ---------- state and the URL hash ----------
  var state = { view: 'board', detail: null, q: '', category: '', verdict: '', wl: false, sort: 'rank', dir: 1, pins: [], cap: 0, share: 0.10, budget: 500, hours: 2 };
  function readHash() {
    var p = new URLSearchParams(location.hash.slice(1));
    if (p.get('view')) state.view = p.get('view');
    if (p.get('detail')) state.detail = p.get('detail');
    if (p.get('q') != null) state.q = p.get('q');
    if (p.get('cat')) state.category = p.get('cat');
    if (p.get('ver')) state.verdict = p.get('ver');
    if (p.get('wl')) state.wl = p.get('wl') === '1';
    if (p.get('sort')) state.sort = p.get('sort');
    if (p.get('dir')) state.dir = parseInt(p.get('dir'), 10) || 1;
    if (p.get('pins')) state.pins = p.get('pins').split(',').filter(Boolean).slice(0, 3);
    if (p.get('cap')) state.cap = parseInt(p.get('cap'), 10) || 0;
    if (p.get('share')) state.share = parseFloat(p.get('share')) || 0.10;
    if (p.get('budget')) state.budget = parseInt(p.get('budget'), 10) || 500;
    if (p.get('hours')) state.hours = parseFloat(p.get('hours')) || 2;
  }
  function writeHash() {
    var p = new URLSearchParams();
    p.set('view', state.view);
    if (state.detail) p.set('detail', state.detail);
    if (state.q) p.set('q', state.q);
    if (state.category) p.set('cat', state.category);
    if (state.verdict) p.set('ver', state.verdict);
    if (state.wl) p.set('wl', '1');
    if (state.sort !== 'rank') p.set('sort', state.sort);
    if (state.dir !== 1) p.set('dir', String(state.dir));
    if (state.pins.length) p.set('pins', state.pins.join(','));
    if (state.cap) p.set('cap', String(state.cap));
    if (Math.abs(state.share - 0.10) > 0.0001) p.set('share', String(state.share));
    if (state.budget !== 500) p.set('budget', String(state.budget));
    if (state.hours !== 2) p.set('hours', String(state.hours));
    history.replaceState(null, '', '#' + p.toString());
  }

  // ---------- header, cover, strip, tabs ----------
  function headerHtml() {
    var v = DATA.validation, curve = null, house = null;
    v.value_table.forEach(function (t) { if (t.spec === 'curve') curve = t; if (t.spec === 'house') house = t; });
    var top = DATA.rows[0];
    return '<header><h1><span class="mark"></span>Token Radar — pre-token protocols ranked by expected value</h1>' +
      '<p class="lede">Every protocol that records no token, priced the way the live protocols trade: the size curve on TVL × the odds a token ever lists. ' +
      'Top of the board is <b>' + esc(top.name) + '</b> at <span class="num">' + fmtUsd(top.implied_value_usd) + '</span> expected — fitted ' + fmtUsd(top.fitted_value_usd) + ' × odds ' + fmtPct(top.odds) + '. ' +
      'The curve is log10(mcap) = ' + DATA.curve.intercept.toFixed(4) + ' + ' + DATA.curve.slope.toFixed(4) + ' × log10(TVL), fitted on the snapshot’s own ' + v.value_comps + ' live-token comps. ' +
      'Blind miss ×' + v.blind_miss.walkForward.curve.toFixed(2) + ' walk-forward vs the house ×' + v.blind_miss.walkForward.house.toFixed(2) + '.</p>' +
      '<div class="cards">' +
      '<div class="card"><div class="k">Ranked</div><div class="v">' + DATA.board_size + '</div><div class="sub">' + DATA.watchlist_size + ' on the watchlist, ' + DATA.early_size + ' early finds</div></div>' +
      '<div class="card"><div class="k">Snapshot</div><div class="v">' + esc(DATA.as_of) + '</div><div class="sub">DefiLlama, 758 protocols, floor $50M</div></div>' +
      '<div class="card"><div class="k">Farm verdicts</div><div class="v"><span class="num">' + DATA.verdict_counts.FARM + '</span> <span style="color:var(--amb)"> ' + DATA.verdict_counts.THIN + '</span> <span class="mut">' + DATA.verdict_counts.SKIP + '</span></div><div class="sub">FARM / THIN / SKIP at the P10 low end</div></div>' +
      '<div class="card"><div class="k">Odds blend Brier</div><div class="v">' + v.odds_blend_brier.loo.toFixed(3) + ' / ' + v.odds_blend_brier.walk_forward.toFixed(3) + '</div><div class="sub">leave-one-out / walk-forward, base rate ' + v.odds_base_brier.loo.toFixed(3) + ' / ' + v.odds_base_brier.walk_forward.toFixed(3) + '</div></div>' +
      '</div></header>';
  }
  function stripHtml() {
    var integ = integrity();
    var v = DATA.validation;
    return '<section class="strip" aria-label="Integrity strip"><b>Self-check ' + integ.passed + '/' + integ.checks.length + ' PASS</b>' +
      '<span> — ' + integ.checks.map(function (c) { return (c.pass ? '✓ ' : '✗ ') + esc(c.detail); }).join(' · ') + '</span>' +
      '<div class="sub">Held out four ways: 10-fold CV ' + v.value_table.filter(function (t) { return t.spec === 'curve'; })[0].cv.toFixed(3) + ' / walk-forward ' + v.value_table.filter(function (t) { return t.spec === 'curve'; })[0].walk_forward.toFixed(3) + ' / leave-one-out ' + v.value_table.filter(function (t) { return t.spec === 'curve'; })[0].loo.toFixed(3) + ' / locked holdout ' + v.value_table.filter(function (t) { return t.spec === 'curve'; })[0].holdout.toFixed(3) + ' log10 RMSE vs house ' + v.value_table.filter(function (t) { return t.spec === 'house'; })[0].cv.toFixed(3) + ' / ' + v.value_table.filter(function (t) { return t.spec === 'house'; })[0].walk_forward.toFixed(3) + '. The page recomputed every row from the fitted constants.</div></section>';
  }
  function tabsHtml() {
    function tab(view, label) {
      return '<button type="button" data-act="tab" data-view="' + view + '" aria-pressed="' + (state.view === view ? 'true' : 'false') + '">' + label + '</button>';
    }
    return '<div class="tabs" role="tablist">' + tab('board', 'Board') + tab('planner', 'Planner') + tab('ledger', 'Ledger & audit') + tab('method', 'Model & method') + tab('notes', 'Research note') + '</div>';
  }

  // ---------- board view ----------
  function quarantineHtml() {
    var cards = DATA.quarantine.map(function (g) {
      var row = rowBySlug(g.slug);
      return '<div class="qcard" data-act="detail" data-slug="' + esc(g.slug) + '" tabindex="0"><b>' + esc(g.name) + '</b> <span class="pill QUAR">QUAR</span><br>' +
        '<span class="sub">TVL ' + fmtUsd(g.tvl_usd) + ' · rank ' + g.rank + ' · expected ' + fmtUsd(row.implied_value_usd) + '<br>Farm net ' + fmtMoney(g.net_usd) + ' — a $' + row.capital_usd + ' position is a rounding error of the TVL.</span></div>';
    }).join('');
    return '<h2>The six giants, quarantined</h2><p>The six largest pre-token protocols by TVL are filed apart, not hidden: they keep their ranks, values, odds and plans, but none is offered as a farm. Their nets run ' + fmtMoney(Math.min.apply(null, DATA.quarantine.map(function (g) { return g.net_usd; }))) + ' to ' + fmtMoney(Math.max.apply(null, DATA.quarantine.map(function (g) { return g.net_usd; }))) + ' at the point estimate.</p><div class="quar">' + cards + '</div>';
  }
  function moversHtml() {
    function list(title, items) {
      return '<div><h3>' + title + '</h3><table><thead><tr><th>Protocol</th><th class="n">7d TVL</th><th class="n">Rank</th></tr></thead><tbody>' +
        items.map(function (m) {
          var row = rowBySlug(m[0]);
          return '<tr data-act="detail" data-slug="' + esc(m[0]) + '" style="cursor:pointer"><td>' + esc(m[1]) + '</td><td class="n ' + (m[2] >= 0 ? 'pos' : 'neg') + '">' + fmtGrowth(m[2]) + '</td><td class="n">' + row.rank + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    }
    return '<h2>Movers — this week’s TVL</h2><div class="movers">' + list('Biggest gainers', DATA.movers.gainers) + list('Biggest fallers', DATA.movers.fallers) + '</div>' +
      '<p class="sub">A fast 7-day spike predicts a <i>lower</i> chance of a token at the same TVL (the logistic’s growth weight is negative), so a mover is not automatically a better farm.</p>';
  }
  function matrixHtml() {
    var W = 560, H = 260, pad = 34;
    var xs = DATA.rows.map(function (r) { return Math.log10(Math.max(1, r.implied_value_usd)); });
    var ys = DATA.rows.map(function (r) { return r.net_usd; });
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs);
    var y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    function X(v) { return pad + (v - x0) / (x1 - x0 || 1) * (W - 2 * pad); }
    function Y(v) { return H - pad - (v - y0) / (y1 - y0 || 1) * (H - 2 * pad); }
    var dots = DATA.rows.map(function (r) {
      var col = r.verdict === 'FARM' ? '#3fbf7f' : r.verdict === 'THIN' ? '#e0a63c' : '#5a6d60';
      var rad = r.verdict === 'FARM' ? 5 : 3;
      return '<circle cx="' + X(Math.log10(Math.max(1, r.implied_value_usd))).toFixed(1) + '" cy="' + Y(r.net_usd).toFixed(1) + '" r="' + rad + '" fill="' + col + '"' + (r.verdict === 'FARM' ? ' stroke="#08130c" stroke-width="1"' : '') + '><title>' + esc(r.name) + ' — expected ' + fmtUsd(r.implied_value_usd) + ', net ' + fmtMoney(r.net_usd) + ', ' + r.verdict + '</title></circle>';
    }).join('');
    return '<h2>Farm matrix — expected value × net</h2><div class="matrix"><svg class="plot" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Expected value against farm net">' +
      '<line x1="' + pad + '" y1="' + Y(0).toFixed(1) + '" x2="' + (W - pad) + '" y2="' + Y(0).toFixed(1) + '" stroke="#2a3d31"/>' + dots +
      '<text x="' + pad + '" y="' + (H - 8) + '" fill="#9db3a4" font-size="11">expected value →</text>' +
      '<text x="8" y="' + (pad - 8) + '" fill="#9db3a4" font-size="11">net →</text></svg>' +
      '<div class="legend"><p><b>How to read it:</b> right is a bigger hypothetical launch, up is a farm that pays. The five green dots are the FARM rows — the only ones where the plan pays at the point estimate <i>and</i> clears the P10 thresholds.</p>' +
      '<p><span style="color:#3fbf7f">●</span> FARM (' + DATA.verdict_counts.FARM + ') &nbsp; <span style="color:#e0a63c">●</span> THIN (' + DATA.verdict_counts.THIN + ') &nbsp; <span style="color:#5a6d60">●</span> SKIP (' + DATA.verdict_counts.SKIP + ')</p></div></div>';
  }
  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.wl && !r.watchlist) return false;
      if (state.category && (r.category || 'Other') !== state.category) return false;
      if (state.verdict) { var lp = livePlan(r); if (lp.verdict !== state.verdict) return false; }
      if (q && (r.name.toLowerCase().indexOf(q) < 0 && r.slug.indexOf(q) < 0)) return false;
      return true;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var va, vb;
      if (key === 'name') { va = a.name; vb = b.name; }
      else if (key === 'tvl') { va = a.tvl_usd; vb = b.tvl_usd; }
      else if (key === 'odds') { va = a.odds; vb = b.odds; }
      else if (key === 'hazard') { va = a.hazard_12m; vb = b.hazard_12m; }
      else if (key === 'net') { va = livePlan(a).net; vb = livePlan(b).net; }
      else if (key === 'growth') { va = a.change_7d == null ? -999 : a.change_7d; vb = b.change_7d == null ? -999 : b.change_7d; }
      else { va = a.rank; vb = b.rank; }
      if (va < vb) return -state.dir;
      if (va > vb) return state.dir;
      return a.rank - b.rank;
    });
  }
  function boardControlsHtml(count) {
    var cats = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var farm = 0, thin = 0, skip = 0;
    DATA.rows.forEach(function (r) { var v = livePlan(r).verdict; if (v === 'FARM') farm++; else if (v === 'THIN') thin++; else skip++; });
    return '<div class="controls"><input type="search" id="q" placeholder="Search name or slug" value="' + esc(state.q) + '" aria-label="Search">' +
      '<select id="cat" aria-label="Category"><option value="">All categories</option>' + cats.map(function (c) { return '<option value="' + esc(c) + '"' + (c === state.category ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select>' +
      '<select id="ver" aria-label="Verdict"><option value="">All verdicts</option>' + ['FARM', 'THIN', 'SKIP'].map(function (v) { return '<option value="' + v + '"' + (v === state.verdict ? ' selected' : '') + '>' + v + '</option>'; }).join('') + '</select>' +
      '<label><input type="checkbox" id="wl"' + (state.wl ? ' checked' : '') + '> Watchlist only</label>' +
      '<button type="button" class="button ghost" data-act="csv">Export CSV</button>' +
      '<button type="button" class="button ghost" data-act="json">Export JSON</button>' +
      '<span class="sub">' + count + ' rows' + (whatIfOn() ? ' · What-if: FARM ' + farm + ' / THIN ' + thin + ' / SKIP ' + skip + ' (base ' + DATA.verdict_counts.FARM + '/' + DATA.verdict_counts.THIN + '/' + DATA.verdict_counts.SKIP + ')' : ' · FARM ' + farm + ' / THIN ' + thin + ' / SKIP ' + skip) + '</span></div>' +
      '<div class="slider-row"><label>Capital <input type="range" id="cap" min="0" max="1000" step="50" value="' + state.cap + '"> <output>$' + (state.cap > 0 ? state.cap : 'own tier') + '</output></label>' +
      '<label>Pool share <input type="range" id="share" min="5" max="20" step="1" value="' + Math.round(state.share * 100) + '"> <output>' + Math.round(state.share * 100) + '%</output></label>' +
      '<span class="sub">The sliders re-run every net and verdict live. Rows changed from the base case are marked *.</span></div>';
  }
  function boardTableHtml(list) {
    function th(key, label) {
      return '<th><button type="button" data-act="sort" data-key="' + key + '">' + label + (state.sort === key ? (state.dir === 1 ? ' ▲' : ' ▼') : '') + '</button></th>';
    }
    var body = list.map(function (r) {
      var lp = livePlan(r);
      var pinned = state.pins.indexOf(r.slug) >= 0;
      return '<tr data-act="detail" data-slug="' + esc(r.slug) + '" style="cursor:pointer"><td class="n">' + r.rank + (r.rank_p10 !== r.rank_p90 ? ' <span class="mut small">(' + r.rank_p10 + '–' + r.rank_p90 + ')</span>' : '') + '</td>' +
        '<td><b>' + esc(r.name) + '</b>' + (r.watchlist ? ' <span class="pill WL">WL</span>' : '') + (r.quarantined ? ' <span class="pill QUAR">QUAR</span>' : '') + '<br><span class="sub">' + esc(r.category || 'Other') + ' · ' + esc(r.chains.slice(0, 2).join(', ')) + (r.chains.length > 2 ? ' +' + (r.chains.length - 2) : '') + '</span></td>' +
        '<td class="n">' + fmtUsd(r.tvl_usd) + '</td>' +
        '<td class="n ' + ((r.change_7d || 0) >= 0 ? 'pos' : 'neg') + '">' + fmtGrowth(r.change_7d) + '</td>' +
        '<td class="n">' + fmtAge(r.age_days) + '</td>' +
        '<td class="n num">' + fmtUsd(r.implied_value_usd) + '</td>' +
        '<td class="n">' + fmtPct(r.odds) + '</td>' +
        '<td class="n">' + fmtPct(r.hazard_12m) + '</td>' +
        '<td class="n">' + fmtMoney(lp.net) + (lp.changed ? ' *' : '') + '</td>' +
        '<td><span class="pill ' + lp.verdict + '">' + lp.verdict + '</span>' + (lp.changed ? ' *' : '') + '</td>' +
        '<td><button type="button" class="button ghost" data-act="pin" data-slug="' + esc(r.slug) + '">' + (pinned ? 'Unpin' : 'Pin') + '</button></td></tr>';
    }).join('');
    return '<table><thead><tr>' + th('rank', '#') + '<th>Protocol</th>' + th('tvl', 'TVL') + th('growth', '7d') + '<th>Age</th><th class="n">Expected</th>' + th('odds', 'Odds') + th('hazard', '12m hazard') + th('net', 'Net') + '<th>Verdict</th><th></th></tr></thead><tbody>' + body + '</tbody></table>' +
      '<p class="sub">Rank shows the 200-refit bootstrap rank range in brackets where it spans more than one rank. “12m hazard” is the chance of launching in the next 12 months given tokenless at this age — a second reading beside the ever-odds, not the ranking odds. * marks a row whose net or verdict moved under the What-if sliders.</p>';
  }
  function compareHtml() {
    if (!state.pins.length) return '<p class="sub">Pin rows from the board to compare them side by side (up to 3). Net and verdict follow the What-if sliders.</p>';
    var cards = state.pins.map(function (slug) {
      var r = rowBySlug(slug);
      if (!r) return '';
      var lp = livePlan(r);
      function crow(label, value) { return '<div class="row"><span>' + label + '</span><b>' + value + '</b></div>'; }
      return '<div class="ccard"><b>' + esc(r.name) + '</b> <span class="sub">rank ' + r.rank + ' · ' + esc(r.category || 'Other') + '</span>' +
        crow('Expected', fmtUsd(r.implied_value_usd)) +
        crow('Fitted × odds', fmtUsd(r.fitted_value_usd) + ' × ' + fmtPct(r.odds)) +
        crow('12m hazard', fmtPct(r.hazard_12m)) +
        crow('80% band', fmtUsd(r.band_lo_usd) + ' – ' + fmtUsd(r.band_hi_usd)) +
        crow('Rank range (200 refits)', r.rank_p10 + '–' + r.rank_p90) +
        crow('Farm net', fmtMoney(lp.net) + ' (' + fmtMoney(lp.net / Math.max(0.01, r.time_hours)) + '/h)') +
        crow('Verdict', lp.verdict + (r.quarantined ? ' · quarantined' : '')) +
        '<p><button type="button" class="button" data-act="detail" data-slug="' + esc(r.slug) + '">Open detail</button> <button type="button" class="button ghost" data-act="pin" data-slug="' + esc(r.slug) + '">Unpin</button></p></div>';
    }).join('');
    return '<h2>Compare — up to 3 pinned rows</h2><div class="compare">' + cards + '</div>';
  }
  function boardHtml() {
    var list = sortedRows(filteredRows());
    var table = '<h2>The board — ' + DATA.board_size + ' pre-token protocols</h2>' +
      boardControlsHtml(list.length) + '<div id="board-table">' + boardTableHtml(list) + '</div>' + compareHtml();
    // With a filter on, the filtered table comes first — that is what the
    // reader asked for; unfiltered, the quarantine lane and movers lead.
    if (state.verdict || state.category || state.q || state.wl) return table + quarantineHtml() + moversHtml() + matrixHtml();
    return quarantineHtml() + moversHtml() + matrixHtml() + table;
  }

  // ---------- detail view ----------
  function curvePlotHtml(row) {
    var W = 560, H = 300, pad = 40;
    var pts = DATA.curve_comps;
    var xs = pts.map(function (p) { return Math.log10(p[0]); }).concat([Math.log10(row.tvl_usd)]);
    var ys = pts.map(function (p) { return Math.log10(Math.max(1, p[1])); }).concat([Math.log10(Math.max(1, row.fitted_value_usd))]);
    var x0 = Math.min.apply(null, xs) - 0.2, x1 = Math.max.apply(null, xs) + 0.2;
    var y0 = Math.min.apply(null, ys) - 0.3, y1 = Math.max.apply(null, ys) + 0.3;
    function X(v) { return pad + (v - x0) / (x1 - x0) * (W - 2 * pad); }
    function Y(v) { return H - pad - (v - y0) / (y1 - y0) * (H - 2 * pad); }
    var hw = bandHw(row);
    var bandPath = '';
    for (var i = 0; i <= 40; i++) {
      var lx = x0 + (x1 - x0) * i / 40;
      bandPath += (i === 0 ? 'M' : 'L') + X(lx).toFixed(1) + ',' + Y(DATA.curve.intercept + DATA.curve.slope * lx + hw).toFixed(1) + ' ';
    }
    for (var j = 40; j >= 0; j--) {
      var lx2 = x0 + (x1 - x0) * j / 40;
      bandPath += 'L' + X(lx2).toFixed(1) + ',' + Y(DATA.curve.intercept + DATA.curve.slope * lx2 - hw).toFixed(1) + ' ';
    }
    var line = '';
    for (var k = 0; k <= 40; k++) {
      var lx3 = x0 + (x1 - x0) * k / 40;
      line += (k === 0 ? 'M' : 'L') + X(lx3).toFixed(1) + ',' + Y(DATA.curve.intercept + DATA.curve.slope * lx3).toFixed(1) + ' ';
    }
    var dots = pts.map(function (p) {
      var same = p[2] === (row.category || 'Other');
      return '<circle cx="' + X(Math.log10(p[0])).toFixed(1) + '" cy="' + Y(Math.log10(Math.max(1, p[1]))).toFixed(1) + '" r="' + (same ? 3.5 : 2) + '" fill="' + (same ? '#e0a63c' : '#4a5d50') + '"/>';
    }).join('');
    var me = '<circle cx="' + X(Math.log10(row.tvl_usd)).toFixed(1) + '" cy="' + Y(Math.log10(Math.max(1, row.fitted_value_usd))).toFixed(1) + '" r="6" fill="#3fbf7f" stroke="#08130c" stroke-width="1.5"/>';
    return '<svg class="plot" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Size curve with this protocol marked">' +
      '<path d="' + bandPath + 'Z" fill="#3fbf7f" opacity="0.12"/>' +
      '<path d="' + line + '" fill="none" stroke="#3fbf7f" stroke-width="2"/>' + dots + me +
      '<text x="' + pad + '" y="' + (H - 10) + '" fill="#9db3a4" font-size="11">log10 TVL →</text>' +
      '<text x="10" y="' + (pad - 8) + '" fill="#9db3a4" font-size="11">log10 market cap →</text></svg>' +
      '<p class="sub">Gold dots are the protocol’s own category peers among the ' + pts.length + ' live-token comps; the shaded band is its category’s 80% band (±' + hw.toFixed(2) + ' log10). The green dot is this protocol at its fitted value.</p>';
  }
  function detailHtml(slug) {
    var row = rowBySlug(slug);
    if (!row) return '<p>Unknown protocol.</p><p><button type="button" class="button ghost" data-act="back">Back to the board</button></p>';
    var lp = livePlan(row);
    var v = DATA.validation;
    var sensCaps = [50, 100, 250, 1000], sensShares = [0.05, 0.10, 0.20];
    var sensRows = sensCaps.map(function (cap) {
      var cells = sensShares.map(function (sh) {
        var farmerShare = Math.min(25 * cap / row.tvl_usd, 0.05);
        var net = row.implied_value_usd * sh * farmerShare - row.gas_total_usd - row.time_cost_usd - cap * 0.04 * (row.hold_days / 365);
        return '<td class="n ' + (net >= 0 ? 'pos' : 'neg') + '">' + fmtMoney(net) + '</td>';
      }).join('');
      return '<tr><td class="n">$' + cap + '</td>' + cells + '</tr>';
    }).join('');
    var steps = row.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('');
    return '<div class="detail"><p><button type="button" class="button ghost" data-act="back">← Back to the board</button></p>' +
      '<h2>' + esc(row.name) + ' <span class="pill ' + lp.verdict + '">' + lp.verdict + '</span>' + (row.quarantined ? ' <span class="pill QUAR">QUAR</span>' : '') + (row.watchlist ? ' <span class="pill WL">WL</span>' : '') + '</h2>' +
      '<p class="sub">' + esc(row.category || 'Other') + ' · TVL ' + fmtUsd(row.tvl_usd) + ' · ' + fmtGrowth(row.change_7d) + ' in 7 days · age ' + fmtAge(row.age_days) + ' · chains ' + esc(row.chains.join(', ')) + '</p>' +
      '<div class="grid"><div>' +
      '<div class="kv"><span>Expected value</span><b class="num">' + fmtUsd(row.implied_value_usd) + '</b></div>' +
      '<div class="kv"><span>Fitted value (size curve)</span><b>' + fmtUsd(row.fitted_value_usd) + '</b></div>' +
      '<div class="kv"><span>Odds a token ever lists</span><b>' + fmtPct(row.odds) + '</b></div>' +
      '<div class="kv"><span>12-month hazard (given tokenless now)</span><b>' + fmtPct(row.hazard_12m) + '</b></div>' +
      '<div class="kv"><span>80% band on the expected value</span><b>' + fmtUsd(row.band_lo_usd) + ' – ' + fmtUsd(row.band_hi_usd) + '</b></div>' +
      '<div class="kv"><span>Bootstrap fitted value (p10–p90)</span><b>' + fmtUsd(row.p10_value_usd) + ' – ' + fmtUsd(row.p90_value_usd) + '</b></div>' +
      '<div class="kv"><span>Bootstrap rank range (200 refits)</span><b>#' + row.rank_p10 + ' – #' + row.rank_p90 + ' (now #' + row.rank + ')</b></div>' +
      '<div class="kv"><span>Break-even airdrop share</span><b>' + (row.break_even_share >= 0.01 ? (row.break_even_share * 100).toFixed(1) + '%' : (row.break_even_share * 100).toFixed(2) + '%') + ' of launch value</b></div>' +
      '<p class="sub">' + esc(row.odds_formula) + '</p>' +
      '<p class="sub">The 12-month hazard answers a different question from the ever-odds: not “will it ever launch”, but “will it launch in the next year, given it has not launched by now”. On this snapshot the hazard does not fall with age — 24.8% at 0–180d, 9.0% at 181–365d, 42.6% at 366–730d, 45.5% at 731–1100d, 17.5% past 1100d — so an old protocol is not automatically a soon one.</p>' +
      '</div><div>' + curvePlotHtml(row) + '</div></div>' +
      '<h3>Farm plan — ' + row.hold_days + ' days, ' + row.tx_count + ' transactions</h3>' +
      '<div class="kv"><span>Capital / chain</span><b>$' + row.capital_usd + ' on ' + esc(row.farm_chain) + '</b></div>' +
      '<div class="kv"><span>Gross (10% pool × ' + fmtPct(row.farmer_share) + ' farmer share)</span><b>' + fmtMoney(row.gross_usd) + '</b></div>' +
      '<div class="kv"><span>Costs: gas ' + fmtMoney(row.gas_total_usd) + ' + time ' + fmtMoney(row.time_cost_usd) + ' + T-bill ' + fmtMoney(row.tbill_cost_usd) + '</span><b>−' + fmtMoney(row.total_cost_usd) + '</b></div>' +
      '<div class="kv"><span>Net / net per hour</span><b class="' + (lp.net >= 0 ? 'pos' : 'neg') + '">' + fmtMoney(lp.net) + ' / ' + fmtMoney(lp.net / Math.max(0.01, row.time_hours)) + ' an hour</b></div>' +
      '<div class="bar"><i style="width:' + clamp(row.gas_share * 100, 0, 100) + '%"></i></div>' +
      '<p class="sub">Gas is ' + fmtPct(row.gas_share) + ' of the capital; minimum viable capital is $' + row.min_capital_usd + ' (gas at most half the capital).' + (lp.changed ? ' What-if sliders are on: capital $' + lp.cap + ', pool share ' + Math.round(state.share * 100) + '% — net and verdict above follow the sliders, the steps below are the base case.' : '') + '</p>' +
      '<ol class="steps">' + steps + '</ol>' +
      '<h3>Sensitivity — net at other capitals and pool shares</h3>' +
      '<table><thead><tr><th class="n">Capital</th><th class="n">5% pool</th><th class="n">10% pool</th><th class="n">20% pool</th></tr></thead><tbody>' + sensRows + '</tbody></table></div>';
  }

  // ---------- planner view ----------
  function plannerHtml() {
    var plan = runPlanner(state.budget, state.hours);
    var options = DATA.planner_scenarios.map(function (s) {
      var active = s.budget === state.budget && s.hoursPerWeek === state.hours;
      return '<button type="button" class="button' + (active ? '' : ' ghost') + '" data-act="scenario" data-budget="' + s.budget + '" data-hours="' + s.hoursPerWeek + '">$' + s.budget + ' / ' + s.hoursPerWeek + 'h</button>';
    }).join(' ');
    var takenRows = plan.taken.map(function (r) {
      return '<tr data-act="detail" data-slug="' + esc(r.slug) + '" style="cursor:pointer"><td><b>' + esc(r.name) + '</b></td><td class="n">$' + r.capital_usd + '</td><td class="n">' + fmtMoney(r.net_usd) + '</td><td class="n">' + (r.time_hours / Math.max(1, r.weeks)).toFixed(2) + ' h</td><td class="n">' + fmtMoney(r.net_per_hour_usd) + '/h</td></tr>';
    }).join('');
    var leftRows = plan.leftOut.slice(0, 60).map(function (l) {
      return '<tr><td>' + esc(l.name) + '</td><td class="mut">' + esc(l.reason) + '</td></tr>';
    }).join('');
    return '<h2>Portfolio planner — what to farm with a budget and a week</h2>' +
      '<p class="lede">Tell it the capital and the hours a week you will actually spend, and it picks the farm set greedily by net per hour: best net-per-hour first, until the budget or the hours run out. It never offers a SKIP row — those are the farms whose plan does not pay at the low end — and it never offers a quarantined giant.</p>' +
      '<div class="controls"><label>Budget <input type="number" id="budget" min="50" max="10000" step="50" value="' + state.budget + '"></label>' +
      '<label>Hours/week <input type="number" id="hours" min="0.5" max="40" step="0.5" value="' + state.hours + '"></label>' +
      '<span class="sub">Presets:</span>' + options + '</div>' +
      '<div class="cards">' +
      '<div class="card"><div class="k">Rows in the plan</div><div class="v">' + plan.taken.length + ' <span class="sub">of ' + plan.eligible + ' eligible</span></div></div>' +
      '<div class="card"><div class="k">Capital deployed</div><div class="v">$' + plan.deployed + ' <span class="sub">of $' + plan.budget + '</span></div></div>' +
      '<div class="card"><div class="k">Expected net</div><div class="v num">' + fmtMoney(plan.net) + '</div><div class="sub">' + fmtMoney(plan.net / Math.max(0.01, plan.used)) + ' an hour</div></div>' +
      '<div class="card"><div class="k">Hours/week used</div><div class="v">' + plan.used.toFixed(2) + ' <span class="sub">of ' + plan.hours + '</span></div></div>' +
      '</div>' +
      '<div class="note">The base case is small on purpose: the whole board has only ' + DATA.verdict_counts.FARM + ' FARM rows, and at $500 / 2h the plan takes ' + plan.taken.length + ' rows. The planner does not invent farms — when the honest answer is “farm these few and stop”, it says so.</div>' +
      (plan.taken.length ? '<h3>In the plan, best net-per-hour first</h3><table><thead><tr><th>Protocol</th><th class="n">Capital</th><th class="n">Net</th><th class="n">h/week</th><th class="n">Net/hour</th></tr></thead><tbody>' + takenRows + '</tbody></table>' : '<p>Nothing fits this budget and these hours.</p>') +
      '<h3>Left out — and why</h3><table><thead><tr><th>Protocol</th><th>Reason</th></tr></thead><tbody>' + leftRows + '</tbody></table>' +
      (plan.leftOut.length > 60 ? '<p class="sub">…and ' + (plan.leftOut.length - 60) + ' more, all SKIP or quarantined.</p>' : '');
  }

  // ---------- ledger view ----------
  function ledgerHtml() {
    var lanes = DATA.ledger.lanes.map(function (l) {
      return '<tr><td><b>' + esc(l.label) + '</b></td><td class="n">' + l.count + '</td><td class="n">' + fmtUsd(l.tvl) + '</td></tr>';
    }).join('');
    var audit = DATA.ledger.audit.map(function (a) {
      return '<tr><td>' + esc(a.slug) + '</td><td>' + esc(a.name) + '</td><td>' + esc(a.category) + '</td><td>' + esc(a.rule) + '</td></tr>';
    }).join('');
    var tot = 0;
    DATA.ledger.lanes.forEach(function (l) { tot += l.tvl; });
    return '<h2>Ledger — all 758 protocols accounted for</h2>' +
      '<p class="lede">The snapshot holds 758 protocols at ' + fmtUsd(tot) + ' total TVL. Every one of them is in exactly one lane below; nothing is dropped silently.</p>' +
      '<table><thead><tr><th>Lane</th><th class="n">Count</th><th class="n">TVL</th></tr></thead><tbody>' + lanes + '</tbody></table>' +
      '<h3>Exclusions — the 144 protocols not ranked, named one by one</h3>' +
      '<table><thead><tr><th>Slug</th><th>Protocol</th><th>Category</th><th>Why excluded</th></tr></thead><tbody>' + audit + '</tbody></table>';
  }

  // ---------- method view ----------
  function methodHtml() {
    var v = DATA.validation, o = DATA.odds;
    function valTable() {
      var rows = v.value_table.map(function (t) {
        return '<tr><td>' + esc(t.label) + '</td><td class="n">' + t.cv.toFixed(4) + '</td><td class="n">' + t.walk_forward.toFixed(4) + '</td><td class="n">' + t.loo.toFixed(4) + '</td><td class="n">' + t.holdout.toFixed(4) + '</td><td class="n">' + t.wins + '/4</td></tr>';
      }).join('');
      var best = v.value_table.filter(function (t) { return t.spec !== 'curve' && t.spec !== 'house'; }).reduce(function (a, b) { return b.wins > a.wins ? b : a; });
      return '<h3>Value — log10 RMSE, four ways</h3><p class="mut small">The bar was stated before the results: a model ships only if it beats the curve on both blinds — 10-fold CV and walk-forward — by more than 0.01. “Beats curve” counts the four held-out ways on which a model beats the curve at all. The best challenger, ' + esc(best.label) + ', beats it on ' + best.wins + ' of 4 — and none clears the 0.01 margin on both blinds, so the curve ships unchanged.</p>' +
        '<table><thead><tr><th>Model</th><th class="n">CV</th><th class="n">Walk-fwd</th><th class="n">Leave-one-out</th><th class="n">Locked holdout</th><th class="n">Beats curve</th></tr></thead><tbody>' + rows + '</tbody></table>' +
        '<p class="sub">Blind miss (the factor a prediction is typically off by): curve ×' + v.blind_miss.loo.curve.toFixed(2) + ' leave-one-out / ×' + v.blind_miss.walkForward.curve.toFixed(2) + ' walk-forward; house ×' + v.blind_miss.loo.house.toFixed(2) + ' / ×' + v.blind_miss.walkForward.house.toFixed(2) + '. Conformal 80% band half-width ±' + v.conformal_half_width_log10.toFixed(2) + ' log10, coverage ' + fmtPct(v.conformal_coverage) + '.</p>';
    }
    function oddsTable() {
      var b = v.odds_blend_brier;
      function beats(x) { var n = 0; if (x.cv < b.cv - 0.01) n++; if (x.walk_forward < b.walk_forward - 0.01) n++; if (x.loo < b.loo - 0.01) n++; if (x.holdout < b.holdout - 0.01) n++; return n; }
      var models = [
        { name: 'Ever-blend (shipped) — 50/50 table + logistic', x: b, inc: true },
        { name: 'Age×category table alone', x: v.odds_table_brier },
        { name: 'Logistic alone', x: v.odds_logistic_brier },
        { name: 'Base rate (50.1% tokened)', x: v.odds_base_brier },
        { name: 'Hazard’s implied ever-rate', x: v.hazard_four_way }
      ];
      var rows = models.map(function (m) {
        return '<tr><td>' + esc(m.name) + '</td><td class="n">' + m.x.cv.toFixed(4) + '</td><td class="n">' + m.x.walk_forward.toFixed(4) + '</td><td class="n">' + m.x.loo.toFixed(4) + '</td><td class="n">' + m.x.holdout.toFixed(4) + '</td><td class="n">' + (m.inc ? '—' : beats(m.x) + '/4') + '</td></tr>';
      }).join('');
      return '<h3>Odds — Brier, four ways</h3><p class="mut small">Same bar, same folds. “Beats blend” counts the four ways on which a model beats the ever-blend by more than 0.01. No challenger beats it on any of the four — the blend ships unchanged.</p>' +
        '<table><thead><tr><th>Model</th><th class="n">CV</th><th class="n">Walk-fwd</th><th class="n">Leave-one-out</th><th class="n">Locked holdout</th><th class="n">Beats blend</th></tr></thead><tbody>' + rows + '</tbody></table>';
    }
    function hazardTable() {
      var shape = DATA.odds.hazard_shape.map(function (h, i) {
        return '<tr><td>' + esc(h.bucket) + '</td><td class="n">' + fmtPct(h.h12) + '</td><td class="n">' + DATA.odds.hazards_per_day[i].toFixed(6) + '</td><td class="n">' + DATA.odds.bucket_n[i] + '</td></tr>';
      }).join('');
      return '<h3>The hazard — next-12-months launch chance by age</h3>' +
        '<p>Ever-odds say “this protocol will launch a token one day”; the hazard says “it will launch in the next 12 months, given it has not launched yet”. Fitted by interval-censored maximum likelihood on the 383 dated protocols, piecewise-constant per age bucket.</p>' +
        '<table><thead><tr><th>Age bucket</th><th class="n">12-month hazard</th><th class="n">Hazard / day</th><th class="n">Protocols in bucket</th></tr></thead><tbody>' + shape + '</tbody></table>' +
        '<p>The hazard does <b>not</b> fall with age — it is lumpy (24.8% at 0–180d, 9.0% at 181–365d, 42.6% at 366–730d, 45.5% at 731–1100d, 17.5% past 1100d). Its implied ever-rate scores ' + v.hazard_four_way.loo.toFixed(4) + ' / ' + v.hazard_four_way.walk_forward.toFixed(4) + ' (LOO / walk-forward) against the ever-blend’s ' + v.odds_blend_brier.loo.toFixed(4) + ' / ' + v.odds_blend_brier.walk_forward.toFixed(4) + ' — it loses all four ways, so the hazard stays on the board as a second reading and never replaces the ranking odds. Its placebo (shuffled ages) scores ' + v.hazard_placebo.loo.toFixed(4) + ' / ' + v.hazard_placebo.walk_forward.toFixed(4) + ', as a placebo must.</p>';
    }
    function failures() {
      var items = v.carried_failures.map(function (f) { return '<li><b>' + esc(f.name) + '</b> — LOO ' + f.loo.toFixed(4) + ' / walk-forward ' + f.walkForward.toFixed(4) + '. ' + esc(f.note) + '</li>'; }).join('');
      var hub = v.value_table.filter(function (t) { return t.spec === 'huber'; })[0];
      var cm = v.value_table.filter(function (t) { return t.spec === 'catmult'; })[0];
      return '<h3>What failed, this version and the last</h3><ul>' +
        '<li><b>Huber robust value fit</b> — CV ' + hub.cv.toFixed(4) + ' (a win of 0.0012, under the 0.01 margin) and walk-forward ' + hub.walk_forward.toFixed(4) + ', a loss. Not shipped.</li>' +
        '<li><b>Category-multiple value</b> (Abdududu: category median mcap/TVL ' + v.catmult_global_med.toFixed(4) + ', shrunk k=3, momentum 0.8–1.5) — CV ' + cm.cv.toFixed(4) + ' / walk-forward ' + cm.walk_forward.toFixed(4) + ', worse than the curve on both blinds despite a better in-sample fit (' + cm.in_sample.toFixed(4) + '). Not shipped.</li>' +
        '<li><b>One-per-ticker comps (127)</b> — the snapshot holds 128 live-token comps on 128 distinct symbols; only one case-insensitive collision exists (BIFI: Beefy vs BiFi), so dedup gives 127, not 92, and the refit is identical to the curve to four decimals. No change.</li>' +
        '<li><b>Calibration by fifths</b> — 4 of 5 outer folds improve, but the paired bootstrap mean is ' + v.calibration_test.boot_diff_mean.toFixed(5) + ' (calibration hurts on average) and the 95% CI [' + v.calibration_test.boot_ci_lo.toFixed(5) + ', ' + v.calibration_test.boot_ci_hi.toFixed(5) + '] includes 0. Not adopted.</li>' +
        items +
        '<li><b>Placebos</b> — shuffled categories ' + v.placebo_catmult.cv.toFixed(4) + ' / ' + v.placebo_catmult.walk_forward.toFixed(4) + '; permuted target (Huber) ' + v.placebo_huber.cv.toFixed(4) + ' / ' + v.placebo_huber.walk_forward.toFixed(4) + '; shuffled ages (hazard) ' + v.hazard_placebo.loo.toFixed(4) + ' / ' + v.hazard_placebo.walk_forward.toFixed(4) + '; shuffled OOF predictions (calibration) ' + v.calibration_test.placebo_diff.toFixed(4) + '. Every placebo fails both blinds, as a placebo must.</li></ul>';
    }
    return '<h2>Model &amp; method — everything the board rests on</h2>' +
      '<p class="lede">Value: log10(mcap) = ' + DATA.value_model.intercept.toFixed(4) + ' + ' + DATA.value_model.slope.toFixed(4) + ' × log10(TVL), fitted on ' + v.value_comps + ' live-token comps (slope SE ' + DATA.boot_slope_se.toFixed(4) + ', intercept SE ' + DATA.boot_intercept_se.toFixed(4) + '). ' +
      'Odds: a 50/50 blend of an age×category table (shrinkage 5, clamped 5%…95%) and a logistic on log TVL, log age, 7-day growth and log chains, L2 λ=1 — fitted on ' + v.odds_pool + ' dated protocols, ' + fmtPct(v.odds_token_rate) + ' of them tokened. ' +
      'Expected value = fitted × odds. Verdicts come from the P10 low end, not the point estimate, with the extra rule that a FARM must net ≥ $0.</p>' +
      valTable() + oddsTable() + hazardTable() + failures() +
      '<h3>Category bands (80%)</h3><table><thead><tr><th>Category</th><th class="n">n</th><th class="n">Coverage</th><th class="n">Half-width (log10)</th></tr></thead><tbody>' +
      v.category_bands.map(function (b) { return '<tr><td>' + esc(b.category) + '</td><td class="n">' + b.n + '</td><td class="n">' + fmtPct(b.coverage) + '</td><td class="n">±' + b.half_width_log10.toFixed(2) + '</td></tr>'; }).join('') + '</tbody></table>' +
      '<p class="sub">Per-category bands cover ' + fmtPct(v.category_band_coverage) + ' of the comps in their own category. Bands are the conformal width; they say how wide the market-cap estimate is, not how likely the token is.</p>' +
      '<h3>Odds calibration by fifths (leave-one-out)</h3><table><thead><tr><th>Mean predicted</th><th class="n">Observed</th><th class="n">n</th></tr></thead><tbody>' +
      v.odds_calibration.map(function (f) { return '<tr><td class="n">' + f.mean_pred.toFixed(3) + '</td><td class="n">' + f.observed.toFixed(3) + '</td><td class="n">' + f.n + '</td></tr>'; }).join('') + '</tbody></table>' +
      '<p class="sub">The middle fifth is the best calibrated (0.484 predicted / 0.487 observed); the top fifth runs hot (0.768 predicted / 0.844 observed).</p>';
  }

  // ---------- research note ----------
  function notesHtml() {
    var top = DATA.rows.slice(0, 5);
    var v = DATA.validation;
    return '<h2>Research note — what this board says, in words</h2>' +
      '<p class="lede">The board is a price list for a question that has no price yet: what would these protocols be worth if they launched a token today, and how likely is that launch? It is built entirely from the 14 November snapshot of 758 protocols, with the 128 that already trade as the yardstick.</p>' +
      '<h3>The size effect is the whole story</h3><p>Log market cap rises with log TVL with a slope of ' + DATA.curve.slope.toFixed(2) + ' — a protocol ten times larger in TVL trades about three and a half times larger in market cap. That single line predicts the live tokens to within ×' + v.blind_miss.walkForward.curve.toFixed(2) + ' walk-forward; the house rule (×0.214 of TVL) is off by ×' + v.blind_miss.walkForward.house.toFixed(2) + '. Every challenger tried this round — Huber, the category-multiple, one-per-ticker — failed to beat that line on both blinds by the margin, so the line stands unchanged. The honest ceiling is the curve’s own error: the ranking sorts by a noisy estimate, and the bootstrap rank ranges say how noisy — a row can move several ranks on a refit.</p>' +
      '<h3>The top of the board</h3><p>' + top.map(function (r, i) { return (i + 1) + '. ' + esc(r.name) + ' — ' + fmtUsd(r.implied_value_usd) + ' expected, ' + fmtPct(r.odds) + ' odds, ' + r.verdict; }).join('; ') + '. The FARM rows are the only ones where the arithmetic survives the low end: ' + DATA.rows.filter(function (r) { return r.verdict === 'FARM'; }).map(function (r) { return esc(r.name) + ' (' + fmtMoney(r.net_usd) + ')'; }).join(', ') + '.</p>' +
      '<h3>The hazard reading</h3><p>Age does not do what the tagline says. The chance of launching in the next 12 months is 24.8% for protocols under six months old, drops to 9.0% at six-to-twelve months, jumps to 42.6% and 45.5% in the one-to-three-year window, and falls back to 17.5% past three years. What the data actually shows is a lull after the first six months and a window in the second and third year. As a ranking signal the hazard loses to the ever-blend on all four held-out ways, so it is published as a second reading on every row — not as the odds that order the board.</p>' +
      '<h3>What the planner says about the whole board</h3><p>With $250 and two hours a week, the greedy plan takes five rows — Katana DEX, BTCfi CDP, SyncSwap, MetalX Swap, Bucket CDP — and every one of them is THIN, not FARM. They pay at the point estimate (nets $20–$27) but none clears the P10 bar, so the verdicts do not bless them. The five FARM rows have small nets ($0.12–$11.55); only Lofty enters the plan at $1,000/5h and OnRe at $2,500/10h. The planner and the verdicts pull in different directions on purpose: the planner maximizes expected net, the verdicts guard the low end. A farmer who wants the low end covered should read the FARM list, not the plan.</p>' +
      '<h3>What was cut</h3><p>Three ideas were tested and dropped: the hazard as the ranking odds, the Huber robust fit, and the category-multiple. A fourth, calibration by fifths, improved four of five folds and still failed the paired bootstrap. A WAIT verdict and a crowding flag were never built: no back-tested rule was found for them. The live-tokens table left the Ledger view to make room for the planner.</p>' +
      '<h3>The limits, stated plainly</h3><p>The snapshot carries listing dates, not launch dates, so the hazard is an approximation bounded by that. The odds pool is 383 dated protocols, and the oldest bucket holds the fewest rows. The farm scenario assumes a 10% airdrop pool, a farmer share capped at 5%, $10 an hour and a 4% T-bill rate — change any of those in the What-if sliders and the verdicts move. The board is a snapshot of 14 November, not a live price.</p>';
  }

  // ---------- export ----------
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
    var list = sortedRows(filteredRows());
    var lines = ['rank,name,category,chains,tvl_usd,change_7d,age_days,fitted_usd,odds,expected_usd,hazard_12m,p10_usd,p90_usd,net_usd,verdict'];
    list.forEach(function (r) {
      var lp = livePlan(r);
      lines.push([r.rank, '"' + r.name.replace(/"/g, '""') + '"', '"' + (r.category || 'Other') + '"', '"' + r.chains.join('|') + '"', r.tvl_usd, r.change_7d == null ? '' : r.change_7d.toFixed(4), r.age_days == null ? '' : r.age_days, Math.round(r.fitted_value_usd), r.odds.toFixed(4), Math.round(r.implied_value_usd), r.hazard_12m.toFixed(4), Math.round(r.p10_value_usd), Math.round(r.p90_value_usd), lp.net.toFixed(2), lp.verdict].join(','));
    });
    download('token-radar-board.csv', lines.join('\n'), 'text/csv');
  }
  function exportJson() {
    download('token-radar-board.json', JSON.stringify(sortedRows(filteredRows()), null, 2), 'application/json');
  }

  // ---------- render loop ----------
  function render() {
    var html = headerHtml() + stripHtml() + tabsHtml();
    if (state.detail) html += detailHtml(state.detail);
    else if (state.view === 'planner') html += plannerHtml();
    else if (state.view === 'ledger') html += ledgerHtml();
    else if (state.view === 'method') html += methodHtml();
    else if (state.view === 'notes') html += notesHtml();
    else html += boardHtml();
    main.innerHTML = html;
    main.setAttribute('aria-busy', 'false');
    var q = document.getElementById('q');
    if (q && document.activeElement === main) q.focus();
  }

  // ---------- events (delegated) ----------
  main.addEventListener('click', function (e) {
    var t = e.target.closest('[data-act]');
    if (!t) return;
    var act = t.getAttribute('data-act'), slug = t.getAttribute('data-slug');
    if (act === 'tab') { state.view = t.getAttribute('data-view'); state.detail = null; }
    else if (act === 'detail') { state.detail = slug; state.view = 'board'; }
    else if (act === 'back') { state.detail = null; }
    else if (act === 'sort') {
      var key = t.getAttribute('data-key');
      if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = 1; }
    }
    else if (act === 'pin') {
      e.stopPropagation();
      var i = state.pins.indexOf(slug);
      if (i >= 0) state.pins.splice(i, 1);
      else { if (state.pins.length >= 3) state.pins.shift(); state.pins.push(slug); }
    }
    else if (act === 'scenario') { state.budget = parseInt(t.getAttribute('data-budget'), 10); state.hours = parseFloat(t.getAttribute('data-hours')); }
    else if (act === 'csv') { exportCsv(); return; }
    else if (act === 'json') { exportJson(); return; }
    else return;
    writeHash();
    render();
  });
  main.addEventListener('input', function (e) {
    var id = e.target.id;
    if (id === 'q') { state.q = e.target.value; writeHash(); render(); var q = document.getElementById('q'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
    else if (id === 'cap') { state.cap = parseInt(e.target.value, 10) || 0; writeHash(); render(); }
    else if (id === 'share') { state.share = parseInt(e.target.value, 10) / 100; writeHash(); render(); }
    else if (id === 'budget') { state.budget = parseInt(e.target.value, 10) || 50; writeHash(); render(); }
    else if (id === 'hours') { state.hours = parseFloat(e.target.value) || 2; writeHash(); render(); }
  });
  main.addEventListener('change', function (e) {
    var id = e.target.id;
    if (id === 'cat') { state.category = e.target.value; writeHash(); render(); }
    else if (id === 'ver') { state.verdict = e.target.value; writeHash(); render(); }
    else if (id === 'wl') { state.wl = e.target.checked; writeHash(); render(); }
  });
  main.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target.matches('[data-act="detail"]')) { state.detail = e.target.getAttribute('data-slug'); state.view = 'board'; writeHash(); render(); }
  });
  window.addEventListener('hashchange', function () { readHash(); render(); });

  readHash();
  render();
})();
