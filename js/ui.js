/* UnFukt UI layer (v2.2 SKED-style redesign): pure HTML renderers. Reads app state via the ctx passed in. */
(function (root) {
  'use strict';
  const D = root.LSData;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const WD = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  const WDL = ['S','M','T','W','T','F','S'];
  const group = id => D.GROUPS.find(g => g.id === id) || D.GROUPS[D.GROUPS.length - 1];
  function fmt(iso, withYear) { if (!iso) return '—'; const d = D.parseISO(iso); const y = withYear || d.getFullYear() !== D.parseISO(D.todayISO()).getFullYear(); return MON[d.getMonth()] + ' ' + d.getDate() + (y ? ', ' + d.getFullYear() : ''); }
  function fmtDay(iso) { const d = D.parseISO(iso); return WD[d.getDay()] + ' ' + MON[d.getMonth()] + ' ' + d.getDate(); }
  const money = n => n == null || n === '' || isNaN(n) ? '' : '$' + Number(n).toFixed(Number(n) % 1 ? 2 : 0);
  const unitOf = a => (a && a.meter && a.meter.unit) || 'units';
  const short = u => ({ miles: 'mi', km: 'km', hours: 'hr', cycles: 'cyc' }[u] || u);
  const paused = a => a && (a.status === 'laid_up' || a.status === 'retired');

  // ---------- small building blocks ----------
  const codeOf = (ctx, t) => D.mrcCode(t, ctx.assetOf(t));
  const codePill = (ctx, t, cls) => '<span class="code' + (cls ? ' ' + cls : '') + '">' + esc(codeOf(ctx, t)) + '</span>';
  const shortCode = t => (t.mrc ? t.mrc.per + '-' + t.mrc.n : D.mrcPer(t));
  function perPill(ctx, t) { const a = ctx.assetOf(t), det = D.perDetail(t, a); return '<span class="per">' + esc(D.periodicity(t)) + (det ? '<small>' + esc(det) + '</small>' : '') + '</span>'; }
  const dot = st => '<i class="dot ' + st + '"></i>';

  function relText(r, a, which) {
    if (r.status === 'baseline') return 'Set baseline';
    if (r.status === 'paused') return 'Paused';
    if (r.status === 'done') return 'Completed';
    const k = which || r.reason;
    if (k === 'meter' && r.meterLeft != null) { const u = short(unitOf(a)); return r.meterLeft >= 0 ? D.fmtNum(r.meterLeft) + ' ' + u + ' left' : D.fmtNum(-r.meterLeft) + ' ' + u + ' over'; }
    if (r.daysLeft == null) return '—';
    const d = r.daysLeft;
    if (d === 0) return 'Due today';
    if (d === 1 && r.reason === 'rule') return 'Tomorrow';
    if (r.reason === 'rule' && d > 1 && d < 7) return 'Due ' + WD[D.parseISO(r.nextDue).getDay()];
    if (d > 0) return d <= 60 ? 'Due in ' + d + 'd' : 'Due ' + fmt(r.nextDue);
    return -d + 'd overdue';
  }
  /** Quarter view shows only MRCs at 2W or longer (meter, one-time included); daily & weekly live in the Week view. */
  function qVisible(t) { return !D.isDaily(t) && D.perRank(D.periodicity(t)) >= 14; }

  /** Compact due delta for dense rows: −12d · Today · Fri · 45d · 10mo · 2.5y · 1.2K mi. */
  function delta(r, a) {
    if (r.status === 'baseline') return '<b>set</b><small>baseline</small>';
    if (r.status === 'paused') return '<b>—</b><small>paused</small>';
    if (r.status === 'done') return '<b>✓</b><small>done</small>';
    if (r.reason === 'meter' && r.meterLeft != null) { const n = Math.abs(r.meterLeft); const v = n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'K' : String(n); return '<b>' + (r.meterLeft < 0 ? '−' : '') + v + '</b><small>' + short(unitOf(a)) + (r.meterLeft < 0 ? ' over' : ' left') + '</small>'; }
    const d = r.daysLeft; if (d == null) return '<b>—</b>';
    if (d < 0) return '<b>−' + (-d) + 'd</b><small>' + fmt(r.nextDue) + '</small>';
    if (d === 0) return '<b>Today</b><small>' + WD[D.parseISO(r.nextDue).getDay()] + '</small>';
    if (d < 7) return '<b>' + WD[D.parseISO(r.nextDue).getDay()] + '</b><small>' + d + 'd</small>';
    return '<b>' + (d <= 99 ? d + 'd' : d < 730 ? Math.round(d / 30.44) + 'mo' : (d / 365.25).toFixed(1) + 'y') + '</b><small>' + fmt(r.nextDue) + '</small>';
  }

  /** Dense SKED-style row: code + periodicity | title + asset | due delta | ✓. */
  function brow(ctx, t, o) {
    o = o || {};
    const a = ctx.assetOf(t) || { name: '?' }, r = ctx.statusOf(t);
    const st = o.future ? 'future' : r.status;
    const can = !o.noCheck && r.status !== 'paused' && r.status !== 'done';
    const pr = t.priority === 'critical' || t.priority === 'high' ? '<span class="prio ' + t.priority + '" title="' + t.priority + ' priority">!</span>' : '';
    let meter = '';
    if (!o.future && r.meterProgress != null && o.meter !== false) { const pct = Math.min(100, Math.round(r.meterProgress * 100)); meter = '<div class="meterbar ' + r.status + '"><i style="width:' + pct + '%"></i></div>'; }
    return '<div class="brow s-' + st + '" data-task-row="' + t.id + '">' +
      '<div class="bk" data-open="' + t.id + '">' + codePill(ctx, t) + perPill(ctx, t) + '</div>' +
      '<div class="bm" data-open="' + t.id + '"><div class="bt">' + pr + esc(t.title) + '</div><div class="bs">' + esc(o.sub != null ? o.sub : a.name) + '</div>' + meter + '</div>' +
      '<div class="bd ' + st + '" data-open="' + t.id + '">' + (o.right != null ? o.right : delta(r, a)) + '</div>' +
      (can ? '<button class="check" data-complete="' + t.id + '" aria-label="Mark complete">✓</button>' : '<span class="check-sp"></span>') + '</div>';
  }
  const taskCard = brow; // kept for callers (baseline sheet)
  const card = (rows, empty, cls) => '<div class="card' + (cls ? ' ' + cls : '') + '">' + (rows.length ? rows.join('') : '<div class="empty">' + empty + '</div>') + '</div>';
  const sec = (title, n, extra, id) => '<h2 class="section"' + (id ? ' id="' + id + '"' : '') + '><span>' + title + (n != null ? ' <em>' + n + '</em>' : '') + '</span>' + (extra || '') + '</h2>';

  // ---------- Today ----------
  const tracked = t => !D.isDaily(t);
  const isRoutineKind = t => D.isRule(t) && t.schedule.type !== 'months';
  function todayModel(ctx) {
    const today = D.todayISO(), s = ctx.state;
    const live = t => !paused(ctx.assetOf(t));
    const routine = s.tasks.filter(t => live(t) && t.routine && t.routine.slot && (D.isDaily(t) || D.scheduledOn(t, today)) && (!t.startDate || t.startDate <= today));
    const order = (a, b) => (a.routine.order || 0) - (b.routine.order || 0) || a.title.localeCompare(b.title);
    const am = routine.filter(t => t.routine.slot === 'am').sort(order), pm = routine.filter(t => t.routine.slot === 'pm').sort(order);
    const doneToday = t => (t.history || []).some(h => h.date === today);
    const chores = s.tasks.filter(t => live(t) && isRoutineKind(t) && !(t.routine && t.routine.slot) && D.scheduledOn(t, today));
    const missed = ctx.sortUrgent(s.tasks.filter(t => live(t) && isRoutineKind(t) && ['yellow', 'red'].includes(ctx.statusOf(t).status) && !chores.includes(t) && !routine.includes(t)));
    return { today, am, pm, chores, missed, doneToday };
  }
  function checkRow(ctx, t, m) {
    const a = ctx.assetOf(t) || {}, done = m.doneToday(t), st = D.isDaily(t) ? D.dailyStats(t, m.today) : null;
    let meta = '';
    if (st && st.streak >= 2) meta = '<span class="streak" title="' + st.streak + '-day streak">🔥' + st.streak + '</span>';
    else if (st && st.missed && st.window) meta = '<span class="missed" title="Missed ' + st.missed + ' of the last ' + st.window + ' days">' + st.missed + '/' + st.window + ' missed</span>';
    return '<div class="crow' + (done ? ' done' : '') + '"><button class="cbox" data-toggle="' + t.id + '" aria-pressed="' + done + '" aria-label="' + (done ? 'Uncheck ' : 'Check off ') + esc(t.title) + '">' + (done ? '✓' : '') + '</button>' +
      '<div class="main" data-open="' + t.id + '"><div class="title">' + esc(t.title) + '</div><div class="sub"><span class="code xs">' + esc(codeOf(ctx, t)) + '</span>' + esc(t.description || a.name || '') + '</div></div>' + meta + '</div>';
  }
  const ring = (label, list, m) => { const n = list.filter(m.doneToday).length, pct = list.length ? n / list.length : 0, C = 2 * Math.PI * 15;
    return '<div class="ring' + (n === list.length && n ? ' full' : '') + '"><svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15" class="trk"/><circle cx="18" cy="18" r="15" class="val" stroke-dasharray="' + (pct * C).toFixed(1) + ' ' + C.toFixed(1) + '"/></svg><div><b>' + n + '/' + list.length + '</b><span>' + label + '</span></div></div>'; };
  const prog = (label, list, m) => { const n = list.filter(m.doneToday).length, pct = list.length ? Math.round(100 * n / list.length) : 0;
    return '<div class="prog"><div class="prog-l"><span>' + label + '</span><span>' + n + '/' + list.length + '</span></div><div class="meterbar ' + (n === list.length && n ? 'green' : 'soon') + '"><i style="width:' + pct + '%"></i></div></div>'; };

  function todayStrip(ctx) {
    const m = todayModel(ctx);
    if (!m.am.length && !m.pm.length && !m.chores.length) return '';
    const left = m.chores.filter(t => !m.doneToday(t));
    return '<button class="card today-strip" data-tabgo="today" aria-label="Open today checklist">' +
      '<div class="ts-h"><span>Today</span><span class="muted">Checklist ›</span></div>' +
      '<div class="rings">' + (m.am.length ? ring('AM', m.am, m) : '') + (m.pm.length ? ring('PM', m.pm, m) : '') + (m.chores.length ? ring('Chores', m.chores, m) : '') + '</div>' +
      (left.length ? '<div class="ts-next"><span class="muted">Next</span><span class="code xs">' + esc(codeOf(ctx, left[0])) + '</span><span class="tsn-t">' + esc(left[0].title) + '</span>' + (left.length > 1 ? '<span class="muted">+' + (left.length - 1) + '</span>' : '') + '</div>' : '') + '</button>';
  }

  function todayView(ctx) {
    const m = todayModel(ctx), d = D.parseISO(m.today);
    const sections = list => { const out = []; let cur = null; for (const t of list) { const s = t.routine.section || ''; if (s !== cur) { out.push('<div class="day-h"><span>' + esc(s) + '</span></div>'); cur = s; } out.push(checkRow(ctx, t, m)); } return out.join(''); };
    const yest = D.addDays(m.today, -1);
    const daily = ctx.state.tasks.filter(t => D.isDaily(t) && (!t.startDate || t.startDate <= yest));
    const yDone = daily.filter(t => t.history.some(h => h.date === yest)).length;
    let h = '<div class="hero today-h"><div><div class="big-date">' + ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][d.getDay()] + '</div><div class="muted small">' + fmt(m.today, true) + (daily.length ? ' · yesterday ' + yDone + '/' + daily.length + ' routine done' : '') + '</div></div>' +
      '<div class="rings">' + ring('AM', m.am, m) + ring('PM', m.pm, m) + (m.chores.length ? ring('Chores', m.chores, m) : '') + '</div></div>';
    if (m.chores.length) h += sec('Today’s chores', m.chores.length) + '<div class="card">' + m.chores.map(t => checkRow(ctx, t, m)).join('') + '</div>';
    if (m.missed.length) h += sec('Missed — catch up', m.missed.length) + card(m.missed.map(t => brow(ctx, t)), '');
    h += sec('AM · morning') + '<div class="card">' + (m.am.length ? sections(m.am) : '<div class="empty">No AM routine items.</div>') + '</div>';
    h += sec('PM · evening') + '<div class="card">' + (m.pm.length ? sections(m.pm) : '<div class="empty">No PM routine items.</div>') + '</div>';
    h += '<p class="small muted center">Checklist resets every day. Tap a box to check off, tap again to undo.</p>';
    return h;
  }

  // ---------- Dashboard: SKED status board ----------
  function dashboard(ctx) {
    const s = ctx.state, ui = ctx.ui, all = s.tasks.filter(tracked).map(t => ({ t, r: ctx.statusOf(t) }));
    const by = f => ctx.sortUrgent(all.filter(f).map(x => x.t));
    const notRoutine = x => !isRoutineKind(x.t);
    const red = by(x => x.r.status === 'red'), yel = by(x => x.r.status === 'yellow');
    const week = by(x => notRoutine(x) && (x.r.status === 'soon' || x.r.status === 'green') && ((x.r.daysLeft != null && x.r.daysLeft <= 7) || (x.r.reason === 'meter' && x.r.status === 'soon')));
    const upAll = all.filter(x => notRoutine(x) && (x.r.status === 'soon' || x.r.status === 'green') && !week.includes(x.t) && x.r.nextDue && x.r.daysLeft <= 60).sort((a, b) => a.r.nextDue < b.r.nextDue ? -1 : 1).map(x => x.t);
    const base = all.filter(x => x.r.status === 'baseline');
    const live = all.filter(x => x.r.status !== 'paused' && x.r.status !== 'done' && x.r.status !== 'baseline');
    const inPer = live.filter(x => x.r.status !== 'red' && x.r.status !== 'yellow').length;
    const pct = live.length ? Math.round(100 * inPer / live.length) : 100;
    const n = st => all.filter(x => x.r.status === st).length;
    let h = '<div class="board-sum card">' +
      '<div class="rate"><div class="rate-n">' + pct + '<small>%</small></div><div class="rate-l">In<br>periodicity<br><span class="muted">' + inPer + '/' + live.length + '</span></div></div>' +
      '<div class="sum">' +
      '<button class="sum-c red" data-jump="b-red"><b>' + n('red') + '</b><span>Overdue</span></button>' +
      '<button class="sum-c yellow" data-jump="b-yel"><b>' + n('yellow') + '</b><span>Grace</span></button>' +
      '<button class="sum-c soon" data-jump="b-week"><b>' + week.length + '</b><span>Week</span></button>' +
      '<button class="sum-c green" data-jump="b-up"><b>' + n('green') + '</b><span>Current</span></button></div></div>';
    if (base.length) h += '<button class="banner" data-baseline="1"><span class="big">◎</span><span>' + base.length + ' MRC' + (base.length > 1 ? 's need' : ' needs') + ' a baseline: enter when each was last done.</span><span>›</span></button>';
    h += todayStrip(ctx);
    const block = (id, title, cls, list, empty, limit) => {
      const key = 'more_' + id, show = ui[key] || list.length <= limit, rows = (show ? list : list.slice(0, limit)).map(t => brow(ctx, t));
      return sec('<i class="dot ' + cls + '"></i>' + title, list.length, '', id) + '<div class="card board ' + cls + '">' + (rows.length ? rows.join('') : '<div class="empty">' + empty + '</div>') +
        (list.length > limit ? '<button class="more" data-more="' + key + '">' + (show ? 'Show fewer' : 'Show all ' + list.length) + '</button>' : '') + '</div>';
    };
    h += block('b-red', 'Overdue', 'red', red, 'Nothing past grace. 👍', 6);
    h += block('b-yel', 'Late · in grace', 'yellow', yel, 'Nothing in grace.', 6);
    h += block('b-week', 'Due this week', 'soon', week, 'Nothing else due in the next 7 days.', 8);
    h += block('b-up', 'Upcoming · 60 days', 'green', upAll, 'Nothing else in the next 60 days.', 6);
    return h + legend();
  }
  const legend = () => '<div class="legend"><span>' + dot('green') + 'Current</span><span>' + dot('soon') + 'Due</span><span>' + dot('yellow') + 'Grace</span><span>' + dot('red') + 'Overdue</span><span>' + dot('baseline') + 'Baseline</span></div>';

  // ---------- equipment tree (MIP-outline style) ----------
  function rollup(ctx, tasks, a) {
    if (a && paused(a)) return { worst: 'paused', red: 0, yellow: 0 };
    const sts = tasks.map(t => ctx.statusOf(t).status);
    return { worst: D.worst(sts.filter(x => x !== 'baseline' && x !== 'done')) || (sts.length ? 'baseline' : 'none'), red: sts.filter(x => x === 'red').length, yellow: sts.filter(x => x === 'yellow').length };
  }
  const roll = r => '<span class="roll">' + (r.red ? '<b class="n red">' + r.red + '</b>' : '') + (r.yellow ? '<b class="n yellow">' + r.yellow + '</b>' : '') + (!r.red && !r.yellow ? dot(r.worst) : '') + '</span>';
  const sortTasks = list => list.slice().sort((x, y) => D.perRank(x.mrc ? x.mrc.per : D.mrcPer(x)) - D.perRank(y.mrc ? y.mrc.per : D.mrcPer(y)) || ((x.mrc && x.mrc.n) || 0) - ((y.mrc && y.mrc.n) || 0));

  /** mode 'assets': select asset / open task; mode 'filter': pick a filter for the schedule. */
  function tree(ctx, mode) {
    const s = ctx.state, ui = ctx.ui, open = ui.treeOpen;
    const f = ui.filter;
    let h = '<div class="tree" role="tree">';
    if (mode === 'filter') h += '<div class="tn all' + (!f ? ' sel' : '') + '" data-filter=""><span class="tl">All assets</span>' + roll(rollup(ctx, s.tasks.filter(tracked))) + '</div>';
    for (const g of D.GROUPS) {
      const list = s.assets.filter(a => a.group === g.id); if (!list.length) continue;
      const gt = s.tasks.filter(t => list.some(a => a.id === t.assetId) && tracked(t)), gopen = !open.has('-g:' + g.id);
      h += '<div class="tn g' + (mode === 'filter' && f && f.g === g.id ? ' sel' : '') + '" role="treeitem" aria-expanded="' + gopen + '">' +
        '<button class="tw' + (gopen ? ' on' : '') + '" data-twist="-g:' + g.id + '" aria-label="Expand ' + esc(g.name) + '">▸</button>' +
        '<span class="tl"' + (mode === 'filter' ? ' data-filter="g:' + g.id + '"' : ' data-twist="-g:' + g.id + '"') + '>' + g.icon + ' ' + esc(g.name) + '</span>' + roll(rollup(ctx, gt)) + '</div>';
      if (!gopen) continue;
      h += '<div class="tk">';
      for (const a of list) {
        const ts = s.tasks.filter(t => t.assetId === a.id), aopen = open.has('a:' + a.id);
        const sel = mode === 'filter' ? f && f.a === a.id : ui.selAsset === a.id;
        h += '<div class="tn a' + (sel ? ' sel' : '') + (paused(a) ? ' paused' : '') + '" role="treeitem" aria-expanded="' + aopen + '">' +
          '<button class="tw' + (aopen ? ' on' : '') + '" data-twist="a:' + a.id + '"' + (ts.length ? '' : ' disabled') + ' aria-label="Expand ' + esc(a.name) + '">' + (ts.length ? '▸' : '') + '</button>' +
          '<span class="tl" ' + (mode === 'filter' ? 'data-filter="a:' + a.id + '"' : 'data-selasset="' + a.id + '"') + '><span class="code sm">' + esc(a.code || '') + '</span><span class="tname">' + esc(a.name) + '</span></span>' + roll(rollup(ctx, ts.filter(tracked), a)) + '</div>';
        if (aopen && ts.length) h += '<div class="tk">' + sortTasks(ts).map(t => { const r = ctx.statusOf(t); return '<div class="tn t" data-open="' + t.id + '">' + dot(r.status) + '<span class="code xs">' + esc(shortCode(t)) + '</span><span class="tname">' + esc(t.title) + '</span></div>'; }).join('') + '</div>';
      }
      h += '</div>';
    }
    return h + '</div>';
  }

  // ---------- Assets ----------
  function assets(ctx) {
    const s = ctx.state, ui = ctx.ui;
    if (!s.assets.length) return '<div class="card"><div class="empty">No assets yet.<br><br><button class="btn primary" data-newasset="1">Add an asset</button></div></div>';
    const a = ui.selAsset && s.assets.find(x => x.id === ui.selAsset);
    if (a) return assetDetail(ctx, a);
    return '<div class="pagehead"><div><h1>Equipment index</h1><div class="muted small">' + s.assets.length + ' assets · ' + s.tasks.length + ' MRCs · tap ▸ to expand</div></div><button class="btn small" data-newasset="1">＋ Asset</button></div>' +
      '<div class="card tree-card narrow-only">' + tree(ctx, 'assets') + '</div>' +
      '<div class="card wide-only"><div class="empty">Select an asset in the index.</div></div>';
  }

  function assetDetail(ctx, a) {
    const ts = sortTasks(ctx.state.tasks.filter(t => t.assetId === a.id));
    const sts = ts.map(t => ctx.statusOf(t).status), c = k => sts.filter(x => x === k).length;
    let h = '<div class="crumbs"><button class="btn ghost small narrow-only" data-drawer="1">☰ Index</button><span class="muted small">' + esc(group(a.group).icon + ' ' + group(a.group).name) + ' ›</span></div>';
    h += '<div class="card asset-hero"><div class="ah-top"><div class="ah-ico">' + esc(a.icon) + '</div><div class="ah-main"><h1>' + esc(a.name) + '</h1><div class="muted small">' + esc([D.ASSET_STATUS[a.status] + (paused(a) ? ' · scheduling paused' : ''), a.location].filter(Boolean).join(' · ')) + '</div></div><span class="code lg">' + esc(a.code || '') + '</span></div>' +
      (a.meter ? '<div class="ah-meter"><div><div class="muted small">Meter</div><div class="mono big">' + D.fmtNum(a.meter.value || 0) + ' <small>' + esc(short(a.meter.unit)) + '</small></div>' + (a.meter.log && a.meter.log.length ? '<div class="muted xs">read ' + fmt(a.meter.log[a.meter.log.length - 1].date) + '</div>' : '<div class="muted xs">no readings logged</div>') + '</div><button class="btn primary small" data-meter="' + a.id + '">Update meter</button></div>' : '') +
      '<div class="ah-stats"><span class="st red"><b>' + c('red') + '</b>overdue</span><span class="st yellow"><b>' + c('yellow') + '</b>grace</span><span class="st soon"><b>' + c('soon') + '</b>due</span><span class="st green"><b>' + c('green') + '</b>current</span>' + (c('baseline') ? '<span class="st baseline"><b>' + c('baseline') + '</b>baseline</span>' : '') + '</div>' +
      (a.notes ? '<details class="notes"><summary>Notes</summary><div class="proc small">' + esc(a.notes) + '</div></details>' : '') +
      '<div class="ah-actions"><button class="btn small" data-editasset="' + a.id + '">Edit asset</button><button class="btn small" data-newtask="' + a.id + '">＋ MRC</button></div></div>';
    h += sec('Maintenance requirements', ts.length);
    if (!ts.length) return h + card([], 'No MRCs yet.');
    h += '<div class="card mrc-table"><div class="mt-h"><span>Code</span><span>Per</span><span>Title</span><span>Due</span><span></span></div>' +
      ts.map(t => { const r = ctx.statusOf(t); return '<div class="mt-r s-' + r.status + '" data-open="' + t.id + '"><span class="code sm">' + esc(shortCode(t)) + '</span>' + perPill(ctx, t) + '<span class="mt-t">' + esc(t.title) + '</span><span class="bd ' + r.status + '">' + delta(r, a) + '</span>' + dot(r.status) + '</div>'; }).join('') + '</div>';
    return h;
  }

  function taskDetail(ctx, t) {
    const a = ctx.assetOf(t) || {}, r = ctx.statusOf(t), u = unitOf(a);
    let h = '<div class="sheet-h"><div class="td-codes">' + codePill(ctx, t, 'lg') + perPill(ctx, t) + '<span class="pill ' + r.status + '">' + D.STATUS_TEXT[r.status] + '</span></div><button class="btn small" data-close="1">Done</button></div>';
    h += '<h3 class="td-title">' + esc(t.title) + '</h3>';
    h += '<button class="card asset-link" data-asset="' + a.id + '"><span class="code sm">' + esc(a.code || '') + '</span><span>' + esc((a.icon || '') + ' ' + (a.name || '?')) + '</span><span class="muted small">' + esc(t.priority) + ' priority ›</span></button>';
    const kv = [];
    kv.push(['MRC', codeOf(ctx, t)]);
    kv.push(['Periodicity', D.periodicity(t) + ' · ' + D.intervalLabel(t, a)]);
    if (D.isDaily(t)) { const ds = D.dailyStats(t); kv.push(['Today', ds.doneToday ? 'Done ✓' : 'Not yet']); kv.push(['Streak', ds.streak + ' day' + (ds.streak === 1 ? '' : 's')]); if (ds.window) kv.push(['Last 7 days', (ds.window - ds.missed) + '/' + ds.window + ' done']); }
    else if (r.nextDue || D.usesTime(t) || D.isRule(t) || t.schedule.type === 'one_time') kv.push(['Next due', r.nextDue ? fmt(r.nextDue, true) + ' · ' + relText(r, a, 'time') : (r.status === 'done' ? 'Done' : 'Not set')]);
    if (D.usesMeter(t)) kv.push(['Due at', r.dueMeter != null ? D.fmtNum(r.dueMeter) + ' ' + short(u) + (r.meterLeft != null ? ' · ' + relText(r, a, 'meter') : '') : 'Needs meter baseline']);
    kv.push(['Last completed', t.lastCompletedAt ? fmt(t.lastCompletedAt, true) + (t.lastCompletedMeter != null && D.usesMeter(t) ? ' @ ' + D.fmtNum(t.lastCompletedMeter) + ' ' + short(u) : '') : '—']);
    if (D.isRule(t) && !D.isDaily(t)) kv.push(['Grace (yellow)', D.graceDays(t) + ' day' + (D.graceDays(t) === 1 ? '' : 's')]);
    else if (!D.isDaily(t)) kv.push(['Grace (yellow)', (D.usesTime(t) || t.schedule.type === 'one_time' ? D.graceDays(t) + ' days' : '') + (D.usesMeter(t) ? (D.usesTime(t) ? ' / ' : '') + D.fmtNum(D.graceMeter(t)) + ' ' + short(u) : '')]);
    if (t.estMinutes) kv.push(['Est. time', t.estMinutes + ' min']);
    if (t.estCost) kv.push(['Est. cost', money(t.estCost)]);
    if (t.tools) kv.push(['Tools', t.tools]);
    h += '<div class="card"><dl class="kv">' + kv.map(([k, v]) => '<dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd>').join('') + '</dl></div>';
    if (t.description) h += sec('Description') + '<div class="card"><div class="proc">' + esc(t.description) + '</div></div>';
    const steps = (t.steps || '').split('\n').map(x => x.trim()).filter(Boolean);
    if (steps.length) h += sec('Procedure') + '<div class="card"><ol class="steps">' + steps.map(x => '<li>' + esc(x) + '</li>').join('') + '</ol></div>';
    h += '<div class="actions">' + (r.status === 'paused' ? '' : D.isDaily(t) ? '<button class="btn primary" data-toggle="' + t.id + '">' + (D.dailyStats(t).doneToday ? 'Undo today' : '✓ Done today') + '</button>' : '<button class="btn primary" data-complete="' + t.id + '">✓ Mark complete</button>') + '<button class="btn" data-edittask="' + t.id + '">Edit</button></div>';
    const hist = t.history.slice().reverse().slice(0, D.isDaily(t) ? 30 : 1e9), total = hist.reduce((s, e) => s + (Number(e.cost) || 0), 0);
    h += sec('History', hist.length + (total ? ' · ' + money(total) : '')) +
      card(hist.map(e => '<div class="hist"><span class="d">' + fmt(e.date, true) + '</span><span class="n">' + [e.meter != null ? D.fmtNum(e.meter) + ' ' + short(u) : '', money(e.cost), e.notes ? esc(e.notes) : ''].filter(Boolean).join(' · ') + '</span><button class="x" data-delhist="' + t.id + '|' + e.id + '" aria-label="Delete entry">×</button></div>'), 'Not completed yet.');
    return h;
  }

  // ---------- Schedule: SKED weekly grid, 13-week quarter grid, list ----------
  function filtered(ctx) {
    const f = ctx.ui.filter, s = ctx.state;
    return s.tasks.filter(t => { const a = ctx.assetOf(t); if (!a) return false; if (!f) return true; return f.a ? a.id === f.a : a.group === f.g; });
  }
  function filterLabel(ctx) {
    const f = ctx.ui.filter; if (!f) return 'All assets';
    if (f.a) { const a = ctx.state.assets.find(x => x.id === f.a); return a ? a.code + ' · ' + a.name : 'All assets'; }
    return group(f.g).name;
  }
  const MK = { done: '✓', missed: '✕', late: '!' };
  const mark = (k, t, id) => k ? '<i class="mk ' + k + '" data-open="' + id + '">' + (MK[k] || esc(String(D.periodicity(t)).split('/')[0])) + '</i>' : '';
  /** Group tasks into asset bands, in group/asset order. */
  function bands(ctx, list) {
    const out = [];
    for (const g of D.GROUPS) for (const a of ctx.state.assets.filter(x => x.group === g.id)) {
      const ts = sortTasks(list.filter(t => t.assetId === a.id)); if (ts.length) out.push({ a, ts });
    }
    return out;
  }
  function quarterOf(iso) { const d = D.parseISO(iso); const q = Math.floor(d.getMonth() / 3); return { q, y: d.getFullYear() }; }
  /** SKED maintenance quarter: starts on the first Monday of the quarter, 13 weeks. */
  function quarterStart(q, y) { const first = D.toISO(new Date(y, q * 3, 1)); const m = D.mondayOf(first); return m < first ? D.addDays(m, 7) : m; }
  function schedule(ctx) {
    const s = ctx.state, ui = ctx.ui, today = D.todayISO(), o = ctx.opts();
    const mode = ui.schedMode;
    let h = '<div class="sched-bar"><div class="seg">' + [['week', 'Week'], ['quarter', 'Quarter'], ['list', 'List']].map(([k, l]) => '<button data-mode="' + k + '" class="' + (mode === k ? 'on' : '') + '">' + l + '</button>').join('') + '</div></div>';
    h += '<div class="filter-row"><button class="chipbtn' + (ui.filter ? ' on' : '') + '" data-drawer="1"><span>☰</span>' + esc(filterLabel(ctx)) + '</button>' + (ui.filter ? '<button class="chipbtn x" data-filter="" aria-label="Clear filter">✕</button>' : '') +
      (mode === 'week' ? '<button class="chipbtn' + (ui.showDaily ? ' on' : '') + '" data-showdaily="1"><span class="code xs">D</span>Daily</button>' : '') + '</div>';
    const list = filtered(ctx).filter(t => mode === 'quarter' ? qVisible(t) : ui.showDaily || mode === 'list' ? true : !D.isDaily(t));
    if (mode === 'week') {
      const from = D.mondayOf(ui.anchor), to = D.addDays(from, 6);
      h += '<div class="navrow"><button class="btn icon" data-nav="-1" aria-label="Previous week">‹</button><div class="lbl">Week of ' + fmt(from) + '<small>' + fmt(from) + ' – ' + fmt(to) + '</small></div><div><button class="btn small" data-nav="0">Today</button> <button class="btn icon" data-nav="1" aria-label="Next week">›</button></div></div>';
      const rows = list.map(t => ({ t, m: D.marks(t, ctx.assetOf(t), from, to, Object.assign({ today }, o)) })).filter(x => Object.keys(x.m).length);
      const days = Array.from({ length: 7 }, (_, i) => D.addDays(from, i));
      let g = '<div class="grid-wrap" data-swipe="week"><table class="wk"><thead><tr><th class="mrc">MRC</th>' + days.map(d => { const dd = D.parseISO(d); return '<th class="' + (d === today ? 'today' : '') + '"><span>' + WDL[dd.getDay()] + '</span><b>' + dd.getDate() + '</b></th>'; }).join('') + '</tr></thead><tbody>';
      const bs = bands(ctx, rows.map(x => x.t));
      for (const b of bs) {
        g += '<tr class="band"><th colspan="8"><span class="bl"><span class="code sm">' + esc(b.a.code) + '</span>' + esc(b.a.name) + '</span></th></tr>';
        for (const t of b.ts) { const m = rows.find(x => x.t === t).m, st = ctx.statusOf(t).status;
          g += '<tr class="s-' + st + '"><th class="mrc" data-open="' + t.id + '"><span class="code xs">' + esc(shortCode(t)) + '</span><span class="tt">' + esc(t.title) + '</span></th>' + days.map(d => '<td class="' + (d === today ? 'today' : '') + '">' + mark(m[d], t, t.id) + '</td>').join('') + '</tr>'; }
      }
      if (!bs.length) g += '<tr><td colspan="8" class="empty">Nothing scheduled this week.</td></tr>';
      h += g + '</tbody></table></div>';
      const cnt = k => rows.reduce((n, x) => n + Object.values(x.m).filter(v => v === k).length, 0);
      h += '<div class="wk-sum"><span><i class="mk sched">W</i>' + (cnt('sched') + cnt('proj')) + ' scheduled</span><span><i class="mk done">✓</i>' + cnt('done') + ' accomplished</span><span><i class="mk missed">✕</i>' + cnt('missed') + ' missed</span>' + (cnt('late') ? '<span><i class="mk late">!</i>' + cnt('late') + ' carried over</span>' : '') + '</div>';
    } else if (mode === 'quarter') {
      const { q, y } = ui.quarter || quarterOf(today);
      const start = quarterStart(q, y), weeks = Array.from({ length: 13 }, (_, i) => D.addDays(start, 7 * i));
      h += '<div class="navrow"><button class="btn icon" data-qnav="-1" aria-label="Previous quarter">‹</button><div class="lbl">Quarter ' + (q + 1) + '-' + String(y).slice(2) + '<small>' + fmt(start) + ' – ' + fmt(D.addDays(start, 90), true) + '</small></div><div><button class="btn small" data-qnav="0">Now</button> <button class="btn icon" data-qnav="1" aria-label="Next quarter">›</button></div></div>';
      const end = D.addDays(start, 90);
      const rows = list.map(t => { const m = D.marks(t, ctx.assetOf(t), start, end, Object.assign({ today }, o)); return { t, m }; }).filter(x => Object.keys(x.m).length);
      const wk = (m, ws) => { let best = null; const rank = { done: 5, late: 4, missed: 3, sched: 2, proj: 1 }; for (let i = 0; i < 7; i++) { const v = m[D.addDays(ws, i)]; if (v && (!best || rank[v] > rank[best])) best = v; } return best; };
      // Month header row: each month spans the weeks whose Monday falls in it (SKED quarter layout).
      const months = []; weeks.forEach(w => { const mth = D.parseISO(w).getMonth(); const last = months[months.length - 1]; if (last && last.m === mth) last.n++; else months.push({ m: mth, n: 1 }); });
      const hidden = filtered(ctx).filter(t => !qVisible(t)).length;
      let g = '<div class="grid-wrap q-wrap"><table class="wk q"><colgroup><col class="c-mrc">' + weeks.map(() => '<col class="c-wk">').join('') + '</colgroup><thead>' +
        '<tr class="q-months"><th class="mrc" rowspan="2">MRC</th>' + months.map(x => '<th class="q-mon" colspan="' + x.n + '">' + MON[x.m] + '</th>').join('') + '</tr>' +
        '<tr class="q-weeks">' + weeks.map((w, i) => { const d = D.parseISO(w); const cur = today >= w && today <= D.addDays(w, 6); return '<th class="q-wk' + (cur ? ' today' : '') + '" title="Week ' + (i + 1) + ' · ' + fmt(w) + '"><b>' + (i + 1) + '</b><span>' + d.getDate() + '</span></th>'; }).join('') + '</tr></thead><tbody>';
      const bs = bands(ctx, rows.map(x => x.t));
      for (const b of bs) {
        g += '<tr class="band"><th colspan="14"><span class="bl"><span class="code sm">' + esc(b.a.code) + '</span>' + esc(b.a.name) + '</span></th></tr>';
        for (const t of b.ts) { const m = rows.find(x => x.t === t).m, st = ctx.statusOf(t).status;
          g += '<tr class="s-' + st + '"><th class="mrc" data-open="' + t.id + '"><span class="code xs">' + esc(shortCode(t)) + '</span><span class="tt">' + esc(t.title) + '</span></th>' + weeks.map(w => { const cur = today >= w && today <= D.addDays(w, 6), k = wk(m, w); return '<td class="' + (cur ? 'today' : '') + '">' + (k ? '<i class="qd ' + k + '" data-open="' + t.id + '"></i>' : '') + '</td>'; }).join('') + '</tr>'; }
      }
      if (!bs.length) g += '<tr><td colspan="14" class="empty">Nothing scheduled this quarter.</td></tr>';
      h += g + '</tbody></table></div>';
      if (hidden) h += '<p class="q-note"><span class="code xs">D</span><span class="code xs">W</span> Daily &amp; weekly MRCs hidden (' + hidden + ') — see Week view.</p>';
      h += '<div class="wk-sum"><span><i class="qd sched"></i>scheduled</span><span><i class="qd done"></i>accomplished</span><span><i class="qd missed"></i>missed</span><span><i class="qd late"></i>overdue</span><span><i class="qd proj"></i>projected</span></div>';
    } else {
      const a = D.parseISO(ui.anchor), from = D.toISO(new Date(a.getFullYear(), a.getMonth(), 1)), to = D.toISO(new Date(a.getFullYear(), a.getMonth() + 1, 0));
      h += '<div class="navrow"><button class="btn icon" data-nav="-1" aria-label="Previous month">‹</button><div class="lbl">' + MONTHS[a.getMonth()] + ' ' + a.getFullYear() + '</div><div><button class="btn small" data-nav="0">Today</button> <button class="btn icon" data-nav="1" aria-label="Next month">›</button></div></div>';
      const overdue = ctx.sortUrgent(list.filter(t => !D.isDaily(t) && ['red', 'yellow'].includes(ctx.statusOf(t).status)));
      if (overdue.length && from <= today && to >= today) h += sec('<i class="dot red"></i>Overdue now', overdue.length) + card((ui.showAllOverdue ? overdue : overdue.slice(0, 3)).map(t => brow(ctx, t)).concat(overdue.length > 3 ? ['<button class="more" data-moreoverdue="1">' + (ui.showAllOverdue ? 'Show fewer' : 'Show all ' + overdue.length) + '</button>'] : []), '');
      const occ = [];
      for (const t of list) { const r = ctx.statusOf(t);
        for (const x of D.occurrences(t, ctx.assetOf(t), from, to, o)) { if ((r.status === 'red' || r.status === 'yellow') && (x.first || !D.isRule(t))) continue; occ.push({ t, date: x.date, first: x.first }); } }
      occ.sort((x, y) => x.date < y.date ? -1 : x.date > y.date ? 1 : x.t.title.localeCompare(y.t.title));
      let cur = null, rows = [];
      for (const x of occ) { if (x.date !== cur) { rows.push('<div class="day-h' + (x.date === today ? ' today' : '') + '"><span>' + fmtDay(x.date) + (x.date === today ? ' · Today' : '') + '</span></div>'); cur = x.date; }
        rows.push(brow(ctx, x.t, x.first ? { right: '<b>' + WD[D.parseISO(x.date).getDay()] + '</b><small>' + fmt(x.date) + '</small>' } : { future: true, noCheck: true, right: '<b>' + WD[D.parseISO(x.date).getDay()] + '</b><small>' + fmt(x.date) + '</small>' })); }
      h += sec('Scheduled', occ.length, '<span class="small muted">daily routine on Today</span>') + card(rows, 'Nothing scheduled.');
      const meterOnly = list.filter(t => t.schedule.type === 'meter' && ['green', 'soon'].includes(ctx.statusOf(t).status));
      if (meterOnly.length) h += sec('Meter-based (no calendar date)') + card(meterOnly.map(t => brow(ctx, t)), '');
    }
    return h;
  }

  // ---------- History & Settings ----------
  function history(ctx) {
    const all = [];
    let routineCount = 0;
    for (const t of ctx.state.tasks) for (const e of t.history) { if (D.isDaily(t)) { routineCount++; continue; } all.push({ t, e }); }
    all.sort((x, y) => x.e.date < y.e.date ? 1 : x.e.date > y.e.date ? -1 : 0);
    const total = all.reduce((s, x) => s + (Number(x.e.cost) || 0), 0);
    let h = sec('Completions', all.length + (total ? ' · ' + money(total) : ''));
    if (routineCount) h += '<p class="small muted lead2">' + routineCount + ' daily routine check-off' + (routineCount === 1 ? '' : 's') + ' not listed here (see each item’s streak on the Today tab).</p>';
    if (!all.length) return h + card([], 'Nothing completed yet. Tap ✓ on a task to log it.');
    let lastMonth = ''; const rows = [];
    for (const { t, e } of all) {
      const a = ctx.assetOf(t) || {}, mk = e.date.slice(0, 7);
      if (mk !== lastMonth) { const d = D.parseISO(e.date); rows.push('<div class="day-h"><span>' + MONTHS[d.getMonth()] + ' ' + d.getFullYear() + '</span></div>'); lastMonth = mk; }
      rows.push('<div class="brow s-done" data-open="' + t.id + '"><div class="bk">' + codePill(ctx, t) + perPill(ctx, t) + '</div><div class="bm"><div class="bt">' + esc(t.title) + '</div><div class="bs">' + esc([a.name, e.meter != null ? D.fmtNum(e.meter) + ' ' + short(unitOf(a)) : '', e.notes].filter(Boolean).join(' · ')) + '</div></div><div class="bd done"><b>' + fmt(e.date) + '</b><small>' + money(e.cost) + '</small></div><span class="check-sp"></span></div>');
    }
    return h + '<div class="card">' + rows.join('') + '</div>';
  }

  function settings(ctx) {
    const s = ctx.state, n = s.tasks.length, hist = s.tasks.reduce((x, t) => x + t.history.length, 0);
    const theme = s.settings.theme;
    return sec('Appearance') + '<div class="card"><div class="settings-row"><div>Theme</div><div class="seg mini">' + [['dark', 'Navy'], ['light', 'Light'], ['auto', 'Auto']].map(([k, l]) => '<button data-theme="' + k + '" class="' + (theme === k ? 'on' : '') + '">' + l + '</button>').join('') + '</div></div></div>' +
      sec('Status thresholds') + '<div class="card">' +
      '<div class="settings-row"><div>Due-soon window<div class="small muted">Days before the due date</div></div><input type="number" min="0" inputmode="numeric" id="setSoon" value="' + esc(s.settings.dueSoonDays) + '"></div>' +
      '<div class="settings-row"><div>Due-soon meter<div class="small muted">% of meter interval remaining</div></div><input type="number" min="0" max="100" inputmode="numeric" id="setSoonPct" value="' + esc(s.settings.dueSoonMeterPct) + '"></div>' +
      '<div class="proc small muted">Next due is always computed from the last actual completion (true-interval scheduling). Yellow = past due, still within the MRC’s grace window; red = past grace.</div></div>' +
      sec('Codes') + '<div class="card"><div class="proc small muted">Each asset has a short code (edit it in Edit asset). Each MRC is coded asset + periodicity + number, e.g. CAR S-1. Periodicity: D daily · W weekly · 2W every 2 weeks · M monthly · Q quarterly · S semiannual · A annual · 3A every 3 years · 8K every 8,000 on the meter · S/8K whichever first · OT one-time.</div></div>' +
      sec('Backup') + '<div class="card">' +
      '<div class="settings-row"><div>Export backup<div class="small muted">' + s.assets.length + ' assets · ' + n + ' tasks · ' + hist + ' completions</div></div><button class="btn primary small" id="exportBtn">Export JSON</button></div>' +
      '<div class="settings-row"><div>Import backup<div class="small muted">Replaces data on this device</div></div><button class="btn small" id="importBtn">Import JSON</button></div></div>' +
      sec('Data') + '<div class="card">' +
      '<div class="settings-row"><div>Add starter set<div class="small muted">Challenger, house, health, Daxter, bills (adds a second copy of anything you still have)</div></div><button class="btn small" id="starterBtn">Add</button></div>' +
      '<div class="settings-row"><div>Erase everything</div><button class="btn danger small" id="resetBtn">Erase</button></div></div>' +
      '<p class="small muted center">Your data stays on this device. Export a backup now and then.<br>' + D.APP_NAME + ' v' + D.APP_VERSION + '</p>';
  }

  root.LSUI = { todayView, todayModel, esc, fmt, fmtDay, money, short, relText, taskCard, brow, dashboard, assets, assetDetail, taskDetail, schedule, history, settings, group, tree, quarterOf, quarterStart, prog };
})(window);
