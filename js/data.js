/* LifeSKED data layer: dates, true-interval scheduling, status, completion, seed data, storage.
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
  const SCHED_TYPES = { time: 'Time', meter: 'Meter', hybrid: 'Hybrid (whichever first)', one_time: 'One-time' };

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
  function defaultGraceDays(t) { return t.schedule.type === 'one_time' ? 7 : Math.max(1, Math.min(14, Math.round(intervalDays(t) * 0.25))); }
  function graceDays(t) { return isNum(t.graceDays) ? Math.max(0, Number(t.graceDays)) : defaultGraceDays(t); }
  /** Default meter grace = 10% of the meter interval. */
  function defaultGraceMeter(t) { return Math.round((Number(t.schedule.meterEvery) || 0) * 0.10); }
  function graceMeter(t) { return isNum(t.graceMeter) ? Math.max(0, Number(t.graceMeter)) : defaultGraceMeter(t); }
  function fmtNum(n) { return Number(n).toLocaleString('en-US'); }
  function intervalLabel(t, asset) {
    const s = t.schedule, unit = (asset && asset.meter && asset.meter.unit) || 'units';
    const time = () => { const n = Number(s.every) || 1; const names = { day: 'Daily', week: 'Weekly', month: 'Monthly', year: 'Yearly' }; return n === 1 ? names[s.unit] : 'Every ' + n + ' ' + s.unit + 's'; };
    if (s.type === 'one_time') return 'One-time' + (s.dueDate ? '' : '');
    if (s.type === 'time') return time();
    if (s.type === 'meter') return 'Every ' + fmtNum(s.meterEvery) + ' ' + unit;
    return time() + ' or ' + fmtNum(s.meterEvery) + ' ' + unit;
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
    const out = []; let d = r.nextDue, i = 0;
    while (d <= to && i < 500) {
      if (d >= from) out.push({ date: d, first: i === 0 });
      if (t.schedule.type === 'one_time') break;
      d = addInterval(d, t.schedule.every, t.schedule.unit); i++;
    }
    return out;
  }

  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

  /** Mark complete: writes history and sets lastCompletedAt / lastCompletedMeter (from latest entry). */
  function complete(t, asset, entry) {
    const e = { id: uid(), date: entry.date || todayISO(), meter: isNum(entry.meter) ? Number(entry.meter) : null, notes: entry.notes || '', cost: isNum(entry.cost) ? Number(entry.cost) : null };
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
    const withMeter = t.history.filter(h => h.meter !== null && h.meter !== undefined);
    t.lastCompletedMeter = withMeter.length ? withMeter[withMeter.length - 1].meter : (t.history.length ? t.lastCompletedMeter : null);
  }
  function setMeter(asset, value, date) {
    asset.meter.value = Number(value);
    asset.meter.log = asset.meter.log || [];
    asset.meter.log.push({ date: date || todayISO(), value: Number(value) });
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
        task('Full litter box change', T(2, 'week'), { priority: 'low', estMinutes: 15 })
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

  // ---------- storage ----------
  const KEY = 'lifesked_v1';
  function blank() { return { version: 1, settings: { dueSoonDays: 14, dueSoonMeterPct: 15, theme: 'dark' }, assets: [], tasks: [] }; }
  function normalize(s) {
    const b = blank();
    s = s || {};
    s.settings = Object.assign(b.settings, s.settings || {});
    s.assets = Array.isArray(s.assets) ? s.assets : [];
    s.tasks = Array.isArray(s.tasks) ? s.tasks : [];
    s.assets.forEach(a => { a.status = a.status || 'active'; a.group = a.group || 'other'; if (a.meter) a.meter.log = a.meter.log || []; });
    s.tasks.forEach(t => { t.history = t.history || []; t.schedule = Object.assign({ type: 'time', every: 1, unit: 'year', meterEvery: null, dueDate: null }, t.schedule || {}); });
    s.version = 1; return s;
  }
  function load(storage) {
    try { const raw = storage.getItem(KEY); if (raw) return normalize(JSON.parse(raw)); } catch (e) { /* fall through to seed */ }
    const s = blank(); Object.assign(s, buildSeed()); save(storage, s); return s;
  }
  function save(storage, s) { storage.setItem(KEY, JSON.stringify(s)); }

  const API = { KEY, GROUPS, ASSET_STATUS, METER_UNITS, PRIORITIES, SCHED_TYPES, STATUS_TEXT, RANK, toISO, parseISO, todayISO, daysBetween, addDays, addInterval,
    intervalDays, defaultGraceDays, graceDays, defaultGraceMeter, graceMeter, intervalLabel, computeStatus, occurrences, complete, recalcFromHistory, setMeter,
    worst, uid, buildSeed, blank, normalize, load, save, fmtNum, usesTime, usesMeter };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  root.LSData = API;
})(typeof window !== 'undefined' ? window : globalThis);
