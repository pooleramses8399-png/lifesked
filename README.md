# LifeSKED

An iPhone home-screen web app (PWA) for life maintenance, modeled on the Navy's SKED 2.0. It's built around assets, not a to-do list. Each asset (car, house, Daxter, teeth, a bill) carries recurring requirements, similar to MRCs. Scheduling is true-interval: the next due date is computed from the **last actual completion**.

## Status
- 🟢 **Current**: on schedule
- 🔵 **Due soon**: within 14 days, or within 15% of the meter interval (both configurable)
- 🟡 **Overdue**: past due but still inside the grace window (default 25% of the interval, max 14 days; meter grace is 10%; you can override it per task)
- 🔴 **Way overdue**: past the grace window
- 🟣 **Needs baseline**: never completed. Enter the date it was last done.
- ⚪ **Paused**: the asset is Laid Up or Retired

## Schedule types
`time` (every N days/weeks/months/years) · `meter` (every N miles/km/hours/cycles) · `hybrid` (whichever comes first) · `one_time`

## Files
- `index.html`, `css/styles.css`
- `js/data.js`: scheduling and status logic, seed data, storage (`localStorage` key `lifesked_v1`)
- `js/ui.js`: renderers. `js/app.js`: state, modals, events
- `sw.js`, `manifest.json`, `icons/`: offline PWA (`tools/make_icons.py` regenerates the icons)
- `tests/unit.test.js` (`node tests/unit.test.js`) and `tests/e2e.py` (Playwright with system Chrome; writes `screenshots/`)

It's a static site with relative paths and no backend, so it can be hosted on GitHub Pages as-is.
