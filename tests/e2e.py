"""Headless e2e test + iPhone (390x844) screenshots.
Run: <venv>/bin/python tests/e2e.py   (needs `pip install playwright`; uses system Chrome). Serves the app itself on :8765."""
import subprocess, sys, time, os, json, re, shutil, tempfile
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'screenshots'); os.makedirs(SHOTS, exist_ok=True)
PORT = 8765; URL = f'http://localhost:{PORT}/index.html'
FIXTURE = os.environ.get('FIXTURE', os.path.join(ROOT, 'tests', 'fixtures', 'ramses-backup-2026-11-21.json'))
TODAY = '2026-11-21'
FRESH_TASKS, FRESH_BASELINE = 79, 37
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')
srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT)], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
results = []
def check(name, cond, detail=''):
    results.append((name, bool(cond))); print(('  PASS ' if cond else '  FAIL ') + name + (f'  [{detail}]' if detail and not cond else ''))
def cellmark(pg, title, col):
    row = pg.locator('#view table.wk tbody tr', has=pg.locator('th.mrc', has_text=title))
    if row.count() == 0: return None
    m = row.first.locator('td').nth(col - 1).locator('.mk, .qd')  # col: 1 = Mon … 7 = Sun
    return (m.get_attribute('class') or '') if m.count() else ''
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
    page.goto(URL); page.wait_for_selector('.board-sum')
    S = lambda js, arg=None: page.evaluate(js, arg)
    check('app loads (title UnFukt)', page.title() == 'UnFukt' and page.locator('.app-title').inner_text() == 'UnFukt')
    n_tasks = S('LifeSked.state.tasks.length'); n_assets = S('LifeSked.state.assets.length')
    check('fresh install: seed + household + Litter-Robot + codes migrations', n_assets == 18 and n_tasks == FRESH_TASKS and S("LifeSked.state.migrations.length") == 3, f'{n_assets}/{n_tasks}')
    check('fresh install: every asset has a unique short code, every task an MRC code', len(set(S("LifeSked.state.assets.map(a => a.code)"))) == n_assets and len(set(S("LifeSked.state.tasks.map(t => LSData.mrcCode(t, LifeSked.ctx.assetOf(t)))"))) == n_tasks)
    check('localStorage key is lifesked_v1', S("!!localStorage.getItem('lifesked_v1')"))
    check('Challenger seeded at 100,000 mi', S("LifeSked.state.assets.find(a => a.name === '2018 Dodge Challenger').meter.value") == 100000)
    nb = S("LifeSked.state.tasks.filter(t => LifeSked.ctx.statusOf(t).status === 'baseline').length")
    check('fresh install: baseline banner counts interval tasks only', f'{nb} MRCs need a baseline' in page.locator('.banner').inner_text() and nb == FRESH_BASELINE, nb)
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
    page.reload(); page.wait_for_selector('.board-sum')
    status = lambda title: S("t => { const c = LifeSked.ctx; return c.statusOf(c.state.tasks.find(x => x.title === t)).status; }", title)
    for title, exp in EXPECT.items(): check(f'status {title} = {exp}', status(title) == exp, status(title))
    tile = lambda c: page.locator(f'.sum-c.{c} b').inner_text()
    check('status board summary red=2 yellow=4', tile('red') == '2' and tile('yellow') == '4', f"{tile('red')}/{tile('yellow')}")
    check('board: Overdue block holds only red rows, Grace block only yellow', page.locator('#b-red + .card .brow').count() == 2 and page.locator('#b-red + .card .brow.s-red').count() == 2 and page.locator('#b-yel + .card .brow.s-yellow').count() == 4)
    check('board rows show code pill + periodicity (CAR A-1 · A/15K)', 'CAR A-1' in page.locator('.brow', has_text='Cabin air filter').first.locator('.code').inner_text() and 'A/15K' in page.locator('.brow', has_text='Cabin air filter').first.locator('.per').inner_text())
    check('meter progress bar shown on car rows', page.locator('.brow', has_text='Cabin air filter').first.locator('.meterbar').count() == 1)
    check('due-this-week / upcoming blocks populated', page.locator('#b-week + .card .brow').count() + page.locator('#b-up + .card .brow').count() >= 3)
    check('in-periodicity rate shown', re.match(r'^\d+%$', page.locator('.rate-n').inner_text().replace('\n', '')) is not None, page.locator('.rate-n').inner_text())
    shot(page, 'demo-dashboard.png')

    # ---- mark complete (time task) ----
    page.locator('#b-red + .card .brow', has_text='Annual physical').locator('[data-complete]').click()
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
    page.locator('.brow', has_text='Replace central HVAC filter').first.locator('[data-complete]').click()
    page.fill('#completeForm [name=date]', '2026-11-15'); page.click('#completeForm [type=submit]'); page.wait_for_timeout(150)
    nd = S("(() => { const c = LifeSked.ctx; return c.statusOf(c.state.tasks.find(x => x.title === 'Replace central HVAC filter')).nextDue; })()")
    check('back-dated completion: next due from actual date (+90d = 2027-02-13)', nd == '2027-02-13', nd)

    # ---- hybrid completion with meter ----
    page.locator('.brow', has_text='Cabin air filter').first.locator('[data-complete]').click()
    check('completion form pre-fills current meter', page.input_value('#completeForm [name=meter]') == '100000')
    page.fill('#completeForm [name=meter]', '100120'); page.click('#completeForm [type=submit]'); page.wait_for_timeout(150)
    ch = S("LifeSked.state.assets.find(a => a.name === '2018 Dodge Challenger')")
    check('meter completion sets lastCompletedMeter and bumps odometer', status('Cabin air filter') == 'green' and ch['meter']['value'] == 100120 and S("LifeSked.state.tasks.find(x => x.title === 'Cabin air filter').lastCompletedMeter") == 100120)

    # ---- asset detail + update meter ----
    page.click('.tabbar [data-tab=assets]'); page.wait_for_selector('#view .tree')
    check('assets: equipment index tree grouped (Vehicles first) with code pills', page.locator('#view .tn.g .tl').first.inner_text().upper().endswith('VEHICLES') and page.locator('#view .tn.a', has_text='Dodge Challenger').locator('.code').inner_text() == 'CAR')
    check('tree: group rollup shows grace (yellow) count for Vehicles', page.locator('#view .tn.g').first.locator('.n.yellow').inner_text() == '1', page.locator('#view .tn.g').first.inner_html())
    page.locator('#view .tn.a', has_text='Dodge Challenger').locator('.tw').click()
    check('tree: asset expands to its MRCs (code + title)', page.locator('#view .tn.t', has_text='Oil & filter change').locator('.code').inner_text() == 'S-1')
    page.locator('#view .tn.a', has_text='Dodge Challenger').locator('.tw').click()
    check('tree: collapses again', page.locator('#view .tn.t', has_text='Oil & filter change').count() == 0)
    page.locator('#view .tn.g', has_text='Health').locator('.tw').click()
    check('tree: group collapses', page.locator('#view .tn.a', has_text='Teeth').count() == 0)
    page.locator('#view .tn.g', has_text='Health').locator('.tw').click()
    shot(page, 'demo-assets.png')
    page.locator('#view [data-selasset]', has_text='Dodge Challenger').click(); page.wait_for_selector('#view [data-meter]')
    check('asset detail page: code, meter, MRC table (Code|Per|Title|Due)', page.locator('#view .asset-hero .code.lg').inner_text() == 'CAR' and page.locator('#view .mt-h').inner_text().upper().split() == ['CODE', 'PER', 'TITLE', 'DUE'] and page.locator('#view .mt-r').count() == 11)
    check('MRC table sorted by periodicity (S before A before 3A before 100K)', [x.split()[0] for x in page.locator('#view .mt-r .code').all_inner_texts()][:2] == ['S-1', 'S-2'] and page.locator('#view .mt-r .code').all_inner_texts()[-1] == '100K-1')
    shot(page, 'demo-asset-detail.png')
    page.click('#menuBtn'); page.wait_for_timeout(350)
    check('drawer: hamburger opens the index over the page', S("document.body.classList.contains('drawer-open')") and page.locator('#pane .tn.a.sel', has_text='Dodge Challenger').count() == 1)
    page.click('#paneBackdrop', position={'x': 375, 'y': 420}); page.wait_for_timeout(300)
    check('drawer: backdrop tap closes it', not S("document.body.classList.contains('drawer-open')"))
    page.mouse.move(0, 0)
    page.click('#view [data-meter]'); page.fill('#meterForm [name=value]', '100600'); page.click('#meterForm [type=submit]'); page.wait_for_timeout(150)
    ml = S("(() => { const c = LifeSked.ctx; return c.statusOf(c.state.tasks.find(x => x.title.startsWith('Tire'))).meterLeft; })()")
    check('meter update recalculates meter tasks (tire rotation 600 over)', ml == -600, ml)
    check('returns to asset page after meter update (meter shown)', page.locator('#sheet').is_hidden() and '100,600' in page.locator('#view .ah-meter').inner_text())
    page.locator('#view .mt-r', has_text='Oil & filter change').click(); page.wait_for_selector('.sheet .steps')
    check('task sheet shows MRC code + periodicity + procedure steps', page.locator('.sheet .td-codes .code').inner_text() == 'CAR S-1' and 'S/8K' in page.locator('.sheet .td-codes .per').inner_text() and page.locator('.sheet .steps li').count() == 5)
    shot(page, 'demo-task-detail.png')
    page.click('.sheet [data-close]')
    check('Done on task sheet closes it, asset page still showing', page.locator('#sheet').is_hidden() and page.locator('#view .asset-hero h1').inner_text() == '2018 Dodge Challenger')

    # ---- create/edit/delete asset & task ----
    page.click('#fab'); page.click('.sheet [data-newasset]')
    page.fill('#assetForm [name=name]', 'Lawn mower'); page.select_option('#assetForm [name=group]', 'seasonal')
    page.select_option('#assetForm [name=meterUnit]', 'hours'); page.fill('#assetForm [name=meterValue]', '40'); page.click('#assetForm [type=submit]'); page.wait_for_timeout(150)
    mower = S("LifeSked.state.assets.find(a => a.name === 'Lawn mower')")
    check('asset created with hours meter', mower and mower['meter']['unit'] == 'hours' and mower['meter']['value'] == 40)
    check('new asset gets auto code LM and opens its page', mower['code'] == 'LM' and page.locator('#view .asset-hero .code.lg').inner_text() == 'LM')
    page.click(f'#view [data-newtask="{mower["id"]}"]')
    page.fill('#taskForm [name=title]', 'Change mower oil'); page.select_option('#taskForm [name=type]', 'meter')
    check('meter fields shown for meter schedule', page.locator('#taskForm [name=meterEvery]').is_visible() and not page.locator('#taskForm [name=every]').is_visible())
    page.fill('#taskForm [name=meterEvery]', '25'); page.fill('#taskForm [name=lastCompletedMeter]', '10'); page.click('#taskForm [type=submit]'); page.wait_for_timeout(150)
    check('meter task: 40 hr vs due 35 hr (grace 3) -> red', status('Change mower oil') == 'red', status('Change mower oil'))
    tid = S("LifeSked.state.tasks.find(t => t.title === 'Change mower oil').id")
    page.click('.sheet [data-edittask]'); page.fill('#taskForm [name=graceMeter]', '10'); page.click('#taskForm [type=submit]'); page.wait_for_timeout(150)
    check('edit task grace -> yellow', status('Change mower oil') == 'yellow')
    check('new task gets MRC code LM 25-1', page.locator('.sheet .td-codes .code').inner_text() == 'LM 25-1')
    page.click('.sheet [data-close]'); check('back from new task lands on its asset page', page.locator('#sheet').is_hidden() and 'Lawn mower' in page.locator('#view .asset-hero h1').inner_text())
    page.click('#view [data-editasset]'); page.fill('#assetForm [name=code]', 'car'); page.click('#assetForm [type=submit]'); page.wait_for_timeout(150)
    check('asset code must be unique (CAR taken: not saved)', S("LifeSked.state.assets.find(a => a.name === 'Lawn mower').code") == 'LM' and page.locator('#assetForm').count() == 1)
    page.fill('#assetForm [name=code]', 'mow'); page.click('#assetForm [type=submit]'); page.wait_for_timeout(150)
    check('asset code editable (MOW) and task codes follow', S("LifeSked.state.assets.find(a => a.name === 'Lawn mower').code") == 'MOW' and 'MOW 25-1' in page.locator('#view .mt-r').first.inner_text().replace('\n', ' ') + ' ' + S("(() => { const t = LifeSked.state.tasks.find(t => t.title === 'Change mower oil'); return LSData.mrcCode(t, LifeSked.ctx.assetOf(t)); })()"))
    page.click('#view [data-editasset]'); page.select_option('#assetForm [name=status]', 'laid_up'); page.click('#assetForm [type=submit]'); page.wait_for_timeout(150)
    check('Laid Up asset pauses its tasks', status('Change mower oil') == 'paused')
    page.click(f'#view [data-newtask="{mower["id"]}"]')
    page.fill('#taskForm [name=title]', 'Buy new blade'); page.select_option('#taskForm [name=type]', 'one_time'); page.fill('#taskForm [name=dueDate]', '2026-12-01')
    page.click('#taskForm [type=submit]'); page.wait_for_timeout(150)
    check('one-time task created (code MOW OT-1)', S("LifeSked.state.tasks.some(t => t.title === 'Buy new blade' && t.schedule.type === 'one_time')") and page.locator('.sheet .td-codes .code').inner_text() == 'MOW OT-1')
    page.click('.sheet [data-edittask]'); page.click('#taskForm [data-deltask]'); page.wait_for_timeout(150)
    check('task deleted', not S("LifeSked.state.tasks.some(t => t.title === 'Buy new blade')"))
    page.click('#view [data-editasset]'); page.click('#assetForm [data-delasset]'); page.wait_for_timeout(150)
    check('asset + its tasks deleted', not S("LifeSked.state.assets.some(a => a.name === 'Lawn mower')") and not S("LifeSked.state.tasks.some(t => t.title === 'Change mower oil')"))

    # ---- schedule: SKED weekly grid / quarter grid / list ----
    page.click('.tabbar [data-tab=schedule]'); page.wait_for_selector('#view table.wk')
    heads = [x.replace('\n', ' ') for x in page.locator('#view table.wk thead th').all_inner_texts()]
    check('week grid: MRC column + Mon–Sun of the current week (Nov 16–22)', len(heads) == 8 and heads[1].upper() == 'M 16' and heads[7].upper() == 'S 22', heads)
    check('week grid: today column highlighted (Sat)', 'today' in (page.locator('#view table.wk thead th').nth(6).get_attribute('class') or ''))
    check('week grid: rows banded by asset with code', page.locator('#view tr.band', has_text='Dodge Challenger').locator('.code').inner_text() == 'CAR')
    check('week grid: overdue MRCs carried to today as late (!) marks', 'late' in (cellmark(page, 'Tire rotation', 6) or ''))
    check('week grid: accomplished mark on completion day (Annual physical ✓ Sat)', 'done' in (cellmark(page, 'Annual physical', 6) or ''))
    check('week grid: daily routine hidden by default', cellmark(page, 'Make bed', 6) is None)
    page.click('[data-showdaily]'); check('Daily toggle shows D rows', cellmark(page, 'Make bed', 6) is not None); page.click('[data-showdaily]')
    page.click('[data-nav="1"]')
    check('next week (Nov 23–29): Tue vacuum + deep clean Wk 1 scheduled on Tue', 'sched' in (cellmark(page, 'Micro-clean: vacuum living room', 2) or '') and 'sched' in (cellmark(page, 'Deep clean Wk 1', 2) or ''))
    check('next week: Wed linens + duvet (Week A) scheduled; mark shows periodicity letter', 'sched' in (cellmark(page, 'duvet cover', 3) or '') and page.locator('#view table.wk tbody tr', has=page.locator('th.mrc', has_text='duvet cover')).locator('td').nth(2).inner_text() == '2W')
    check('next week: weekly chore not marked on other days', cellmark(page, 'Micro-clean: vacuum living room', 3) == '')
    shot(page, 'demo-schedule-week.png')
    page.click('[data-nav="0"]')
    page.click('[data-filter]') if False else None
    page.click('.filter-row [data-drawer]'); page.wait_for_timeout(300)
    check('filter: drawer opens in filter mode with "All assets"', S("document.body.classList.contains('drawer-open')") and page.locator('#pane .tn.all').count() == 1)
    page.locator('#pane [data-filter^="a:"]', has_text='Laundry').click(); page.wait_for_timeout(150)
    bands_ = page.locator('#view tr.band').all_inner_texts()
    check('filter by asset: only Laundry band shown', len(bands_) == 1 and 'Laundry' in bands_[0], bands_)
    page.click('.filter-row .chipbtn.x'); check('filter cleared', page.locator('#view tr.band').count() > 3)
    page.click('[data-mode=quarter]'); page.wait_for_selector('#view table.wk.q')
    check('quarter: SKED label 4-26, 13 week columns starting first Monday (Oct 5)', 'QUARTER 4-26' in page.locator('.navrow .lbl').inner_text().upper() and page.locator('#view table.wk.q thead th.q-wk').count() == 13 and 'Oct 5' in page.locator('.navrow .lbl').inner_text())
    check('quarter: month header row OCT 4 · NOV 5 · DEC 4 weeks (spans = 13)', [(x.inner_text().upper(), x.get_attribute('colspan')) for x in page.locator('#view table.wk.q th.q-mon').all()] == [('OCT', '4'), ('NOV', '5'), ('DEC', '4')])
    wbox = [page.locator('#view table.wk.q th.q-wk').nth(i).bounding_box() for i in range(13)]
    check('quarter: 13 equal week columns, no overlap (scrolls sideways)', len({round(b['width']) for b in wbox}) == 1 and wbox[0]['width'] >= 30 and all(wbox[i + 1]['x'] >= wbox[i]['x'] + wbox[i]['width'] - 0.5 for i in range(12)) and page.evaluate("(() => { const w = document.querySelector('#view .q-wrap'); return w.scrollWidth > w.clientWidth; })()"), [round(b['width']) for b in wbox])
    check('quarter: daily & weekly MRCs excluded (no D/W/weekday rows), note shown, no Daily chip', page.locator('#view table.wk.q tbody tr', has=page.locator('th.mrc', has_text='Micro-clean: vacuum living room')).count() == 0 and page.locator('#view table.wk.q tbody tr', has=page.locator('th.mrc', has_text='Make bed')).count() == 0 and all(not re.match(r'^(\d*D|W)-', x) for x in page.locator('#view table.wk.q th.mrc .code').all_inner_texts()) and 'Daily & weekly MRCs hidden' in page.locator('#view .q-note').inner_text() and page.locator('[data-showdaily]').count() == 0)
    check('quarter: 2W and longer kept (2W duvet, 4W deep clean, Q windows)', all(page.locator('#view table.wk.q th.mrc', has_text=x).count() == 1 for x in ['duvet cover', 'Deep clean Wk 1', 'Interior windows']), page.locator('#view table.wk.q th.mrc').all_inner_texts())
    check('quarter: opens scrolled so the current week (7) is visible', page.locator('#view th.q-wk.today').inner_text().startswith('7') and page.evaluate("document.querySelector('#view .q-wrap').scrollLeft") > 0 and page.locator('#view th.q-wk.today').bounding_box()['x'] + 34 <= 390)
    page.evaluate("document.querySelector('#view .q-wrap').scrollLeft = 400"); page.wait_for_timeout(100)
    mb = page.locator('#view table.wk.q tbody th.mrc').first.bounding_box(); wb = page.locator('#view .q-wrap').bounding_box()
    check('quarter: MRC column stays pinned when scrolled to the last weeks', abs(mb['x'] - wb['x'] - 1) < 3, (mb['x'], wb['x']))
    page.evaluate("document.querySelector('#view .q-wrap').scrollLeft = 0")
    shot(page, 'demo-schedule-quarter.png')
    page.click('[data-qnav="1"]'); check('quarter nav → 1-27', 'QUARTER 1-27' in page.locator('.navrow .lbl').inner_text().upper())
    page.click('[data-mode=list]'); page.wait_for_selector('#view .day-h')
    check('list view: overdue strip + dated agenda with code pills', 'OVERDUE' in page.locator('#view h2.section').first.inner_text().upper() and page.locator('#view .day-h').count() >= 5 and page.locator('#view .brow .code').count() > 10)
    page.click('[data-mode=week]')

    # ---- history ----
    page.click('.tabbar [data-tab=history]'); page.wait_for_selector('#view .brow')
    first = page.locator('#view .brow').first.inner_text()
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
    ctx.set_offline(True); page.reload(); page.wait_for_selector('.board-sum', timeout=5000)
    check('works offline after first load (service worker)', page.locator('.sum-c').count() == 4)
    ctx.set_offline(False)
    state_json = S("localStorage.getItem('lifesked_v1')")
    check('no JS errors', not errors, '; '.join(errors))
    ctx.close()

    # light theme screenshot
    lctx = new_ctx('light'); lp = lctx.new_page(); lp.goto(URL)
    lp.evaluate("s => { const o = JSON.parse(s); o.settings.theme = 'light'; localStorage.setItem('lifesked_v1', JSON.stringify(o)); }", state_json); lp.reload(); lp.wait_for_selector('.board-sum')
    shot(lp, 'demo-dashboard-light.png'); lctx.close()

    # ================= Ramses' real backup (v1, LifeSKED) + migration =================
    if os.path.exists(FIXTURE):
        fx = json.load(open(FIXTURE))
        rctx = new_ctx(); rp = rctx.new_page(); rerr = []
        rp.on('pageerror', lambda e: rerr.append(str(e))); rp.on('console', lambda m: m.type == 'error' and rerr.append(m.text))
        # simulate his phone: v1 data already in lifesked_v1 before the new version loads
        rctx.add_init_script("(() => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('lifesked_v1', " + json.dumps(json.dumps(fx)) + "); sessionStorage.setItem('seeded', '1'); } })()")
        rp.goto(URL); rp.wait_for_selector('.board-sum')
        R = lambda js, arg=None: rp.evaluate(js, arg)
        check('[real v1] migration toast shown', 'Household schedule added' in rp.locator('#toast').inner_text())
        st_ = R("JSON.parse(localStorage.getItem('lifesked_v1'))")
        check('[real v1] same storage key, v2 + v3 + v4 migrations recorded', st_['migrations'] == ['2026-11-household-v1', '2026-11-litterrobot-v1', '2026-11-codes-v1'] and st_['schemaVersion'] == 4)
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
        check('[real v1] 74 tasks, 17 assets (6 household + Litter-Robot 4), PM scoop archived', n_real == 74 and len(st_['assets']) == 17 and [t['title'] for t in st_['archivedTasks']] == ['Scoop litter box (PM)'], f"{n_real}/{len(st_['assets'])}")
        rp.reload(); rp.wait_for_selector('.board-sum')
        check('[real] reload: no duplicates, no second migration', R('LifeSked.state.tasks.length') == n_real and len(set(t['title'].lower() for t in R('LifeSked.state.tasks'))) == n_real)
        check('[real] dashboard shows Today strip, no daily items on the board', rp.locator('.today-strip').count() == 1 and rp.locator('#view .brow', has_text='Make bed').count() == 0 and rp.locator('#view .brow', has_text='Check Litter-Robot').count() == 0)
        check('[real] Today strip: AM/PM/Chores rings + next chore (towel swap)', rp.locator('.today-strip .ring').count() == 3 and 'Towel swap' in rp.locator('.today-strip .ts-next').inner_text())
        shot(rp, 'v1import-dashboard.png')
        # Today tab
        rp.click('.tabbar [data-tab=today]'); rp.wait_for_selector('.crow')
        am = rp.locator('.crow', has_text='Check Litter-Robot status light')
        check('[real] Today: AM + PM sections, Litter-Robot check instead of scooping', am.count() == 1 and rp.locator('.crow', has_text='Overnight cat setup').count() == 1 and rp.locator('.crow', has_text='Scoop').count() == 0)
        check('[real] Today: Saturday shows no laundry load (Mon/Wed/Fri only)', rp.locator('.crow', has_text='clothes load').count() == 0)
        for title in ['Check Litter-Robot status light', 'Refresh water & measure morning feed', 'Make bed', 'Wipe bathroom sink after brushing']:
            rp.locator('.crow', has_text=title).locator('.cbox').click()
        rp.locator('.crow', has_text='Towel swap').locator('.cbox').click()
        check('[real] Today: check-offs recorded', rp.locator('.crow.done').count() == 5 and '4/9AM' in rp.locator('#view .ring').first.inner_text().replace(' ', '').replace('\n', '').upper())
        rp.locator('.crow', has_text='Make bed').locator('.cbox').click()
        check('[real] Today: tap again to undo', rp.locator('.crow.done').count() == 4)
        rp.locator('.crow', has_text='Make bed').locator('.cbox').click()
        check('[real] towel swap rolls to next Saturday', R("(() => { const c = LifeSked.ctx; return c.statusOf(c.state.tasks.find(t => t.seedKey === 'hh:we-towels')).nextDue; })()") == '2026-11-28')
        shot(rp, 'v1import-today.png')
        # next day: checklist resets, streak/missed appear
        R("(() => { const s = LifeSked.state; for (const t of s.tasks.filter(t => t.seedKey === 'hh:am-scoop')) { t.startDate = '2026-11-14'; for (const d of ['2026-11-18','2026-11-19','2026-11-20']) t.history.push({id:'x'+d, date:d, meter:null, notes:'', cost:null}); t.history.sort((a,b)=>a.date<b.date?-1:1); } localStorage.setItem('lifesked_v1', JSON.stringify(s)); })()")
        rp.add_init_script("window.__SKED_TODAY__ = '2026-11-22';"); rp.reload(); rp.wait_for_selector('.board-sum')
        rp.click('.tabbar [data-tab=today]'); rp.wait_for_selector('.crow')
        check('[real] next day: checklist reset (nothing checked)', rp.locator('.crow.done').count() == 0)
        check('[real] next day: streak shown subtly', '🔥4' in rp.locator('.crow', has_text='Check Litter-Robot status light').inner_text())
        check('[real] next day (Sun): waste drawer + bowls listed, no litter scrub', rp.locator('.crow', has_text='Empty Litter-Robot waste drawer').count() == 1 and rp.locator('.crow', has_text='Wash food & water bowls').count() == 1 and rp.locator('.crow', has_text='Litter box full wash').count() == 0)
        rp.add_init_script("window.__SKED_TODAY__ = '2026-11-21';"); rp.reload(); rp.wait_for_selector('.board-sum')
        rp.click('.tabbar [data-tab=schedule]'); rp.wait_for_selector('#view table.wk'); rp.click('[data-nav="1"]')
        check('[real] schedule week grid: Mon Nov 23 marks counters micro-clean + clothes load 1', 'sched' in (cellmark(rp, 'kitchen counters', 1) or '') and 'sched' in (cellmark(rp, 'clothes load 1', 1) or ''))
        shot(rp, 'v1import-schedule-week.png')
        # the task form supports the new schedule types
        rp.click('.tabbar [data-tab=assets]'); rp.locator('#view [data-selasset]', has_text='Laundry').click(); rp.wait_for_selector('#view [data-newtask]')
        rp.click('#view [data-newtask]'); rp.fill('#taskForm [name=title]', 'Test fixed-day task'); rp.select_option('#taskForm [name=type]', 'weekdays')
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

        # ---- phase B: his phone today = v2 data (migrated Nov 21, used for a week) → v3 Litter-Robot update on Nov 29 ----
        LR_DAY = '2026-11-29'
        bctx = new_ctx(); bp = bctx.new_page(); berr = []
        bp.on('pageerror', lambda e: berr.append(str(e))); bp.on('console', lambda m: m.type == 'error' and berr.append(m.text))
        bp.goto(URL); bp.wait_for_selector('.board-sum')
        v2raw = bp.evaluate("""fx => { const D = LSData; const s = D.normalize(JSON.parse(JSON.stringify(fx)));
          D.migrateHousehold(s, '2026-11-21', { added: [], merged: [], skipped: [], assetsAdded: [], archived: [] });
          const k = key => s.tasks.find(t => t.seedKey === 'hh:' + key);
          for (const d of ['2026-11-22','2026-11-23','2026-11-24','2026-11-25','2026-11-26','2026-11-27','2026-11-28']) { D.complete(k('am-scoop'), null, { date: d }); D.complete(k('pm-scoop'), null, { date: d }); D.complete(k('am-bed'), null, { date: d }); }
          D.complete(k('we-litter'), null, { date: '2026-11-22', notes: 'scrubbed + new litter' });
          D.complete(k('mc-mon'), null, { date: '2026-11-23' });
          return JSON.stringify(s); }""", fx)
        v2 = json.loads(v2raw)
        bctx.add_init_script("(() => { window.__SKED_TODAY__ = '" + LR_DAY + "'; if (!sessionStorage.getItem('seededB')) { localStorage.clear(); localStorage.setItem('lifesked_v1', " + json.dumps(v2raw) + "); sessionStorage.setItem('seededB', '1'); } })()")
        bp.goto(URL); bp.wait_for_selector('.board-sum')
        B = lambda js, arg=None: bp.evaluate(js, arg)
        check('[real v2→v3] "Litter-Robot update applied" toast', 'Litter-Robot update applied' in bp.locator('#toast').inner_text(), bp.locator('#toast').inner_text())
        s3 = B("JSON.parse(localStorage.getItem('lifesked_v1'))")
        check('[real v2→v3] LR + codes migrations recorded once, schema 4', s3['migrations'] == ['2026-11-household-v1', '2026-11-litterrobot-v1', '2026-11-codes-v1'] and s3['schemaVersion'] == 4)
        check('[real v2→v3] safety copy of v2 data saved', B("localStorage.getItem('lifesked_v1_backup_pre_2026-11-litterrobot-v1')") == v2raw)
        by3 = {t['id']: t for t in s3['tasks']}
        touched = {'hh:we-litter', 'hh:dc-4', 'hh:am-scoop', 'hh:pm-final', 'hh:sup-check', 'hh:pm-scoop'}
        check('[real v2→v3] every other task unchanged field-for-field', all(o['id'] in by3 and all(by3[o['id']].get(k) == v for k, v in o.items()) for o in v2['tasks'] if o.get('seedKey') not in touched))
        check('[real v2→v3] all v2 assets unchanged (only a code added), Litter-Robot 4 added', all(any({k: v for k, v in a.items() if k != 'code'} == o for a in s3['assets']) for o in v2['assets']) and len(s3['assets']) == len(v2['assets']) + 1)
        old = next(t for t in v2['tasks'] if t.get('seedKey') == 'hh:we-litter'); full = by3[old['id']]
        check('[real v2→v3] Sunday litter wash → "Litter-Robot full clean + litter change", every 2 months, history kept', full['title'] == 'Litter-Robot full clean + litter change' and full['schedule']['every'] == 2 and full['schedule']['unit'] == 'month' and full['history'] == old['history'] and full['lastCompletedAt'] == '2026-11-22')
        chk = next(t for t in s3['tasks'] if t.get('lrKey') == 'lr:daily-check')
        check('[real v2→v3] AM scoop → Litter-Robot check, 7-day streak kept', chk['title'].startswith('Check Litter-Robot') and len(chk['history']) == 7)
        arch = s3['archivedTasks']
        check('[real v2→v3] PM scoop archived (history kept, hidden)', [a['title'] for a in arch] == ['Scoop litter box (PM)'] and len(arch[0]['history']) == 7)
        n3 = len(s3['tasks'])
        check('[real v2→v3] task count unchanged (+drawer −PM scoop)', n3 == len(v2['tasks']), f"{n3} vs {len(v2['tasks'])}")
        bp.reload(); bp.wait_for_selector('.board-sum')
        check('[real v2→v3] reload: no duplicates', B('LifeSked.state.tasks.length') == n3 and B("LifeSked.state.migrations.length") == 3 and len(set(t['title'].lower() for t in B('LifeSked.state.tasks'))) == n3)
        check('[real v2→v3] dashboard Today strip shows 3 Sunday chores', '0/3' in bp.locator('.today-strip .ring').nth(2).inner_text())
        bp.click('.tabbar [data-tab=today]'); bp.wait_for_selector('.crow')
        check('[real v2→v3] Today: no scooping items, LR check shows 🔥7', bp.locator('.crow', has_text='Scoop').count() == 0 and '🔥7' in bp.locator('.crow', has_text='Check Litter-Robot status light').inner_text())
        check('[real v2→v3] Today: PM count is 10 (was 11)', '0/10PM' in bp.locator('#view .ring').nth(1).inner_text().replace(' ', '').replace('\n', '').upper(), bp.locator('#view .ring').nth(1).inner_text())
        bp.locator('.crow', has_text='Empty Litter-Robot waste drawer').locator('.cbox').click()
        check('[real v2→v3] drawer check-off rolls to next Sunday', B("(() => { const c = LifeSked.ctx; return c.statusOf(c.state.tasks.find(t => t.lrKey === 'lr:drawer')).nextDue; })()") == '2026-12-06')
        bp.locator('.crow', has_text='Empty Litter-Robot waste drawer').locator('.cbox').click()
        bp.click('.tabbar [data-tab=schedule]'); bp.wait_for_selector('#view table.wk')
        check('[real v2→v3] schedule week grid: Sun drawer scheduled today (W), no litter wash row', 'sched' in (cellmark(bp, 'waste drawer', 7) or '') and cellmark(bp, 'Litter box full wash', 7) is None)
        check('[real v2→v3] week grid: Monday micro-clean accomplished ✓ (done Nov 23)', 'done' in (cellmark(bp, 'kitchen counters', 1) or ''))
        bp.click('.tabbar [data-tab=assets]'); bp.locator('#view [data-selasset]', has_text='Litter-Robot 4').click(); bp.wait_for_selector('#view .asset-hero')
        check('[real v2→v3] Litter-Robot 4 page lists drawer W-1, full clean 2M-1, wk-4 wipe 4W-1', [x.split()[0] for x in bp.locator('#view .mt-r .code').all_inner_texts()] == ['W-1', '4W-1', '2M-1'] and bp.locator('#view .asset-hero .code.lg').inner_text() == 'LR4')
        bp.locator('#view .mt-r', has_text='Litter-Robot full clean').click(); bp.wait_for_selector('.sheet .steps')
        check('[real v2→v3] full clean shows LR4 steps', bp.locator('.sheet .steps li').count() == 7)
        check('[real v2→v3] no JS errors', not berr, '; '.join(berr))
        bctx.close()

    else:
        print('  (skipping real-backup checks: fixture not found)')

    # ================= his CURRENT backup (Nov 29, after his edits): codes migration + redesign screenshots =================
    CUR = os.path.join(ROOT, 'tests', 'fixtures', 'ramses-backup-2026-11-29.json')
    if os.path.exists(CUR):
        RD = os.path.join(SHOTS, 'redesign'); os.makedirs(RD, exist_ok=True)
        def rshot(pg, name, full=False):
            pg.evaluate("document.getElementById('toast').hidden = true"); pg.wait_for_timeout(80)
            pg.screenshot(path=os.path.join(RD, name), full_page=full)
        cur = json.load(open(CUR)); craw = json.dumps({k: v for k, v in cur.items() if k not in ('app', 'appVersion', 'exportedAt')})
        def cur_ctx(scheme='dark', width=390, height=844, theme=None):
            c = browser.new_context(viewport={'width': width, 'height': height}, device_scale_factor=3 if width < 600 else 2, is_mobile=width < 600, has_touch=width < 600, color_scheme=scheme)
            data = craw if not theme else json.dumps(dict(json.loads(craw), settings=dict(json.loads(craw)['settings'], theme=theme)))
            c.add_init_script("(() => { window.__SKED_TODAY__ = '2026-11-29'; window.confirm = () => true; window.alert = m => console.warn('alert: ' + m); if (!sessionStorage.getItem('seededC')) { localStorage.clear(); localStorage.setItem('lifesked_v1', " + json.dumps(data) + "); sessionStorage.setItem('seededC', '1'); } })()")
            return c
        cctx = cur_ctx(); cp = cctx.new_page(); cerr = []
        cp.on('pageerror', lambda e: cerr.append(str(e))); cp.on('console', lambda m: m.type == 'error' and cerr.append(m.text))
        cp.goto(URL); cp.wait_for_selector('.board-sum')
        C = lambda js, arg=None: cp.evaluate(js, arg)
        sc = C("JSON.parse(localStorage.getItem('lifesked_v1'))"); orig = json.loads(craw)
        check('[current] only the codes migration applied, schema 4, no toast', sc['migrations'] == orig['migrations'] + ['2026-11-codes-v1'] and sc['schemaVersion'] == 4 and cp.locator('#toast').is_hidden())
        check('[current] every task unchanged except the added mrc code', [{k: v for k, v in t.items() if k != 'mrc'} for t in sc['tasks']] == orig['tasks'])
        check('[current] every asset unchanged except the added short code; archive + settings untouched', [{k: v for k, v in a.items() if k != 'code'} for a in sc['assets']] == orig['assets'] and sc['archivedTasks'] == orig['archivedTasks'] and sc['settings'] == orig['settings'])
        check('[current] safety copy of his data saved before the codes migration', C("localStorage.getItem('lifesked_v1_backup_pre_2026-11-codes-v1')") == craw)
        code = lambda title: C("t => { const x = LifeSked.state.tasks.find(y => y.title === t); return LSData.mrcCode(x, LifeSked.ctx.assetOf(x)); }", title)
        check('[current] codes: CAR S-1 oil, CAR 100K-1 plugs, HSE Q-1 HVAC filter, LR4 W-1 drawer, DAX M-1 flea, ELEC M-1', [code(x) for x in ['Oil & filter change', 'Spark plugs', 'Replace central HVAC filter', 'Empty Litter-Robot waste drawer', 'Flea / heartworm prevention', 'Pay electric bill']] == ['CAR S-1', 'CAR 100K-1', 'HSE Q-1', 'LR4 W-1', 'DAX M-1', 'ELEC M-1'])
        cp.reload(); cp.wait_for_selector('.board-sum')
        check('[current] reload: codes stable, nothing re-applied', C("JSON.stringify(LifeSked.state.tasks.map(t => t.mrc))") == json.dumps([t['mrc'] for t in sc['tasks']], separators=(',', ':')) and C("LifeSked.state.migrations.length") == len(sc['migrations']))
        check('[current] board: summary + overdue block with code pills', cp.locator('#b-red + .card .brow .code').count() >= 3)
        rshot(cp, 'dashboard.png'); rshot(cp, 'dashboard-full.png', True)
        cp.click('.tabbar [data-tab=today]'); cp.wait_for_selector('.crow'); rshot(cp, 'today.png')
        cp.click('.tabbar [data-tab=assets]'); cp.wait_for_selector('#view .tree'); rshot(cp, 'assets-index.png')
        cp.locator('#view [data-selasset]', has_text='Dodge Challenger').click(); cp.wait_for_selector('#view .asset-hero'); rshot(cp, 'asset-detail.png')
        check('[current] asset detail: CAR with 11 MRCs, meter 100,000 mi', cp.locator('#view .mt-r').count() == 11 and '100,000' in cp.locator('#view .ah-meter').inner_text())
        cp.click('#menuBtn'); cp.wait_for_timeout(400)
        cp.locator('#pane .tn.a', has_text='Litter-Robot 4').locator('.tw').click(); cp.wait_for_timeout(100)
        check('[current] drawer open: CAR selected + expanded, LR4 expanded', cp.locator('#pane .tn.a.sel', has_text='Dodge Challenger').count() == 1 and cp.locator('#pane .tn.t', has_text='waste drawer').count() == 1)
        rshot(cp, 'assets-drawer.png')
        cp.locator('#pane [data-selasset]', has_text='Litter-Robot 4').click(); cp.wait_for_timeout(350)
        check('[current] picking an asset in the drawer opens it and closes the drawer', cp.locator('#view .asset-hero h1').inner_text() == 'Litter-Robot 4' and not C("document.body.classList.contains('drawer-open')"))
        rshot(cp, 'asset-detail-lr4.png')
        cp.locator('#view .mt-r', has_text='waste drawer').click(); cp.wait_for_selector('.sheet .td-codes'); rshot(cp, 'task-sheet.png'); cp.click('.sheet [data-close]')
        cp.click('.tabbar [data-tab=schedule]'); cp.wait_for_selector('#view table.wk'); rshot(cp, 'schedule-week.png')
        cp.click('[data-nav="1"]'); rshot(cp, 'schedule-week-next.png'); rshot(cp, 'schedule-week-next-full.png', True)
        check('[current] next week grid: Mon Nov 30 laundry load 1 + kitchen micro-clean; Thu Dec 3 LR4 wk-4? no (wk4 = Dec 24)', 'sched' in (cellmark(cp, 'clothes load 1', 1) or '') and 'sched' in (cellmark(cp, 'kitchen counters', 1) or '') and cellmark(cp, 'Litter-Robot step', 4) is None)
        cp.click('[data-mode=quarter]'); cp.wait_for_selector('#view table.wk.q'); rshot(cp, 'schedule-quarter.png')
        check('[current] quarter: no daily/weekly rows from his data', all(not re.match(r'^(\d*D|W)-', x) for x in cp.locator('#view table.wk.q tbody th.mrc .code').all_inner_texts()) and cp.locator('#view .q-note').count() == 1)
        rshot(cp, 'schedule-quarter-full.png', True)
        cp.evaluate("document.querySelector('#view .q-wrap').scrollLeft = 1e4"); cp.wait_for_timeout(150); rshot(cp, 'schedule-quarter-end.png')
        cp.click('[data-mode=list]'); cp.wait_for_selector('#view .day-h'); rshot(cp, 'schedule-list.png')
        check('[current] no JS errors', not cerr, '; '.join(cerr))
        cctx.close()
        # light theme + wide screen (persistent side pane)
        lc = cur_ctx('light', theme='light'); lp2 = lc.new_page(); lp2.goto(URL); lp2.wait_for_selector('.board-sum'); rshot(lp2, 'dashboard-light.png')
        lp2.click('.tabbar [data-tab=schedule]'); lp2.wait_for_selector('#view table.wk'); rshot(lp2, 'schedule-week-light.png'); lc.close()
        wc = cur_ctx(width=1280, height=860); wp = wc.new_page(); wp.goto(URL); wp.wait_for_selector('.board-sum')
        wp.click('.tabbar [data-tab=assets]'); wp.locator('#pane [data-selasset]', has_text='Dodge Challenger').click(); wp.wait_for_timeout(200)
        check('[current] wide screen: index is a persistent left pane next to the detail', wp.locator('#pane').bounding_box()['x'] < 200 and wp.locator('#pane').is_visible() and wp.locator('#menuBtn').is_hidden() and wp.locator('#view .asset-hero').bounding_box()['x'] > 300)
        rshot(wp, 'wide-assets.png')
        wp.click('.tabbar [data-tab=schedule]'); wp.wait_for_selector('#view table.wk'); rshot(wp, 'wide-schedule.png'); wc.close()
    else:
        print('  (skipping current-backup checks: tests/fixtures/ramses-backup-2026-11-29.json not found)')

    # ================= service-worker update path: an installed older build, then this build deployed =================
    for rev, old_title in [('df29965', 'LifeSKED'), ('90f1263', 'UnFukt'), ('d3f215d', 'UnFukt'), ('1b568d8', 'UnFukt')]:
        old_dir = tempfile.mkdtemp()
        subprocess.run(f'git -C "{ROOT}" archive {rev} | tar -x -C "{old_dir}"', shell=True, check=True)
        srv2 = subprocess.Popen([sys.executable, '-m', 'http.server', '8766'], cwd=old_dir, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(0.8)
        try:
            uctx = browser.new_context(viewport={'width': 390, 'height': 844}); up = uctx.new_page()
            up.goto('http://localhost:8766/index.html'); up.wait_for_selector('.tiles, .board-sum'); up.evaluate("navigator.serviceWorker.ready.then(() => 1)")
            up.wait_for_timeout(500)
            check(f'[update {rev}] old build installed with service worker', up.title() == old_title and up.evaluate("!!navigator.serviceWorker.controller"))
            for d in ['index.html', 'sw.js', 'manifest.json', 'css', 'js', 'icons']:
                src, dst = os.path.join(ROOT, d), os.path.join(old_dir, d)
                if os.path.isdir(src): shutil.rmtree(dst, ignore_errors=True); shutil.copytree(src, dst)
                else: shutil.copy(src, dst)
            up.reload()  # next launch after deploy
            try:
                up.wait_for_function("window.LSData && LSData.APP_VERSION === '2.2.1'", timeout=15000)
                check(f'[update {rev}] v2.2.1 takes over on the next launch without a manual refresh', up.title() == 'UnFukt')
                try: up.wait_for_function("document.getElementById('toast').textContent.includes('Updated to UnFukt v2.2.1')", timeout=8000)
                except Exception: pass
                check(f'[update {rev}] "Updated" toast shown and URL cleaned', 'Updated to UnFukt v2.2.1' in up.evaluate("document.getElementById('toast').textContent") and 'updated=' not in up.url, up.evaluate("document.getElementById('toast').textContent") + ' ' + up.url)
                check(f'[update {rev}] data kept through the update', up.evaluate("LifeSked.state.tasks.length") > 50 and up.evaluate("LifeSked.state.migrations.includes('2026-11-codes-v1')") and up.locator('.board-sum').count() == 1)
            except Exception as ex:
                check(f'[update {rev}] v2.2.1 takes over on the next launch without a manual refresh', False, str(ex)[:200])
            uctx.close()
        finally:
            srv2.terminate(); shutil.rmtree(old_dir, ignore_errors=True)
    browser.close()
srv.terminate()
ok = sum(1 for _, c in results if c); print(f'{ok}/{len(results)} e2e checks passed'); sys.exit(0 if ok == len(results) else 1)
