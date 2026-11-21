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
console.log(pass + ' unit tests passed');
