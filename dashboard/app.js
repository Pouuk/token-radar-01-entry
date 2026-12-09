// Token Radar v6 — renders board, planner, ledger, method, research note
// from window.RADAR (data.js). String templates + one delegated click
// handler. The integrity strip recomputes every row's expected value in
// the browser from the fitted constants and compares with board.json.
// New in v6: Top FARM briefing at the head of Board view (5 FARM rows
// with gate numbers, three labelled totals, planner contrast), Compare-3
// as a full metric table (best only where "best" is a value judgement,
// delta vs best in every cell), sort by P10 expected, L1+growth
// challenger in Method. Bands are labelled in full as an 80%
// fitted-value band with odds held fixed — never as quantiles of the
// realised payoff.
(function () {
  'use strict';
  var DATA = window.RADAR, R = DATA.rows, V = DATA.validation, O = DATA.odds;
  var main = document.getElementById('board');
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function clamp(x, lo, hi) { return Math.min(hi, Math.max(lo, x)); }
  function usd(n) {
    if (n == null || !isFinite(n)) return '—';
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + n.toFixed(0);
  }
  function full(n) { return '$' + Math.round(n).toLocaleString('en-US'); }
  function money(n) { return (n < 0 ? '−$' : '$') + Math.abs(n).toFixed(2); }
  function pct(n, d) { return (n * 100).toFixed(d == null ? 1 : d) + '%'; }
  function growth(n) { if (n == null) return '—'; return (n >= 0 ? '+' : '') + n.toFixed(1) + '%'; }
  function age(d) {
    if (d == null) return 'unknown';
    if (d < 365) return d + 'd';
    return (d / 365).toFixed(1) + 'y';
  }
  function bySlug(s) { for (var i = 0; i < R.length; i++) if (R[i].slug === s) return R[i]; return null; }
  function spec(s) { for (var i = 0; i < V.value_table.length; i++) if (V.value_table[i].spec === s) return V.value_table[i]; return null; }

  // ---------- the model, recomputed in the browser ----------
  function fitOf(row) {
    var m = DATA.value_model;
    if (m.kind === 'l1growth') {
      var g = clamp(row.change_7d == null ? 0 : row.change_7d, -60, 120) / 100, c = m.beta[2] * g;
      return Math.pow(10, m.beta[0] + m.beta[1] * Math.log10(Math.max(1, row.tvl_usd)) + clamp(c, -0.6, 0.6));
    }
    if (m.kind === 'catmult') {
      var key = row.category || 'Other', f = null;
      for (var i = 0; i < m.cats.length; i++) if (m.cats[i][0] === key) { f = m.cats[i]; break; }
      var mult = f ? (f[2] * f[1] + m.k * m.globalMed) / (f[2] + m.k) : m.globalMed;
      var mom = m.momentum ? clamp(1 + clamp(row.change_7d == null ? 0 : row.change_7d, -60, 120) / 100, 0.8, 1.5) : 1;
      return Math.pow(10, Math.log10(row.tvl_usd) + Math.log10(mult) + (m.slope - 1) * Math.log10(row.tvl_usd / 1e8) + Math.log10(mom));
    }
    return Math.pow(10, m.intercept + m.slope * Math.log10(Math.max(1, row.tvl_usd)));
  }
  function bucket(a) {
    var b = [[0, 180], [181, 365], [366, 730], [731, 1100], [1101, Infinity]];
    for (var i = 0; i < b.length; i++) if (a >= b[i][0] && a <= b[i][1]) return i;
    return 4;
  }
  function tabOdds(row) {
    var a = row.age_days == null ? 365 : row.age_days, b = bucket(a), br = O.bucket_rates[b], cell = null;
    for (var i = 0; i < O.cells.length; i++) { var c = O.cells[i]; if (c[0] === b && c[1] === (row.category || 'Other')) { cell = c; break; } }
    if (!cell) return clamp(br, 0.05, 0.95);
    return clamp((cell[3] + 5 * br) / (cell[2] + 5), 0.05, 0.95);
  }
  function logOdds(row) {
    var a = row.age_days == null ? 365 : row.age_days;
    var g = clamp(row.change_7d == null ? 0 : row.change_7d, -60, 120) / 100;
    var f = [Math.log(row.tvl_usd), Math.log(1 + a), g, Math.log(1 + row.chains.length)];
    var z = [1], j;
    for (j = 0; j < 4; j++) z.push((f[j] - O.logistic_means[j]) / O.logistic_sds[j]);
    var s = 0;
    for (j = 0; j < 5; j++) s += z[j] * O.logistic_beta[j];
    return 1 / (1 + Math.exp(-s));
  }
  function haz12(a) {
    var B = [[0, 180], [181, 365], [366, 730], [731, 1100], [1101, Infinity]];
    function surv(x) {
      var H = 0;
      for (var b = 0; b < 5; b++) { var t = x < B[b][0] ? 0 : Math.min(x, B[b][1]) - B[b][0] + 1; H += O.hazards_per_day[b] * t; }
      return Math.exp(-H);
    }
    return 1 - surv(a + 365) / surv(a);
  }
  function odds(row) {
    if (O.shipped === 'hazard') return clamp(haz12(row.age_days == null ? 365 : row.age_days), 0.05, 0.95);
    var o = O.use_blend ? 0.5 * tabOdds(row) + 0.5 * logOdds(row) : tabOdds(row);
    if (O.calibrator) {
      var c = O.calibrator, f = 0;
      while (f < 4 && o > c.cuts[f]) f++;
      o = c.rates[f];
    }
    return clamp(o, 0.05, 0.95);
  }
  function expOf(row) { return fitOf(row) * odds(row); }
  function band(row) {
    for (var i = 0; i < V.category_bands.length; i++) if (V.category_bands[i].category === (row.category || 'Other')) return V.category_bands[i].half_width_log10;
    return V.conformal_half_width_log10;
  }

  // ---------- farm plan + planner, live (same arithmetic as lib/farm.ts) ----------
  function live(row) {
    var cap = state.cap > 0 ? state.cap : row.capital_usd;
    var gross = row.implied_value_usd * state.share * Math.min(25 * cap / row.tvl_usd, 0.05);
    var net = gross - row.gas_total_usd - row.time_cost_usd - cap * 0.04 * (row.hold_days / 365);
    var v = 'FARM';
    if (row.gas_total_usd > cap || row.p10_expected_usd < 1e6) v = 'SKIP';
    else if (row.gas_total_usd > cap / 2 || row.p10_expected_usd < 1e7 || net < 0) v = 'THIN';
    return { cap, net, verdict: v, changed: cap !== row.capital_usd || Math.abs(state.share - 0.10) > 0.0001 };
  }
  function wif() { return state.cap > 0 || Math.abs(state.share - 0.10) > 0.0001; }
  function planRun(budget, hours) {
    var elig = R.filter(r => r.verdict !== 'SKIP' && !r.quarantined).sort((a, b) => b.net_per_hour_usd - a.net_per_hour_usd || a.rank - b.rank);
    var taken = [], left = [], capLeft = budget, hrsLeft = hours;
    elig.forEach(r => {
      var wh = r.time_hours / Math.max(1, r.weeks);
      if (r.capital_usd > capLeft) { left.push({ slug: r.slug, name: r.name, reason: 'needs $' + r.capital_usd + ' capital, $' + capLeft.toFixed(0) + ' left' }); return; }
      if (wh > hrsLeft) { left.push({ slug: r.slug, name: r.name, reason: 'needs ' + wh.toFixed(2) + ' h/week, ' + hrsLeft.toFixed(2) + ' h/week left' }); return; }
      taken.push(r); capLeft -= r.capital_usd; hrsLeft -= wh;
    });
    R.forEach(r => { if (r.verdict === 'SKIP' || r.quarantined) left.push({ slug: r.slug, name: r.name, reason: r.quarantined ? 'quarantined giant — never offered as a farm' : 'SKIP at the P10 verdict — the plan does not pay at the low end' }); });
    var dep = 0, net = 0, used = 0;
    taken.forEach(r => { dep += r.capital_usd; net += r.net_usd; used += r.time_hours / Math.max(1, r.weeks); });
    return { budget, hours, taken, leftOut: left, deployed: dep, net, used, eligible: elig.length };
  }

  // ---------- integrity strip: 12 checks, recomputed here ----------
  function integ() {
    var checks = [], tot = 0;
    DATA.ledger.lanes.forEach(l => { tot += l.count; });
    checks.push({ pass: tot === 758, detail: tot + ' protocols' });
    var wl = R.filter(r => r.watchlist).length;
    checks.push({ pass: wl === DATA.watchlist_size, detail: wl + '/' + DATA.watchlist_size });
    checks.push({ pass: R.every(r => r.farm_steps && r.farm_steps.length === 7), detail: R.length + ' rows' });
    var worst = 0, ws = '';
    R.forEach(r => { var rel = Math.abs(expOf(r) - r.implied_value_usd) / Math.max(1, r.implied_value_usd); if (rel > worst) { worst = rel; ws = r.slug; } });
    checks.push({ pass: worst < 0.001, detail: 'worst ' + (worst * 100).toFixed(3) + '% (' + ws + ')' });
    var s = R.map(r => r.rank).sort((a, b) => a - b), ok = true;
    for (var i = 0; i < s.length; i++) if (s[i] !== i + 1) ok = false;
    checks.push({ pass: ok, detail: R.length + ' rows' });
    var sorted = true;
    for (var j = 1; j < R.length; j++) if (R[j].implied_value_usd > R[j - 1].implied_value_usd) sorted = false;
    checks.push({ pass: sorted, detail: 'rank 1 ' + usd(R[0].implied_value_usd) });
    var vc = { FARM: 0, THIN: 0, SKIP: 0 };
    R.forEach(r => { vc[r.verdict]++; });
    checks.push({ pass: vc.FARM === DATA.verdict_counts.FARM && vc.THIN === DATA.verdict_counts.THIN && vc.SKIP === DATA.verdict_counts.SKIP, detail: vc.FARM + '/' + vc.THIN + '/' + vc.SKIP });
    var ex = null;
    DATA.ledger.lanes.forEach(l => { if (l.key === 'excluded') ex = l; });
    checks.push({ pass: DATA.ledger.audit.length === (ex ? ex.count : -1), detail: DATA.ledger.audit.length + ' named' });
    var quar = R.filter(r => r.quarantined);
    var byTvl = R.slice().sort((a, b) => b.tvl_usd - a.tvl_usd);
    checks.push({ pass: quar.length === 6 && byTvl.slice(0, 6).every(r => r.quarantined), detail: quar.map(r => r.name).join(', ') });
    var plan = planRun(500, 2), stored = null;
    DATA.planner_scenarios.forEach(x => { if (x.budget === 500 && x.hoursPerWeek === 2) stored = x; });
    checks.push({ pass: !!stored && stored.taken.map(t => t.slug).join() === plan.taken.map(r => r.slug).join(), detail: plan.taken.length + ' rows taken' });
    var wc = R.filter(r => r.change_7d != null).sort((a, b) => b.change_7d - a.change_7d);
    checks.push({ pass: DATA.movers.gainers.map(m => m[0]).join() === wc.slice(0, 5).map(r => r.slug).join(), detail: 'top gainer ' + DATA.movers.gainers[0][1] + ' ' + growth(DATA.movers.gainers[0][2]) });
    var hw = 0;
    R.forEach(r => { hw = Math.max(hw, Math.abs(haz12(r.age_days == null ? 365 : r.age_days) - r.hazard_12m)); });
    checks.push({ pass: hw < 0.001, detail: 'worst ' + hw.toFixed(4) });
    var passed = checks.filter(c => c.pass).length;
    return { checks, passed };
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

  // ---------- header, strip, tabs ----------
  function header() {
    var curve = spec('curve'), house = spec('house'), top = R[0];
    return '<header><h1><span class="mark"></span>Token Radar — pre-token protocols ranked by expected value</h1>' +
      '<p class="lede">Every protocol with no token, priced the way live protocols trade: the size curve on TVL × the odds a token ever lists. ' +
      'Top of the board is <b>' + esc(top.name) + '</b> at <span class="num">' + usd(top.implied_value_usd) + '</span> expected — fitted ' + usd(top.fitted_value_usd) + ' × odds ' + pct(top.odds) + '. ' +
      'The curve is log10(mcap) = ' + DATA.curve.intercept.toFixed(4) + ' + ' + DATA.curve.slope.toFixed(4) + ' × log10(TVL), fitted on the snapshot’s ' + V.value_comps + ' live-token comps. ' +
      'Blind miss ×' + V.blind_miss.walkForward.curve.toFixed(2) + ' walk-forward vs the house ×' + V.blind_miss.walkForward.house.toFixed(2) + '.</p>' +
      '<div class="cards">' +
      '<div class="card"><div class="k">Ranked</div><div class="v">' + DATA.board_size + '</div><div class="sub">' + DATA.watchlist_size + ' watchlist, ' + DATA.early_size + ' early</div></div>' +
      '<div class="card"><div class="k">Snapshot</div><div class="v">' + esc(DATA.as_of) + '</div><div class="sub">DefiLlama, 758 protocols</div></div>' +
      '<div class="card"><div class="k">Farm verdicts</div><div class="v"><span class="num">' + DATA.verdict_counts.FARM + '</span> <span style="color:var(--amb)"> ' + DATA.verdict_counts.THIN + '</span> <span class="mut">' + DATA.verdict_counts.SKIP + '</span></div><div class="sub">FARM / THIN / SKIP</div></div>' +
      '<div class="card"><div class="k">Odds blend Brier</div><div class="v">' + V.odds_blend_brier.loo.toFixed(3) + ' / ' + V.odds_blend_brier.walk_forward.toFixed(3) + '</div><div class="sub">LOO / WF, base ' + V.odds_base_brier.loo.toFixed(3) + ' / ' + V.odds_base_brier.walk_forward.toFixed(3) + '</div></div>' +
      '</div></header>';
  }
  function strip() {
    var ig = integ(), curve = spec('curve'), house = spec('house');
    return '<section class="strip" aria-label="Integrity strip"><b>Self-check ' + ig.passed + '/' + ig.checks.length + ' PASS</b>' +
      '<span> — ' + ig.checks.map(c => (c.pass ? '✓ ' : '✗ ') + esc(c.detail)).join(' · ') + '</span>' +
      '<div class="sub">Four ways: CV ' + curve.cv.toFixed(3) + ' / walk-forward ' + curve.walk_forward.toFixed(3) + ' / leave-one-out ' + curve.loo.toFixed(3) + ' / locked holdout ' + curve.holdout.toFixed(3) + ' log10 RMSE vs house ' + house.cv.toFixed(3) + ' / ' + house.walk_forward.toFixed(3) + '.</div></section>';
  }
  function tabs() {
    function tab(view, label) { return '<button type="button" data-act="tab" data-view="' + view + '" aria-pressed="' + (state.view === view ? 'true' : 'false') + '">' + label + '</button>'; }
    return '<div class="tabs" role="tablist">' + tab('board', 'Board') + tab('planner', 'Planner') + tab('ledger', 'Ledger & audit') + tab('method', 'Model & method') + tab('notes', 'Research note') + '</div>';
  }

  // ---------- Feature A: Top FARM briefing (computed from the board at render time) ----------
  function brief() {
    var farm = R.filter(r => r.verdict === 'FARM');
    var totE = 0, totP = 0, totN = 0;
    farm.forEach(r => { totE += r.implied_value_usd; totP += r.p10_expected_usd; totN += r.net_usd; });
    var plan = null;
    DATA.planner_scenarios.forEach(s => { if (s.budget === 250 && s.hoursPerWeek === 2) plan = s; });
    var lines = farm.map((r, i) => '<tr><td class="n">' + (i + 1) + '.</td><td><b>' + esc(r.name) + '</b> — ' + usd(r.implied_value_usd) + ' expected at ' + pct(r.odds) + ' odds; gas ' + money(r.gas_total_usd) + ' on $' + r.capital_usd + ' capital, P10 ' + usd(r.p10_expected_usd) + ', net ' + money(r.net_usd) + '.</td>' +
      '<td class="n">' + usd(r.band_lo_usd) + ' – ' + usd(r.band_hi_usd) + '<br><span class="sub">80% fitted-value band, odds held fixed</span></td></tr>').join('');
    var names = plan ? plan.taken.map(t => esc(t.name)).join(', ') : '';
    var times = plan ? Math.round(plan.expectedNet / Math.max(0.01, totN)) : 0;
    return '<section class="brief" aria-label="Top FARM briefing"><h2 style="margin-top:0">Top FARM briefing</h2>' +
      '<table><tbody>' + lines + '</tbody></table>' +
      '<div class="tots">' +
      '<div class="card"><div class="k">Expected implied value, 5 rows</div><div class="v">' + full(totE) + '</div><div class="sub">Paper value, not money in hand</div></div>' +
      '<div class="card"><div class="k">P10 low end, summed</div><div class="v">' + full(totP) + '</div><div class="sub">The five rows at their low end</div></div>' +
      '<div class="card"><div class="k">Expected farmer net, base case</div><div class="v num">' + money(totN) + '</div><div class="sub">The only one that is money</div></div>' +
      '</div>' +
      '<p>The planner’s $250/2h plan nets <b>' + money(plan.expectedNet) + '</b> from five THIN rows (' + names + ') — ' + times + ' times the FARM set’s net. The FARM list is the low-end-safe set, not the money set.</p>' +
      '<p class="sub">Expected = fitted × odds; fitted = 10^(' + DATA.curve.intercept.toFixed(4) + ' + ' + DATA.curve.slope.toFixed(4) + '·log10 TVL). ' +
      'Median blind miss ×' + V.blind_miss.loo.curve.toFixed(2) + '; the 80% band is ×' + Math.pow(10, V.conformal_half_width_log10).toFixed(1) + ' either way; the worst comp was missed ×' + V.worst_miss_loo.toFixed(2) + '. Every number above is computed from the board.</p></section>';
  }

  // ---------- board view ----------
  function quar() {
    var cards = DATA.quarantine.map(g => {
      var row = bySlug(g.slug);
      return '<div class="qcard" data-act="detail" data-slug="' + esc(g.slug) + '" tabindex="0"><b>' + esc(g.name) + '</b> <span class="pill QUAR">QUAR</span><br>' +
        '<span class="sub">TVL ' + usd(g.tvl_usd) + ' · rank ' + g.rank + ' · expected ' + usd(row.implied_value_usd) + '<br>Farm net ' + money(g.net_usd) + '.</span></div>';
    }).join('');
    return '<h2>The six giants, quarantined</h2><p>The six largest pre-token protocols by TVL, filed apart: they keep their ranks, values, odds and plans, but none is offered as a farm. Their nets run ' + money(Math.min.apply(null, DATA.quarantine.map(g => g.net_usd))) + ' to ' + money(Math.max.apply(null, DATA.quarantine.map(g => g.net_usd))) + '.</p><div class="quar">' + cards + '</div>';
  }
  function movers() {
    function list(title, items) {
      return '<div><h3>' + title + '</h3><table><thead><tr><th>Protocol</th><th class="n">7d TVL</th><th class="n">Rank</th></tr></thead><tbody>' +
        items.map(m => { var row = bySlug(m[0]); return '<tr data-act="detail" data-slug="' + esc(m[0]) + '" style="cursor:pointer"><td>' + esc(m[1]) + '</td><td class="n ' + (m[2] >= 0 ? 'pos' : 'neg') + '">' + growth(m[2]) + '</td><td class="n">' + row.rank + '</td></tr>'; }).join('') + '</tbody></table></div>';
    }
    return '<h2>Movers — this week’s TVL</h2><div class="movers">' + list('Gainers', DATA.movers.gainers) + list('Fallers', DATA.movers.fallers) + '</div>' +
      '<p class="sub">A fast 7-day spike predicts a lower chance of a token, so a mover is not automatically a better farm.</p>';
  }
  function matrix() {
    var W = 560, H = 260, pad = 34;
    var xs = R.map(r => Math.log10(Math.max(1, r.implied_value_usd))), ys = R.map(r => r.net_usd);
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    var X = v => pad + (v - x0) / (x1 - x0 || 1) * (W - 2 * pad);
    var Y = v => H - pad - (v - y0) / (y1 - y0 || 1) * (H - 2 * pad);
    var dots = R.map(r => {
      var col = r.verdict === 'FARM' ? '#3fbf7f' : r.verdict === 'THIN' ? '#e0a63c' : '#5a6d60';
      return '<circle cx="' + X(Math.log10(Math.max(1, r.implied_value_usd))).toFixed(1) + '" cy="' + Y(r.net_usd).toFixed(1) + '" r="' + (r.verdict === 'FARM' ? 5 : 3) + '" fill="' + col + '"' + (r.verdict === 'FARM' ? ' stroke="#08130c" stroke-width="1"' : '') + '><title>' + esc(r.name) + ' — expected ' + usd(r.implied_value_usd) + ', net ' + money(r.net_usd) + ', ' + r.verdict + '</title></circle>';
    }).join('');
    return '<h2>Farm matrix — expected value × net</h2><div class="matrix"><svg class="plot" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Expected value against farm net">' +
      '<line x1="' + pad + '" y1="' + Y(0).toFixed(1) + '" x2="' + (W - pad) + '" y2="' + Y(0).toFixed(1) + '" stroke="#2a3d31"/>' + dots +
      '<text x="' + pad + '" y="' + (H - 8) + '" fill="#9db3a4" font-size="11">expected value →</text>' +
      '<text x="8" y="' + (pad - 8) + '" fill="#9db3a4" font-size="11">net →</text></svg>' +
      '<div class="legend"><p><b>How to read it:</b> right is a bigger hypothetical launch, up is a farm that pays. The five green dots are the FARM rows.</p>' +
      '<p><span style="color:#3fbf7f">●</span> FARM (' + DATA.verdict_counts.FARM + ') &nbsp; <span style="color:#e0a63c">●</span> THIN (' + DATA.verdict_counts.THIN + ') &nbsp; <span style="color:#5a6d60">●</span> SKIP (' + DATA.verdict_counts.SKIP + ')</p></div></div>';
  }
  function filt() {
    var q = state.q.trim().toLowerCase();
    return R.filter(r => {
      if (state.wl && !r.watchlist) return false;
      if (state.category && (r.category || 'Other') !== state.category) return false;
      if (state.verdict && live(r).verdict !== state.verdict) return false;
      if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.indexOf(q) < 0) return false;
      return true;
    });
  }
  function sortRows(list) {
    var key = state.sort;
    return list.slice().sort((a, b) => {
      var va, vb;
      if (key === 'name') { va = a.name; vb = b.name; }
      else if (key === 'tvl') { va = a.tvl_usd; vb = b.tvl_usd; }
      else if (key === 'odds') { va = a.odds; vb = b.odds; }
      else if (key === 'hazard') { va = a.hazard_12m; vb = b.hazard_12m; }
      else if (key === 'net') { va = live(a).net; vb = live(b).net; }
      else if (key === 'growth') { va = a.change_7d == null ? -999 : a.change_7d; vb = b.change_7d == null ? -999 : b.change_7d; }
      else if (key === 'value') { va = a.implied_value_usd; vb = b.implied_value_usd; }
      else if (key === 'p10') { va = a.p10_expected_usd; vb = b.p10_expected_usd; }
      else { va = a.rank; vb = b.rank; }
      if (va < vb) return -state.dir;
      if (va > vb) return state.dir;
      return a.rank - b.rank;
    });
  }
  function controls(count) {
    var cats = Array.from(new Set(R.map(r => r.category || 'Other'))).sort();
    var farm = 0, thin = 0, skip = 0;
    R.forEach(r => { var v = live(r).verdict; if (v === 'FARM') farm++; else if (v === 'THIN') thin++; else skip++; });
    return '<div class="controls"><input type="search" id="q" placeholder="Search name or slug" value="' + esc(state.q) + '" aria-label="Search">' +
      '<select id="cat" aria-label="Category"><option value="">All categories</option>' + cats.map(c => '<option value="' + esc(c) + '"' + (c === state.category ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + '</select>' +
      '<select id="ver" aria-label="Verdict"><option value="">All verdicts</option>' + ['FARM', 'THIN', 'SKIP'].map(v => '<option value="' + v + '"' + (v === state.verdict ? ' selected' : '') + '>' + v + '</option>').join('') + '</select>' +
      '<label><input type="checkbox" id="wl"' + (state.wl ? ' checked' : '') + '> Watchlist only</label>' +
      '<button type="button" class="button ghost" data-act="csv">Export CSV</button>' +
      '<button type="button" class="button ghost" data-act="json">Export JSON</button>' +
      '<span class="sub">' + count + ' rows' + (wif() ? ' · What-if: FARM ' + farm + ' / THIN ' + thin + ' / SKIP ' + skip + ' (base ' + DATA.verdict_counts.FARM + '/' + DATA.verdict_counts.THIN + '/' + DATA.verdict_counts.SKIP + ')' : ' · FARM ' + farm + ' / THIN ' + thin + ' / SKIP ' + skip) + '</span></div>' +
      '<div class="slider-row"><label>Capital <input type="range" id="cap" min="0" max="1000" step="50" value="' + state.cap + '"> <output>$' + (state.cap > 0 ? state.cap : 'own tier') + '</output></label>' +
      '<label>Pool share <input type="range" id="share" min="5" max="20" step="1" value="' + Math.round(state.share * 100) + '"> <output>' + Math.round(state.share * 100) + '%</output></label>' +
      '<span class="sub">The sliders re-run every net and verdict live; * marks a moved row.</span></div>';
  }
  function table(list) {
    function th(key, label) { return '<th><button type="button" data-act="sort" data-key="' + key + '">' + label + (state.sort === key ? (state.dir === 1 ? ' ▲' : ' ▼') : '') + '</button></th>'; }
    var body = list.map(r => {
      var lp = live(r), pinned = state.pins.indexOf(r.slug) >= 0;
      return '<tr data-act="detail" data-slug="' + esc(r.slug) + '" style="cursor:pointer"><td class="n">' + r.rank + (r.rank_p10 !== r.rank_p90 ? ' <span class="mut small">(' + r.rank_p10 + '–' + r.rank_p90 + ')</span>' : '') + '</td>' +
        '<td><b>' + esc(r.name) + '</b>' + (r.watchlist ? ' <span class="pill WL">WL</span>' : '') + (r.quarantined ? ' <span class="pill QUAR">QUAR</span>' : '') + '<br><span class="sub">' + esc(r.category || 'Other') + ' · ' + esc(r.chains.slice(0, 2).join(', ')) + (r.chains.length > 2 ? ' +' + (r.chains.length - 2) : '') + '</span></td>' +
        '<td class="n">' + usd(r.tvl_usd) + '</td>' +
        '<td class="n ' + ((r.change_7d || 0) >= 0 ? 'pos' : 'neg') + '">' + growth(r.change_7d) + '</td>' +
        '<td class="n">' + age(r.age_days) + '</td>' +
        '<td class="n num">' + usd(r.implied_value_usd) + '</td>' +
        '<td class="n">' + pct(r.odds) + '</td>' +
        '<td class="n">' + pct(r.hazard_12m) + '</td>' +
        '<td class="n">' + money(lp.net) + (lp.changed ? ' *' : '') + '</td>' +
        '<td><span class="pill ' + lp.verdict + '">' + lp.verdict + '</span>' + (lp.changed ? ' *' : '') + '</td>' +
        '<td><button type="button" class="button ghost" data-act="pin" data-slug="' + esc(r.slug) + '">' + (pinned ? 'Unpin' : 'Pin') + '</button></td></tr>';
    }).join('');
    return '<table><thead><tr>' + th('rank', '#') + '<th>Protocol</th>' + th('tvl', 'TVL') + th('growth', '7d') + '<th>Age</th>' +
      '<th class="n"><button type="button" data-act="sort" data-key="value">Expected' + (state.sort === 'value' ? (state.dir === 1 ? ' ▲' : ' ▼') : '') + '</button> <button type="button" data-act="sort" data-key="p10">P10' + (state.sort === 'p10' ? (state.dir === 1 ? ' ▲' : ' ▼') : '') + '</button></th>' +
      th('odds', 'Odds') + th('hazard', '12m hazard') + th('net', 'Net') + '<th>Verdict</th><th></th></tr></thead><tbody>' + body + '</tbody></table>' +
      '<p class="sub">Rank shows the bootstrap rank range in brackets where it spans more than one rank. “12m hazard” is the chance of launching in the next 12 months given tokenless at this age, not the ranking odds.</p>';
  }
  // ---------- Feature C: Compare-3 as a full table ----------
  // "Best" is a value judgement only where the model holds one: highest
  // expected / fitted / odds / P10 / net / net-per-hour; lowest gas /
  // capital / break-even / rank; tightest rank range. TVL, 7d change,
  // age, hazard and the band carry no highlight and no delta.
  function compare() {
    if (!state.pins.length) return '<p class="sub">Pin rows from the board to compare them (up to 3).</p>';
    var rows = state.pins.map(s => bySlug(s)).filter(Boolean);
    function dM(v, best, hi) {
      if (v === best) return '';
      var d = hi ? best - v : v - best;
      return '<br><span class="sub">' + (hi ? '−' : '+') + money(d).slice(1) + ' vs best</span>';
    }
    function dP(v, best, hi) {
      if (v === best) return '';
      var d = (hi ? best - v : v - best) * 100;
      return '<br><span class="sub">' + (hi ? '−' : '+') + Math.abs(d).toFixed(1) + 'pp vs best</span>';
    }
    function dR(v, best) { return v === best ? '' : '<br><span class="sub">+' + (v - best) + ' ranks vs best</span>'; }
    function dS(v, best) { return v === best ? '' : '<br><span class="sub">+' + (v - best) + ' ranks wider</span>'; }
    // [label, numeric value, display, best direction, delta fn]
    var M = [
      ['Rank', r => r.rank, r => '#' + r.rank, 'lo', dR],
      ['TVL', () => null, r => usd(r.tvl_usd), null, null],
      ['7d change', () => null, r => growth(r.change_7d), null, null],
      ['Age', () => null, r => age(r.age_days), null, null],
      ['Fitted', r => r.fitted_value_usd, r => usd(r.fitted_value_usd), 'hi', dM],
      ['Odds', r => r.odds, r => pct(r.odds), 'hi', dP],
      ['12m hazard', () => null, r => pct(r.hazard_12m), null, null],
      ['Expected', r => r.implied_value_usd, r => usd(r.implied_value_usd), 'hi', dM],
      ['P10 expected', r => r.p10_expected_usd, r => usd(r.p10_expected_usd), 'hi', dM],
      ['80% band', () => null, r => usd(r.band_lo_usd) + ' – ' + usd(r.band_hi_usd), null, null],
      ['Rank range', r => r.rank_p90 - r.rank_p10, r => '#' + r.rank_p10 + '–#' + r.rank_p90, 'tight', dS],
      ['Capital', (r, lp) => lp.cap, (r, lp) => '$' + lp.cap, 'lo', dM],
      ['Gas', r => r.gas_total_usd, r => money(r.gas_total_usd), 'lo', dM],
      ['Net', (r, lp) => lp.net, (r, lp) => money(lp.net), 'hi', dM],
      ['Net/hour', (r, lp) => lp.net / Math.max(0.01, r.time_hours), (r, lp) => money(lp.net / Math.max(0.01, r.time_hours)) + '/h', 'hi', dM],
      ['Break-even share', r => r.break_even_share, r => (r.break_even_share * 100).toFixed(2) + '%', 'lo', dP],
      ['Verdict', () => null, (r, lp) => lp.verdict + (r.quarantined ? ' · quarantined' : ''), null, null],
    ];
    var head = '<tr><th>Metric</th>' + rows.map(r => '<th><b>' + esc(r.name) + '</b><br><span class="sub">rank ' + r.rank + ' · ' + esc(r.category || 'Other') + '</span><br><button type="button" class="button ghost" data-act="detail" data-slug="' + esc(r.slug) + '">Open</button> <button type="button" class="button ghost" data-act="pin" data-slug="' + esc(r.slug) + '">Unpin</button></th>').join('') + '</tr>';
    var body = M.map(m => {
      var lps = rows.map(r => live(r)), best = null;
      if (m[3]) { var vals = rows.map((r, i) => m[1](r, lps[i])); best = m[3] === 'hi' ? Math.max.apply(null, vals) : Math.min.apply(null, vals); }
      var cells = rows.map((r, i) => {
        var isBest = best !== null && m[1](r, lps[i]) === best;
        return '<td class="n' + (isBest ? ' best' : '') + '">' + m[2](r, lps[i]) + (isBest ? ' <span class="bt">best</span>' : '') + (best !== null && m[4] ? m[4](m[1](r, lps[i]), best, m[3] === 'hi') : '') + '</td>';
      }).join('');
      return '<tr><td>' + m[0] + '</td>' + cells + '</tr>';
    }).join('');
    return '<h2>Compare — up to 3 pinned rows</h2><table><thead>' + head + '</thead><tbody>' + body + '</tbody></table>' +
      '<p class="sub">Best is highlighted only where “best” is a value judgement. TVL, 7d change, age, hazard, band and verdict carry no highlight: a bigger TVL is not a better farm. Net and verdict follow the What-if sliders.</p>';
  }
  function board() {
    var list = sortRows(filt());
    var t = '<h2>The board — ' + DATA.board_size + ' pre-token protocols</h2>' + controls(list.length) + '<div id="board-table">' + table(list) + '</div>' + compare();
    if (state.verdict || state.category || state.q || state.wl) return brief() + t + quar() + movers() + matrix();
    return brief() + quar() + movers() + matrix() + t;
  }

  // ---------- detail view ----------
  function plot(row) {
    var W = 560, H = 300, pad = 40, pts = DATA.curve_comps;
    var xs = pts.map(p => Math.log10(p[0])).concat([Math.log10(row.tvl_usd)]);
    var ys = pts.map(p => Math.log10(Math.max(1, p[1]))).concat([Math.log10(Math.max(1, row.fitted_value_usd))]);
    var x0 = Math.min.apply(null, xs) - 0.2, x1 = Math.max.apply(null, xs) + 0.2, y0 = Math.min.apply(null, ys) - 0.3, y1 = Math.max.apply(null, ys) + 0.3;
    var X = v => pad + (v - x0) / (x1 - x0) * (W - 2 * pad);
    var Y = v => H - pad - (v - y0) / (y1 - y0) * (H - 2 * pad);
    var hw = band(row), bp = '', line = '';
    for (var i = 0; i <= 40; i++) { var lx = x0 + (x1 - x0) * i / 40; bp += (i === 0 ? 'M' : 'L') + X(lx).toFixed(1) + ',' + Y(DATA.curve.intercept + DATA.curve.slope * lx + hw).toFixed(1) + ' '; }
    for (var j = 40; j >= 0; j--) { var l2 = x0 + (x1 - x0) * j / 40; bp += 'L' + X(l2).toFixed(1) + ',' + Y(DATA.curve.intercept + DATA.curve.slope * l2 - hw).toFixed(1) + ' '; }
    for (var k = 0; k <= 40; k++) { var l3 = x0 + (x1 - x0) * k / 40; line += (k === 0 ? 'M' : 'L') + X(l3).toFixed(1) + ',' + Y(DATA.curve.intercept + DATA.curve.slope * l3).toFixed(1) + ' '; }
    var dots = pts.map(p => { var same = p[2] === (row.category || 'Other'); return '<circle cx="' + X(Math.log10(p[0])).toFixed(1) + '" cy="' + Y(Math.log10(Math.max(1, p[1]))).toFixed(1) + '" r="' + (same ? 3.5 : 2) + '" fill="' + (same ? '#e0a63c' : '#4a5d50') + '"/>'; }).join('');
    return '<svg class="plot" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Size curve with this protocol marked">' +
      '<path d="' + bp + 'Z" fill="#3fbf7f" opacity="0.12"/>' +
      '<path d="' + line + '" fill="none" stroke="#3fbf7f" stroke-width="2"/>' + dots +
      '<circle cx="' + X(Math.log10(row.tvl_usd)).toFixed(1) + '" cy="' + Y(Math.log10(Math.max(1, row.fitted_value_usd))).toFixed(1) + '" r="6" fill="#3fbf7f" stroke="#08130c" stroke-width="1.5"/>' +
      '<text x="' + pad + '" y="' + (H - 10) + '" fill="#9db3a4" font-size="11">log10 TVL →</text>' +
      '<text x="10" y="' + (pad - 8) + '" fill="#9db3a4" font-size="11">log10 market cap →</text></svg>' +
      '<p class="sub">Gold dots are the protocol’s category peers; the shaded band is its category’s 80% band (±' + hw.toFixed(2) + ' log10). The green dot is this protocol.</p>';
  }
  function detail(slug) {
    var row = bySlug(slug);
    if (!row) return '<p>Unknown protocol.</p><p><button type="button" class="button ghost" data-act="back">Back to the board</button></p>';
    var lp = live(row);
    var sens = [50, 100, 250, 1000].map(cap => '<tr><td class="n">$' + cap + '</td>' + [0.05, 0.10, 0.20].map(sh => {
      var net = row.implied_value_usd * sh * Math.min(25 * cap / row.tvl_usd, 0.05) - row.gas_total_usd - row.time_cost_usd - cap * 0.04 * (row.hold_days / 365);
      return '<td class="n ' + (net >= 0 ? 'pos' : 'neg') + '">' + money(net) + '</td>';
    }).join('') + '</tr>').join('');
    var steps = row.farm_steps.map(s => '<li>' + esc(s) + '</li>').join('');
    return '<div class="detail"><p><button type="button" class="button ghost" data-act="back">← Back to the board</button></p>' +
      '<h2>' + esc(row.name) + ' <span class="pill ' + lp.verdict + '">' + lp.verdict + '</span>' + (row.quarantined ? ' <span class="pill QUAR">QUAR</span>' : '') + (row.watchlist ? ' <span class="pill WL">WL</span>' : '') + '</h2>' +
      '<p class="sub">' + esc(row.category || 'Other') + ' · TVL ' + usd(row.tvl_usd) + ' · ' + growth(row.change_7d) + ' in 7 days · age ' + age(row.age_days) + ' · chains ' + esc(row.chains.join(', ')) + '</p>' +
      '<div class="grid"><div>' +
      '<div class="kv"><span>Expected value</span><b class="num">' + usd(row.implied_value_usd) + '</b></div>' +
      '<div class="kv"><span>Fitted value (size curve)</span><b>' + usd(row.fitted_value_usd) + '</b></div>' +
      '<div class="kv"><span>Odds a token ever lists</span><b>' + pct(row.odds) + '</b></div>' +
      '<div class="kv"><span>12-month hazard (given tokenless now)</span><b>' + pct(row.hazard_12m) + '</b></div>' +
      '<div class="kv"><span>80% band on the expected value</span><b>' + usd(row.band_lo_usd) + ' – ' + usd(row.band_hi_usd) + '</b></div>' +
      '<div class="kv"><span>Bootstrap fitted value</span><b>' + usd(row.p10_value_usd) + ' – ' + usd(row.p90_value_usd) + '</b></div>' +
      '<div class="kv"><span>Bootstrap rank range</span><b>#' + row.rank_p10 + ' – #' + row.rank_p90 + ' (now #' + row.rank + ')</b></div>' +
      '<div class="kv"><span>Break-even airdrop share</span><b>' + (row.break_even_share >= 0.01 ? (row.break_even_share * 100).toFixed(1) + '%' : (row.break_even_share * 100).toFixed(2) + '%') + ' of launch value</b></div>' +
      '<p class="sub">' + esc(row.odds_formula) + '</p>' +
      '<p class="sub">The 12-month hazard answers a different question from the ever-odds: “will it launch in the next year, given it has not launched by now”. It does not fall with age — 24.8% at 0–180d, 9.0% at 181–365d, 42.6% at 366–730d, 45.5% at 731–1100d, 17.5% past 1100d — so an old protocol is not automatically a soon one.</p>' +
      '</div><div>' + plot(row) + '</div></div>' +
      '<h3>Farm plan — ' + row.hold_days + ' days, ' + row.tx_count + ' transactions</h3>' +
      '<div class="kv"><span>Capital / chain</span><b>$' + row.capital_usd + ' on ' + esc(row.farm_chain) + '</b></div>' +
      '<div class="kv"><span>Gross (10% pool × ' + pct(row.farmer_share) + ' farmer share)</span><b>' + money(row.gross_usd) + '</b></div>' +
      '<div class="kv"><span>Costs: gas ' + money(row.gas_total_usd) + ' + time ' + money(row.time_cost_usd) + ' + T-bill ' + money(row.tbill_cost_usd) + '</span><b>−' + money(row.total_cost_usd) + '</b></div>' +
      '<div class="kv"><span>Net / net per hour</span><b class="' + (lp.net >= 0 ? 'pos' : 'neg') + '">' + money(lp.net) + ' / ' + money(lp.net / Math.max(0.01, row.time_hours)) + ' an hour</b></div>' +
      '<div class="bar"><i style="width:' + clamp(row.gas_share * 100, 0, 100) + '%"></i></div>' +
      '<p class="sub">Gas is ' + pct(row.gas_share) + ' of the capital; minimum viable capital is $' + row.min_capital_usd + '.' + (lp.changed ? ' What-if sliders are on: capital $' + lp.cap + ', pool share ' + Math.round(state.share * 100) + '% — net and verdict above follow the sliders, the steps below are the base case.' : '') + '</p>' +
      '<ol class="steps">' + steps + '</ol>' +
      '<h3>Sensitivity — net at other capitals and pool shares</h3>' +
      '<table><thead><tr><th class="n">Capital</th><th class="n">5% pool</th><th class="n">10% pool</th><th class="n">20% pool</th></tr></thead><tbody>' + sens + '</tbody></table></div>';
  }

  // ---------- planner view ----------
  function planner() {
    var plan = planRun(state.budget, state.hours);
    var opts = DATA.planner_scenarios.map(s => '<button type="button" class="button' + (s.budget === state.budget && s.hoursPerWeek === state.hours ? '' : ' ghost') + '" data-act="scenario" data-budget="' + s.budget + '" data-hours="' + s.hoursPerWeek + '">$' + s.budget + ' / ' + s.hoursPerWeek + 'h</button>').join(' ');
    var taken = plan.taken.map(r => '<tr data-act="detail" data-slug="' + esc(r.slug) + '" style="cursor:pointer"><td><b>' + esc(r.name) + '</b></td><td class="n">$' + r.capital_usd + '</td><td class="n">' + money(r.net_usd) + '</td><td class="n">' + (r.time_hours / Math.max(1, r.weeks)).toFixed(2) + ' h</td><td class="n">' + money(r.net_per_hour_usd) + '/h</td></tr>').join('');
    var left = plan.leftOut.slice(0, 60).map(l => '<tr><td>' + esc(l.name) + '</td><td class="mut">' + esc(l.reason) + '</td></tr>').join('');
    return '<h2>Portfolio planner — what to farm with a budget and a week</h2>' +
      '<p class="lede">Give it the capital and hours a week you will actually spend; it picks the farm set greedily by net per hour until the budget or the hours run out. It never offers a SKIP row or a quarantined giant.</p>' +
      '<div class="controls"><label>Budget <input type="number" id="budget" min="50" max="10000" step="50" value="' + state.budget + '"></label>' +
      '<label>Hours/week <input type="number" id="hours" min="0.5" max="40" step="0.5" value="' + state.hours + '"></label>' +
      '<span class="sub">Presets:</span>' + opts + '</div>' +
      '<div class="cards">' +
      '<div class="card"><div class="k">Rows in the plan</div><div class="v">' + plan.taken.length + ' <span class="sub">of ' + plan.eligible + ' eligible</span></div></div>' +
      '<div class="card"><div class="k">Capital deployed</div><div class="v">$' + plan.deployed + ' <span class="sub">of $' + plan.budget + '</span></div></div>' +
      '<div class="card"><div class="k">Expected net</div><div class="v num">' + money(plan.net) + '</div><div class="sub">' + money(plan.net / Math.max(0.01, plan.used)) + ' an hour</div></div>' +
      '<div class="card"><div class="k">Hours/week used</div><div class="v">' + plan.used.toFixed(2) + ' <span class="sub">of ' + plan.hours + '</span></div></div>' +
      '</div>' +
      '<div class="note">The base case is small on purpose: the board has only ' + DATA.verdict_counts.FARM + ' FARM rows. The planner does not invent farms — when the honest answer is “farm these few and stop”, it says so.</div>' +
      (plan.taken.length ? '<h3>In the plan</h3><table><thead><tr><th>Protocol</th><th class="n">Capital</th><th class="n">Net</th><th class="n">h/week</th><th class="n">Net/hour</th></tr></thead><tbody>' + taken + '</tbody></table>' : '<p>Nothing fits this budget and these hours.</p>') +
      '<h3>Left out — and why</h3><table><thead><tr><th>Protocol</th><th>Reason</th></tr></thead><tbody>' + left + '</tbody></table>' +
      (plan.leftOut.length > 60 ? '<p class="sub">…and ' + (plan.leftOut.length - 60) + ' more, all SKIP or quarantined.</p>' : '');
  }

  // ---------- ledger view ----------
  function ledger() {
    var lanes = DATA.ledger.lanes.map(l => '<tr><td><b>' + esc(l.label) + '</b></td><td class="n">' + l.count + '</td><td class="n">' + usd(l.tvl) + '</td></tr>').join('');
    var audit = DATA.ledger.audit.map(a => '<tr><td>' + esc(a.slug) + '</td><td>' + esc(a.name) + '</td><td>' + esc(a.category) + '</td><td>' + esc(a.rule) + '</td></tr>').join('');
    var tot = 0;
    DATA.ledger.lanes.forEach(l => { tot += l.tvl; });
    return '<h2>Ledger — all 758 protocols accounted for</h2>' +
      '<p class="lede">758 protocols at ' + usd(tot) + ' total TVL. Every one is in exactly one lane below; nothing is dropped silently.</p>' +
      '<table><thead><tr><th>Lane</th><th class="n">Count</th><th class="n">TVL</th></tr></thead><tbody>' + lanes + '</tbody></table>' +
      '<h3>Exclusions — the 144 not ranked</h3>' +
      '<table><thead><tr><th>Slug</th><th>Protocol</th><th>Category</th><th>Why excluded</th></tr></thead><tbody>' + audit + '</tbody></table>';
  }

  // ---------- method view ----------
  function method() {
    function valTable() {
      var rows = V.value_table.map(t => '<tr><td>' + esc(t.label) + '</td><td class="n">' + t.cv.toFixed(4) + '</td><td class="n">' + t.walk_forward.toFixed(4) + '</td><td class="n">' + t.loo.toFixed(4) + '</td><td class="n">' + t.holdout.toFixed(4) + '</td><td class="n">' + t.wins + '/4</td></tr>').join('');
      var ch = V.challenger, chp = V.challenger_placebo;
      return '<h3>Value — log10 RMSE, four ways</h3><p class="mut small">The bar was stated before the results: a model ships only if it beats the curve on both blinds — 10-fold CV and walk-forward — by more than 0.01, wins 3 of 4 ways, and does not lose the median miss on either blind. “Beats curve” counts the four held-out ways on which a model beats the curve at all. No challenger clears the 0.01 margin on both blinds, so the curve ships unchanged.</p>' +
        '<table><thead><tr><th>Model</th><th class="n">CV</th><th class="n">Walk-fwd</th><th class="n">Leave-one-out</th><th class="n">Locked holdout</th><th class="n">Beats curve</th></tr></thead><tbody>' + rows + '</tbody></table>' +
        '<p class="sub">Blind miss: curve ×' + V.blind_miss.loo.curve.toFixed(2) + ' LOO / ×' + V.blind_miss.walkForward.curve.toFixed(2) + ' WF; house ×' + V.blind_miss.loo.house.toFixed(2) + ' / ×' + V.blind_miss.walkForward.house.toFixed(2) + '. Worst comp missed ×' + V.worst_miss_loo.toFixed(2) + '. Conformal 80% band ±' + V.conformal_half_width_log10.toFixed(2) + ' log10, coverage ' + pct(V.conformal_coverage) + '.</p>' +
        '<h3>The v6 challenger — L1 curve + 7d growth</h3><p>log10(mcap) = ' + ch.beta[0].toFixed(4) + ' + ' + ch.beta[1].toFixed(4) + '·log10(TVL) + ' + ch.beta[2].toFixed(4) + '·growth (median regression). CV ' + ch.cv.toFixed(4) + ' / walk-forward ' + ch.walk_forward.toFixed(4) + ' / leave-one-out ' + ch.loo.toFixed(4) + ' / holdout ' + ch.holdout.toFixed(4) + '; median miss ×' + ch.miss_loo.toFixed(2) + ' leave-one-out / ×' + ch.miss_wf.toFixed(2) + ' walk-forward; ' + ch.wins + '/4 ways vs the curve. Placebo (growth shuffled): CV ' + chp.cv.toFixed(4) + ' / walk-forward ' + chp.walk_forward.toFixed(4) + ', as a placebo must. <b>' + esc(V.challenger_note) + '</b></p>';
    }
    function oddsTable() {
      var b = V.odds_blend_brier;
      function beats(x) { var n = 0; if (x.cv < b.cv - 0.01) n++; if (x.walk_forward < b.walk_forward - 0.01) n++; if (x.loo < b.loo - 0.01) n++; if (x.holdout < b.holdout - 0.01) n++; return n; }
      var models = [
        { name: 'Ever-blend (shipped)', x: b, inc: true },
        { name: 'Age×category table alone', x: V.odds_table_brier },
        { name: 'Logistic alone', x: V.odds_logistic_brier },
        { name: 'Base rate', x: V.odds_base_brier },
        { name: 'Hazard’s implied ever-rate', x: V.hazard_four_way }
      ];
      var rows = models.map(m => '<tr><td>' + esc(m.name) + '</td><td class="n">' + m.x.cv.toFixed(4) + '</td><td class="n">' + m.x.walk_forward.toFixed(4) + '</td><td class="n">' + m.x.loo.toFixed(4) + '</td><td class="n">' + m.x.holdout.toFixed(4) + '</td><td class="n">' + (m.inc ? '—' : beats(m.x) + '/4') + '</td></tr>').join('');
      return '<h3>Odds — Brier, four ways</h3><p class="mut small">Same bar, same folds. “Beats blend” counts the four ways on which a model beats the ever-blend by more than 0.01. No challenger beats it on any of the four — the blend ships unchanged.</p>' +
        '<table><thead><tr><th>Model</th><th class="n">CV</th><th class="n">Walk-fwd</th><th class="n">Leave-one-out</th><th class="n">Locked holdout</th><th class="n">Beats blend</th></tr></thead><tbody>' + rows + '</tbody></table>';
    }
    function hazTable() {
      var shape = O.hazard_shape.map((h, i) => '<tr><td>' + esc(h.bucket) + '</td><td class="n">' + pct(h.h12) + '</td><td class="n">' + O.hazards_per_day[i].toFixed(6) + '</td><td class="n">' + O.bucket_n[i] + '</td></tr>').join('');
      return '<h3>The hazard — next-12-months launch chance by age</h3>' +
        '<table><thead><tr><th>Age bucket</th><th class="n">12-month hazard</th><th class="n">Hazard / day</th><th class="n">n</th></tr></thead><tbody>' + shape + '</tbody></table>' +
        '<p>The hazard does <b>not</b> fall with age — it is lumpy (24.8% at 0–180d, 9.0% at 181–365d, 42.6% at 366–730d, 45.5% at 731–1100d, 17.5% past 1100d). Its implied ever-rate scores ' + V.hazard_four_way.loo.toFixed(4) + ' / ' + V.hazard_four_way.walk_forward.toFixed(4) + ' (LOO / walk-forward) against the ever-blend’s ' + V.odds_blend_brier.loo.toFixed(4) + ' / ' + V.odds_blend_brier.walk_forward.toFixed(4) + ' — it loses all four ways, so the hazard stays on the board as a second reading and never replaces the ranking odds. Its placebo (shuffled ages) scores ' + V.hazard_placebo.loo.toFixed(4) + ' / ' + V.hazard_placebo.walk_forward.toFixed(4) + ', as a placebo must.</p>';
    }
    function failures() {
      var items = V.carried_failures.map(f => '<li><b>' + esc(f.name) + '</b> — LOO ' + f.loo.toFixed(4) + ' / walk-forward ' + f.walkForward.toFixed(4) + '. ' + esc(f.note) + '</li>').join('');
      var hub = spec('huber'), cm = spec('catmult');
      return '<h3>What failed, this version and the last</h3><ul>' +
        '<li><b>L1 curve + 7d growth (v6)</b> — CV ' + V.challenger.cv.toFixed(4) + ' / walk-forward ' + V.challenger.walk_forward.toFixed(4) + ', worse than the curve on both blinds; median miss ×' + V.challenger.miss_loo.toFixed(2) + ' leave-one-out vs the curve’s ×' + V.blind_miss.loo.curve.toFixed(2) + '. The two sub-margin wins did not add. Not shipped.</li>' +
        '<li><b>Huber robust value fit</b> — CV ' + hub.cv.toFixed(4) + ' (a win of 0.0012, under the 0.01 margin) and walk-forward ' + hub.walk_forward.toFixed(4) + ', a loss. Not shipped.</li>' +
        '<li><b>Category-multiple value</b> (category median mcap/TVL ' + V.catmult_global_med.toFixed(4) + ', shrunk k=3, momentum 0.8–1.5) — CV ' + cm.cv.toFixed(4) + ' / walk-forward ' + cm.walk_forward.toFixed(4) + ', worse than the curve on both blinds despite a better in-sample fit (' + cm.in_sample.toFixed(4) + '). Not shipped.</li>' +
        '<li><b>One-per-ticker comps (127)</b> — the snapshot holds 128 live-token comps on 128 distinct symbols; only one collision exists (BIFI: Beefy vs BiFi), so dedup gives 127, not 92, and the refit is identical to the curve to four decimals. No change.</li>' +
        '<li><b>Calibration by fifths</b> — 4 of 5 outer folds improve, but the paired bootstrap mean is ' + V.calibration_test.boot_diff_mean.toFixed(5) + ' and the 95% CI [' + V.calibration_test.boot_ci_lo.toFixed(5) + ', ' + V.calibration_test.boot_ci_hi.toFixed(5) + '] includes 0. Not adopted.</li>' +
        items +
        '<li><b>Placebos</b> — shuffled categories ' + V.placebo_catmult.cv.toFixed(4) + ' / ' + V.placebo_catmult.walk_forward.toFixed(4) + '; permuted target (Huber) ' + V.placebo_huber.cv.toFixed(4) + ' / ' + V.placebo_huber.walk_forward.toFixed(4) + '; shuffled ages (hazard) ' + V.hazard_placebo.loo.toFixed(4) + ' / ' + V.hazard_placebo.walk_forward.toFixed(4) + '; shuffled growth (L1 challenger) ' + V.challenger_placebo.cv.toFixed(4) + ' / ' + V.challenger_placebo.walk_forward.toFixed(4) + '; shuffled OOF predictions (calibration) ' + V.calibration_test.placebo_diff.toFixed(4) + '. Every placebo fails both blinds, as a placebo must.</li></ul>';
    }
    return '<h2>Model &amp; method — everything the board rests on</h2>' +
      '<p class="lede">Value: log10(mcap) = ' + DATA.value_model.intercept.toFixed(4) + ' + ' + DATA.value_model.slope.toFixed(4) + ' × log10(TVL), fitted on ' + V.value_comps + ' live-token comps (slope SE ' + DATA.boot_slope_se.toFixed(4) + ', intercept SE ' + DATA.boot_intercept_se.toFixed(4) + '). ' +
      'Odds: a 50/50 blend of an age×category table (shrinkage 5, clamped 5%…95%) and a logistic on log TVL, log age, 7-day growth and log chains, λ=1 — fitted on ' + V.odds_pool + ' dated protocols, ' + pct(V.odds_token_rate) + ' of them tokened. ' +
      'Expected value = fitted × odds. Verdicts come from the P10 low end, with the extra rule that a FARM must net ≥ $0.</p>' +
      valTable() + oddsTable() + hazTable() + failures() +
      '<h3>Category bands (80%)</h3><table><thead><tr><th>Category</th><th class="n">n</th><th class="n">Coverage</th><th class="n">Half-width (log10)</th></tr></thead><tbody>' +
      V.category_bands.map(b => '<tr><td>' + esc(b.category) + '</td><td class="n">' + b.n + '</td><td class="n">' + pct(b.coverage) + '</td><td class="n">±' + b.half_width_log10.toFixed(2) + '</td></tr>').join('') + '</tbody></table>' +
      '<p class="sub">Bands are the conformal width; they say how wide the market-cap estimate is, not how likely the token is. A full distribution of the realised payoff is not computable from what the board carries — odds have no per-row standard error — so every band here is a fitted-value band with odds held fixed, never a quantile of the realised payoff. The realised payoff is $0 with probability 1−odds; that is why no low quantile of it is printed anywhere on this page.</p>' +
      '<h3>Odds calibration by fifths</h3><table><thead><tr><th>Mean predicted</th><th class="n">Observed</th><th class="n">n</th></tr></thead><tbody>' +
      V.odds_calibration.map(f => '<tr><td class="n">' + f.mean_pred.toFixed(3) + '</td><td class="n">' + f.observed.toFixed(3) + '</td><td class="n">' + f.n + '</td></tr>').join('') + '</tbody></table>' +
      '<p class="sub">Middle fifth best calibrated (0.484 / 0.487); top fifth runs hot (0.768 / 0.844).</p>';
  }

  // ---------- research note ----------
  function notes() {
    return '<h2>Research note — what this board says, in words</h2>' +
      '<p class="lede">The board prices a question that has no price yet: what would these protocols be worth if they launched a token today, and how likely is that launch? It is built from the 14 November snapshot of 758 protocols, with the 128 that already trade as the yardstick.</p>' +
      '<h3>The size effect is the whole story</h3><p>Log market cap rises with log TVL with a slope of ' + DATA.curve.slope.toFixed(2) + ' — a protocol ten times larger in TVL trades about three and a half times larger in market cap. That single line predicts the live tokens to within ×' + V.blind_miss.walkForward.curve.toFixed(2) + ' walk-forward; the house rule (×0.214 of TVL) is off by ×' + V.blind_miss.walkForward.house.toFixed(2) + '. Every challenger tried this round — L1 + growth, Huber, the category-multiple, one-per-ticker — failed to beat that line on both blinds by the margin, so the line stands unchanged. The honest ceiling is the curve’s own error: the ranking sorts by a noisy estimate, and the bootstrap rank ranges say how noisy.</p>' +
      '<h3>The hazard reading</h3><p>Age does not do what the tagline says. The chance of launching in the next 12 months is 24.8% for protocols under six months old, drops to 9.0% at six-to-twelve months, jumps to 42.6% and 45.5% in the one-to-three-year window, and falls back to 17.5% past three years — a lull after the first six months and a window in the second and third year. As a ranking signal the hazard loses to the ever-blend on all four held-out ways, so it is published as a second reading on every row — not as the odds that order the board.</p>' +
      '<h3>What the planner says about the whole board</h3><p>With $250 and two hours a week, the greedy plan takes five rows — Katana DEX, BTCFi CDP, SyncSwap, MetalX Swap, Bucket CDP — and every one of them is THIN, not FARM. They pay at the point estimate (nets $20–$27) but none clears the P10 bar. The five FARM rows have small nets ($0.12–$11.55); only Lofty enters the plan at $1,000/5h and OnRe at $2,500/10h. The planner and the verdicts pull in different directions on purpose: the planner maximizes expected net, the verdicts guard the low end. A farmer who wants the low end covered should read the FARM briefing at the top of the board, not the plan.</p>' +
      '<h3>What was cut</h3><p>Three ideas were tested and dropped: the hazard as the ranking odds, the Huber robust fit, and the category-multiple. Calibration by fifths improved four of five folds and still failed the paired bootstrap. L1 + growth lost both blinds outright. A WAIT verdict and a crowding flag were never built: no back-tested rule was found for them.</p>' +
      '<h3>The limits, stated plainly</h3><p>The snapshot carries listing dates, not launch dates, so the hazard is an approximation bounded by that. The farm scenario assumes a 10% airdrop pool, a farmer share capped at 5%, $10 an hour and a 4% T-bill rate — change any of those in the What-if sliders and the verdicts move. The board is a snapshot of 14 November, not a live price.</p>';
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
  function expCsv() {
    var list = sortRows(filt());
    var lines = ['rank,name,category,chains,tvl_usd,change_7d,age_days,fitted_usd,odds,expected_usd,hazard_12m,p10_usd,p90_usd,net_usd,verdict'];
    list.forEach(r => {
      var lp = live(r);
      lines.push([r.rank, '"' + r.name.replace(/"/g, '""') + '"', '"' + (r.category || 'Other') + '"', '"' + r.chains.join('|') + '"', r.tvl_usd, r.change_7d == null ? '' : r.change_7d.toFixed(4), r.age_days == null ? '' : r.age_days, Math.round(r.fitted_value_usd), r.odds.toFixed(4), Math.round(r.implied_value_usd), r.hazard_12m.toFixed(4), Math.round(r.p10_value_usd), Math.round(r.p90_value_usd), lp.net.toFixed(2), lp.verdict].join(','));
    });
    download('token-radar-board.csv', lines.join('\n'), 'text/csv');
  }
  function expJson() { download('token-radar-board.json', JSON.stringify(sortRows(filt()), null, 2), 'application/json'); }

  // ---------- render loop ----------
  function render() {
    var html = header() + strip() + tabs();
    if (state.detail) html += detail(state.detail);
    else if (state.view === 'planner') html += planner();
    else if (state.view === 'ledger') html += ledger();
    else if (state.view === 'method') html += method();
    else if (state.view === 'notes') html += notes();
    else html += board();
    main.innerHTML = html;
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
    else if (act === 'csv') { expCsv(); return; }
    else if (act === 'json') { expJson(); return; }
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
