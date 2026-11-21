"""Headless e2e test + iPhone (390x844) screenshots.
Run: <venv>/bin/python tests/e2e.py   (needs `pip install playwright`; uses system Chrome). Serves the app itself on :8765."""
import subprocess, sys, time, os, json, re
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'screenshots'); os.makedirs(SHOTS, exist_ok=True)
PORT = 8765; URL = f'http://localhost:{PORT}/index.html'
TODAY = '2026-11-21'
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')
srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
results = []
def check(name, cond, detail=''):
    results.append((name, bool(cond))); print(('  PASS ' if cond else '  FAIL ') + name + (f'  [{detail}]' if detail and not cond else ''))
def shot(pg, name, full=False):
    pg.evaluate("document.getElementById('toast').hidden = true")
    pg.screenshot(path=os.path.join(SHOTS, name), full_page=full)

# Demo completion history relative to TODAY (2026-11-21): (lastCompletedAt, lastCompletedMeter)
DEMO = {
  'Oil & filter change': ('2026-06-01', 93500), 'Tire rotation & pressure check': ('2026-05-10', 92000),
  'Engine air filter': ('2025-06-01', 88000), 'Cabin air filter': ('2025-10-01', 85000), 'Brake fluid flush': ('2024-06-01', None),
  'Replace central HVAC filter': ('2026-08-10', None), 'Test smoke & CO detectors': ('2026-11-02', None), 'Clean bathrooms': ('2026-11-17', None),
  'Pest control treatment': ('2026-09-01', None), 'Flush water heater': ('2026-02-01', None), 'Inspect / replace anode rod': ('2024-03-01', None),
  'Clean condenser coils': ('2025-12-20', None), 'Replace water filter': ('2026-06-15', None), 'Clean dryer vent duct': ('2026-01-10', None),
  'Clean gutters': ('2026-05-20', None), 'Annual physical': ('2025-09-15', None), 'Eye exam': ('2025-03-01', None), 'Dental cleaning & exam': ('2026-05-28', None),
  'Annual vet checkup': ('2025-11-12', None), 'Flea / heartworm prevention': ('2026-11-10', None), 'Full litter box change': ('2026-11-01', None),
  'Pay electric bill': ('2026-10-25', None), 'Pay internet bill': ('2026-11-08', None),
}
EXPECT = {'Replace central HVAC filter': 'yellow', 'Test smoke & CO detectors': 'soon', 'Clean bathrooms': 'soon', 'Annual physical': 'red',
          'Oil & filter change': 'soon', 'Tire rotation & pressure check': 'yellow', 'Cabin air filter': 'red', 'Engine air filter': 'green',
          'Annual vet checkup': 'yellow', 'Full litter box change': 'red', 'Flea / heartworm prevention': 'green', 'Clean gutters': 'yellow',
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
    check('app loads (title LifeSKED)', page.title() == 'LifeSKED')
    n_tasks = S('LifeSked.state.tasks.length'); n_assets = S('LifeSked.state.assets.length')
    check('seed loaded on first run', n_assets == 11 and n_tasks == 30, f'{n_assets}/{n_tasks}')
    check('localStorage key is lifesked_v1', S("!!localStorage.getItem('lifesked_v1')"))
    check('Challenger seeded at 100,000 mi', S("LifeSked.state.assets.find(a => a.name === '2018 Dodge Challenger').meter.value") == 100000)
    check('fresh seed: all tasks "needs baseline" banner', '30 tasks need a baseline' in page.locator('.banner').inner_text())
    m = S("fetch('manifest.json').then(r => r.json())")
    check('manifest: name + 192/512 icons + standalone', m['name'] == 'LifeSKED' and m['display'] == 'standalone' and {'192x192', '512x512'} <= {i['sizes'] for i in m['icons']})
    check('apple-mobile-web-app-capable + apple-touch-icon', page.locator('meta[name=apple-mobile-web-app-capable]').get_attribute('content') == 'yes' and page.request.get(f'http://localhost:{PORT}/icons/apple-touch-icon.png').ok)
    check('service worker active', S("navigator.serviceWorker.ready.then(r => !!r.active)"))
    shot(page, 'dashboard-fresh-seed.png')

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
    check('dashboard tiles red=3 yellow=4', tile('red') == '3' and tile('yellow') == '4', f"{tile('red')}/{tile('yellow')}")
    check('overdue list sorted red first', 'red' in page.locator('#overdue + .card .row').first.get_attribute('class'))
    check('meter progress bar shown on car cards', page.locator('.row', has_text='Cabin air filter').first.locator('.meterbar').count() == 1)
    check('coming-up section populated', page.locator('#coming + .card .row').count() >= 3)
    shot(page, 'dashboard.png'); shot(page, 'dashboard-full.png', True)

    # ---- mark complete (time task) ----
    page.locator('#overdue + .card .row', has_text='Annual physical').locator('[data-complete]').click()
    page.wait_for_selector('#completeForm')
    check('completion date defaults to today', page.input_value('#completeForm [name=date]') == TODAY)
    page.fill('#completeForm [name=cost]', '40'); page.fill('#completeForm [name=notes]', 'All good')
    shot(page, 'mark-complete.png')
    page.click('#completeForm [type=submit]'); page.wait_for_timeout(150)
    t = S("LifeSked.state.tasks.find(x => x.title === 'Annual physical')")
    check('completion writes history + lastCompletedAt', t['lastCompletedAt'] == TODAY and len(t['history']) == 2 and t['history'][-1]['cost'] == 40)
    nd = S("(() => { const c = LifeSked.ctx; return c.statusOf(c.state.tasks.find(x => x.title === 'Annual physical')).nextDue; })()")
    check('true interval: next due = completion + 1 yr (2027-11-21)', nd == '2027-11-21', nd)
    check('Annual physical now green; red tile = 2', status('Annual physical') == 'green' and tile('red') == '2')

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
    shot(page, 'assets.png')
    page.locator('[data-asset]', has_text='Dodge Challenger').click(); page.wait_for_selector('.sheet [data-meter]')
    shot(page, 'asset-detail.png')
    page.click('.sheet [data-meter]'); page.fill('#meterForm [name=value]', '100600'); page.click('#meterForm [type=submit]'); page.wait_for_timeout(150)
    ml = S("(() => { const c = LifeSked.ctx; return c.statusOf(c.state.tasks.find(x => x.title.startsWith('Tire'))).meterLeft; })()")
    check('meter update recalculates meter tasks (tire rotation 600 over)', ml == -600, ml)
    check('returns to asset detail after meter update', page.locator('.sheet h3').inner_text().endswith('2018 Dodge Challenger'))
    page.locator('.sheet [data-open]', has_text='Oil & filter change').first.click(); page.wait_for_selector('.sheet .steps')
    check('task detail shows procedure steps', page.locator('.sheet .steps li').count() == 5)
    shot(page, 'task-detail.png')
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
    check('week view lists Clean bathrooms on Tue Nov 24', page.locator('.day', has_text=re.compile('Tue Nov 24', re.I)).locator('.row', has_text='Clean bathrooms').count() == 1)
    check('overdue strip at top of schedule', 'OVERDUE' in page.locator('h2.section').first.inner_text().upper())
    shot(page, 'schedule-week.png'); shot(page, 'schedule-week-full.png', True)
    page.click('[data-mode=month]'); page.wait_for_selector('.cal')
    check('month calendar rendered', page.locator('.cal .c').count() >= 28)
    shot(page, 'schedule-month.png')
    page.click('[data-mode=quarter]')
    labels = page.locator('.day-h span:first-child').all_inner_texts()
    check('quarter view grouped by month (Nov, Dec, Jan)', [l.upper() for l in labels[:3]] == ['NOVEMBER 2026', 'DECEMBER 2026', 'JANUARY 2027'], labels)
    check('future occurrences projected (bathrooms weekly ≥ 10)', page.locator('.row', has_text='Clean bathrooms').count() >= 10)
    shot(page, 'schedule-quarter.png')

    # ---- history ----
    page.click('.tabbar [data-tab=history]'); page.wait_for_selector('.row')
    first = page.locator('#view .row').first.inner_text()
    check('history newest first', 'Annual physical' in first or 'Cabin air filter' in first, first)
    shot(page, 'history.png')

    # ---- settings / backup ----
    page.click('.topbar [data-tab=settings]')
    with page.expect_download() as dl: page.click('#exportBtn')
    path = dl.value.path(); data = json.load(open(path))
    check('export JSON has assets/tasks/history', len(data['assets']) == n_assets and len(data['tasks']) == n_tasks and any(len(t['history']) >= 2 for t in data['tasks']))
    page.click('#resetBtn'); check('erase works', S('LifeSked.state.tasks.length') == 0)
    page.set_input_files('#importFile', path); page.wait_for_timeout(300)
    check('import restores data', S('LifeSked.state.tasks.length') == n_tasks)
    shot(page, 'settings.png')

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
    shot(lp, 'dashboard-light.png'); lctx.close(); browser.close()
srv.terminate()
ok = sum(1 for _, c in results if c); print(f'{ok}/{len(results)} e2e checks passed'); sys.exit(0 if ok == len(results) else 1)
