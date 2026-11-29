/* UnFukt data layer: dates, true-interval scheduling, status, completion, seed data, storage.
   Pure logic (no DOM) so it also runs under Node for tests. */
(function (root) {
  'use strict';
  const DAY_MS = 86400000;
  const UNIT_DAYS = { day: 1, week: 7, month: 30.4375, year: 365.25 };
  const RANK = { done: 0, paused: 0, green: 1, soon: 2, baseline: 3, yellow: 4, red: 5 };
  const STATUS_TEXT = { red: 'Way overdue', yellow: 'Overdue', soon: 'Due soon', green: 'Current', baseline: 'Needs baseline', paused: 'Paused', done: 'Completed', future: 'Scheduled' };
  const GROUPS = [
    { id: 'vehicles', name: 'Vehicles', icon: '🚗' },
    { id: 'home', name: 'Home Systems', icon: '🏠' },
    { id: 'housekeeping', name: 'Housekeeping', icon: '🧹' },
    { id: 'appliances', name: 'Appliances', icon: '🧊' },
    { id: 'health', name: 'Health & Personal', icon: '🩺' },
    { id: 'pets', name: 'Pets', icon: '🐈' },
    { id: 'seasonal', name: 'Seasonal', icon: '🍂' },
    { id: 'bills', name: 'Bills', icon: '💵' },
    { id: 'other', name: 'Other', icon: '📋' }
  ];
  const ASSET_STATUS = { active: 'Active', seasonal: 'Seasonal', laid_up: 'Laid Up', retired: 'Retired' };
  const METER_UNITS = ['miles', 'km', 'hours', 'cycles'];
  const PRIORITIES = ['low', 'normal', 'high', 'critical'];
  const SCHED_TYPES = { time: 'Time interval', meter: 'Meter', hybrid: 'Hybrid (whichever first)', daily: 'Daily (routine)', weekdays: 'Weekly on set days', nweekly: 'Every N weeks on a day', months: 'In set months', one_time: 'One-time' };
  const RULE_TYPES = ['daily', 'weekdays', 'nweekly', 'months'];
  const APP_NAME = 'UnFukt', APP_VERSION = '2.2.1';
  const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MON3 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  // ---------- dates ----------
  const pad = n => String(n).padStart(2, '0');
  function toISO(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseISO(s) { if (!s) return null; const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return y && m && d ? new Date(y, m - 1, d) : null; }
  function todayISO() { return root.__SKED_TODAY__ || toISO(new Date()); }
  function daysBetween(a, b) { const x = parseISO(a), y = parseISO(b); return Math.round((Date.UTC(y.getFullYear(), y.getMonth(), y.getDate()) - Date.UTC(x.getFullYear(), x.getMonth(), x.getDate())) / DAY_MS); }
  function addDays(iso, n) { const d = parseISO(iso); d.setDate(d.getDate() + n); return toISO(d); }
  function addInterval(iso, n, unit) {
    const d = parseISO(iso); n = Number(n) || 0;
    if (unit === 'day') d.setDate(d.getDate() + n);
    else if (unit === 'week') d.setDate(d.getDate() + 7 * n);
    else {
      const months = unit === 'year' ? 12 * n : n, day = d.getDate();
      d.setDate(1); d.setMonth(d.getMonth() + months);
      d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    }
    return toISO(d);
  }

  // ---------- schedule helpers ----------
  const usesTime = t => t.schedule.type === 'time' || t.schedule.type === 'hybrid';
  const usesMeter = t => t.schedule.type === 'meter' || t.schedule.type === 'hybrid';
  const isNum = v => v !== null && v !== undefined && v !== '' && !isNaN(Number(v));
  function intervalDays(t) { return (Number(t.schedule.every) || 1) * (UNIT_DAYS[t.schedule.unit] || 1); }
  /** Default yellow grace = 25% of the time interval, capped at 14 days, min 1. */
  const RULE_GRACE = { daily: 0, weekdays: 1, nweekly: 1, months: 7 };
  function defaultGraceDays(t) {
    const ty = t.schedule.type;
    if (ty in RULE_GRACE) return RULE_GRACE[ty];
    return ty === 'one_time' ? 7 : Math.max(1, Math.min(14, Math.round(intervalDays(t) * 0.25)));
  }
  function graceDays(t) { return isNum(t.graceDays) ? Math.max(0, Number(t.graceDays)) : defaultGraceDays(t); }
  /** Default meter grace = 10% of the meter interval. */
  function defaultGraceMeter(t) { return Math.round((Number(t.schedule.meterEvery) || 0) * 0.10); }
  function graceMeter(t) { return isNum(t.graceMeter) ? Math.max(0, Number(t.graceMeter)) : defaultGraceMeter(t); }
  function fmtNum(n) { return Number(n).toLocaleString('en-US'); }
  function intervalLabel(t, asset) {
    const s = t.schedule, unit = (asset && asset.meter && asset.meter.unit) || 'units';
    const time = () => { const n = Number(s.every) || 1; const names = { day: 'Daily', week: 'Weekly', month: 'Monthly', year: 'Yearly' }; return n === 1 ? names[s.unit] : 'Every ' + n + ' ' + s.unit + 's'; };
    if (s.type === 'one_time') return 'One-time';
    if (s.type === 'daily') return 'Daily' + (t.routine && t.routine.slot ? ' · ' + t.routine.slot.toUpperCase() : '');
    if (s.type === 'weekdays') { const d = (s.days || []).slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)); return d.length === 7 ? 'Every day' : d.length === 1 ? 'Weekly · ' + WD[d[0]] : d.map(x => WD[x]).join('/'); }
    if (s.type === 'nweekly') { const n = Number(s.every) || 1, off = Number(s.weekOffset) || 0; const tag = n === 2 ? ' (Week ' + 'AB'[off % 2] + ')' : n > 2 ? ' (Wk ' + (off + 1) + ' of ' + n + ')' : ''; return (n === 2 ? 'Every other ' : n === 1 ? 'Weekly · ' : 'Every ' + n + ' wks · ') + WD[Number(s.day) || 0] + tag; }
    if (s.type === 'months') { const m = (s.months || []).slice().sort((a, b) => a - b); return (m.length === 4 ? 'Quarterly · ' : m.length === 2 ? 'Semi-annual · ' : m.length === 12 ? 'Monthly · ' : '') + m.map(x => MON3[x]).join('/'); }
    if (s.type === 'time') return time();
    if (s.type === 'meter') return 'Every ' + fmtNum(s.meterEvery) + ' ' + unit;
    return time() + ' or ' + fmtNum(s.meterEvery) + ' ' + unit;
  }

  // ---------- calendar-rule schedules (daily / weekdays / nweekly / months) ----------
  const isRule = t => RULE_TYPES.includes(t.schedule.type);
  const isDaily = t => t.schedule.type === 'daily';
  const maxISO = (...xs) => xs.filter(Boolean).reduce((a, b) => (a > b ? a : b), '');
  function mondayOf(iso) { const d = parseISO(iso); const off = (d.getDay() + 6) % 7; d.setDate(d.getDate() - off); return toISO(d); }
  /** First date >= fromISO that matches the task's calendar rule (null if the rule is empty). */
  function nextRuleDate(t, fromISO) {
    const s = t.schedule;
    if (s.type === 'daily') return fromISO;
    if (s.type === 'weekdays') {
      const days = s.days || []; if (!days.length) return null;
      for (let i = 0; i < 7; i++) { const d = addDays(fromISO, i); if (days.includes(parseISO(d).getDay())) return d; }
      return null;
    }
    if (s.type === 'nweekly') {
      const n = Math.max(1, Number(s.every) || 1), period = 7 * n;
      const anchor = mondayOf(s.anchor || fromISO);
      const first = addDays(anchor, 7 * ((Number(s.weekOffset) || 0) % n) + ((Number(s.day) + 6) % 7));
      const diff = daysBetween(first, fromISO);
      const k = Math.ceil(diff / period);
      return addDays(first, k * period);
    }
    if (s.type === 'months') {
      const ms = s.months || []; if (!ms.length) return null;
      const f = parseISO(fromISO);
      for (let i = 0; i < 25; i++) { const d = new Date(f.getFullYear(), f.getMonth() + i + 1, 0); if (ms.includes(d.getMonth())) return toISO(d); }
      return null;
    }
    return null;
  }
  /** Earliest date the next occurrence may fall on: day after last completion (or the occurrence it covered), never before startDate. */
  function ruleBase(t, today) {
    const done = maxISO(t.lastCompletedAt, t.lastCoveredDue);
    const b = maxISO(done ? addDays(done, 1) : '', t.startDate);
    return b || today;
  }
  /** Is the task scheduled on this date by its rule (ignoring completion)? */
  function scheduledOn(t, iso) { return isRule(t) && nextRuleDate(t, iso) === iso && (!t.startDate || iso >= t.startDate); }
  /** How early a completion still counts for the upcoming occurrence. */
  function coverWindow(t, dueISO) {
    const ty = t.schedule.type;
    if (ty === 'weekdays') return 1;
    if (ty === 'nweekly') return 3;
    if (ty === 'months') return parseISO(dueISO).getDate() - 1 + 7;
    return 0;
  }
  /** Daily routine stats: done today, current streak, misses in the last 7 days. */
  function dailyStats(t, today) {
    today = today || todayISO();
    const days = new Set((t.history || []).map(h => h.date));
    const doneToday = days.has(today);
    let streak = 0, d = doneToday ? today : addDays(today, -1);
    while (days.has(d) && streak < 3650) { streak++; d = addDays(d, -1); }
    const start = t.startDate || (t.history && t.history[0] && t.history[0].date) || today;
    let missed = 0, window = 0;
    for (let i = 1; i <= 7; i++) { const x = addDays(today, -i); if (x < start) break; if (t.schedule.type === 'daily' || scheduledOn(t, x)) { window++; if (!days.has(x)) missed++; } }
    return { doneToday, streak, missed, window };
  }

  /**
   * True-interval status. Next due is computed from the LAST ACTUAL completion, not the planned date.
   * Returns { status, nextDue, daysLeft, dueMeter, meterLeft, meterProgress, reason }
   */
  function computeStatus(t, asset, opts) {
    opts = opts || {};
    const today = opts.today || todayISO();
    const soonDays = isNum(opts.dueSoonDays) ? Number(opts.dueSoonDays) : 14;
    const soonPct = isNum(opts.dueSoonMeterPct) ? Number(opts.dueSoonMeterPct) : 15;
    const r = { status: 'green', nextDue: null, daysLeft: null, dueMeter: null, meterLeft: null, meterProgress: null, reason: 'time' };
    if (asset && (asset.status === 'laid_up' || asset.status === 'retired')) { r.status = 'paused'; return r; }
    const s = t.schedule;
    const st = [];
    if (s.type === 'daily') {
      const done = t.lastCompletedAt && t.lastCompletedAt >= today;
      r.nextDue = done ? addDays(today, 1) : today; r.daysLeft = done ? 1 : 0; r.status = done ? 'green' : 'soon'; r.reason = 'rule';
      return r;
    }
    if (isRule(t)) {
      r.nextDue = nextRuleDate(t, ruleBase(t, today)); r.reason = 'rule';
      if (!r.nextDue) { r.status = 'baseline'; return r; }
      r.daysLeft = daysBetween(today, r.nextDue);
      const g = graceDays(t), soon = s.type === 'weekdays' ? 0 : s.type === 'nweekly' ? 1 : soonDays;
      r.status = r.daysLeft < -g ? 'red' : r.daysLeft < 0 ? 'yellow' : r.daysLeft <= soon ? 'soon' : 'green';
      return r;
    }
    // time component
    if (s.type === 'one_time') {
      if (t.lastCompletedAt) { r.status = 'done'; return r; }
      r.nextDue = s.dueDate || t.startDate || null;
    } else if (usesTime(t)) {
      r.nextDue = t.lastCompletedAt ? addInterval(t.lastCompletedAt, s.every, s.unit) : (t.startDate || null);
    }
    if (r.nextDue) {
      r.daysLeft = daysBetween(today, r.nextDue);
      const g = graceDays(t);
      st.push({ k: 'time', v: r.daysLeft < -g ? 'red' : r.daysLeft < 0 ? 'yellow' : r.daysLeft <= soonDays ? 'soon' : 'green' });
    }
    // meter component
    const cur = asset && asset.meter && isNum(asset.meter.value) ? Number(asset.meter.value) : null;
    if (usesMeter(t) && isNum(s.meterEvery) && isNum(t.lastCompletedMeter)) {
      const every = Number(s.meterEvery);
      r.dueMeter = Number(t.lastCompletedMeter) + every;
      if (cur !== null) {
        r.meterLeft = r.dueMeter - cur;
        r.meterProgress = Math.max(0, (cur - Number(t.lastCompletedMeter)) / every);
        const gm = graceMeter(t);
        st.push({ k: 'meter', v: r.meterLeft < -gm ? 'red' : r.meterLeft < 0 ? 'yellow' : r.meterLeft <= every * soonPct / 100 ? 'soon' : 'green' });
      }
    }
    if (!st.length) { r.status = 'baseline'; return r; }
    // hybrid/meter: if only one side has a baseline, use it
    let w = st[0]; for (const x of st) if (RANK[x.v] > RANK[w.v]) w = x;
    r.status = w.v; r.reason = w.k;
    return r;
  }

  /** Future occurrences (by date) of a time-based task within [from, to]. */
  function occurrences(t, asset, from, to, opts) {
    const r = computeStatus(t, asset, opts);
    if (!r.nextDue || r.status === 'paused' || r.status === 'done') return [];
    if (isDaily(t)) return [];
    const out = []; let d = r.nextDue, i = 0;
    while (d && d <= to && i < 500) {
      if (d >= from) out.push({ date: d, first: i === 0 });
      if (t.schedule.type === 'one_time') break;
      d = isRule(t) ? nextRuleDate(t, addDays(d, 1)) : addInterval(d, t.schedule.every, t.schedule.unit); i++;
    }
    return out;
  }

  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

  /** Mark complete: writes history and sets lastCompletedAt / lastCompletedMeter (from latest entry). */
  function complete(t, asset, entry) {
    const e = { id: uid(), date: entry.date || todayISO(), meter: isNum(entry.meter) ? Number(entry.meter) : null, notes: entry.notes || '', cost: isNum(entry.cost) ? Number(entry.cost) : null };
    if (isRule(t) && !isDaily(t)) {
      // an early completion (e.g. Friday's laundry done Thursday night) covers the upcoming occurrence
      const due = nextRuleDate(t, ruleBase(t, e.date));
      if (due && due > e.date && daysBetween(e.date, due) <= coverWindow(t, due)) e.covers = due;
    }
    t.history = t.history || [];
    t.history.push(e);
    recalcFromHistory(t);
    if (asset && asset.meter && e.meter !== null && e.meter > (Number(asset.meter.value) || 0)) setMeter(asset, e.meter, e.date);
    return e;
  }
  function recalcFromHistory(t) {
    t.history.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
    const last = t.history[t.history.length - 1];
    t.lastCompletedAt = last ? last.date : null;
    const cov = t.history.map(h => h.covers).filter(Boolean).sort();
    t.lastCoveredDue = cov.length ? cov[cov.length - 1] : null;
    const withMeter = t.history.filter(h => h.meter !== null && h.meter !== undefined);
    t.lastCompletedMeter = withMeter.length ? withMeter[withMeter.length - 1].meter : (t.history.length ? t.lastCompletedMeter : null);
  }
  function setMeter(asset, value, date) {
    asset.meter.value = Number(value);
    asset.meter.log = asset.meter.log || [];
    asset.meter.log.push({ date: date || todayISO(), value: Number(value) });
  }
  /** Undo a check-off made on a given date (used by the Today checklist). */
  function uncomplete(t, dateISO) {
    const i = (t.history || []).map(h => h.date).lastIndexOf(dateISO);
    if (i < 0) return false;
    t.history.splice(i, 1); recalcFromHistory(t); return true;
  }
  function worst(list) { let w = null; for (const s of list) if (w === null || RANK[s] > RANK[w]) w = s; return w; }

  // ---------- seed (all editable / removable) ----------
  function task(title, schedule, extra) {
    return Object.assign({ title, description: '', priority: 'normal', estMinutes: null, estCost: null, tools: '', steps: '',
      schedule: Object.assign({ type: 'time', every: 1, unit: 'year', meterEvery: null, dueDate: null }, schedule),
      graceDays: null, graceMeter: null, startDate: null, lastCompletedAt: null, lastCompletedMeter: null, history: [] }, extra || {});
  }
  const T = (every, unit) => ({ type: 'time', every, unit });
  const M = mi => ({ type: 'meter', meterEvery: mi });
  const H = (every, unit, mi) => ({ type: 'hybrid', every, unit, meterEvery: mi });
  function seedAssets() {
    return [
      { name: '2018 Dodge Challenger', group: 'vehicles', icon: '🚗', location: 'Charleston, SC', status: 'active', meter: { unit: 'miles', value: 100000, log: [] },
        notes: 'Seed odometer is 100,000 mi — tap “Update meter” to enter the exact reading. Verify engine (3.6L V6 vs 5.7L HEMI) against the owner’s manual; intervals below are typical FCA/Mopar values.',
        tasks: [
          task('Oil & filter change', H(6, 'month', 8000), { priority: 'high', estMinutes: 45, estCost: 90, tools: 'Drain pan, filter wrench, 13mm socket', description: 'Full synthetic only. FCA’s oil-change indicator allows up to 10,000 mi / 12 months; 8,000 mi / 6 months is a safer default in Charleston heat.', steps: 'Warm engine, then drain oil\nReplace oil filter (Mopar or equivalent)\nRefill: 0W-20 full synthetic (3.6L V6) or 5W-20 full synthetic (5.7L HEMI) — verify capacity in manual\nReset oil-life indicator in EVIC\nRecord mileage' }),
          task('Tire rotation & pressure check', H(6, 'month', 8000), { estMinutes: 30, estCost: 25, description: 'Typically done with every oil change. Check tread depth and set pressure to door-jamb placard.', steps: 'Rotate per manual pattern (staggered fitments may be side-to-side only)\nTorque lug nuts to spec\nSet tire pressures' }),
          task('Engine air filter', H(3, 'year', 30000), { estMinutes: 10, estCost: 30, description: 'Inspect at every oil change; replace by 30,000 mi (sooner in dusty conditions).' }),
          task('Cabin air filter', H(1, 'year', 15000), { estMinutes: 15, estCost: 25, description: 'Behind glove box. Charleston pollen season clogs these fast.' }),
          task('Brake fluid flush', T(3, 'year'), { priority: 'high', estMinutes: 60, estCost: 120, description: 'DOT 3 / DOT 4 per cap marking. Brake fluid absorbs moisture over time.' }),
          task('Engine coolant service', H(10, 'year', 150000), { estMinutes: 90, estCost: 150, description: 'Mopar OAT coolant, typically 10 yr / 150,000 mi. If you don’t know when it was last done, inspect color/level now.' }),
          task('Spark plugs', M(100000), { priority: 'high', estMinutes: 120, estCost: 200, description: '~100,000 mi for both 3.6L V6 (6 plugs) and 5.7L HEMI (16 plugs) — verify engine and interval. At ~100k mi this may be due now.' }),
          task('Transmission fluid inspection', H(5, 'year', 60000), { estMinutes: 30, description: '8-speed automatic is “lifetime fill” under normal use; inspect for leaks/condition and change if towing, tracking, or hard driving.' }),
          task('Wiper blades', T(1, 'year'), { estMinutes: 10, estCost: 40 }),
          task('Battery test', T(1, 'year'), { estMinutes: 15, description: 'Load-test battery and clean terminals. SC heat shortens battery life (often 3–4 yrs).' }),
          task('Registration & vehicle tax renewal', T(1, 'year'), { priority: 'high', description: 'Pay Charleston County vehicle property tax, then renew SCDMV registration. SC has no annual safety inspection. Set “First due” to your decal’s expiration.' })
        ] },
      { name: 'House', group: 'home', icon: '🏠', location: 'Charleston, SC', status: 'active', meter: null, notes: '', tasks: [
        task('Replace central HVAC filter', T(90, 'day'), { estMinutes: 10, estCost: 20, description: 'Check size on filter frame; arrow points toward the blower.' }),
        task('Test smoke & CO detectors', T(1, 'month'), { priority: 'high', estMinutes: 10 }),
        task('Clean bathrooms', T(1, 'week'), { estMinutes: 45, priority: 'low' }),
        task('Pest control treatment', T(3, 'month'), { estCost: 100 })
      ] },
      { name: 'Water heater', group: 'home', icon: '🔥', location: 'Utility closet', status: 'active', meter: null, notes: '', tasks: [
        task('Flush water heater', T(1, 'year'), { estMinutes: 60, tools: 'Garden hose', steps: 'Turn off power/gas and cold supply\nAttach hose to drain valve\nFlush until clear\nRefill before restoring power' }),
        task('Inspect / replace anode rod', T(3, 'year'), { estMinutes: 60, estCost: 40, tools: '1-1/16" socket, breaker bar, Teflon tape' })
      ] },
      { name: 'Refrigerator', group: 'appliances', icon: '🧊', location: 'Kitchen', status: 'active', meter: null, notes: '', tasks: [
        task('Clean condenser coils', T(1, 'year'), { estMinutes: 20, tools: 'Coil brush, vacuum' }),
        task('Replace water filter', T(6, 'month'), { estCost: 40 })
      ] },
      { name: 'Dryer', group: 'appliances', icon: '🌀', location: 'Laundry', status: 'active', meter: null, notes: '', tasks: [
        task('Clean dryer vent duct', T(1, 'year'), { priority: 'high', estMinutes: 30, description: 'Fire-safety item.' })
      ] },
      { name: 'Gutters & exterior', group: 'seasonal', icon: '🍂', location: 'Outside', status: 'seasonal', meter: null, notes: '', tasks: [
        task('Clean gutters', T(6, 'month'), { estMinutes: 90 }),
        task('Hurricane kit check', T(1, 'year'), { priority: 'high', description: 'Before June 1: water, batteries, meds, documents, generator test.' })
      ] },
      { name: 'Me — health', group: 'health', icon: '🩺', location: '', status: 'active', meter: null, notes: '', tasks: [
        task('Annual physical', T(1, 'year'), { priority: 'high' }),
        task('Eye exam', T(2, 'year'), { description: 'Every 1–2 years; change to yearly if you wear contacts.' })
      ] },
      { name: 'Teeth', group: 'health', icon: '🦷', location: '', status: 'active', meter: null, notes: '', tasks: [
        task('Dental cleaning & exam', T(6, 'month'), { priority: 'high' })
      ] },
      { name: 'Daxter', group: 'pets', icon: '🐈', location: '', status: 'active', meter: null, notes: 'Cat.', tasks: [
        task('Annual vet checkup', T(1, 'year'), { priority: 'high', description: 'Wellness exam and vaccines due.' }),
        task('Flea / heartworm prevention', T(1, 'month'), { priority: 'high' }),
        task('Litter-Robot full clean + litter change', T(2, 'month'), { estMinutes: 45 }),
        task('Empty Litter-Robot waste drawer', { type: 'weekdays', days: [0] }, { estMinutes: 3 })
      ] },
      { name: 'Electric bill', group: 'bills', icon: '⚡', location: '', status: 'active', meter: null, notes: '', tasks: [ task('Pay electric bill', T(1, 'month'), { graceDays: 3, priority: 'high' }) ] },
      { name: 'Internet bill', group: 'bills', icon: '📶', location: '', status: 'active', meter: null, notes: '', tasks: [ task('Pay internet bill', T(1, 'month'), { graceDays: 3 }) ] }
    ];
  }
  function buildSeed() {
    const assets = [], tasks = [];
    for (const a of seedAssets()) {
      const { tasks: ts, ...asset } = a; asset.id = uid(); assets.push(asset);
      for (const t of ts) tasks.push(Object.assign({ id: uid(), assetId: asset.id }, t));
    }
    return { assets, tasks };
  }

  // ---------- migrations (one-time, versioned, never destructive) ----------
  const MIGRATION_HOUSEHOLD = '2026-11-household-v1';
  const normTitle = s => String(s || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim();

  /** Household Management System (Ramses' PDF), encoded as asset + task specs. */
  function householdSpec(anchor) {
    const R = (slot, section, order) => ({ slot, section, order });
    const daily = { type: 'daily' };
    const wk = (...days) => ({ type: 'weekdays', days });
    const nw = (every, day, weekOffset) => ({ type: 'nweekly', every, day, weekOffset, anchor });
    const mo = (...months) => ({ type: 'months', months });
    const T6 = { type: 'time', every: 6, unit: 'month' };
    const HAIR = 'Shake out + lint-roll items before the hamper\nTurn hair-heavy items inside out\nCold water; add ½ cup white vinegar to the rinse\nDon’t overload the drum\nClean lint trap before AND after the load; 3–4 dryer balls\nWipe the door gasket after cat-hair loads; leave door open';
    const assets = {
      daxter: { match: ['daxter'], create: { name: 'Daxter', group: 'pets', icon: '🐈', notes: 'Cat.' } },
      housekeeping: { match: ['housekeeping'], create: { name: 'Housekeeping', group: 'housekeeping', icon: '🧹', notes: 'From the Household Management System: small fixed weekday inputs (10–15 min) so nothing builds up into weekend work. Deep-clean slot is Tue/Thu evenings (the lightest micro-clean days); never stack it with the regular micro-task.' } },
      laundry: { match: ['laundry'], create: { name: 'Laundry', group: 'housekeeping', icon: '🧺', notes: 'Mon / Wed / Fri, one load each; Wednesday is the linen axis.\n\nLinen rotation:\n• Bed sheets: weekly, Wed (same load as pillowcases)\n• Pillowcases: weekly, Wed\n• Duvet cover: bi-weekly, Wed (Week A)\n• Bath towels: 2×/week, Wed wash · Sat swap\n• Hand towels: every 2–3 days, Wed wash · Sat swap\n• Kitchen towels: every 2–3 days, Wed wash · Sat swap (keep 2 sets stocked)\n\nSaturday towels stage in the hamper and roll into Monday’s clothes load.\n\nCat-hair protocol:\n' + HAIR } },
      fridge: { match: ['refrigerator', 'fridge'], create: { name: 'Refrigerator', group: 'appliances', icon: '🧊' } },
      dryer: { match: ['dryer'], create: { name: 'Dryer', group: 'appliances', icon: '🌀' } },
      washer: { match: ['washer', 'washing machine'], create: { name: 'Washer', group: 'appliances', icon: '🫧', notes: 'Front-loader care for cat-hair loads.' } },
      purifier: { match: ['air purifier'], create: { name: 'Air purifier', group: 'appliances', icon: '🌬️', notes: 'HEPA + activated carbon, on auto in the room Daxter uses most. Keep 1 spare filter on hand.' } },
      robovac: { match: ['robot vacuum'], create: { name: 'Robot vacuum', group: 'appliances', icon: '🤖', status: 'laid_up', notes: 'From the cat-hair strategy notes. Set up as Laid Up (paused) — set status to Active if you run one, or delete it.' } },
      supplies: { match: ['cleaning and cat supplies', 'supplies'], create: { name: 'Cleaning & cat supplies', group: 'housekeeping', icon: '🧴', notes: 'Stock levels for one person + one cat — see the “Check supplies” task.' } }
    };
    const SUP = 'General: microfiber cloths 8–10 (color-code counters/bath/dust/glass) · all-purpose cleaner 1 (~1 mo) · glass cleaner 1 (~2–3 mo) · bathroom cleaner 1 (~1 mo) · dish soap 1 (~3–4 wks) · sponges 3–4 · washable mop pads 4–6 · trash bags 1 box each kitchen + bath · dryer balls 3–4 · white vinegar 1 large · washer cleaner tablets 3–4 · paper towels 1 + 1 backup · vacuum filters/bags 2–3 spare\nCat: litter 1 bag ahead · lint rollers 3–4 (door/couch/bedroom/car) · lint roller refills 2–3 · grooming glove/brush 1 · enzymatic cleaner 1 · cat-safe disinfectant 1 · washable furniture throws 2–3 · spare air purifier filter 1';
    const t = (key, asset, title, schedule, extra) => Object.assign({ key, asset, title, schedule }, extra || {});
    const tasks = [
      // AM routine
      t('am-scoop', 'daxter', 'Scoop litter box (AM)', daily, { routine: R('am', 'Cat care', 1), description: 'Quick scoop — do this first; Daxter may have used it overnight.' }),
      t('am-feed', 'daxter', 'Refresh water & measure morning feed', daily, { routine: R('am', 'Cat care', 2), description: 'Top off or swap the water bowl; portion out AM food.' }),
      t('am-bed', 'housekeeping', 'Make bed', daily, { routine: R('am', 'Morning routine', 3), description: 'Straighten duvet + pillows — 90 seconds.' }),
      t('am-bathsink', 'housekeeping', 'Wipe bathroom sink after brushing', daily, { routine: R('am', 'Morning routine', 4), description: '30-sec wipe with a damp cloth before toothpaste hardens.' }),
      t('am-towel', 'housekeeping', 'Hang towel straight after shower', daily, { routine: R('am', 'Morning routine', 5), description: 'Prevents mildew; dries on the hook in 2–3 hours.' }),
      t('am-dishes', 'housekeeping', 'Clear overnight dishes to sink', daily, { routine: R('am', 'Kitchen', 6), description: 'Stack neatly; full wash happens in the PM kitchen reset.' }),
      t('am-sweep', 'housekeeping', 'Quick floor sweep of kitchen/litter area', daily, { routine: R('am', 'Kitchen', 7), description: '30-sec sweep while coffee brews — catches overnight litter scatter.' }),
      t('am-scan', 'housekeeping', 'Quick visual scan: living room', daily, { routine: R('am', 'Walkout check', 8), description: 'Fold throw, straighten cushions, return items — 2 min max.' }),
      t('am-keys', 'housekeeping', 'Set out keys, bag, and anything needed today', daily, { routine: R('am', 'Walkout check', 9), description: 'Front-load decisions so you walk out without backtracking.' }),
      // PM routine
      t('pm-scoop', 'daxter', 'Scoop litter box (PM)', daily, { routine: R('pm', 'Cat care', 1), description: 'Second daily scoop keeps odor controlled overnight.' }),
      t('pm-food', 'daxter', 'Refresh PM food & top off water', daily, { routine: R('pm', 'Cat care', 2), description: 'Remove uneaten wet food; fill the water bowl.' }),
      t('pm-brush', 'daxter', 'Brush cat before floor sweep', daily, { routine: R('pm', 'Cat care', 3), description: '2–3 min brush (+ lint-roll) captures loose fur before it hits the floor — always first.' }),
      t('pm-counters', 'housekeeping', 'Wipe counters and stovetop', daily, { routine: R('pm', 'Kitchen reset', 4), description: 'All-purpose cleaner + microfiber; stovetop while still slightly warm.' }),
      t('pm-dishes', 'housekeeping', 'Wash dishes or load + run dishwasher', daily, { routine: R('pm', 'Kitchen reset', 5), description: 'Hand wash or start the machine; empty the drying rack if dry.' }),
      t('pm-sink', 'housekeeping', 'Wipe kitchen sink basin & faucet', daily, { routine: R('pm', 'Kitchen reset', 6) }),
      t('pm-trash', 'housekeeping', 'Take out trash if 2/3 full', daily, { routine: R('pm', 'Kitchen reset', 7), description: 'Don’t wait for overflow — cat households generate odor faster.' }),
      t('pm-floors', 'housekeeping', 'Vacuum or sweep living room + kitchen floors', daily, { routine: R('pm', 'Floor & furniture', 8), description: 'Daily pass keeps cat hair from embedding in rugs and corners.' }),
      t('pm-lint', 'housekeeping', 'Lint-roll or glove wipe couch & chairs', daily, { routine: R('pm', 'Floor & furniture', 9), description: '30-sec pass on Daxter’s main resting spots.' }),
      t('pm-return', 'housekeeping', 'Return displaced items to their home', daily, { routine: R('pm', 'Floor & furniture', 10), description: 'Clothes off chairs, bags off floor, mail sorted.' }),
      t('pm-final', 'daxter', 'Final litter check & overnight cat setup', daily, { routine: R('pm', 'Wind-down', 12), description: 'Water topped off, morning food measured, litter confirmed clean.' }),
      // Laundry Mon/Wed/Fri — shows in the PM wind-down on its days (“Start laundry if scheduled”)
      t('ld-mon', 'laundry', 'Laundry: clothes load 1 (weekend + Mon wear)', wk(1), { routine: R('pm', 'Wind-down', 11), estMinutes: 10, description: 'Start in the evening; move to the dryer before bed so it doesn’t sit damp. Includes Saturday’s used towels.', steps: HAIR }),
      t('ld-wed', 'laundry', 'Laundry: linens — sheets + pillowcases + towels', wk(3), { routine: R('pm', 'Wind-down', 11), estMinutes: 10, description: 'Wednesday is the linen axis: sheets + pillowcases (same load), bath, hand and kitchen towels. Duvet joins on Week A.', steps: HAIR }),
      t('ld-duvet', 'laundry', 'Laundry: duvet cover (Week A)', nw(2, 3, 0), { routine: R('pm', 'Wind-down', 11), description: 'Bi-weekly on Wednesday — Week A. Goes in with the linens load.' }),
      t('ld-fri', 'laundry', 'Laundry: clothes load 2 (Tue–Fri wear)', wk(5), { routine: R('pm', 'Wind-down', 11), estMinutes: 10, description: 'Start in the evening; move to the dryer before bed.', steps: HAIR }),
      // Weekday micro-cleans (10–15 min)
      t('mc-mon', 'housekeeping', 'Micro-clean: kitchen counters + stovetop + sink', wk(1), { estMinutes: 15 }),
      t('mc-tue', 'housekeeping', 'Micro-clean: vacuum living room', wk(2), { estMinutes: 15 }),
      t('mc-wed', 'housekeeping', 'Micro-clean: bathroom sink + toilet + mop floor', wk(3), { estMinutes: 15, merge: ['clean bathrooms'] }),
      t('mc-mirror', 'housekeeping', 'Bathroom mirror (Week A)', nw(2, 3, 0), { estMinutes: 2, description: 'Bi-weekly on the same Wednesday Week A/B flag as the duvet.' }),
      t('mc-thu', 'housekeeping', 'Micro-clean: mop kitchen floor', wk(4), { estMinutes: 15 }),
      t('mc-fri', 'housekeeping', 'Micro-clean: vacuum bedroom + wipe surfaces', wk(5), { estMinutes: 15 }),
      // 4-week deep-clean rotation (Tue/Thu evenings)
      t('dc-1', 'housekeeping', 'Deep clean Wk 1: microwave + small appliances', nw(4, 2, 0), { estMinutes: 15, description: 'Tuesday evening, week 1 of the 4-week rotation.' }),
      t('dc-2', 'housekeeping', 'Deep clean Wk 2: vacuum + flip/rotate mattress, vacuum bed frame', nw(4, 4, 1), { estMinutes: 20, description: 'Thursday evening. Rotate the mattress 180°.' }),
      t('dc-3', 'housekeeping', 'Deep clean Wk 3: dust & wipe baseboards (one room, rotate)', nw(4, 4, 2), { estMinutes: 20, description: 'Thursday evening. One room per month — rotate rooms.' }),
      t('dc-4', 'daxter', 'Deep clean Wk 4: deep-scrub litter box + replace under-box mats', nw(4, 4, 3), { estMinutes: 15, description: 'Thursday evening. Full soak + scrub with cat-safe disinfectant.' }),
      // Weekend (≤ 20 min total)
      t('we-towels', 'laundry', 'Towel swap (no wash run)', wk(6), { estMinutes: 2, priority: 'low', description: 'Swap bath, hand and kitchen towels — 2 min, no washer. Used towels go to the hamper for Monday’s load. Optional 10-min catch-up on anything missed this week.' }),
      t('we-litter', 'daxter', 'Litter box full wash + fresh litter', wk(0), { estMinutes: 10, description: 'Empty, wash with cat-safe disinfectant, refill with fresh litter.', merge: ['full litter box change'] }),
      t('we-bowls', 'daxter', 'Wash food & water bowls with soap', wk(0), { estMinutes: 3 }),
      t('we-preview', 'housekeeping', 'Preview this week’s deep-clean task', wk(0), { estMinutes: 1, priority: 'low', description: 'Check which rotation week it is so Tue/Thu evening is decided in advance.' }),
      // Quarterly — one per month
      t('q-oven', 'housekeeping', 'Oven deep-clean (self-clean or manual)', mo(0, 3, 6, 9), { estMinutes: 45 }),
      t('q-fridge', 'fridge', 'Fridge interior + vacuum coils behind fridge', mo(1, 4, 7, 10), { estMinutes: 30, merge: ['clean condenser coils'] }),
      t('q-windows', 'housekeeping', 'Interior windows + wipe tracks/sills', mo(2, 5, 8, 11), { estMinutes: 40 }),
      t('q-purifier', 'purifier', 'Air purifier filter — clean or replace', { type: 'time', every: 3, unit: 'month' }, { estMinutes: 10, description: 'Quarterly, per manufacturer schedule. Keep 1 spare on hand.' }),
      // Semi-annual
      t('sa-furniture', 'housekeeping', 'Move furniture + vacuum/mop behind appliances', T6, { estMinutes: 60, description: 'Behind and under fridge, stove, couch, bed.' }),
      t('sa-throws', 'laundry', 'Wash throws, cat beds & slipcovers (hair-heavy load)', T6, { estMinutes: 20, description: 'One dedicated load using the vinegar rinse + dryer balls protocol.', steps: HAIR }),
      t('sa-dryervent', 'dryer', 'Clean dryer vent + lint duct', T6, { priority: 'high', estMinutes: 30, description: 'Fire-safety critical with pet-hair loads — lint builds up in the duct, not just the trap.', merge: ['clean dryer vent duct'] }),
      t('sa-purifier', 'purifier', 'Air purifier full deep-clean', T6, { estMinutes: 30, description: 'Disassembly wash if applicable — beyond the quarterly filter swap.' }),
      // Machine & supplies (pages 2–3)
      t('w-clean', 'washer', 'Washer cleaning cycle (empty hot + cleaner or 2 cups vinegar)', { type: 'time', every: 1, unit: 'month' }, { estMinutes: 5 }),
      t('w-pump', 'washer', 'Clean washer pump filter', { type: 'time', every: 1, unit: 'month' }, { estMinutes: 10, description: 'Front hatch at the base — pet hair clogs it faster.' }),
      t('rv-bin', 'robovac', 'Empty robot vacuum bin', { type: 'time', every: 3, unit: 'day' }, { estMinutes: 1, description: 'Every 2–3 days.' }),
      t('rv-brush', 'robovac', 'Clean robot vacuum brush roll', { type: 'time', every: 1, unit: 'week' }, { estMinutes: 5 }),
      t('sup-sponges', 'supplies', 'Replace sponges', { type: 'time', every: 2, unit: 'week' }, { estMinutes: 1, description: 'Every 1–2 weeks.' }),
      t('sup-vacfilter', 'supplies', 'Check vacuum filter / bags', { type: 'time', every: 1, unit: 'month' }, { estMinutes: 5 }),
      t('sup-check', 'supplies', 'Check cleaning & cat supplies', { type: 'time', every: 1, unit: 'month' }, { estMinutes: 5, steps: SUP.replace(/ · /g, '\n').replace('\nCat: ', '\nCat — ').replace('General: ', 'General — ') })
    ];
    return { assets, tasks };
  }

  /**
   * One-time, versioned household migration. Adds the PDF schedule without touching existing data, except:
   * four existing tasks that the PDF replaces are converted in place (history, last completion, cost log kept).
   * Skips anything already present (by seed key or same title), so it is idempotent.
   */
  function migrateHousehold(state, today, report) {
    if (state.migrations.includes(MIGRATION_HOUSEHOLD)) return report;
    // Week A / rotation week 1 = the week starting next Monday (or this Monday if today is Monday)
    const mon = mondayOf(today), anchor = mon === today ? mon : addDays(mon, 7);
    const spec = householdSpec(anchor);
    const assetIds = {};
    const findAsset = key => {
      if (assetIds[key]) return assetIds[key];
      const a = spec.assets[key];
      let hit = state.assets.find(x => a.match.includes(normTitle(x.name)));
      if (!hit) {
        hit = Object.assign({ id: uid(), location: '', status: 'active', meter: null, notes: '' }, a.create, { seedKey: 'hh:' + key });
        state.assets.push(hit); report.assetsAdded.push(hit.name);
      }
      return (assetIds[key] = hit.id);
    };
    const known = state.tasks.concat(state.archivedTasks || []); // never re-add something a later migration retired
    const titles = new Set(known.map(x => normTitle(x.title)));
    const keys = new Set(known.map(x => x.seedKey).filter(Boolean));
    for (const sp of spec.tasks) {
      const key = 'hh:' + sp.key;
      if (keys.has(key) || titles.has(normTitle(sp.title))) { report.skipped.push(sp.title); continue; }
      const sched = Object.assign({ type: 'time', every: 1, unit: 'year', meterEvery: null, dueDate: null }, sp.schedule);
      const fields = { title: sp.title, routine: sp.routine || null, seedKey: key };
      const existing = sp.merge && state.tasks.find(x => sp.merge.includes(normTitle(x.title)) && !x.seedKey);
      if (existing) {
        // Prefer the PDF's version, keep his completion history. Schedule restarts from today for calendar rules.
        const before = { title: existing.title, schedule: existing.schedule };
        Object.assign(existing, fields, { schedule: sched, assetId: findAsset(sp.asset), mergedFrom: before });
        if (RULE_TYPES.includes(sched.type)) existing.startDate = maxISO(existing.startDate, today);
        if (!existing.description && sp.description) existing.description = sp.description;
        if (!existing.steps && sp.steps) existing.steps = sp.steps;
        if (!existing.estMinutes && sp.estMinutes) existing.estMinutes = sp.estMinutes;
        report.merged.push(before.title + ' → ' + sp.title);
      } else {
        const nt = task(sp.title, sched, { priority: sp.priority || 'normal', estMinutes: sp.estMinutes || null, description: sp.description || '', steps: sp.steps || '' });
        Object.assign(nt, fields, { id: uid(), assetId: findAsset(sp.asset), lastCoveredDue: null });
        if (RULE_TYPES.includes(sched.type)) nt.startDate = today; // fixed-day/daily items start scheduling today, no baseline needed
        state.tasks.push(nt); report.added.push(sp.title);
      }
      titles.add(normTitle(sp.title)); keys.add(key);
    }
    state.migrations.push(MIGRATION_HOUSEHOLD);
    state.schemaVersion = Math.max(state.schemaVersion || 0, 2);
    return report;
  }

  // ---------- v3: Litter-Robot 4 replaces the manual litter box ----------
  const MIGRATION_LITTERROBOT = '2026-11-litterrobot-v1';
  const LR_CLEAN_STEPS = 'Unplug the unit; empty the waste drawer and pull the bag\nDump all litter (bag it; don’t flush)\nLift off the hood/bonnet and remove the globe from the base\nWash the globe and bonnet with warm water + mild unscented dish soap (no bleach, ammonia or citrus cleaners); rinse and dry completely\nWipe the base, step and waste drawer; replace the drawer carbon filter if due\nWipe the curtain sensors (globe entry) and the drawer-full (DFI) sensors with a dry microfiber or cotton swab\nReassemble, refill with clumping clay litter to the fill line, plug in and reset the drawer level (Whisker app)';
  const LR_DRAWER_STEPS = 'Pull the waste drawer when the Whisker app or light says full (or weekly)\nTie off and toss the bag; fit a new liner over the drawer edges\nShake off any litter on the step / drawer opening\nReset the drawer level in the Whisker app';
  /**
   * One-time Litter-Robot migration. Converts the old manual-litter tasks in place (history kept), retires the
   * manual scoops into state.archivedTasks (history kept, hidden), adds the weekly drawer task once.
   */
  function migrateLitterRobot(state, today, report) {
    if (state.migrations.includes(MIGRATION_LITTERROBOT)) return report;
    state.archivedTasks = Array.isArray(state.archivedTasks) ? state.archivedTasks : [];
    const T = (...ts) => ts.map(normTitle);
    const find = (lrKey, seedKey, titles) => state.tasks.find(x => x.lrKey === lrKey) || (seedKey && state.tasks.find(x => x.seedKey === seedKey)) || state.tasks.find(x => titles.includes(normTitle(x.title)));
    let lr = state.assets.find(a => ['litter robot 4', 'litter robot'].includes(normTitle(a.name)));
    if (!lr) {
      lr = { id: uid(), name: 'Litter-Robot 4', group: 'pets', icon: '🤖', location: '', status: 'active', meter: null, seedKey: 'lr:asset',
        notes: 'Whisker Litter-Robot 4 (self-cleaning). Weekly: empty the waste drawer. Every 2 months: full clean + litter change. Use clumping clay litter to the fill line; mild unscented soap only.' };
      state.assets.push(lr); report.assetsAdded.push(lr.name);
    }
    const convert = (t, fields) => { t.mergedFrom = { title: t.title, schedule: t.schedule, previous: t.mergedFrom || null }; Object.assign(t, fields); report.merged.push(t.mergedFrom.title + ' → ' + t.title); };
    const archive = (t, why) => { state.tasks = state.tasks.filter(x => x !== t); state.archivedTasks.push(Object.assign(t, { archivedAt: today, archivedReason: why })); report.archived.push(t.title); };

    // 1. full clean every 2 months — converted from the Sunday litter wash (or the old "Full litter box change"), history kept
    const oldTitles = T('Litter box full wash + fresh litter', 'Full litter box change');
    const oldWash = state.tasks.find(x => !x.lrKey && (x.seedKey === 'hh:we-litter' || oldTitles.includes(normTitle(x.title))));
    let full = find('lr:full-clean', null, T('Litter-Robot full clean + litter change'));
    const fullFields = { title: 'Litter-Robot full clean + litter change', lrKey: 'lr:full-clean', assetId: lr.id, routine: null,
      schedule: { type: 'time', every: 2, unit: 'month', meterEvery: null, dueDate: null }, estMinutes: 45, priority: 'normal',
      description: 'Full disassembly wash of the globe and base, fresh litter, sensor wipe (Whisker LR4 routine maintenance).', steps: LR_CLEAN_STEPS };
    if (oldWash && !full) { convert(oldWash, fullFields); full = oldWash; }
    else if (oldWash && full) {
      // both exist (e.g. fresh install): fold the old task's history into the new one, then retire the old one
      if (oldWash.history.length) { full.history = full.history.concat(oldWash.history.map(h => Object.assign({}, h, { covers: undefined }))); recalcFromHistory(full); }
      archive(oldWash, 'Replaced by Litter-Robot full clean');
    }
    if (full) {
      if (full.lrKey !== 'lr:full-clean' || full.assetId !== lr.id) Object.assign(full, { lrKey: 'lr:full-clean', assetId: lr.id });
      if (!full.steps) full.steps = LR_CLEAN_STEPS;
      if (!full.description) full.description = fullFields.description;
      if (!full.estMinutes) full.estMinutes = 45;
    } else {
      const nt = Object.assign(task(fullFields.title, fullFields.schedule, { estMinutes: 45, description: fullFields.description, steps: LR_CLEAN_STEPS }), { id: uid(), assetId: lr.id, lrKey: 'lr:full-clean', lastCoveredDue: null });
      state.tasks.push(nt); report.added.push(nt.title);
    }

    // 2. weekly waste drawer (Sunday, the old litter-wash day); scheduled from today, no baseline needed
    let drawer = find('lr:drawer', null, T('Empty Litter-Robot waste drawer'));
    if (drawer) { Object.assign(drawer, { lrKey: 'lr:drawer', assetId: lr.id }); if (!drawer.steps) drawer.steps = LR_DRAWER_STEPS; if (!drawer.startDate && !drawer.lastCompletedAt) drawer.startDate = today; }
    else {
      drawer = Object.assign(task('Empty Litter-Robot waste drawer', { type: 'weekdays', days: [0] }, { estMinutes: 3, description: 'Replace the bag. Weekly, or sooner when the drawer-full light/app says so.', steps: LR_DRAWER_STEPS }),
        { id: uid(), assetId: lr.id, lrKey: 'lr:drawer', startDate: today, lastCoveredDue: null });
      state.tasks.push(drawer); report.added.push(drawer.title);
    }

    // 3. week-4 deep-clean slot: litter-box scrub → light LR4 step/entry/sensor wipe (keeps the 4-week rotation intact)
    const wk4 = find('lr:wk4', 'hh:dc-4', T('Deep clean Wk 4: deep-scrub litter box + replace under-box mats'));
    if (wk4 && wk4.lrKey !== 'lr:wk4') convert(wk4, { title: 'Deep clean Wk 4: Litter-Robot step, entry & sensor wipe', lrKey: 'lr:wk4', assetId: lr.id, estMinutes: 5,
      description: 'Light 5-min wipe between full cleans: step and globe entry, curtain sensors (dry cloth), shake out the mat. The full wash is the 2-month task.', steps: '' });

    // 4. daily routine: no more manual scooping
    const amScoop = find('lr:daily-check', 'hh:am-scoop', T('Scoop litter box (AM)'));
    if (amScoop && amScoop.lrKey !== 'lr:daily-check') convert(amScoop, { title: 'Check Litter-Robot status light & litter level', lrKey: 'lr:daily-check',
      description: 'Glance at the light (blue = ready); top up litter if low; drawer full → empty it.' });
    const pmScoop = state.tasks.find(x => x.seedKey === 'hh:pm-scoop' || normTitle(x.title) === normTitle('Scoop litter box (PM)'));
    if (pmScoop) archive(pmScoop, 'Litter-Robot cleans itself');
    const final = find('lr:overnight', 'hh:pm-final', T('Final litter check & overnight cat setup'));
    if (final && final.lrKey !== 'lr:overnight') convert(final, { title: 'Overnight cat setup', lrKey: 'lr:overnight', description: 'Water topped off, morning food measured.' });

    // 5. supplies list: litter-box scrubbing → Litter-Robot consumables (only edits the lines that mention them)
    const sup = state.tasks.find(x => x.seedKey === 'hh:sup-check');
    if (sup && sup.steps && !/Litter-Robot/.test(sup.steps)) {
      sup.steps = sup.steps.replace(/litter 1 bag ahead/, 'clumping clay litter 1 bag ahead (Litter-Robot fill line)')
        .replace(/cat-safe disinfectant 1/, 'Litter-Robot waste drawer liners 1 pack ahead\nLitter-Robot drawer carbon filter 1 spare\nmild unscented dish soap (globe wash) 1');
      if (!/Litter-Robot/.test(sup.steps)) sup.steps += '\nLitter-Robot waste drawer liners 1 pack ahead\nLitter-Robot drawer carbon filter 1 spare';
      report.merged.push('Check cleaning & cat supplies (Litter-Robot items)');
    }

    state.migrations.push(MIGRATION_LITTERROBOT);
    state.schemaVersion = Math.max(state.schemaVersion || 0, 3);
    return report;
  }

  /** Run every pending one-time migration in order. Idempotent. */
  function migrate(state, today) {
    today = today || todayISO();
    state.migrations = Array.isArray(state.migrations) ? state.migrations : [];
    const report = { added: [], merged: [], skipped: [], assetsAdded: [], archived: [], applied: [] };
    const before = state.migrations.slice();
    migrateHousehold(state, today, report);
    migrateLitterRobot(state, today, report);
    migrateCodes(state, today, report);
    report.applied = state.migrations.filter(m => !before.includes(m));
    return report;
  }


  // ---------- SKED-style codes: asset short code + MRC code (e.g. CAR S-1) + periodicity code ----------
  const CODE_DICT = [
    [/litter.?robot\s*(\d)?/, m => 'LR' + (m[1] || '')], [/water heater/, 'WH'], [/fridge|refrigerator/, 'FRG'], [/dryer/, 'DRY'], [/washer|washing machine/, 'WSH'],
    [/gutter|exterior|yard/, 'EXT'], [/teeth|dental|dentist/, 'TTH'], [/health|medical|doctor/, 'HLTH'], [/electric|power bill/, 'ELEC'], [/internet|wi-?fi/, 'NET'],
    [/phone|cell/, 'PHN'], [/rent|mortgage/, 'RENT'], [/insurance/, 'INS'], [/housekeeping/, 'HKP'], [/laundry/, 'LDRY'], [/purifier/, 'AIR'],
    [/vacuum/, 'VAC'], [/supplies/, 'SUP'], [/hvac|a\/c|air condition/, 'HVAC'], [/^(the |my )?(house|home)$/, 'HSE'], [/water bill|water & sewer|sewer/, 'H2O'], [/hurricane|emergency/, 'EMRG']
  ];
  const STOP = new Set(['the', 'my', 'me', 'and', 'of', 'a', 'an', 'bill', 'bills']);
  /** Suggested short code from an asset name (2–5 chars, A–Z/0–9). */
  function suggestCode(asset) {
    const name = String(asset.name || '').toLowerCase().trim();
    for (const [re, v] of CODE_DICT) { const m = name.match(re); if (m) return typeof v === 'function' ? v(m) : v; }
    if (asset.group === 'vehicles') return 'CAR';
    const words = name.replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(w => w && !STOP.has(w));
    if (!words.length) return 'AST';
    if (words.length === 1) return words[0].slice(0, words[0].length <= 4 ? 4 : 3).toUpperCase();
    return words.slice(0, 4).map(w => /^\d+$/.test(w) ? w : w[0]).join('').toUpperCase().slice(0, 5);
  }
  const cleanCode = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
  /** Unique code for an asset among the others (appends 2, 3… on collision). */
  function uniqueCode(state, asset, want) {
    const base = cleanCode(want) || cleanCode(suggestCode(asset)) || 'AST';
    const taken = new Set(state.assets.filter(a => a !== asset && a.code).map(a => a.code));
    if (!taken.has(base)) return base;
    for (let i = 2; i < 100; i++) { const c = base.slice(0, 4) + i; if (!taken.has(c)) return c; }
    return base;
  }
  const kfmt = n => { n = Number(n) || 0; if (n >= 1000) { const k = n / 1000; return (Number.isInteger(k) ? k : +k.toFixed(1)) + 'K'; } return String(n); };
  const DAY_LTR = ['Su', 'M', 'Tu', 'W', 'Th', 'F', 'Sa'];
  /** Time interval → SKED periodicity (D, W, 2W, M, 2M, Q, S, A, 3A, 18M …). */
  function timePer(every, unit) {
    const n = Math.max(1, Number(every) || 1);
    if (unit === 'day') { if (n === 1) return 'D'; if (n % 7 === 0) return timePer(n / 7, 'week'); if (n === 30 || n === 31) return 'M'; if (n >= 89 && n <= 92) return 'Q'; if (n >= 180 && n <= 184) return 'S'; if (n === 365) return 'A'; return n + 'D'; }
    if (unit === 'week') { if (n === 1) return 'W'; if (n === 13) return 'Q'; if (n === 26) return 'S'; if (n === 52) return 'A'; return n + 'W'; }
    if (unit === 'month') { if (n === 1) return 'M'; if (n === 3) return 'Q'; if (n === 6) return 'S'; if (n % 12 === 0) return n === 12 ? 'A' : (n / 12) + 'A'; return n + 'M'; }
    if (unit === 'year') return n === 1 ? 'A' : n + 'A';
    return n + unit[0].toUpperCase();
  }
  /** Periodicity code shown in the pill, e.g. D, W, 2W, Q, S/8K, 100K, OT. */
  function periodicity(t) {
    const s = t.schedule || {};
    switch (s.type) {
      case 'daily': return 'D';
      case 'weekdays': return (s.days || []).length === 7 ? 'D' : 'W';
      case 'nweekly': { const n = Math.max(1, Number(s.every) || 1); return n === 1 ? 'W' : n + 'W'; }
      case 'months': { const k = (s.months || []).length; if (!k) return 'R'; const m = 12 / k; return m === 1 ? 'M' : m === 3 ? 'Q' : m === 6 ? 'S' : m === 12 ? 'A' : Number.isInteger(m) ? m + 'M' : k + '/Y'; }
      case 'one_time': return 'OT';
      case 'meter': return kfmt(s.meterEvery);
      case 'hybrid': return timePer(s.every, s.unit) + '/' + kfmt(s.meterEvery);
      default: return timePer(s.every, s.unit);
    }
  }
  /** Extra detail beside the periodicity: weekday letters, Week A/B, rotation week, meter unit. */
  function perDetail(t, asset) {
    const s = t.schedule || {};
    if (s.type === 'weekdays' && (s.days || []).length < 7) return (s.days || []).slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(d => DAY_LTR[d]).join(' ');
    if (s.type === 'nweekly') { const n = Math.max(1, Number(s.every) || 1), off = Number(s.weekOffset) || 0; return DAY_LTR[Number(s.day) || 0] + (n === 2 ? ' ' + 'AB'[off % 2] : n > 2 ? ' wk' + (off + 1) : ''); }
    if (s.type === 'daily' && t.routine && t.routine.slot) return t.routine.slot.toUpperCase();
    if ((s.type === 'meter' || s.type === 'hybrid') && asset && asset.meter) return ({ miles: 'mi', km: 'km', hours: 'hr', cycles: 'cyc' })[asset.meter.unit] || asset.meter.unit;
    return '';
  }
  /** The periodicity token used in the MRC code (hybrid uses its time part: oil change S/8K → CAR S-1). */
  const mrcPer = t => t.schedule && t.schedule.type === 'hybrid' ? timePer(t.schedule.every, t.schedule.unit) : periodicity(t);
  /**
   * Fill in missing codes (additive only): asset.code, and task.mrc = { per, n, assetId }.
   * A task keeps its number unless its periodicity or asset changed or the number collides.
   */
  function ensureCodes(state) {
    let changed = 0;
    for (const a of state.assets) if (!a.code || cleanCode(a.code) !== a.code || state.assets.some(b => b !== a && b.code === a.code && state.assets.indexOf(b) < state.assets.indexOf(a))) { a.code = uniqueCode(state, a, a.code); changed++; }
    const used = new Map();
    const key = (aid, per) => aid + '|' + per;
    const keep = [], redo = [];
    for (const t of state.tasks) {
      const per = mrcPer(t);
      if (t.mrc && t.mrc.per === per && t.mrc.assetId === t.assetId && Number.isInteger(t.mrc.n) && t.mrc.n > 0) keep.push(t); else redo.push(t);
    }
    for (const t of keep) { const k = key(t.assetId, t.mrc.per); const set = used.get(k) || new Set(); if (set.has(t.mrc.n)) { redo.push(t); continue; } set.add(t.mrc.n); used.set(k, set); }
    for (const t of state.tasks.filter(x => redo.includes(x))) {
      const per = mrcPer(t), k = key(t.assetId, per), set = used.get(k) || new Set();
      const n = set.size ? Math.max(...set) + 1 : 1; // never reuse a gap, so an old code keeps meaning one task
      set.add(n); used.set(k, set); t.mrc = { per, n, assetId: t.assetId }; changed++;
    }
    return changed;
  }
  /** Full MRC-style code, e.g. "CAR S-1". */
  function mrcCode(t, asset) { const per = t.mrc ? t.mrc.per : mrcPer(t), n = t.mrc ? t.mrc.n : '?'; return ((asset && asset.code) || '???') + ' ' + per + '-' + n; }
  /** Sort key ≈ interval in days: D < W < 2W < M < Q < S < A < 3A …, then meter-only, then one-time. */
  function perRank(per) {
    per = String(per).split('/')[0];
    const base = { D: 1, W: 7, M: 30.4, Q: 91, S: 182, A: 365 };
    const m = per.match(/^(\d*)([DWMQSA])$/); if (m) return (Number(m[1]) || 1) * base[m[2]];
    if (/K$/.test(per)) return 1e5 + parseFloat(per);
    if (per === 'OT') return 1e7; if (per === 'R') return 1e8;
    return 1e6;
  }
  const MIGRATION_CODES = '2026-11-codes-v1';
  /** v4: give every asset a short code and every task an MRC number. Touches nothing else. */
  function migrateCodes(state, today, report) {
    report = report || {};
    if (state.migrations.includes(MIGRATION_CODES)) return report;
    ensureCodes(state);
    state.migrations.push(MIGRATION_CODES);
    state.schemaVersion = Math.max(state.schemaVersion || 0, 4);
    return report;
  }
  /** SKED weekly-schedule marks for [from, to]: { date: 'done' | 'sched' | 'missed' | 'late' | 'proj' }. */
  function marks(t, asset, from, to, opts) {
    opts = opts || {}; const today = opts.today || todayISO(); const out = {};
    const r = computeStatus(t, asset, opts);
    const hist = t.history || [];
    for (const e of hist) if (e.date >= from && e.date <= to) out[e.date] = 'done';
    if (r.status === 'paused') return out;
    if (isRule(t)) {
      const g = isDaily(t) ? 0 : graceDays(t);
      for (let d = from; d <= to; d = addDays(d, 1)) {
        if (!scheduledOn(t, d) || out[d]) continue;
        if (d >= today) { out[d] = 'sched'; continue; }
        const ok = hist.some(e => e.covers === d || (e.date >= addDays(d, -coverWindow(t, d)) && e.date <= addDays(d, g)));
        if (!ok) out[d] = 'missed';
      }
      return out;
    }
    if (!r.nextDue || r.status === 'done') return out;
    if (r.nextDue < today) {
      if (r.nextDue >= from && r.nextDue <= to && !out[r.nextDue]) out[r.nextDue] = 'missed';
      if (today >= from && today <= to && !out[today]) out[today] = 'late';
      return out;
    }
    let d = r.nextDue, i = 0;
    while (d && d <= to && i < 400) {
      if (d >= from && !out[d]) out[d] = i === 0 ? 'sched' : 'proj';
      if (t.schedule.type === 'one_time') break;
      d = addInterval(d, t.schedule.every, t.schedule.unit); i++;
    }
    return out;
  }

  // ---------- storage ----------
  const KEY = 'lifesked_v1';
  function blank() { return { version: 1, schemaVersion: 4, migrations: [], settings: { dueSoonDays: 14, dueSoonMeterPct: 15, theme: 'dark' }, assets: [], tasks: [], archivedTasks: [] }; }
  function normalize(s) {
    const b = blank();
    s = s || {};
    s.settings = Object.assign(b.settings, s.settings || {});
    s.assets = Array.isArray(s.assets) ? s.assets : [];
    s.tasks = Array.isArray(s.tasks) ? s.tasks : [];
    s.assets.forEach(a => { a.status = a.status || 'active'; a.group = a.group || 'other'; if (a.meter) a.meter.log = a.meter.log || []; });
    s.tasks.forEach(t => { t.history = t.history || []; t.schedule = Object.assign({ type: 'time', every: 1, unit: 'year', meterEvery: null, dueDate: null }, t.schedule || {}); });
    s.migrations = Array.isArray(s.migrations) ? s.migrations : [];
    s.archivedTasks = Array.isArray(s.archivedTasks) ? s.archivedTasks : [];
    s.version = 1; return s;
  }
  /** Load from storage (key lifesked_v1 is kept for existing installs), apply pending migrations, persist. */
  function load(storage, today) {
    let s = null;
    const raw = storage.getItem(KEY);
    if (raw) {
      try { s = normalize(JSON.parse(raw)); }
      catch (e) { try { storage.setItem(KEY + '_corrupt_' + Date.now(), raw); } catch (_) {} } // never silently overwrite unreadable data
    }
    if (!s) { s = blank(); s.migrations = []; Object.assign(s, buildSeed()); }
    const before = s.migrations.length;
    const rep = migrate(s, today);
    if (raw && rep.applied.length) {
      // safety copy of the untouched data before each new migration version (never overwritten)
      const k = KEY + '_backup_pre_' + rep.applied[0]; // the raw data is from before the first migration applied now
      try { if (!storage.getItem(k)) storage.setItem(k, raw); } catch (_) {}
      if (before === 0) { try { if (!storage.getItem(KEY + '_backup_pre_v2')) storage.setItem(KEY + '_backup_pre_v2', raw); } catch (_) {} }
    }
    if (!raw || s.migrations.length !== before) save(storage, s);
    s._lastMigration = rep.applied.length && (rep.added.length || rep.merged.length || rep.archived.length) ? rep : null;
    return s;
  }
  function save(storage, s) { const { _lastMigration, ...rest } = s; storage.setItem(KEY, JSON.stringify(rest)); }

  const API = { APP_NAME, APP_VERSION, MIGRATION_CODES, migrateCodes, ensureCodes, suggestCode, uniqueCode, cleanCode, periodicity, perDetail, mrcPer, mrcCode, perRank, timePer, marks, coverWindow, RULE_TYPES, WD, MON3, MIGRATION_HOUSEHOLD, MIGRATION_LITTERROBOT, migrateHousehold, migrateLitterRobot, isRule, isDaily, nextRuleDate, ruleBase, scheduledOn, dailyStats, uncomplete, mondayOf, migrate, householdSpec, normTitle, KEY, GROUPS, ASSET_STATUS, METER_UNITS, PRIORITIES, SCHED_TYPES, STATUS_TEXT, RANK, toISO, parseISO, todayISO, daysBetween, addDays, addInterval,
    intervalDays, defaultGraceDays, graceDays, defaultGraceMeter, graceMeter, intervalLabel, computeStatus, occurrences, complete, recalcFromHistory, setMeter,
    worst, uid, buildSeed, blank, normalize, load, save, fmtNum, usesTime, usesMeter };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  root.LSData = API;
})(typeof window !== 'undefined' ? window : globalThis);
