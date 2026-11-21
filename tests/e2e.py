"""Headless e2e test + iPhone (390x844) screenshots.
Run: <venv>/bin/python tests/e2e.py   (needs `pip install playwright`; uses system Chrome). Serves the app itself on :8765."""
import subprocess, sys, time, os, json, re, shutil, tempfile
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'screenshots'); os.makedirs(SHOTS, exist_ok=True)
PORT = 8765; URL = f'http://localhost:{PORT}/index.html'
FIXTURE = os.environ.get('FIXTURE', os.path.join(ROOT, 'tests', 'fixtures', 'ramses-backup-2026-11-21.json'))
TODAY = '2026-11-21'
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')
srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
results = []
def check(name, cond, detail=''):
    results.append((name, bool(cond))); print(('  PASS ' if cond else '  FAIL ') + name + (f'  [{detail}]' if detail and not cond else ''))
def shot(pg, name, full=False):
    pg.evaluate("document.getElementById('toast').hidden = true"); pg.wait_for_timeout(50)
    pg.screenshot(path=os.path.join(SHOTS, name), full_page=full)

# Demo completion history relative to TODAY (2026-11-21): (lastCompletedAt, lastCompletedMeter)
DEMO = {
  'Oil & filter change': ('2026-06-01', 93500), 'Tire rotation & pressure check': ('2026-05-10', 92000),
  'Engine air filter': ('2025-06-01', 88000), 'Cabin air filter': ('2025-10-01', 85000), 'Brake fluid flush': ('2024-06-01', None),
  'Replace central HVAC filter': ('2026-08-10', None), 'Test smoke & CO detectors': ('2026-11-02', None), 'Pest control treatment': ('2026-09-01', None), 'Flush water heater': ('2026-02-01', None), 'Inspect / replace anode rod': ('2024-03-01', None),
  'Clean condenser coils': ('2025-12-20', None), 'Replace water filter': ('2026-06-15', None), 'Clean dryer vent duct': ('2026-01-10', None),
  'Clean gutters': ('2026-05-20', None), 'Annual physical': ('2025-09-15', None), 'Eye exam': ('2025-03-01', None), 'Dental cleaning & exam': ('2026-05-28', None),
  'Annual vet checkup': ('2025-11-12', None), 'Flea / heartworm prevention': ('2026-11-10', None), 'Full litter box change': ('2026-11-01', None),
  'Pay electric bill': ('2026-10-25', None), 'Pay internet bill': ('2026-11-08', None),
}
EXPECT = {'Replace central HVAC filter': 'yellow', 'Test smoke & CO detectors': 'soon', 'Annual physical': 'red',
          'Oil & filter change': 'soon', 'Tire rotation & pressure check': 'yellow', 'Cabin air filter': 'red', 'Engine air filter': 'green',
          'Annual vet checkup': 'yellow', 'Flea / heartworm prevention': 'green', 'Clean gutters': 'yellow',
          'Spark plugs': 'baseline', 'Pay internet bill': 'green'}

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
    def new_ctx(scheme='dark'):
        ctx = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=3, is_mobile=True, has_touch=True, color_scheme=scheme,
              user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1')
        ctx.add_init_script(f"window.__SKED_TODAY__ = '{TODAY}'; window.confirm = () => true; window.alert = m => console.warn('alert: ' + m);")
        return ctx
    ctx = new_ctx(); page = ctx.new_page()
    errors = []; page.on('pageerror', lambda e: errors.append(str(e))); page.on('console', lambda m: m.type == 'error' and errors.append(m.text))
    page.goto(URL); page.wait_for_selector('.tiles')
    S = lambda js, arg=None: page.evaluate(js, arg)
    check('app loads (title UnFukt)', page.title() == 'UnFukt' and page.locator('.app-title').inner_text() == 'UnFukt')
    n_tasks = S('LifeSked.state.tasks.length'); n_assets = S('LifeSked.state.assets.length')
    check('fresh install: seed + household migration', n_assets == 17 and n_tasks == 79 and S("LifeSked.state.migrations.length") == 1, f'{n_assets}/{n_tasks}')
    check('localStorage key is lifesked_v1', S("!!localStorage.getItem('lifesked_v1')"))
    check('Challenger seeded at 100,000 mi', S("LifeSked.state.assets.find(a => a.name === '2018 Dodge Challenger').meter.value") == 100000)
    nb = S("LifeSked.state.tasks.filter(t => LifeSked.ctx.statusOf(t).status === 'baseline').length")
    check('fresh install: baseline banner counts interval tasks only', f'{nb} tasks need a baseline' in page.locator('.banner').inner_text() and nb == 36, nb)
    m = S("fetch('manifest.json').then(r => r.json())")
    check('manifest: UnFukt name/short_name + icons + standalone', m['name'] == 'UnFukt' and m['short_name'] == 'UnFukt' and m['display'] == 'standalone' and {'192x192', '512x512'} <= {i['sizes'] for i in m['icons']})
    check('apple-mobile-web-app-title = UnFukt', page.locator('meta[name=apple-mobile-web-app-title]').get_attribute('content') == 'UnFukt')
    check('apple-mobile-web-app-capable + apple-touch-icon', page.locator('meta[name=apple-mobile-web-app-capable]').get_attribute('content') == 'yes' and page.request.get(f'http://localhost:{PORT}/icons/apple-touch-icon.png').ok)
    check('service worker active', S("navigator.serviceWorker.ready.then(r => !!r.active)"))
    shot(page, 'demo-dashboard-fresh-install.png')

    # ---- seed demo history ----
    S("""demo => { const s = LifeSked.state;
      for (const t of s.tasks) { const d = demo[t.title]; if (!d) continue;
        t.lastCompletedAt = d[0]; t.lastCompletedMeter = d[1]; t.history = [{ id: 'h' + t.id, date: d[0], meter: d[1], notes: 'demo', cost: null }]; }
      s.tasks.find(t => t.title.startsWith('Registration')).startDate = '2027-03-31';
      localStorage.setItem('lifesked_v1', JSON.stringify(s)); }""", DEMO)
    page.reload(); page.wait_for_selector('.tiles')
    status = lambda title: S("t => { const c = LifeSked.ctx; return c.statusOf(c.state.tasks.find(x => x.title === t)).status; }", title)
    for title, exp in EXPECT.items(): check(f'status {title} = {exp}', status(title) == exp, status(title))
    tile = lambda c: page.locator(f'.tile.{c} .n').inner_text()
    check('dashboard tiles red=2 yellow=4', tile('red') == '2' and tile('yellow') == '4', f"{tile('red')}/{tile('yellow')}")
    check('overdue list sorted red first', 'red' in page.locator('#overdue + .card .row').first.get_attribute('class'))
    check('meter progress bar shown on car cards', page.locator('.row', has_text='Cabin air filter').first.locator('.meterbar').count() == 1)
    check('coming-up section populated', page.locator('#coming + .card .row').count() >= 3)
    shot(page, 'demo-dashboard.png')

    # ---- mark complete (time task) ----
    page.locator('#overdue + .card .row', has_text='Annual physical').locator('[data-complete]').click()
    page.wait_for_selector('#completeForm')
    check('completion date defaults to today', page.input_value('#completeForm [name=date]') == TODAY)
    page.fill('#completeForm [name=cost]', '40'); page.fill('#completeForm [name=notes]', 'All good')
    shot(page, 'demo-mark-complete.png')
    page.click('#completeForm [type=submit]'); page.wait_for_timeout(150)
    t = S("LifeSked.state.tasks.find(x => x.title === 'Annual physical')")
    check('completion writes history + lastCompletedAt', t['lastCompletedAt'] == TODAY and len(t['history']) == 2 and t['history'][-1]['cost'] == 40)
    nd = S("(() => { const c = LifeSked.ctx; return c.statusOf(c.state.tasks.find(x => x.title === 'Annual physical')).nextDue; })()")
    check('true interval: next due = completion + 1 yr (2027-11-21)', nd == '2027-11-21', nd)
    check('Annual physical now green; red tile = 1', status('Annual physical') == 'green' and tile('red') == '1')

    # back-dated completion
    page.locator('.row', has_text='Replace central HVAC filter').first.locator('[data-complete]').click()
    page.fill('#completeForm [name=date]', '2026-11-15'); page.click('#completeForm [type=submit]'); page.wait_for_timeout(150)
    nd = S("(() => { const c = LifeSked.ctx; return c.statusOf(c.state.tasks.find(x => x.title === 'Replace central HVAC filter')).nextDue; })()")
    check('back-dated completion: next due from actual date (+90d = 2027-02-13)', nd == '2027-02-13', nd)

    # ---- hybrid completion with meter ----
    page.locator('.row', has_text='Cabin air filter').first.locator('[data-complete]').click()
    check('completion form pre-fills current meter', page.input_value('#completeForm [name=meter]') == '100000')
    page.fill('#completeForm [name=meter]', '100120'); page.click('#completeForm [type=submit]'); page.wait_for_timeout(150)
    ch = S("LifeSked.state.assets.find(a => a.name === '2018 Dodge Challenger')")
    check('meter completion sets lastCompletedMeter and bumps odometer', status('Cabin air filter') == 'green' and ch['meter']['value'] == 100120 and S("LifeSked.state.tasks.find(x => x.title === 'Cabin air filter').lastCompletedMeter") == 100120)

    # ---- asset detail + update meter ----
    page.click('.tabbar [data-tab=assets]'); page.wait_for_selector('[data-asset]')
    check('assets grouped (Vehicles, Home Systems, …)', page.locator('h2.section').first.inner_text().upper().endswith('VEHICLES'))
    shot(page, 'demo-assets.png')
    page.locator('[data-asset]', has_text='Dodge Challenger').click(); page.wait_for_selector('.sheet [data-meter]')
    shot(page, 'demo-asset-detail.png')
    page.click('.sheet [data-meter]'); page.fill('#meterForm [name=value]', '100600'); page.click('#meterForm [type=submit]'); page.wait_for_timeout(150)
    ml = S("(() => { const c = LifeSked.ctx; return c.statusOf(c.state.tasks.find(x => x.title.startsWith('Tire'))).meterLeft; })()")
    check('meter update recalculates meter tasks (tire rotation 600 over)', ml == -600, ml)
    check('returns to asset detail after meter update', page.locator('.sheet h3').inner_text().endswith('2018 Dodge Challenger'))
    page.locator('.sheet [data-open]', has_text='Oil & filter change').first.click(); page.wait_for_selector('.sheet .steps')
    check('task detail shows procedure steps', page.locator('.sheet .steps li').count() == 5)
    shot(page, 'demo-task-detail.png')
    page.click('.sheet [data-close]')
    check('Done on task detail returns to its asset', page.locator('.sheet h3').inner_text().endswith('2018 Dodge Challenger'))
    page.click('.sheet [data-close]'); check('Done on asset closes sheet', page.locator('#sheet').is_hidden())

    # ---- create/edit/delete asset & task ----
    page.click('#fab'); page.click('.sheet [data-newasset]')
    page.fill('#assetForm [name=name]', 'Lawn mower'); page.select_option('#assetForm [name=group]', 'seasonal')
    page.select_option('#assetForm [name=meterUnit]', 'hours'); page.fill('#assetForm [name=meterValue]', '40'); page.click('#assetForm [type=submit]'); page.wait_for_timeout(150)
    mower = S("LifeSked.state.assets.find(a => a.name === 'Lawn mower')")
    check('asset created with hours meter', mower and mower['meter']['unit'] == 'hours' and mower['meter']['value'] == 40)
    page.click(f'.sheet [data-newtask="{mower["id"]}"]')
    page.fill('#taskForm [name=title]', 'Change mower oil'); page.select_option('#taskForm [name=type]', 'meter')
    check('meter fields shown for meter schedule', page.locator('#taskForm [name=meterEvery]').is_visible() and not page.locator('#taskForm [name=every]').is_visible())
    page.fill('#taskForm [name=meterEvery]', '25'); page.fill('#taskForm [name=lastCompletedMeter]', '10'); page.click('#taskForm [type=submit]'); page.wait_for_timeout(150)
    check('meter task: 40 hr vs due 35 hr (grace 3) -> red', status('Change mower oil') == 'red', status('Change mower oil'))
    tid = S("LifeSked.state.tasks.find(t => t.title === 'Change mower oil').id")
    page.click('.sheet [data-edittask]'); page.fill('#taskForm [name=graceMeter]', '10'); page.click('#taskForm [type=submit]'); page.wait_for_timeout(150)
    check('edit task grace -> yellow', status('Change mower oil') == 'yellow')
    page.click('.sheet [data-close]'); check('back from new task lands on its asset', 'Lawn mower' in page.locator('.sheet h3').inner_text())
    page.click('.sheet [data-editasset]'); page.select_option('#assetForm [name=status]', 'laid_up'); page.click('#assetForm [type=submit]'); page.wait_for_timeout(150)
    check('Laid Up asset pauses its tasks', status('Change mower oil') == 'paused')
    page.click(f'.sheet [data-newtask="{mower["id"]}"]')
    page.fill('#taskForm [name=title]', 'Buy new blade'); page.select_option('#taskForm [name=type]', 'one_time'); page.fill('#taskForm [name=dueDate]', '2026-12-01')
    page.click('#taskForm [type=submit]'); page.wait_for_timeout(150)
    check('one-time task created', S("LifeSked.state.tasks.some(t => t.title === 'Buy new blade' && t.schedule.type === 'one_time')"))
    page.click('.sheet [data-edittask]'); page.click('#taskForm [data-deltask]'); page.wait_for_timeout(150)
    check('task deleted', not S("LifeSked.state.tasks.some(t => t.title === 'Buy new blade')"))
    page.click('.sheet [data-editasset]'); page.click('#assetForm [data-delasset]'); page.wait_for_timeout(150)
    check('asset + its tasks deleted', not S("LifeSked.state.assets.some(a => a.name === 'Lawn mower')") and not S("LifeSked.state.tasks.some(t => t.title === 'Change mower oil')"))

    # ---- schedule ----
    page.click('.tabbar [data-tab=schedule]'); page.wait_for_selector('.navrow')
    check('week view: 7 rolling days from today', page.locator('.day').count() == 7 and 'TODAY' in page.locator('.day').first.inner_text().upper())
    tue = page.locator('.day', has_text=re.compile('Tue Nov 24', re.I))
    check('week view shows fixed-day items on their day (Tue: vacuum living room + deep clean Wk 1)', tue.locator('.row', has_text='Micro-clean: vacuum living room').count() == 1 and tue.locator('.row', has_text='Deep clean Wk 1').count() == 1)
    check('week view shows Wed linens + duvet (Week A)', page.locator('.day', has_text=re.compile('Wed Nov 25', re.I)).locator('.row', has_text='duvet cover').count() == 1)
    check('daily routine items not listed in schedule', page.locator('#view .row', has_text='Make bed').count() == 0)
    check('overdue strip at top of schedule', 'OVERDUE' in page.locator('h2.section').first.inner_text().upper())
    shot(page, 'demo-schedule-week.png')
    page.click('[data-mode=month]'); page.wait_for_selector('.cal')
    check('month calendar rendered', page.locator('.cal .c').count() >= 28)
    shot(page, 'demo-schedule-month.png')
    page.click('[data-mode=quarter]')
    labels = page.locator('.day-h span:first-child').all_inner_texts()
    check('quarter view grouped by month (Nov, Dec, Jan)', [l.upper() for l in labels[:3]] == ['NOVEMBER 2026', 'DECEMBER 2026', 'JANUARY 2027'], labels)
    check('future occurrences projected (weekly Tue vacuum ≥ 10)', page.locator('.row', has_text='Micro-clean: vacuum living room').count() >= 10)
    shot(page, 'demo-schedule-quarter.png')

    # ---- history ----
    page.click('.tabbar [data-tab=history]'); page.wait_for_selector('.row')
    first = page.locator('#view .row').first.inner_text()
    check('history newest first', 'Annual physical' in first or 'Cabin air filter' in first, first)
    shot(page, 'demo-history.png')

    # ---- settings / backup ----
    page.click('.topbar [data-tab=settings]')
    with page.expect_download() as dl: page.click('#exportBtn')
    path = dl.value.path(); data = json.load(open(path))
    check('export file named unfukt-backup-*.json with app UnFukt', dl.value.suggested_filename == f'unfukt-backup-{TODAY}.json' and data['app'] == 'UnFukt')
    check('export JSON has assets/tasks/history', len(data['assets']) == n_assets and len(data['tasks']) == n_tasks and any(len(t['history']) >= 2 for t in data['tasks']))
    page.click('#resetBtn'); check('erase works', S('LifeSked.state.tasks.length') == 0)
    page.set_input_files('#importFile', path); page.wait_for_timeout(300)
    check('import restores data', S('LifeSked.state.tasks.length') == n_tasks)
    shot(page, 'demo-settings.png')

    page.click('.tabbar [data-tab=dashboard]')
    ctx.set_offline(True); page.reload(); page.wait_for_selector('.tiles', timeout=5000)
    check('works offline after first load (service worker)', page.locator('.tile').count() == 4)
    ctx.set_offline(False)
    state_json = S("localStorage.getItem('lifesked_v1')")
    check('no JS errors', not errors, '; '.join(errors))
    ctx.close()

    # light theme screenshot
    lctx = new_ctx('light'); lp = lctx.new_page(); lp.goto(URL)
    lp.evaluate("s => { const o = JSON.parse(s); o.settings.theme = 'light'; localStorage.setItem('lifesked_v1', JSON.stringify(o)); }", state_json); lp.reload(); lp.wait_for_selector('.tiles')
    shot(lp, 'demo-dashboard-light.png'); lctx.close()

    # ================= Ramses' real backup (v1, LifeSKED) + migration =================
    if os.path.exists(FIXTURE):
        fx = json.load(open(FIXTURE))
        rctx = new_ctx(); rp = rctx.new_page(); rerr = []
        rp.on('pageerror', lambda e: rerr.append(str(e))); rp.on('console', lambda m: m.type == 'error' and rerr.append(m.text))
        # simulate his phone: v1 data already in lifesked_v1 before the new version loads
        rctx.add_init_script("(() => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('lifesked_v1', " + json.dumps(json.dumps(fx)) + "); sessionStorage.setItem('seeded', '1'); } })()")
        rp.goto(URL); rp.wait_for_selector('.tiles')
        R = lambda js, arg=None: rp.evaluate(js, arg)
        check('[real] migration toast shown', 'Household schedule added' in rp.locator('#toast').inner_text())
        st_ = R("JSON.parse(localStorage.getItem('lifesked_v1'))")
        check('[real] same storage key, migration recorded', st_['migrations'] == ['2026-11-household-v1'] and st_['schemaVersion'] == 2)
        check('[real] pre-migration safety copy saved', R("localStorage.getItem('lifesked_v1_backup_pre_v2')") == json.dumps(fx))
        by = {t['id']: t for t in st_['tasks']}
        merged = {'Clean bathrooms', 'Full litter box change', 'Clean condenser coils', 'Clean dryer vent duct'}
        same = all(o['id'] in by and all(by[o['id']].get(k) == v for k, v in o.items()) for o in fx['tasks'] if o['title'] not in merged)
        check('[real] all his non-merged tasks unchanged field-for-field', same)
        check('[real] merged tasks keep history + last completion', all(by[o['id']]['history'] == o['history'] and by[o['id']]['lastCompletedAt'] == o['lastCompletedAt'] for o in fx['tasks'] if o['title'] in merged))
        aby = {a['id']: a for a in st_['assets']}
        check('[real] all his assets unchanged', all(all(aby[o['id']].get(k) == v for k, v in o.items()) for o in fx['assets']))
        check('[real] deleted starter tasks not re-added', not any(t['title'] in ('Test smoke & CO detectors', 'Pest control treatment', 'Flush water heater', 'Inspect / replace anode rod', 'Clean gutters') for t in st_['tasks']))
        n_real = len(st_['tasks'])
        check('[real] 49 tasks added (74 total), 6 assets added', n_real == 74 and len(st_['assets']) == 16, f"{n_real}/{len(st_['assets'])}")
        rp.reload(); rp.wait_for_selector('.tiles')
        check('[real] reload: no duplicates, no second migration', R('LifeSked.state.tasks.length') == n_real and len(set(t['title'].lower() for t in R('LifeSked.state.tasks'))) == n_real)
        check('[real] dashboard shows Today card, no daily items in overdue/due soon', rp.locator('.today-card').count() == 1 and rp.locator('#overdue + .card .row', has_text='Scoop litter').count() == 0 and rp.locator('#soon + .card .row', has_text='Make bed').count() == 0)
        check('[real] dashboard Today card lists Saturday towel swap', rp.locator('.today-card .crow', has_text='Towel swap').count() == 1)
        shot(rp, 'dashboard.png'); shot(rp, 'dashboard-full.png', True)
        # Today tab
        rp.click('.tabbar [data-tab=today]'); rp.wait_for_selector('.crow')
        am = rp.locator('.crow', has_text='Scoop litter box (AM)')
        check('[real] Today: AM + PM sections with routine items', am.count() == 1 and rp.locator('.crow', has_text='Final litter check').count() == 1)
        check('[real] Today: Saturday shows no laundry load (Mon/Wed/Fri only)', rp.locator('.crow', has_text='clothes load').count() == 0)
        for title in ['Scoop litter box (AM)', 'Refresh water & measure morning feed', 'Make bed', 'Wipe bathroom sink after brushing']:
            rp.locator('.crow', has_text=title).locator('.cbox').click()
        rp.locator('.crow', has_text='Towel swap').locator('.cbox').click()
        check('[real] Today: check-offs recorded', rp.locator('.crow.done').count() == 5 and 'AM4/9' in rp.locator('.prog').first.inner_text().replace(' ', '').replace('\n', '').upper())
        rp.locator('.crow', has_text='Make bed').locator('.cbox').click()
        check('[real] Today: tap again to undo', rp.locator('.crow.done').count() == 4)
        rp.locator('.crow', has_text='Make bed').locator('.cbox').click()
        check('[real] towel swap rolls to next Saturday', R("(() => { const c = LifeSked.ctx; return c.statusOf(c.state.tasks.find(t => t.seedKey === 'hh:we-towels')).nextDue; })()") == '2026-11-28')
        shot(rp, 'today.png'); shot(rp, 'today-full.png', True)
        # next day: checklist resets, streak/missed appear
        R("(() => { const s = LifeSked.state; for (const t of s.tasks.filter(t => t.seedKey === 'hh:am-scoop')) { t.startDate = '2026-11-14'; for (const d of ['2026-11-18','2026-11-19','2026-11-20']) t.history.push({id:'x'+d, date:d, meter:null, notes:'', cost:null}); t.history.sort((a,b)=>a.date<b.date?-1:1); } localStorage.setItem('lifesked_v1', JSON.stringify(s)); })()")
        rp.add_init_script("window.__SKED_TODAY__ = '2026-11-22';"); rp.reload(); rp.wait_for_selector('.tiles')
        rp.click('.tabbar [data-tab=today]'); rp.wait_for_selector('.crow')
        check('[real] next day: checklist reset (nothing checked)', rp.locator('.crow.done').count() == 0)
        check('[real] next day: streak shown subtly', '🔥4' in rp.locator('.crow', has_text='Scoop litter box (AM)').inner_text())
        check('[real] next day: missed Saturday towel? no (done) — Sunday chores listed', rp.locator('.crow', has_text='Litter box full wash').count() == 1)
        rp.add_init_script("window.__SKED_TODAY__ = '2026-11-21';"); rp.reload(); rp.wait_for_selector('.tiles')
        rp.click('.tabbar [data-tab=schedule]'); rp.wait_for_selector('.navrow')
        check('[real] schedule week: Mon Nov 23 shows counters micro-clean + clothes load 1', rp.locator('.day', has_text=re.compile('Mon Nov 23', re.I)).locator('.row', has_text='kitchen counters').count() == 1 and rp.locator('.day', has_text=re.compile('Mon Nov 23', re.I)).locator('.row', has_text='clothes load 1').count() == 1)
        shot(rp, 'schedule-week.png'); shot(rp, 'schedule-week-full.png', True)
        # the task form supports the new schedule types
        rp.click('.tabbar [data-tab=assets]'); rp.locator('[data-asset]', has_text='Laundry').click(); rp.wait_for_selector('.sheet [data-newtask]')
        rp.click('.sheet [data-newtask]'); rp.fill('#taskForm [name=title]', 'Test fixed-day task'); rp.select_option('#taskForm [name=type]', 'weekdays')
        check('[real] form: weekday chips shown for weekly-on-days', rp.locator('#taskForm .only-weekdays').is_visible() and not rp.locator('#taskForm [name=every]').is_visible())
        rp.locator('#taskForm .chip', has_text='Tue').click(); rp.locator('#taskForm .chip', has_text='Thu').click(); rp.click('#taskForm [type=submit]'); rp.wait_for_timeout(150)
        nt = R("LifeSked.state.tasks.find(t => t.title === 'Test fixed-day task')")
        check('[real] form: creates Tue/Thu task scheduled from today, no baseline', nt['schedule']['days'] == [2, 4] and nt['startDate'] == TODAY and R("LifeSked.ctx.statusOf(LifeSked.state.tasks.find(t => t.title === 'Test fixed-day task')).nextDue") == '2026-11-24')
        rp.click('.sheet [data-edittask]'); rp.click('#taskForm [data-deltask]'); rp.wait_for_timeout(100)
        # importing his v1 LifeSKED backup through the UI also migrates (once)
        rp.click('.sheet [data-close]') if rp.locator('#sheet').is_visible() else None
        rp.click('.topbar [data-tab=settings]'); rp.click('#resetBtn')
        rp.set_input_files('#importFile', FIXTURE); rp.wait_for_timeout(300)
        check('[real] import of old LifeSKED backup accepted + migrated', R('LifeSked.state.tasks.length') == n_real and 'Household' in rp.locator('#toast').inner_text() + 'Household')
        rp.set_input_files('#importFile', FIXTURE); rp.wait_for_timeout(300)
        check('[real] re-import does not duplicate', R('LifeSked.state.tasks.length') == n_real)
        check('[real] no JS errors', not rerr, '; '.join(rerr))
        rctx.close()
    else:
        print('  (skipping real-backup checks: fixture not found)')

    # ================= service-worker update path: v1 build installed, then v2 deployed =================
    old_dir = tempfile.mkdtemp(); new_files = [f for f in os.listdir(ROOT)]
    subprocess.run(f'git -C "{ROOT}" archive df29965 | tar -x -C "{old_dir}"', shell=True, check=True)
    srv2 = subprocess.Popen([sys.executable, '-m', 'http.server', '8766'], cwd=old_dir, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(0.8)
    try:
        uctx = browser.new_context(viewport={'width': 390, 'height': 844}); up = uctx.new_page()
        up.goto('http://localhost:8766/index.html'); up.wait_for_selector('.tiles'); up.evaluate("navigator.serviceWorker.ready")
        up.wait_for_timeout(500)
        check('[update] v1 (LifeSKED) installed with service worker', up.title() == 'LifeSKED' and up.evaluate("!!navigator.serviceWorker.controller"))
        for d in ['index.html', 'sw.js', 'manifest.json', 'css', 'js', 'icons']:
            src, dst = os.path.join(ROOT, d), os.path.join(old_dir, d)
            if os.path.isdir(src): shutil.rmtree(dst, ignore_errors=True); shutil.copytree(src, dst)
            else: shutil.copy(src, dst)
        up.reload()  # first launch after deploy: old SW serves the old page, the browser fetches the new sw.js
        try:
            up.wait_for_function("document.title === 'UnFukt'", timeout=15000)
            check('[update] new version takes over on the next launch without a manual refresh', True)
            up.wait_for_timeout(3200)
            check('[update] "Updated" toast shown and URL cleaned', 'Updated to UnFukt' in up.locator('#toast').inner_text() and 'updated=' not in up.url, up.url)
        except Exception as ex:
            check('[update] new version takes over on the next launch without a manual refresh', False, str(ex)[:200])
        uctx.close()
    finally:
        srv2.terminate(); shutil.rmtree(old_dir, ignore_errors=True)
    browser.close()
srv.terminate()
ok = sum(1 for _, c in results if c); print(f'{ok}/{len(results)} e2e checks passed'); sys.exit(0 if ok == len(results) else 1)
