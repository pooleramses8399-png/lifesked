# WebKit (iOS Safari engine) check of the Quarter grid on his current backup. Needs: playwright install webkit && playwright install-deps webkit.
# Usage: /workspace/.pwvenv/bin/python tests/webkit_quarter.py (fixture tests/fixtures/ramses-backup-2026-11-29.json, git-ignored)
import json,subprocess,time,os,re
from playwright.sync_api import sync_playwright
srv=subprocess.Popen(['python3','-m','http.server','8767'],cwd=os.path.dirname(os.path.dirname(os.path.abspath(__file__))),stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL);time.sleep(.7)
HERE = os.path.dirname(os.path.abspath(__file__))
cur = json.load(open(os.path.join(HERE, 'fixtures', 'ramses-backup-2026-11-29.json')))
RD=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'screenshots', 'redesign'); os.makedirs(RD, exist_ok=True); ok=True
with sync_playwright() as p:
    b=p.webkit.launch(); dev=p.devices['iPhone 13']
    c=b.new_context(**{**dev,'viewport':{'width':390,'height':844}}, color_scheme='dark')
    c.add_init_script("window.__SKED_TODAY__='2026-11-29';if(!sessionStorage.getItem('s')){localStorage.setItem('lifesked_v1',"+json.dumps(json.dumps(cur))+");sessionStorage.setItem('s','1')}")
    pg=c.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto('http://localhost:8767/index.html');pg.wait_for_selector('.board-sum')
    pg.click('.tabbar [data-tab=schedule]'); pg.click('[data-mode=quarter]'); pg.wait_for_selector('#view table.wk.q')
    ws=[pg.locator('#view th.q-wk').nth(i).bounding_box() for i in range(13)]
    mon=[(x.inner_text(), x.bounding_box()['width']) for x in pg.locator('#view th.q-mon').all()]
    print('mrc box', pg.locator('#view tbody th.mrc').first.bounding_box(), 'td1', pg.locator('#view tbody tr:not(.band)').first.locator('td').first.bounding_box(), 'table', pg.locator('#view table.wk.q').bounding_box(), pg.evaluate("getComputedStyle(document.querySelector('#view table.wk.q')).width"))
    pg.locator('#view .q-wrap').screenshot(path=os.path.join(RD, 'webkit-quarter-grid.png'))
    print('tt', pg.evaluate("(()=>{const t=document.querySelector('#view tbody th.mrc .tt');const r=t.getBoundingClientRect();const cs=getComputedStyle(t);return [r.width,cs.overflow,cs.display,cs.whiteSpace, t.scrollWidth]})()"))
    print('qd', pg.evaluate("(()=>{const q=document.querySelector('#view .qd');const r=q.getBoundingClientRect();const cs=getComputedStyle(q);return [r.x,r.y,r.width,cs.visibility,cs.opacity,cs.display, getComputedStyle(q.parentElement).backgroundColor]})()"))
    print('UA', pg.evaluate('navigator.userAgent')[:80])
    print('week widths', sorted({round(w['width'],1) for w in ws}), 'monotonic', all(ws[i+1]['x']>=ws[i]['x']+ws[i]['width']-.5 for i in range(12)))
    print('month header', mon, 'tops', {round(x.bounding_box()['y']) for x in pg.locator('#view th.q-wk').all()})
    print('codes', pg.locator('#view tbody th.mrc .code').all_inner_texts())
    pg.evaluate("document.getElementById('toast').hidden=true"); pg.evaluate("window.scrollTo(0,0)"); pg.wait_for_timeout(600)
    pg.screenshot(path=os.path.join(RD,'webkit-schedule-quarter.png'))
    pg.evaluate("document.querySelector('#view .q-wrap').scrollLeft=1e4"); pg.wait_for_timeout(600)
    mb=pg.locator('#view tbody th.mrc').first.bounding_box(); wb=pg.locator('#view .q-wrap').bounding_box()
    print('pinned after scroll', round(mb['x']-wb['x'],1))
    pg.screenshot(path=os.path.join(RD,'webkit-schedule-quarter-end.png'))
    print('errors', errs)
    b.close()
srv.terminate()
