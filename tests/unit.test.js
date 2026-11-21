// Run: node tests/unit.test.js
const assert = require('assert');
const D = require('../js/data.js');
let pass = 0; const t = (name, fn) => { fn(); pass++; console.log('  ✓ ' + name); };
const today = '2026-11-21';
const O = { today, dueSoonDays: 14, dueSoonMeterPct: 15 };
const mk = (schedule, extra) => Object.assign({ schedule: Object.assign({ type: 'time', every: 1, unit: 'year', meterEvery: null, dueDate: null }, schedule), history: [], lastCompletedAt: null, lastCompletedMeter: null, graceDays: null, graceMeter: null }, extra || {});
const car = v => ({ status: 'active', meter: { unit: 'miles', value: v, log: [] } });
const st = (task, a) => D.computeStatus(task, a, O);

t('addInterval: months/years/clamping/weeks/days', () => {
  assert.strictEqual(D.addInterval('2026-01-31', 1, 'month'), '2026-02-28');
  assert.strictEqual(D.addInterval('2024-02-29', 1, 'year'), '2025-02-28');
  assert.strictEqual(D.addInterval('2026-11-21', 2, 'week'), '2026-12-05');
  assert.strictEqual(D.addInterval('2026-08-23', 90, 'day'), '2026-11-21');
});
t('default grace: 25% of interval, max 14, min 1; meter 10%', () => {
  assert.strictEqual(D.defaultGraceDays(mk({ every: 1, unit: 'week' })), 2);
  assert.strictEqual(D.defaultGraceDays(mk({ every: 1, unit: 'month' })), 8);
  assert.strictEqual(D.defaultGraceDays(mk({ every: 1, unit: 'year' })), 14);
  assert.strictEqual(D.defaultGraceMeter(mk({ type: 'meter', meterEvery: 8000 })), 800);
});
t('never completed -> baseline', () => assert.strictEqual(st(mk({})).status, 'baseline'));
t('time GREEN (due in 60d)', () => { const r = st(mk({ every: 6, unit: 'month' }, { lastCompletedAt: '2026-07-20' })); assert.strictEqual(r.status, 'green'); assert.strictEqual(r.nextDue, '2027-01-20'); });
t('time DUE SOON within 14 days', () => assert.strictEqual(st(mk({ every: 1, unit: 'month' }, { lastCompletedAt: '2026-10-31' })).status, 'soon'));
t('due today = soon, not overdue', () => assert.strictEqual(st(mk({ every: 1, unit: 'month' }, { lastCompletedAt: '2026-10-21' })).status, 'soon'));
t('time YELLOW: 5 days late on yearly (grace 14)', () => assert.strictEqual(st(mk({}, { lastCompletedAt: '2025-11-16' })).status, 'yellow'));
t('time YELLOW at exactly grace limit', () => assert.strictEqual(st(mk({}, { lastCompletedAt: '2025-11-07' })).status, 'yellow'));
t('time RED past grace', () => assert.strictEqual(st(mk({}, { lastCompletedAt: '2025-11-06' })).status, 'red'));
t('per-task grace override', () => {
  assert.strictEqual(st(mk({ every: 1, unit: 'month' }, { lastCompletedAt: '2026-10-17', graceDays: 3 })).status, 'red');
  assert.strictEqual(st(mk({ every: 1, unit: 'month' }, { lastCompletedAt: '2026-10-17', graceDays: 10 })).status, 'yellow');
});
t('startDate sets first due for never-done task', () => { const r = st(mk({}, { startDate: '2026-12-01' })); assert.strictEqual(r.nextDue, '2026-12-01'); assert.strictEqual(r.status, 'soon'); });
t('meter: green / soon (15%) / yellow / red (10% grace)', () => {
  const task = mk({ type: 'meter', meterEvery: 8000 }, { lastCompletedMeter: 92000, lastCompletedAt: '2026-01-01' });
  assert.strictEqual(st(task, car(95000)).status, 'green');
  assert.strictEqual(st(task, car(99000)).status, 'soon');   // 1000 left <= 1200
  assert.strictEqual(st(task, car(100500)).status, 'yellow'); // 500 over, grace 800
  assert.strictEqual(st(task, car(101000)).status, 'red');
  assert.strictEqual(st(task, car(95000)).meterProgress, 3000 / 8000);
});
t('meter task without meter baseline -> baseline', () => assert.strictEqual(st(mk({ type: 'meter', meterEvery: 8000 }), car(100000)).status, 'baseline'));
t('hybrid: whichever comes first', () => {
  const task = mk({ type: 'hybrid', every: 6, unit: 'month', meterEvery: 8000 }, { lastCompletedAt: '2026-10-01', lastCompletedMeter: 92000 });
  let r = st(task, car(101000)); assert.strictEqual(r.status, 'red'); assert.strictEqual(r.reason, 'meter');
  r = st(task, car(93000)); assert.strictEqual(r.status, 'green');
  task.lastCompletedAt = '2026-04-01'; r = st(task, car(93000)); assert.strictEqual(r.status, 'red'); assert.strictEqual(r.reason, 'time');
});
t('updating asset meter recalculates meter tasks', () => {
  const a = car(95000), task = mk({ type: 'meter', meterEvery: 8000 }, { lastCompletedMeter: 92000 });
  assert.strictEqual(st(task, a).status, 'green'); D.setMeter(a, 101500, today); assert.strictEqual(st(task, a).status, 'red'); assert.strictEqual(a.meter.log.length, 1);
});
t('one_time: due date, then done after completion', () => {
  const task = mk({ type: 'one_time', dueDate: '2026-11-17' });
  assert.strictEqual(st(task).status, 'yellow');
  D.complete(task, null, { date: today }); const r = st(task); assert.strictEqual(r.status, 'done'); assert.strictEqual(r.nextDue, null);
});
t('Laid Up / Retired assets pause scheduling', () => {
  const task = mk({}, { lastCompletedAt: '2020-01-01' });
  assert.strictEqual(st(task, { status: 'laid_up' }).status, 'paused');
  assert.strictEqual(st(task, { status: 'retired' }).status, 'paused');
  assert.strictEqual(st(task, { status: 'seasonal' }).status, 'red');
});
t('completion: history + lastCompletedAt/Meter, true interval roll-forward', () => {
  const a = car(100000), task = mk({ type: 'hybrid', every: 6, unit: 'month', meterEvery: 8000 }, { lastCompletedAt: '2025-01-01', lastCompletedMeter: 85000 });
  assert.strictEqual(st(task, a).status, 'red');
  D.complete(task, a, { date: '2026-11-15', meter: 100250, cost: '89.99', notes: 'Pennzoil' });
  assert.strictEqual(task.lastCompletedAt, '2026-11-15'); assert.strictEqual(task.lastCompletedMeter, 100250);
  const r = st(task, a); assert.strictEqual(r.nextDue, '2027-05-15'); assert.strictEqual(r.dueMeter, 108250); assert.strictEqual(r.status, 'green');
  assert.strictEqual(a.meter.value, 100250); assert.strictEqual(task.history[0].cost, 89.99);
});
t('back-dated completion does not override newer one', () => {
  const task = mk({ every: 1, unit: 'month' }); D.complete(task, null, { date: '2026-11-01' }); D.complete(task, null, { date: '2026-09-01' });
  assert.strictEqual(task.lastCompletedAt, '2026-11-01');
});
t('occurrences project forward from true next due', () => {
  const o = D.occurrences(mk({ every: 1, unit: 'week' }, { lastCompletedAt: '2026-11-20' }), null, '2026-11-22', '2026-12-31', O);
  assert.deepStrictEqual(o.map(x => x.date), ['2026-11-27', '2026-12-04', '2026-12-11', '2026-12-18', '2026-12-25']);
});
t('seed: Challenger at 100,000 mi with hybrid oil change; all tasks start as baseline', () => {
  const s = D.buildSeed(); const ch = s.assets.find(a => a.name === '2018 Dodge Challenger');
  assert.strictEqual(ch.meter.value, 100000); assert.strictEqual(ch.group, 'vehicles');
  const oil = s.tasks.find(x => x.title.startsWith('Oil')); assert.strictEqual(oil.schedule.type, 'hybrid'); assert.strictEqual(oil.schedule.meterEvery, 8000);
  assert.ok(s.tasks.find(x => x.title === 'Replace central HVAC filter').schedule.every === 90);
  assert.ok(s.tasks.every(x => D.computeStatus(x, s.assets.find(a => a.id === x.assetId), O).status === 'baseline'));
});

// ---------- v2: calendar-rule schedules ----------
const R = (schedule, extra) => mk(schedule, Object.assign({ startDate: '2026-11-16' }, extra || {})); // Mon Nov 16 2026
t('weekdays: next scheduled day after last completion', () => {
  const task = R({ type: 'weekdays', days: [1, 3, 5] });           // Mon/Wed/Fri
  assert.strictEqual(D.nextRuleDate(task, '2026-11-21'), '2026-11-23'); // Sat -> Mon
  task.lastCompletedAt = '2026-11-20';                                // did Friday's
  const r = st(task); assert.strictEqual(r.nextDue, '2026-11-23'); assert.strictEqual(r.status, 'green');
});
t('weekdays: due today = soon; 1 day late = yellow; 2+ days = red', () => {
  const task = R({ type: 'weekdays', days: [6] }, { lastCompletedAt: '2026-11-14' }); // Sat
  assert.strictEqual(st(task).status, 'soon');                                    // today is Sat
  assert.strictEqual(D.computeStatus(task, null, Object.assign({}, O, { today: '2026-11-22' })).status, 'yellow');
  assert.strictEqual(D.computeStatus(task, null, Object.assign({}, O, { today: '2026-11-23' })).status, 'red');
});
t('weekdays: never done + startDate today schedules from today (no baseline)', () => {
  const task = mk({ type: 'weekdays', days: [3] }, { startDate: today });
  assert.strictEqual(st(task).nextDue, '2026-11-25'); assert.strictEqual(st(task).status, 'green');
});
t('weekdays: late completion rolls to the next occurrence after completion', () => {
  const task = R({ type: 'weekdays', days: [1] });                    // Mon; missed Nov 16
  assert.strictEqual(D.computeStatus(task, null, Object.assign({}, O, { today: '2026-11-18' })).status, 'red');
  D.complete(task, null, { date: '2026-11-18' });
  assert.strictEqual(D.computeStatus(task, null, Object.assign({}, O, { today: '2026-11-18' })).nextDue, '2026-11-23');
});
t('weekdays: early completion (night before) covers the upcoming occurrence', () => {
  const task = R({ type: 'weekdays', days: [5] }, { lastCompletedAt: '2026-11-13' }); // Fri
  D.complete(task, null, { date: '2026-11-19' });                     // Thursday night
  assert.strictEqual(task.lastCoveredDue, '2026-11-20');
  assert.strictEqual(D.computeStatus(task, null, Object.assign({}, O, { today: '2026-11-20' })).nextDue, '2026-11-27');
  D.uncomplete(task, '2026-11-19'); assert.strictEqual(task.lastCoveredDue, null);
});
t('nweekly: every 2 weeks on Wed, Week A/B from anchor', () => {
  const a = R({ type: 'nweekly', every: 2, day: 3, weekOffset: 0, anchor: '2026-11-23' });
  const b = R({ type: 'nweekly', every: 2, day: 3, weekOffset: 1, anchor: '2026-11-23' });
  assert.strictEqual(D.nextRuleDate(a, '2026-11-21'), '2026-11-25');
  assert.strictEqual(D.nextRuleDate(b, '2026-11-21'), '2026-12-02');
  assert.strictEqual(D.nextRuleDate(a, '2026-11-26'), '2026-12-09');
  assert.strictEqual(D.nextRuleDate(a, '2026-11-10'), '2026-11-11');   // works before the anchor too
});
t('nweekly: 4-week rotation Wk1 Tue, Wk2–4 Thu', () => {
  const wk = (day, off) => R({ type: 'nweekly', every: 4, day, weekOffset: off, anchor: '2026-11-23' });
  assert.deepStrictEqual([wk(2, 0), wk(4, 1), wk(4, 2), wk(4, 3)].map(x => D.nextRuleDate(x, '2026-11-21')), ['2026-11-24', '2026-12-03', '2026-12-10', '2026-12-17']);
  const o = D.occurrences(Object.assign(wk(2, 0), { startDate: today }), null, today, '2027-01-31', O).map(x => x.date);
  assert.deepStrictEqual(o, ['2026-11-24', '2026-12-22', '2027-01-19']);
});
t('months: quarterly Feb/May/Aug/Nov, due by month end, completion in-month covers it', () => {
  const task = R({ type: 'months', months: [1, 4, 7, 10] });
  assert.strictEqual(st(task).nextDue, '2026-11-30'); assert.strictEqual(st(task).status, 'soon');
  D.complete(task, null, { date: '2026-11-21' });
  assert.strictEqual(st(task).nextDue, '2027-02-28');
});
t('daily: due today until checked; check/uncheck; streak + misses', () => {
  const task = mk({ type: 'daily' }, { startDate: '2026-11-10' });
  assert.strictEqual(st(task).status, 'soon');
  for (const d of ['2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20']) D.complete(task, null, { date: d });
  assert.strictEqual(D.dailyStats(task, today).streak, 4);               // not done today yet, streak through yesterday
  D.complete(task, null, { date: today });
  assert.strictEqual(st(task).status, 'green');
  const ds = D.dailyStats(task, today); assert.strictEqual(ds.streak, 5); assert.strictEqual(ds.doneToday, true); assert.strictEqual(ds.missed, 3); assert.strictEqual(ds.window, 7);
  D.uncomplete(task, today); assert.strictEqual(st(task).status, 'soon'); assert.strictEqual(task.lastCompletedAt, '2026-11-20');
  assert.deepStrictEqual(D.occurrences(task, null, today, '2026-12-31', O), []);   // daily items never flood the schedule
});
t('scheduledOn respects startDate', () => {
  const task = mk({ type: 'weekdays', days: [6] }, { startDate: '2026-11-21' });
  assert.ok(D.scheduledOn(task, '2026-11-21')); assert.ok(!D.scheduledOn(task, '2026-11-14')); assert.ok(!D.scheduledOn(task, '2026-11-22'));
});

// ---------- v2: household migration against Ramses' real backup ----------
const fs = require('fs');
const FIX = process.env.FIXTURE || require('path').join(__dirname, 'fixtures', 'ramses-backup-2026-11-21.json');
if (!fs.existsSync(FIX)) { console.log('  (skipping migration fixture tests: ' + FIX + ' not found; fixture is private and git-ignored)'); console.log(pass + ' unit tests passed'); process.exit(0); }
const original = JSON.parse(fs.readFileSync(FIX, 'utf8'));
const deep = x => JSON.parse(JSON.stringify(x));
const MERGED = ['Clean bathrooms', 'Full litter box change', 'Clean condenser coils', 'Clean dryer vent duct'];
const DELETED = ['Test smoke & CO detectors', 'Pest control treatment', 'Flush water heater', 'Inspect / replace anode rod', 'Clean gutters'];
let migrated;
t('migration: adds the household schedule once; idempotent on reload', () => {
  const s = D.normalize(deep(original));
  const rep = D.migrate(s, today); migrated = s;
  assert.strictEqual(rep.merged.length, 4); assert.ok(rep.added.length >= 45, 'added ' + rep.added.length);
  const n = s.tasks.length;
  const s2 = D.normalize(deep(s)); const rep2 = D.migrate(s2, '2026-12-01');
  assert.strictEqual(rep2.added.length + rep2.merged.length, 0); assert.strictEqual(s2.tasks.length, n);
  // even if the migration flag were lost, nothing duplicates (dedupe by seed key / title)
  const s3 = D.normalize(deep(s)); s3.migrations = []; const rep3 = D.migrate(s3, today);
  assert.strictEqual(rep3.added.length, 0); assert.strictEqual(s3.tasks.length, n);
  const titles = s.tasks.map(x => D.normTitle(x.title)); assert.strictEqual(new Set(titles).size, titles.length, 'no duplicate titles');
});
t('migration: none of his other tasks or assets change', () => {
  const byId = new Map(migrated.tasks.map(x => [x.id, x]));
  for (const o of original.tasks) {
    const m = byId.get(o.id); assert.ok(m, 'kept ' + o.title);
    if (MERGED.includes(o.title)) continue;
    for (const k of Object.keys(o)) assert.deepStrictEqual(m[k], o[k], o.title + '.' + k);
  }
  const aById = new Map(migrated.assets.map(x => [x.id, x]));
  for (const o of original.assets) { const m = aById.get(o.id); for (const k of Object.keys(o)) assert.deepStrictEqual(m[k], o[k], o.name + '.' + k); }
  assert.deepStrictEqual(migrated.settings, original.settings);
});
t('migration: merged tasks keep history + last completion, take the PDF schedule', () => {
  const byId = new Map(migrated.tasks.map(x => [x.id, x]));
  for (const o of original.tasks.filter(x => MERGED.includes(x.title))) {
    const m = byId.get(o.id);
    assert.deepStrictEqual(m.history, o.history); assert.strictEqual(m.lastCompletedAt, o.lastCompletedAt);
    assert.ok(m.seedKey && m.mergedFrom && m.mergedFrom.title === o.title);
  }
  const bath = migrated.tasks.find(x => x.mergedFrom && x.mergedFrom.title === 'Clean bathrooms');
  assert.deepStrictEqual(bath.schedule.days, [3]); assert.strictEqual(st(bath).nextDue, '2026-11-25');
  const litter = migrated.tasks.find(x => x.mergedFrom && x.mergedFrom.title === 'Full litter box change');
  assert.deepStrictEqual(litter.schedule.days, [0]); assert.strictEqual(st(litter).status, 'green');
});
t('migration: does not re-add tasks he deleted', () => {
  for (const d of DELETED) assert.ok(!migrated.tasks.some(x => D.normTitle(x.title) === D.normTitle(d)), d);
});
t('migration: daily/fixed-day items start today, no baseline; Week A = Wed Nov 25', () => {
  const k = key => migrated.tasks.find(x => x.seedKey === 'hh:' + key);
  for (const x of migrated.tasks.filter(x => x.seedKey && D.isRule(x))) assert.notStrictEqual(st(x, migrated.assets.find(a => a.id === x.assetId)).status, 'baseline', x.title);
  assert.strictEqual(st(k('ld-duvet')).nextDue, '2026-11-25'); assert.strictEqual(st(k('mc-mirror')).nextDue, '2026-11-25');
  assert.strictEqual(st(k('dc-1')).nextDue, '2026-11-24'); assert.strictEqual(st(k('dc-4')).nextDue, '2026-12-17');
  assert.strictEqual(k('am-scoop').routine.slot, 'am'); assert.strictEqual(k('ld-mon').routine.slot, 'pm');
});
console.log(pass + ' unit tests passed');
