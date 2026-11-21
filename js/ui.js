/* UnFukt UI layer: pure HTML renderers. Reads app state via the ctx passed in. */
(function (root) {
  'use strict';
  const D = root.LSData;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const WD = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  const group = id => D.GROUPS.find(g => g.id === id) || D.GROUPS[D.GROUPS.length - 1];
  function fmt(iso, withYear) { if (!iso) return '—'; const d = D.parseISO(iso); const y = withYear || d.getFullYear() !== D.parseISO(D.todayISO()).getFullYear(); return MON[d.getMonth()] + ' ' + d.getDate() + (y ? ', ' + d.getFullYear() : ''); }
  function fmtDay(iso) { const d = D.parseISO(iso); return WD[d.getDay()] + ' ' + MON[d.getMonth()] + ' ' + d.getDate(); }
  const money = n => n == null || n === '' || isNaN(n) ? '' : '$' + Number(n).toFixed(Number(n) % 1 ? 2 : 0);
  const unitOf = a => (a && a.meter && a.meter.unit) || 'units';
  const short = u => ({ miles: 'mi', km: 'km', hours: 'hr', cycles: 'cyc' }[u] || u);

  function relText(r, a, which) {
    if (r.status === 'baseline') return 'Set baseline';
    if (r.status === 'paused') return 'Paused';
    if (r.status === 'done') return 'Completed';
    const k = which || r.reason;
    if (k === 'meter' && r.meterLeft != null) { const u = short(unitOf(a)); return r.meterLeft >= 0 ? D.fmtNum(r.meterLeft) + ' ' + u + ' left' : D.fmtNum(-r.meterLeft) + ' ' + u + ' over'; }
    if (r.daysLeft == null) return '—';
    const d = r.daysLeft;
    if (d === 0) return 'Due today';
    if (d === 1 && D.isRule && r.reason === 'rule') return 'Tomorrow';
    if (r.reason === 'rule' && d > 1 && d < 7) return 'Due ' + WD[D.parseISO(r.nextDue).getDay()];
    if (d > 0) return d <= 60 ? 'Due in ' + d + 'd' : 'Due ' + fmt(r.nextDue);
    return -d + 'd overdue';
  }

  /** Task card: asset, status, relative due, meter progress, complete button. */
  function taskCard(ctx, t, o) {
    o = o || {};
    const a = ctx.assetOf(t) || { icon: '📋', name: '?' }; const r = ctx.statusOf(t);
    const cls = o.future ? 'future' : r.status;
    const pill = o.future ? '<span class="pill future">' + esc(o.rightText) + '</span>' : '<span class="pill ' + r.status + '">' + esc(o.rightText || relText(r, a)) + '</span>';
    let prog = '';
    if (!o.future && r.meterProgress != null) {
      const pct = Math.min(100, Math.round(r.meterProgress * 100));
      prog = '<div class="meterbar ' + r.status + '"><i style="width:' + pct + '%"></i></div><div class="meter-txt">' + D.fmtNum(a.meter.value) + ' ' + short(unitOf(a)) + ' · due at ' + D.fmtNum(r.dueMeter) + '</div>';
    }
    const pr = t.priority === 'critical' || t.priority === 'high' ? '<span class="prio ' + t.priority + '" title="' + t.priority + ' priority">!</span>' : '';
    const canComplete = !o.noCheck && r.status !== 'paused' && r.status !== 'done';
    return '<div class="row ' + cls + '" data-task-row="' + t.id + '">' +
      '<div class="ico">' + esc(a.icon) + '</div>' +
      '<div class="main" data-open="' + t.id + '"><div class="title">' + pr + esc(t.title) + '</div><div class="sub">' + esc(a.name) + ' · ' + esc(D.intervalLabel(t, a)) + '</div>' + prog + '</div>' +
      '<div class="right" data-open="' + t.id + '">' + pill + '</div>' +
      (canComplete ? '<button class="check" data-complete="' + t.id + '" aria-label="Mark complete">✓</button>' : '') + '</div>';
  }
  const legend = () => '<div class="legend"><span><i class="dot green"></i>Current</span><span><i class="dot soon"></i>Due soon</span><span><i class="dot yellow"></i>Overdue</span><span><i class="dot red"></i>Way overdue</span><span><i class="dot baseline"></i>Needs baseline</span></div>';
  const card = (rows, empty) => '<div class="card">' + (rows.length ? rows.join('') : '<div class="empty">' + empty + '</div>') + '</div>';

  /** Which tasks count toward the SKED-style dashboard (daily routine items live on the Today tab). */
  const tracked = t => !D.isDaily(t);
  const isRoutineKind = t => D.isRule(t) && t.schedule.type !== 'months';

  /** Today's checklist model shared by the dashboard card and the Today tab. */
  function todayModel(ctx) {
    const today = D.todayISO(), s = ctx.state;
    const live = t => { const a = ctx.assetOf(t); return !(a && (a.status === 'laid_up' || a.status === 'retired')); };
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
      '<div class="main" data-open="' + t.id + '"><div class="title">' + esc(t.title) + '</div>' + (t.description ? '<div class="sub">' + esc(t.description) + '</div>' : '<div class="sub">' + esc(a.icon + ' ' + a.name) + '</div>') + '</div>' + meta + '</div>';
  }
  const prog = (label, list, m) => { const n = list.filter(m.doneToday).length, pct = list.length ? Math.round(100 * n / list.length) : 0;
    return '<div class="prog"><div class="prog-l"><span>' + label + '</span><span>' + n + '/' + list.length + '</span></div><div class="meterbar ' + (n === list.length && n ? 'green' : 'soon') + '"><i style="width:' + pct + '%"></i></div></div>'; };

  function todayCard(ctx) {
    const m = todayModel(ctx);
    if (!m.am.length && !m.pm.length && !m.chores.length) return '';
    const chores = m.chores.slice().sort((a, b) => m.doneToday(a) - m.doneToday(b));
    return '<h2 class="section">Today <span><button class="btn small" data-tabgo="today">Open checklist ›</button></span></h2><div class="card today-card">' +
      '<div class="progs">' + (m.am.length ? prog('AM routine', m.am, m) : '') + (m.pm.length ? prog('PM routine', m.pm, m) : '') + '</div>' +
      chores.map(t => checkRow(ctx, t, m)).join('') + '</div>';
  }

  function dashboard(ctx) {
    const s = ctx.state, all = s.tasks.filter(tracked).map(t => ({ t, r: ctx.statusOf(t) }));
    const cnt = k => all.filter(x => x.r.status === k).length;
    const pick = (ks, f) => ctx.sortUrgent(all.filter(x => ks.includes(x.r.status) && (!f || f(x.t))).map(x => x.t));
    const notRoutine = t => !isRoutineKind(t);
    const overdue = pick(['red', 'yellow']), soon = pick(['soon'], notRoutine), base = all.filter(x => x.r.status === 'baseline');
    const today = D.todayISO(), horizon = D.addDays(today, 60);
    const coming = all.filter(x => notRoutine(x.t) && x.r.status === 'green' && x.r.nextDue && x.r.nextDue <= horizon).sort((a, b) => a.r.nextDue < b.r.nextDue ? -1 : 1).slice(0, 8).map(x => x.t);
    let h = '<div class="tiles">' +
      '<button class="tile red" data-jump="overdue"><div class="n">' + cnt('red') + '</div><div class="l">Red</div></button>' +
      '<button class="tile yellow" data-jump="overdue"><div class="n">' + cnt('yellow') + '</div><div class="l">Yellow</div></button>' +
      '<button class="tile soon" data-jump="soon"><div class="n">' + cnt('soon') + '</div><div class="l">Due soon</div></button>' +
      '<button class="tile green" data-jump="coming"><div class="n">' + cnt('green') + '</div><div class="l">Current</div></button></div>';
    if (base.length) h += '<button class="banner" data-baseline="1"><span class="big">◎</span><span>' + base.length + ' task' + (base.length > 1 ? 's need' : ' needs') + ' a baseline. Tap to enter when each was last done.</span><span>›</span></button>';
    h += todayCard(ctx);
    h += '<h2 class="section" id="overdue">Overdue <span>' + overdue.length + '</span></h2>' + card(overdue.map(t => taskCard(ctx, t)), 'Nothing overdue. 👍');
    h += '<h2 class="section" id="soon">Due soon <span>' + soon.length + '</span></h2>' + card(soon.map(t => taskCard(ctx, t)), 'Nothing due in the next ' + esc(s.settings.dueSoonDays) + ' days.');
    h += '<h2 class="section" id="coming">Coming up</h2>' + card(coming.map(t => taskCard(ctx, t, { rightText: fmt(ctx.statusOf(t).nextDue) })), 'Nothing else in the next 60 days.');
    return h + legend();
  }

  function todayView(ctx) {
    const m = todayModel(ctx), d = D.parseISO(m.today);
    const sections = list => { const out = []; let cur = null; for (const t of list) { const sec = t.routine.section || ''; if (sec !== cur) { out.push('<div class="day-h"><span>' + esc(sec) + '</span></div>'); cur = sec; } out.push(checkRow(ctx, t, m)); } return out.join(''); };
    const yest = D.addDays(m.today, -1);
    const daily = ctx.state.tasks.filter(t => D.isDaily(t) && (!t.startDate || t.startDate <= yest));
    const yDone = daily.filter(t => t.history.some(h => h.date === yest)).length;
    let h = '<div class="today-h"><div class="big-date">' + ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][d.getDay()] + '</div><div class="muted small">' + fmt(m.today, true) + (daily.length ? ' · yesterday ' + yDone + '/' + daily.length + ' routine done' : '') + '</div></div>';
    h += '<div class="card"><div class="progs">' + prog('AM', m.am, m) + prog('PM', m.pm, m) + (m.chores.length ? prog('Chores', m.chores, m) : '') + '</div></div>';
    if (m.chores.length) h += '<h2 class="section">Today’s chores</h2><div class="card">' + m.chores.map(t => checkRow(ctx, t, m)).join('') + '</div>';
    if (m.missed.length) h += '<h2 class="section">Missed — catch up <span>' + m.missed.length + '</span></h2>' + card(m.missed.map(t => taskCard(ctx, t)), '');
    h += '<h2 class="section">AM · morning</h2><div class="card">' + (m.am.length ? sections(m.am) : '<div class="empty">No AM routine items.</div>') + '</div>';
    h += '<h2 class="section">PM · evening</h2><div class="card">' + (m.pm.length ? sections(m.pm) : '<div class="empty">No PM routine items.</div>') + '</div>';
    h += '<p class="small muted center">Checklist resets every day. Tap a box to check off, tap again to undo.</p>';
    return h;
  }

  function assets(ctx) {
    const s = ctx.state;
    if (!s.assets.length) return '<div class="card"><div class="empty">No assets yet.<br><br><button class="btn primary" data-newasset="1">Add an asset</button></div></div>';
    let h = '';
    for (const g of D.GROUPS) {
      const list = s.assets.filter(a => a.group === g.id); if (!list.length) continue;
      h += '<h2 class="section">' + g.icon + ' ' + esc(g.name) + '</h2><div class="card">';
      for (const a of list) {
        const ts = s.tasks.filter(t => t.assetId === a.id), sts = ts.map(t => ctx.statusOf(t).status);
        const w = a.status === 'laid_up' || a.status === 'retired' ? 'paused' : (D.worst(sts.filter(x => x !== 'baseline')) || (sts.length ? 'baseline' : 'green'));
        const reds = sts.filter(x => x === 'red').length, yel = sts.filter(x => x === 'yellow').length;
        const meta = [a.status !== 'active' ? D.ASSET_STATUS[a.status] : '', a.meter ? D.fmtNum(a.meter.value || 0) + ' ' + short(a.meter.unit) : '', ts.length + ' task' + (ts.length === 1 ? '' : 's')].filter(Boolean).join(' · ');
        h += '<div class="row ' + w + '" data-asset="' + a.id + '"><div class="ico">' + esc(a.icon) + '</div><div class="main"><div class="title">' + esc(a.name) + '</div><div class="sub">' + esc(meta) + '</div></div><div class="right">' +
          (reds ? '<span class="pill red">' + reds + '</span> ' : '') + (yel ? '<span class="pill yellow">' + yel + '</span> ' : '') + '<span class="chev">›</span></div></div>';
      }
      h += '</div>';
    }
    return h;
  }

  function assetDetail(ctx, a) {
    const ts = ctx.sortUrgent(ctx.state.tasks.filter(t => t.assetId === a.id));
    let h = '<div class="sheet-h"><h3>' + esc(a.icon + ' ' + a.name) + '</h3><button class="btn small" data-close="1">Done</button></div>';
    h += '<div class="card"><dl class="kv"><dt>Group</dt><dd>' + esc(group(a.group).name) + '</dd><dt>Status</dt><dd>' + esc(D.ASSET_STATUS[a.status]) + (a.status === 'laid_up' || a.status === 'retired' ? ' (scheduling paused)' : '') + '</dd>' +
      (a.location ? '<dt>Location</dt><dd>' + esc(a.location) + '</dd>' : '') +
      (a.meter ? '<dt>Meter</dt><dd>' + D.fmtNum(a.meter.value || 0) + ' ' + esc(a.meter.unit) + '</dd>' : '') + '</dl>' +
      (a.notes ? '<div class="proc small muted">' + esc(a.notes) + '</div>' : '') + '</div>';
    h += '<div class="actions">' + (a.meter ? '<button class="btn primary" data-meter="' + a.id + '">Update meter</button>' : '') + '<button class="btn" data-editasset="' + a.id + '">Edit asset</button></div>';
    h += '<h2 class="section">Tasks <span><button class="btn small" data-newtask="' + a.id + '">＋ Add task</button></span></h2>' + card(ts.map(t => taskCard(ctx, t)), 'No tasks yet.');
    return h;
  }

  function taskDetail(ctx, t) {
    const a = ctx.assetOf(t) || {}, r = ctx.statusOf(t), u = unitOf(a);
    let h = '<div class="sheet-h"><h3>' + esc(t.title) + '</h3><button class="btn small" data-close="1">Done</button></div>';
    h += '<div class="card"><div class="row ' + r.status + ' flat" data-asset="' + a.id + '"><div class="ico">' + esc(a.icon) + '</div><div class="main"><div class="title">' + esc(a.name) + '</div><div class="sub">' + esc(D.intervalLabel(t, a)) + ' · ' + esc(t.priority) + ' priority</div></div><div class="right"><span class="pill ' + r.status + '">' + D.STATUS_TEXT[r.status] + '</span></div></div></div>';
    const kv = [];
    kv.push(['Schedule', D.intervalLabel(t, a)]);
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
    if (t.description) h += '<h2 class="section">Description</h2><div class="card"><div class="proc">' + esc(t.description) + '</div></div>';
    const steps = (t.steps || '').split('\n').map(x => x.trim()).filter(Boolean);
    if (steps.length) h += '<h2 class="section">Procedure</h2><div class="card"><ol class="steps">' + steps.map(x => '<li>' + esc(x) + '</li>').join('') + '</ol></div>';
    h += '<div class="actions">' + (r.status === 'paused' ? '' : D.isDaily(t) ? '<button class="btn primary" data-toggle="' + t.id + '">' + (D.dailyStats(t).doneToday ? 'Undo today' : '✓ Done today') + '</button>' : '<button class="btn primary" data-complete="' + t.id + '">✓ Mark complete</button>') + '<button class="btn" data-edittask="' + t.id + '">Edit</button></div>';
    const hist = t.history.slice().reverse().slice(0, D.isDaily(t) ? 30 : 1e9), total = hist.reduce((s, e) => s + (Number(e.cost) || 0), 0);
    h += '<h2 class="section">History <span>' + hist.length + (total ? ' · ' + money(total) : '') + '</span></h2>' +
      card(hist.map(e => '<div class="hist"><span class="d">' + fmt(e.date, true) + '</span><span class="n">' + [e.meter != null ? D.fmtNum(e.meter) + ' ' + short(u) : '', money(e.cost), e.notes ? esc(e.notes) : ''].filter(Boolean).join(' · ') + '</span><button class="x" data-delhist="' + t.id + '|' + e.id + '" aria-label="Delete entry">×</button></div>'), 'Not completed yet.');
    return h;
  }

  function schedule(ctx) {
    const s = ctx.state, ui = ctx.ui, today = D.todayISO();
    let h = '<div class="seg">' + [['week', 'Week'], ['month', 'Month'], ['quarter', 'Quarter']].map(([k, l]) => '<button data-mode="' + k + '" class="' + (ui.schedMode === k ? 'on' : '') + '">' + l + '</button>').join('') + '</div>';
    const a = D.parseISO(ui.anchor); let from, to, label;
    if (ui.schedMode === 'week') { from = ui.anchor; to = D.addDays(from, 6); label = from === today ? 'Next 7 days' : fmt(from) + ' – ' + fmt(to); }
    else if (ui.schedMode === 'month') { from = D.toISO(new Date(a.getFullYear(), a.getMonth(), 1)); to = D.toISO(new Date(a.getFullYear(), a.getMonth() + 1, 0)); label = MONTHS[a.getMonth()] + ' ' + a.getFullYear(); }
    else { from = D.toISO(new Date(a.getFullYear(), a.getMonth(), 1)); to = D.toISO(new Date(a.getFullYear(), a.getMonth() + 3, 0)); label = MON[a.getMonth()] + ' – ' + MON[(a.getMonth() + 2) % 12] + ' ' + D.parseISO(to).getFullYear(); }
    h += '<div class="navrow"><button class="btn" data-nav="-1" aria-label="Previous">‹</button><div class="lbl">' + esc(label) + '</div><div><button class="btn small" data-nav="0">Today</button> <button class="btn" data-nav="1" aria-label="Next">›</button></div></div>';
    const overdue = ctx.sortUrgent(s.tasks.filter(t => !D.isDaily(t) && ['red', 'yellow'].includes(ctx.statusOf(t).status)));
    if (overdue.length) {
      const showAll = ui.showAllOverdue || overdue.length <= 3, list = showAll ? overdue : overdue.slice(0, 3);
      h += '<h2 class="section">Overdue now <span>' + overdue.length + '</span></h2><div class="card">' + list.map(t => taskCard(ctx, t)).join('') +
        (overdue.length > 3 ? '<button class="more" data-moreoverdue="1">' + (showAll ? 'Show fewer' : 'Show all ' + overdue.length + ' overdue') + '</button>' : '') + '</div>';
    }
    const occ = [];
    for (const t of s.tasks) {
      const r = ctx.statusOf(t);
      for (const o of D.occurrences(t, ctx.assetOf(t), from, to, ctx.opts())) {
        if (r.status === 'red' || r.status === 'yellow') { if (o.first || !D.isRule(t)) continue; } // overdue interval tasks re-plan from their completion, so don't project them
        occ.push({ t, date: o.date, first: o.first });
      }
    }
    occ.sort((x, y) => x.date < y.date ? -1 : x.date > y.date ? 1 : x.t.title.localeCompare(y.t.title));
    const row = o => o.first ? taskCard(ctx, o.t, { rightText: fmt(o.date) }) : taskCard(ctx, o.t, { future: true, rightText: fmt(o.date), noCheck: true });
    const block = (title, list, hi) => '<div class="card day"><div class="day-h' + (hi ? ' today' : '') + '"><span>' + title + '</span><span>' + (list.length || '') + '</span></div>' + (list.length ? list.map(row).join('') : '<div class="none">—</div>') + '</div>';
    if (ui.schedMode === 'week') {
      h += '<h2 class="section">Schedule <span class="small muted" style="text-transform:none;letter-spacing:0">Daily AM/PM routine is on the Today tab</span></h2>';
      for (let i = 0; i < 7; i++) { const d = D.addDays(from, i); h += block(fmtDay(d) + (d === today ? ' · Today' : ''), occ.filter(o => o.date === d), d === today); }
    } else if (ui.schedMode === 'month') {
      const first = D.parseISO(from), start = new Date(first); start.setDate(1 - first.getDay());
      h += '<div class="card"><div class="cal">' + WD.map(w => '<div class="wd">' + w[0] + '</div>').join('');
      for (let i = 0; i < 42; i++) {
        const d = new Date(start); d.setDate(start.getDate() + i); const iso = D.toISO(d);
        if (i % 7 === 0 && iso > to) break;
        const list = occ.filter(o => o.date === iso);
        h += '<button class="c' + (iso < from || iso > to ? ' out' : '') + (iso === today ? ' today' : '') + (iso === ui.selDay ? ' sel' : '') + '" data-day="' + iso + '"><span class="num">' + d.getDate() + '</span><span class="dots">' + list.slice(0, 6).map(o => '<i class="dot ' + (o.first ? ctx.statusOf(o.t).status : 'future') + '"></i>').join('') + '</span></button>';
      }
      h += '</div></div>';
      const sel = ui.selDay && ui.selDay >= from && ui.selDay <= to;
      const list = sel ? occ.filter(o => o.date === ui.selDay) : occ;
      h += '<h2 class="section">' + (sel ? fmtDay(ui.selDay) : 'This month') + ' <span>' + list.length + '</span></h2>' + card(list.map(row), 'Nothing scheduled.');
    } else {
      // grouped by month
      for (let m = 0; m < 3; m++) {
        const ms = D.toISO(new Date(a.getFullYear(), a.getMonth() + m, 1)), me = D.toISO(new Date(a.getFullYear(), a.getMonth() + m + 1, 0));
        const md = D.parseISO(ms);
        h += block(MONTHS[md.getMonth()] + ' ' + md.getFullYear(), occ.filter(o => o.date >= ms && o.date <= me), today >= ms && today <= me);
      }
    }
    const meterOnly = s.tasks.filter(t => t.schedule.type === 'meter' && ['green', 'soon'].includes(ctx.statusOf(t).status));
    if (meterOnly.length) h += '<h2 class="section">Meter-based (no calendar date)</h2>' + card(meterOnly.map(t => taskCard(ctx, t)), '');
    return h + legend();
  }

  function history(ctx) {
    const all = [];
    let routineCount = 0;
    for (const t of ctx.state.tasks) for (const e of t.history) { if (D.isDaily(t)) { routineCount++; continue; } all.push({ t, e }); }
    all.sort((x, y) => x.e.date < y.e.date ? 1 : x.e.date > y.e.date ? -1 : 0);
    const total = all.reduce((s, x) => s + (Number(x.e.cost) || 0), 0);
    let h = '<h2 class="section">Completions <span>' + all.length + (total ? ' · ' + money(total) : '') + '</span></h2>';
    if (routineCount) h += '<p class="small muted lead2">' + routineCount + ' daily routine check-off' + (routineCount === 1 ? '' : 's') + ' not listed here (see each item’s streak on the Today tab).</p>';
    let lastMonth = '';
    if (!all.length) return h + card([], 'Nothing completed yet. Tap ✓ on a task to log it.');
    const rows = [];
    for (const { t, e } of all) {
      const a = ctx.assetOf(t) || {};
      const mk = e.date.slice(0, 7);
      if (mk !== lastMonth) { const d = D.parseISO(e.date); rows.push('<div class="day-h"><span>' + MONTHS[d.getMonth()] + ' ' + d.getFullYear() + '</span></div>'); lastMonth = mk; }
      rows.push('<div class="row flat" data-open="' + t.id + '"><div class="ico">' + esc(a.icon) + '</div><div class="main"><div class="title">' + esc(t.title) + '</div><div class="sub">' + esc([a.name, e.meter != null ? D.fmtNum(e.meter) + ' ' + short(unitOf(a)) : '', e.notes].filter(Boolean).join(' · ')) + '</div></div><div class="right"><div>' + fmt(e.date) + '</div><div class="muted small">' + money(e.cost) + '</div></div></div>');
    }
    return h + '<div class="card">' + rows.join('') + '</div>';
  }

  function settings(ctx) {
    const s = ctx.state, n = s.tasks.length, hist = s.tasks.reduce((x, t) => x + t.history.length, 0);
    const theme = s.settings.theme;
    return '<h2 class="section">Status thresholds</h2><div class="card">' +
      '<div class="settings-row"><div>Due-soon window<div class="small muted">Days before the due date</div></div><input type="number" min="0" inputmode="numeric" id="setSoon" value="' + esc(s.settings.dueSoonDays) + '"></div>' +
      '<div class="settings-row"><div>Due-soon meter<div class="small muted">% of meter interval remaining</div></div><input type="number" min="0" max="100" inputmode="numeric" id="setSoonPct" value="' + esc(s.settings.dueSoonMeterPct) + '"></div>' +
      '<div class="proc small muted">Next due is always computed from the last actual completion. Yellow = past due, still within the task’s grace window; red = past grace. Default grace is 25% of the time interval (max 14 days) and 10% of the meter interval. You can override it on each task.</div></div>' +
      '<h2 class="section">Appearance</h2><div class="card"><div class="settings-row"><div>Theme</div><div class="seg mini">' + [['dark', 'Navy'], ['light', 'Light'], ['auto', 'Auto']].map(([k, l]) => '<button data-theme="' + k + '" class="' + (theme === k ? 'on' : '') + '">' + l + '</button>').join('') + '</div></div></div>' +
      '<h2 class="section">Backup</h2><div class="card">' +
      '<div class="settings-row"><div>Export backup<div class="small muted">' + s.assets.length + ' assets · ' + n + ' tasks · ' + hist + ' completions</div></div><button class="btn primary small" id="exportBtn">Export JSON</button></div>' +
      '<div class="settings-row"><div>Import backup<div class="small muted">Replaces data on this device</div></div><button class="btn small" id="importBtn">Import JSON</button></div></div>' +
      '<h2 class="section">Data</h2><div class="card">' +
      '<div class="settings-row"><div>Add starter set<div class="small muted">Challenger, house, health, Daxter, bills (adds a second copy of anything you still have)</div></div><button class="btn small" id="starterBtn">Add</button></div>' +
      '<div class="settings-row"><div>Erase everything</div><button class="btn danger small" id="resetBtn">Erase</button></div></div>' +
      '<p class="small muted center">Your data stays on this device. Export a backup now and then.<br>' + D.APP_NAME + ' v' + D.APP_VERSION + '</p>';
  }

  root.LSUI = { todayView, todayModel, esc, fmt, fmtDay, money, short, relText, taskCard, dashboard, assets, assetDetail, taskDetail, schedule, history, settings, group };
})(window);
