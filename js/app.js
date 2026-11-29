/* UnFukt app controller: state, modals, events. */
(function () {
  'use strict';
  const D = window.LSData, U = window.LSUI, esc = U.esc;
  let state = D.load(localStorage);
  const ui = { tab: 'dashboard', schedMode: 'week', anchor: D.todayISO(), selDay: null, sheet: null, filter: null, showDaily: false, quarter: null, selAsset: null, treeOpen: new Set(), drawer: false };

  const ctx = {
    get state() { return state; }, ui,
    assetOf: t => state.assets.find(a => a.id === t.assetId),
    opts: () => ({ dueSoonDays: state.settings.dueSoonDays, dueSoonMeterPct: state.settings.dueSoonMeterPct }),
    statusOf: t => D.computeStatus(t, ctx.assetOf(t), ctx.opts()),
    sortUrgent: list => list.map(t => ({ t, r: ctx.statusOf(t) })).sort((a, b) => (D.RANK[b.r.status] - D.RANK[a.r.status]) || ((a.r.daysLeft ?? 1e9) - (b.r.daysLeft ?? 1e9))).map(x => x.t)
  };
  const $ = s => document.querySelector(s);
  const save = () => D.save(localStorage, state);
  function commit(msg) { save(); render(); refreshSheet(); if (msg) toast(msg); }
  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => { t.hidden = true; }, 2400); }
  function applyTheme() { document.documentElement.dataset.theme = state.settings.theme || 'dark'; }

  function render() {
    applyTheme();
    const today = D.todayISO();
    $('#todayLabel').textContent = U.fmtDay(today) + ', ' + D.parseISO(today).getFullYear();
    document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === ui.tab));
    const paneTab = ui.tab === 'assets' || ui.tab === 'schedule';
    document.body.dataset.view = ui.tab; document.body.classList.toggle('has-pane', paneTab);
    if (!paneTab) ui.drawer = false;
    document.body.classList.toggle('drawer-open', !!ui.drawer);
    $('#pane').innerHTML = paneTab ? '<div class="pane-h"><span>' + (ui.tab === 'assets' ? 'Equipment index' : 'Filter schedule') + '</span><button class="btn ghost small" data-closedrawer="1" aria-label="Close">✕</button></div>' + U.tree(ctx, ui.tab === 'assets' ? 'assets' : 'filter') : '';
    const v = $('#view');
    v.innerHTML = ui.tab === 'dashboard' ? U.dashboard(ctx) : ui.tab === 'today' ? U.todayView(ctx) : ui.tab === 'assets' ? U.assets(ctx) : ui.tab === 'schedule' ? U.schedule(ctx) : ui.tab === 'history' ? U.history(ctx) : U.settings(ctx);
    // Quarter grid: bring the current week into view (with two weeks of context) instead of always starting at week 1.
    const qw = v.querySelector('.q-wrap'), qt = qw && qw.querySelector('th.q-wk.today'), qm = qw && qw.querySelector('thead th.mrc');
    if (qt && qm) qw.scrollLeft = Math.max(0, qt.offsetLeft - qm.offsetWidth - 2 * qt.offsetWidth);
    $('#fab').hidden = ui.tab === 'settings' || ui.tab === 'history' || ui.tab === 'today';
  }

  // ---------- sheets (modals) with a small back-stack ----------
  // ui.sheet = descriptor of the open sheet: ['asset', id] | ['task', id] | ['baseline'] | ['form'].
  // Opening a sheet on top of a detail view pushes that view; Cancel/Done/Save goes back to it.
  ui.stack = [];
  const isView = d => d && ['task', 'baseline'].includes(d[0]);
  function openSheet(html, desc, replace) {
    if (!replace && isView(ui.sheet)) ui.stack.push(ui.sheet);
    const s = $('#sheet'); s.innerHTML = '<div class="grab"></div>' + html; s.hidden = false; $('#sheetBackdrop').hidden = false;
    if (!replace) s.scrollTop = 0;
    ui.sheet = desc || ['form']; document.body.classList.add('locked');
  }
  function hideSheet() { $('#sheet').hidden = true; $('#sheetBackdrop').hidden = true; $('#sheet').innerHTML = ''; ui.sheet = null; document.body.classList.remove('locked'); }
  function closeSheet() { ui.stack = []; hideSheet(); }
  function back() { const prev = ui.stack.pop(); hideSheet(); if (prev) reopen(prev); }
  function reopen(d) {
    if (d[0] === 'task' && state.tasks.some(t => t.id === d[1])) openTask(d[1]);
    else if (d[0] === 'baseline') openBaseline();
    else back();
  }
  function refreshSheet() { if (!isView(ui.sheet)) return; const y = $('#sheet').scrollTop, d = ui.sheet;
    if (d[0] === 'task') { const t = state.tasks.find(x => x.id === d[1]); if (!t) return back(); openSheet(U.taskDetail(ctx, t), d, true); }
    else openBaseline(true);
    $('#sheet').scrollTop = y; }
  const head = (t, done) => '<div class="sheet-h"><h3>' + esc(t) + '</h3><button class="btn small" type="button" data-close="1">' + (done ? 'Done' : 'Cancel') + '</button></div>';
  /** Assets are pages now (SKED-style index + detail), not sheets. */
  function openAsset(id) {
    const a = state.assets.find(x => x.id === id); if (!a) return;
    closeSheet(); ui.tab = 'assets'; ui.selAsset = id; ui.drawer = false;
    ui.treeOpen.delete('-g:' + a.group); ui.treeOpen.add('a:' + id);
    render(); window.scrollTo(0, 0);
  }
  function setDrawer(open) { ui.drawer = open; document.body.classList.toggle('drawer-open', open); }
  function openTask(id) { const t = state.tasks.find(x => x.id === id); if (t) openSheet(U.taskDetail(ctx, t), ['task', id]); }
  const child = h => openSheet(h);

  function openComplete(id) {
    const t = state.tasks.find(x => x.id === id), a = ctx.assetOf(t) || {};
    const base = !t.lastCompletedAt;
    let h = head(base ? 'When was this last done?' : 'Mark complete') + '<p class="small muted lead">' + esc(a.icon + ' ' + a.name + ' — ' + t.title) + '</p><form id="completeForm">' +
      '<label class="field"><span>Date completed</span><input type="date" name="date" required value="' + D.todayISO() + '" max="' + D.addDays(D.todayISO(), 1) + '"></label>';
    if (a.meter) h += '<label class="field"><span>Meter reading (' + esc(a.meter.unit) + ')</span><input type="number" min="0" inputmode="numeric" name="meter" value="' + esc(a.meter.value ?? '') + '"><div class="hint">Defaults to the current reading. Use the reading when it was done.</div></label>';
    h += '<label class="field"><span>Cost ($)</span><input type="number" step="0.01" min="0" inputmode="decimal" name="cost" placeholder="optional"></label>' +
      '<label class="field"><span>Notes</span><textarea name="notes" placeholder="optional: shop, parts, findings"></textarea></label>' +
      '<button class="btn primary block" type="submit">✓ Record completion</button></form>';
    child(h);
    $('#completeForm').addEventListener('submit', e => {
      e.preventDefault(); const f = new FormData(e.target);
      D.complete(t, a, { date: f.get('date'), meter: f.get('meter'), cost: f.get('cost'), notes: f.get('notes').trim() });
      const r = ctx.statusOf(t); back(); commit(); toast(t.schedule.type === 'one_time' ? 'Completed' : 'Logged · next due ' + (r.nextDue ? U.fmt(r.nextDue, true) : r.dueMeter != null ? D.fmtNum(r.dueMeter) + ' ' + U.short(a.meter.unit) : '—'));
    });
  }

  function openMeter(id) {
    const a = state.assets.find(x => x.id === id);
    const h = head('Update meter') + '<p class="small muted lead">' + esc(a.icon + ' ' + a.name) + ' · current ' + D.fmtNum(a.meter.value || 0) + ' ' + esc(a.meter.unit) + '</p><form id="meterForm">' +
      '<label class="field"><span>New reading (' + esc(a.meter.unit) + ')</span><input type="number" min="0" inputmode="numeric" name="value" required value="' + esc(a.meter.value ?? '') + '"></label>' +
      '<label class="field"><span>Date</span><input type="date" name="date" value="' + D.todayISO() + '"></label>' +
      '<button class="btn primary block" type="submit">Save reading</button></form>';
    child(h);
    $('#meterForm').addEventListener('submit', e => {
      e.preventDefault(); const f = new FormData(e.target), v = Number(f.get('value'));
      if (v < (Number(a.meter.value) || 0) && !confirm('That is lower than the current reading. Save anyway?')) return;
      D.setMeter(a, v, f.get('date')); back(); commit('Meter updated · meter tasks recalculated');
    });
  }

  const opt = (v, l, sel) => '<option value="' + esc(v) + '"' + (String(v) === String(sel) ? ' selected' : '') + '>' + esc(l) + '</option>';
  function openAssetForm(id) {
    const a = id ? state.assets.find(x => x.id === id) : { name: '', group: 'home', icon: '', location: '', status: 'active', meter: null, notes: '' };
    let h = head(id ? 'Edit asset' : 'New asset') + '<form id="assetForm">' +
      '<div class="grid3 icon-name"><label class="field"><span>Icon</span><input name="icon" value="' + esc(a.icon) + '" maxlength="4" placeholder="🔧" class="center"></label>' +
      '<label class="field"><span>Name</span><input name="name" id="assetName" required value="' + esc(a.name) + '" placeholder="e.g. Car, Daxter, Electric bill"></label>' +
      '<label class="field"><span>Code</span><input name="code" id="assetCode" class="mono center" maxlength="5" autocapitalize="characters" value="' + esc(a.code || '') + '" placeholder="' + esc(D.suggestCode(a)) + '"></label></div>' +
      '<p class="hint">Code: 2–5 letters/digits, used in MRC codes like <span class="code xs">' + esc((a.code || D.suggestCode(a)) + ' M-1') + '</span>. Leave blank to auto-generate.</p>' +
      '<div class="grid2"><label class="field"><span>Group</span><select name="group">' + D.GROUPS.map(g => opt(g.id, g.icon + ' ' + g.name, a.group)).join('') + '</select></label>' +
      '<label class="field"><span>Status</span><select name="status">' + Object.entries(D.ASSET_STATUS).map(([k, l]) => opt(k, l, a.status)).join('') + '</select></label></div>' +
      '<label class="field"><span>Location</span><input name="location" value="' + esc(a.location) + '" placeholder="optional"></label>' +
      '<div class="grid2"><label class="field"><span>Meter</span><select name="meterUnit">' + opt('', 'None', a.meter ? a.meter.unit : '') + D.METER_UNITS.map(u => opt(u, u[0].toUpperCase() + u.slice(1), a.meter ? a.meter.unit : '')).join('') + '</select></label>' +
      '<label class="field"><span>Current reading</span><input type="number" min="0" name="meterValue" inputmode="numeric" value="' + esc(a.meter ? a.meter.value : '') + '"></label></div>' +
      '<p class="hint">Laid Up and Retired pause scheduling for this asset’s tasks.</p>' +
      '<label class="field"><span>Notes</span><textarea name="notes" placeholder="VIN, policy #, vet phone…">' + esc(a.notes) + '</textarea></label>' +
      '<button class="btn primary block" type="submit">Save asset</button>' +
      (id ? '<div class="actions"><button type="button" class="btn danger" data-delasset="' + id + '">Delete asset</button></div>' : '') + '</form>';
    child(h);
    $('#assetName').addEventListener('input', e => { $('#assetCode').placeholder = D.suggestCode({ name: e.target.value, group: $('#assetForm [name=group]').value }); });
    $('#assetForm').addEventListener('submit', e => {
      e.preventDefault(); const f = new FormData(e.target), unit = f.get('meterUnit'), mv = f.get('meterValue');
      const want = D.cleanCode(f.get('code'));
      if (f.get('code').trim() && want.length < 2) { alert('Code needs 2–5 letters or digits.'); return; }
      if (want && state.assets.some(x => x !== a && x.code === want)) { alert('Code ' + want + ' is already used by ' + state.assets.find(x => x !== a && x.code === want).name + '.'); return; }
      Object.assign(a, { name: f.get('name').trim(), icon: f.get('icon').trim() || U.group(f.get('group')).icon, group: f.get('group'), status: f.get('status'), location: f.get('location').trim(), notes: f.get('notes') });
      if (!unit) a.meter = null;
      else { const before = a.meter ? a.meter.value : null; a.meter = Object.assign(a.meter || { log: [] }, { unit }); if (mv !== '' && Number(mv) !== before) D.setMeter(a, mv); else a.meter.value = before ?? 0; }
      if (!id) { a.id = D.uid(); state.assets.push(a); }
      a.code = D.uniqueCode(state, a, want || (id && a.code) || '');
      D.ensureCodes(state);
      back(); if (!id) openAsset(a.id); commit(id ? 'Asset saved' : 'Asset added');
    });
  }

  function openTaskForm(id, assetId) {
    if (!state.assets.length) { toast('Add an asset first'); return openAssetForm(); }
    const t = id ? state.tasks.find(x => x.id === id) : { assetId: assetId || state.assets[0].id, title: '', description: '', priority: 'normal', estMinutes: null, estCost: null, tools: '', steps: '', schedule: { type: 'time', every: 1, unit: 'month', meterEvery: null, dueDate: null }, graceDays: null, graceMeter: null, startDate: null, lastCompletedAt: null, lastCompletedMeter: null, history: [] };
    const s = t.schedule;
    const assetOpts = D.GROUPS.map(g => { const l = state.assets.filter(a => a.group === g.id); return l.length ? '<optgroup label="' + esc(g.name) + '">' + l.map(a => opt(a.id, a.icon + ' ' + a.name, t.assetId)).join('') + '</optgroup>' : ''; }).join('');
    let h = head(id ? 'Edit task' : 'New task') + '<form id="taskForm" data-type="' + s.type + '">' +
      '<label class="field"><span>Asset</span><select name="assetId">' + assetOpts + '</select></label>' +
      '<label class="field"><span>Title</span><input name="title" required value="' + esc(t.title) + '" placeholder="e.g. Oil & filter change"></label>' +
      '<div class="grid2"><label class="field"><span>Schedule type</span><select name="type" id="schedType">' + Object.entries(D.SCHED_TYPES).map(([k, l]) => opt(k, l, s.type)).join('') + '</select></label>' +
      '<label class="field"><span>Priority</span><select name="priority">' + D.PRIORITIES.map(p => opt(p, p[0].toUpperCase() + p.slice(1), t.priority)).join('') + '</select></label></div>' +
      '<div class="grid2 only-time"><label class="field"><span>Every</span><input type="number" min="1" name="every" value="' + esc(s.every || 1) + '" inputmode="numeric"></label>' +
      '<label class="field"><span>Unit</span><select name="unit">' + ['day', 'week', 'month', 'year'].map(u => opt(u, u[0].toUpperCase() + u.slice(1) + 's', s.unit)).join('') + '</select></label></div>' +
      '<label class="field only-meter"><span>Every (meter units)</span><input type="number" min="1" name="meterEvery" value="' + esc(s.meterEvery ?? '') + '" inputmode="numeric" placeholder="e.g. 8000"><div class="hint">Asset needs a meter (set one in Edit asset).</div></label>' +
      '<div class="field only-weekdays"><span>On these days</span><div class="chips">' + [1, 2, 3, 4, 5, 6, 0].map(i => '<label class="chip"><input type="checkbox" name="days" value="' + i + '"' + ((s.days || []).includes(i) ? ' checked' : '') + '><span>' + D.WD[i] + '</span></label>').join('') + '</div></div>' +
      '<div class="grid2 only-nweekly"><label class="field"><span>Every (weeks)</span><input type="number" min="1" max="12" name="nEvery" value="' + esc(s.type === 'nweekly' ? s.every : 2) + '" inputmode="numeric"></label>' +
      '<label class="field"><span>On</span><select name="day">' + [1, 2, 3, 4, 5, 6, 0].map(i => opt(i, D.WD[i], s.day ?? 3)).join('') + '</select></label></div>' +
      '<div class="grid2 only-nweekly"><label class="field"><span>Week 1 / Week A starts</span><input type="date" name="anchor" value="' + esc(s.anchor || D.mondayOf(D.todayISO())) + '"></label>' +
      '<label class="field"><span>This task’s week</span><select name="weekOffset">' + Array.from({ length: 12 }, (_, i) => opt(i, 'Week ' + (i + 1) + (i < 2 ? ' (' + 'AB'[i] + ')' : ''), s.weekOffset || 0)).join('') + '</select></label></div>' +
      '<div class="field only-months"><span>In these months (due by month end)</span><div class="chips">' + D.MON3.map((m, i) => '<label class="chip"><input type="checkbox" name="months" value="' + i + '"' + ((s.months || []).includes(i) ? ' checked' : '') + '><span>' + m + '</span></label>').join('') + '</div></div>' +
      '<div class="grid2 only-routine"><label class="field"><span>Today checklist</span><select name="slot">' + opt('', 'Not on checklist', t.routine && t.routine.slot || '') + opt('am', 'AM routine', t.routine && t.routine.slot) + opt('pm', 'PM routine', t.routine && t.routine.slot) + '</select></label>' +
      '<label class="field"><span>Checklist section</span><input name="section" value="' + esc(t.routine && t.routine.section || '') + '" placeholder="e.g. Kitchen"></label></div>' +
      '<label class="field only-once"><span>Due date</span><input type="date" name="dueDate" value="' + esc(s.dueDate || '') + '"></label>' +
      '<div class="grid2"><label class="field"><span>Last completed</span><input type="date" name="lastCompletedAt" value="' + esc(t.lastCompletedAt || '') + '"></label>' +
      '<label class="field only-meter"><span>Meter at last completion</span><input type="number" min="0" name="lastCompletedMeter" value="' + esc(t.lastCompletedMeter ?? '') + '" inputmode="numeric"></label>' +
      '<label class="field only-start"><span>First due / start date</span><input type="date" name="startDate" value="' + esc(t.startDate || '') + '"></label></div>' +
      '<div class="grid2"><label class="field"><span>Grace days</span><input type="number" min="0" name="graceDays" value="' + esc(t.graceDays ?? '') + '" placeholder="auto" inputmode="numeric"></label>' +
      '<label class="field only-meter"><span>Grace (meter)</span><input type="number" min="0" name="graceMeter" value="' + esc(t.graceMeter ?? '') + '" placeholder="auto: 10%" inputmode="numeric"></label></div>' +
      '<div class="grid2"><label class="field"><span>Est. minutes</span><input type="number" min="0" name="estMinutes" value="' + esc(t.estMinutes ?? '') + '" inputmode="numeric"></label>' +
      '<label class="field"><span>Est. cost ($)</span><input type="number" min="0" step="0.01" name="estCost" value="' + esc(t.estCost ?? '') + '" inputmode="decimal"></label></div>' +
      '<label class="field"><span>Tools / parts</span><input name="tools" value="' + esc(t.tools) + '"></label>' +
      '<label class="field"><span>Description</span><textarea name="description">' + esc(t.description) + '</textarea></label>' +
      '<label class="field"><span>Procedure steps (one per line)</span><textarea name="steps" rows="4">' + esc(t.steps) + '</textarea></label>' +
      '<button class="btn primary block" type="submit">Save task</button>' +
      (id ? '<div class="actions"><button type="button" class="btn danger" data-deltask="' + id + '">Delete task</button></div>' : '') + '</form>';
    child(h);
    const form = $('#taskForm');
    $('#schedType').addEventListener('change', e => { form.dataset.type = e.target.value; });
    form.addEventListener('submit', e => {
      e.preventDefault(); const f = new FormData(form);
      const num = k => { const v = f.get(k); return v === '' || v == null ? null : Number(v); };
      const type = f.get('type');
      const asset = state.assets.find(a => a.id === f.get('assetId'));
      if ((type === 'meter' || type === 'hybrid') && !(asset && asset.meter)) { alert('This asset has no meter. Add one in Edit asset first, or use a time schedule.'); return; }
      if ((type === 'meter' || type === 'hybrid') && !num('meterEvery')) { alert('Enter the meter interval.'); return; }
      const days = f.getAll('days').map(Number), months = f.getAll('months').map(Number);
      if (type === 'weekdays' && !days.length) { alert('Pick at least one day.'); return; }
      if (type === 'months' && !months.length) { alert('Pick at least one month.'); return; }
      Object.assign(t, { assetId: f.get('assetId'), title: f.get('title').trim(), priority: f.get('priority'), estMinutes: num('estMinutes'), estCost: num('estCost'), tools: f.get('tools').trim(), description: f.get('description'), steps: f.get('steps'),
        graceDays: num('graceDays'), graceMeter: num('graceMeter'), startDate: f.get('startDate') || null, lastCompletedAt: f.get('lastCompletedAt') || null, lastCompletedMeter: num('lastCompletedMeter'),
        schedule: { type, every: type === 'nweekly' ? Math.max(1, num('nEvery') || 1) : Math.max(1, num('every') || 1), unit: f.get('unit'), meterEvery: num('meterEvery'), dueDate: f.get('dueDate') || null,
          days, months, day: num('day'), anchor: f.get('anchor') || null, weekOffset: num('weekOffset') || 0 } });
      t.routine = f.get('slot') ? { slot: f.get('slot'), section: f.get('section').trim(), order: (t.routine && t.routine.order) || 50 } : null;
      // calendar-rule tasks schedule from today if no start/last-done is given (no baseline needed)
      if (D.isRule(t) && !t.startDate && !t.lastCompletedAt) t.startDate = D.todayISO();
      if (t.schedule.type === 'nweekly' && (t.schedule.weekOffset || 0) >= t.schedule.every) t.schedule.weekOffset = 0;
      if (!id) { t.id = D.uid(); state.tasks.push(t); }
      D.ensureCodes(state);
      back(); if (!id) openTask(t.id); commit(id ? 'Task saved' : 'Task added');
    });
  }

  function openBaseline(refresh) {
    const list = state.tasks.filter(t => ctx.statusOf(t).status === 'baseline');
    openSheet(head('Set baselines', true) + '<p class="small muted lead">Tap ✓ and enter when each was last done (an estimate is fine). For car tasks, enter the mileage then too. Remove any you don’t need from the Assets tab.</p><div class="card">' + (list.length ? list.map(t => U.taskCard(ctx, t)).join('') : '<div class="empty">All set!</div>') + '</div>', ['baseline'], refresh);
  }
  function openAddMenu() {
    child(head('Add') + '<div class="actions col"><button class="btn block" data-newasset="1">🔧 New asset<br><span class="small muted">Car, appliance, pet, bill…</span></button><button class="btn block" data-newtask="">✓ New task<br><span class="small muted">A recurring requirement on an asset</span></button></div>');
  }

  /** Today checklist: tap to check off (completion dated today), tap again to undo. */
  function toggleToday(id) {
    const t = state.tasks.find(x => x.id === id); if (!t) return;
    const today = D.todayISO();
    if (t.history.some(h => h.date === today)) { D.uncomplete(t, today); commit(); return; }
    D.complete(t, ctx.assetOf(t), { date: today });
    commit();
    if (!D.isDaily(t)) toast('Done · next ' + U.fmt(ctx.statusOf(t).nextDue));
  }

  // ---------- backup ----------
  function exportJSON() {
    const blob = new Blob([JSON.stringify(Object.assign({ app: D.APP_NAME, appVersion: D.APP_VERSION, exportedAt: new Date().toISOString() }, (({ _lastMigration, ...rest }) => rest)(state)), null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'unfukt-backup-' + D.todayISO() + '.json';
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); toast('Backup exported');
  }
  function importJSON(file) {
    const r = new FileReader();
    r.onload = () => {
      try {
        const s = JSON.parse(r.result);
        // accepts UnFukt backups and older LifeSKED (v1) backups
        if (!Array.isArray(s.assets) || !Array.isArray(s.tasks)) throw new Error('This is not an UnFukt / LifeSKED backup.');
        if (!confirm('Replace current data with ' + s.assets.length + ' assets and ' + s.tasks.length + ' tasks from this backup?')) return;
        delete s.app; delete s.appVersion; delete s.exportedAt;
        const ns = D.normalize(s), rep = D.migrate(ns);
        state = ns; commit('Backup imported' + (rep.applied.length ? ' · updated to the current schedule' : ''));
      } catch (e) { alert('Import failed: ' + e.message); }
    };
    r.readAsText(file);
  }

  // ---------- events ----------
  document.addEventListener('click', e => {
    const el = e.target.closest('button, [data-open], [data-asset], [data-day], [data-twist], [data-selasset], [data-filter], #sheetBackdrop, #paneBackdrop'); if (!el) return;
    const d = el.dataset;
    if (el.id === 'sheetBackdrop') return closeSheet();
    if (el.id === 'paneBackdrop' || d.closedrawer) return setDrawer(false);
    if (d.close) return back();
    if (d.drawer) return setDrawer(!ui.drawer);
    if (d.twist) { if (ui.treeOpen.has(d.twist)) ui.treeOpen.delete(d.twist); else ui.treeOpen.add(d.twist); return render(); }
    if (d.selasset) { ui.selAsset = d.selasset; ui.treeOpen.add('a:' + d.selasset); ui.drawer = false; render(); window.scrollTo(0, 0); return; }
    if (d.filter !== undefined) { const [k, v] = d.filter.split(':'); ui.filter = !d.filter ? null : k === 'a' ? { a: v } : { g: v }; ui.drawer = false; return render(); }
    if (d.showdaily) { ui.showDaily = !ui.showDaily; return render(); }
    if (d.more) { ui[d.more] = !ui[d.more]; return render(); }
    if (d.qnav !== undefined) { const n = Number(d.qnav), cur = ui.quarter || U.quarterOf(D.todayISO()); if (n === 0) ui.quarter = null; else { const k = cur.y * 4 + cur.q + n; ui.quarter = { y: Math.floor(k / 4), q: k % 4 }; } return render(); }
    if (el.classList.contains('tab')) { if (d.tab === 'assets' && ui.tab === 'assets') ui.selAsset = null; ui.tab = d.tab; closeSheet(); render(); window.scrollTo(0, 0); return; }
    if (d.toggle) return toggleToday(d.toggle);
    if (d.moreoverdue) { ui.showAllOverdue = !ui.showAllOverdue; return render(); }
    if (d.tabgo) { ui.tab = d.tabgo; closeSheet(); render(); window.scrollTo(0, 0); return; }
    if (d.complete) { const t = state.tasks.find(x => x.id === d.complete); if (t && D.isDaily(t)) return toggleToday(t.id); return openComplete(d.complete); }
    if (d.open) return openTask(d.open);
    if (d.asset) return openAsset(d.asset);
    if (d.edittask) return openTaskForm(d.edittask);
    if (d.editasset) return openAssetForm(d.editasset);
    if (d.meter) return openMeter(d.meter);
    if (d.newasset) { if (ui.sheet && ui.sheet[0] === 'form') hideSheet(); return openAssetForm(); }
    if ('newtask' in d) { if (ui.sheet && ui.sheet[0] === 'form') hideSheet(); return openTaskForm(null, d.newtask || null); }
    if (d.deltask) { if (confirm('Delete this task and its history?')) { const t = state.tasks.find(x => x.id === d.deltask); state.tasks = state.tasks.filter(x => x.id !== d.deltask); back(); commit('Task deleted'); } return; }
    if (d.delasset) { const n = state.tasks.filter(t => t.assetId === d.delasset).length; if (confirm('Delete this asset' + (n ? ' and its ' + n + ' task(s)' : '') + '?')) { state.assets = state.assets.filter(a => a.id !== d.delasset); state.tasks = state.tasks.filter(t => t.assetId !== d.delasset); if (ui.selAsset === d.delasset) ui.selAsset = null; if (ui.filter && ui.filter.a === d.delasset) ui.filter = null; back(); commit('Asset deleted'); } return; }
    if (d.delhist) { const [tid, hid] = d.delhist.split('|'), t = state.tasks.find(x => x.id === tid); if (t && confirm('Delete this history entry?')) { t.history = t.history.filter(x => x.id !== hid); D.recalcFromHistory(t); commit('Entry deleted'); } return; }
    if (d.mode) { ui.schedMode = d.mode; ui.selDay = null; ui.anchor = D.todayISO(); ui.quarter = null; return render(); }
    if (d.nav !== undefined) {
      const n = Number(d.nav);
      if (n === 0) ui.anchor = D.todayISO();
      else if (ui.schedMode === 'week') ui.anchor = D.addDays(D.mondayOf(ui.anchor), 7 * n);
      else ui.anchor = D.addInterval(ui.anchor.slice(0, 8) + '01', ui.schedMode === 'month' ? n : 3 * n, 'month');
      ui.selDay = null; return render();
    }
    if (d.day) { ui.selDay = ui.selDay === d.day ? null : d.day; return render(); }
    if (d.baseline) return openBaseline();
    if (d.jump) { const t = document.getElementById(d.jump); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    if (d.theme) { state.settings.theme = d.theme; return commit(); }
    if (el.id === 'fab') return ui.tab === 'assets' || ui.tab === 'dashboard' ? openAddMenu() : openTaskForm();
    if (el.id === 'exportBtn') return exportJSON();
    if (el.id === 'importBtn') return $('#importFile').click();
    if (el.id === 'starterBtn') { const s = D.buildSeed(); state.assets.push(...s.assets); state.tasks.push(...s.tasks); D.ensureCodes(state); return commit('Starter set added'); }
    if (el.id === 'resetBtn') { if (confirm('Erase all assets, tasks, and history on this device? Export a backup first if unsure.')) { state = D.blank(); commit('All data erased'); } return; }
  });
  document.addEventListener('change', e => {
    if (e.target.id === 'importFile' && e.target.files[0]) { importJSON(e.target.files[0]); e.target.value = ''; }
    if (e.target.id === 'setSoon') { state.settings.dueSoonDays = Math.max(0, Number(e.target.value) || 0); commit('Saved'); }
    if (e.target.id === 'setSoonPct') { state.settings.dueSoonMeterPct = Math.min(100, Math.max(0, Number(e.target.value) || 0)); commit('Saved'); }
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeSheet(); setDrawer(false); } });
  // swipe: from the left edge opens the index drawer; swiping the drawer left closes it; swiping the week grid changes week
  let sw = null;
  document.addEventListener('touchstart', e => { const p = e.touches[0]; sw = { x: p.clientX, y: p.clientY, edge: p.clientX < 22 && document.body.classList.contains('has-pane'), inPane: !!e.target.closest('#pane'), grid: e.target.closest('[data-swipe]') }; }, { passive: true });
  document.addEventListener('touchend', e => {
    if (!sw) return; const p = e.changedTouches[0], dx = p.clientX - sw.x, dy = Math.abs(p.clientY - sw.y);
    if (dy < 40 && Math.abs(dx) > 50) {
      if (sw.edge && dx > 0 && !ui.drawer) setDrawer(true);
      else if (sw.inPane && dx < 0 && ui.drawer) setDrawer(false);
      else if (sw.grid && !ui.drawer && ui.tab === 'schedule' && ui.schedMode === 'week') { ui.anchor = D.addDays(D.mondayOf(ui.anchor), dx < 0 ? 7 : -7); render(); }
    }
    sw = null;
  }, { passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });

  render();
  if (state._lastMigration) {
    const m = state._lastMigration, lr = m.applied.includes(D.MIGRATION_LITTERROBOT), hh = m.applied.includes(D.MIGRATION_HOUSEHOLD);
    toast(hh ? 'Household schedule added · ' + m.added.length + ' items, ' + m.merged.length + ' merged' : lr ? 'Litter-Robot update applied · litter tasks switched over' : 'Data updated');
  }
  if (/[?&]updated=/.test(location.search)) {
    history.replaceState(null, '', location.pathname + location.hash);
    setTimeout(() => toast('Updated to ' + D.APP_NAME + ' v' + D.APP_VERSION), state._lastMigration ? 2600 : 300);
  }

  // ---------- updates: new service worker activates immediately, page reloads once, then toasts "Updated" ----------
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    const hadController = !!navigator.serviceWorker.controller;
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloading) return; // first install: nothing to refresh
      reloading = true; location.replace(location.pathname + '?updated=' + D.APP_VERSION);
    });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
      if (reg.waiting) reg.waiting.postMessage('skipWaiting');
      document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    }).catch(() => {});
  }
  window.LifeSked = { get state() { return state; }, ctx, render };
})();
