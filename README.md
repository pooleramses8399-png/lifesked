# UnFukt

(Formerly LifeSKED. The repo and URL keep the old name.) An iPhone home-screen web app (PWA) for life maintenance, modeled on the Navy's SKED 2.0. It's built around assets, not a to-do list. Each asset (car, house, Daxter, teeth, a bill) carries recurring requirements, similar to MRCs. Scheduling is true-interval: the next due date is computed from the **last actual completion**.

## Status
- 🟢 **Current**: on schedule
- 🔵 **Due soon**: within 14 days, or within 15% of the meter interval (both configurable)
- 🟡 **Overdue**: past due but still inside the grace window (default 25% of the interval, max 14 days; meter grace is 10%; you can override it per task)
- 🔴 **Way overdue**: past the grace window
- 🟣 **Needs baseline**: never completed. Enter the date it was last done.
- ⚪ **Paused**: the asset is Laid Up or Retired

## SKED-style codes (v2.2.0+)
Quarter view (v2.2.1): 13 equal week columns under a month header row, sideways scroll with the MRC column pinned, opens on the current week; daily & weekly MRCs are hidden there (Week view shows them).

Every asset gets a short code (auto-suggested from its name, editable in the asset form, 2–5 letters/digits, unique), e.g. `CAR`, `LR4`, `DAX`, `HKP`.
Every task gets an MRC code `<asset> <periodicity>-<n>`, e.g. `CAR S-1` (oil, every 6 mo / 8K mi), `LR4 W-1` (waste drawer, Sundays), `HSE Q-1` (HVAC filter).
Periodicity codes: D, 3D, W, 2W, 4W, M, 2M, Q, S (6 mo), A, 2A … 10A, meter-only like `100K` (mi) or `25` (hr), hybrids shown as `S/8K`, one-time `OT`.
Numbers are stable: a task keeps its number unless you change its periodicity or asset; new tasks take the next number (gaps are never reused).
Codes are added by the one-time `2026-11-codes-v1` migration, which only adds `asset.code` and `task.mrc` and changes nothing else.

## Schedule types
- Interval types: `time` (every N days/weeks/months/years), `meter` (every N miles/km/hours/cycles), `hybrid` (whichever comes first), `one_time`
- Calendar types (v2): `daily` (shows on the Today AM/PM checklist), `weekdays` (weekly on set days, e.g. Mon/Wed/Fri), `nweekly` (every N weeks on a day, with an anchor and a week offset for Week A/B and the 4-week rotation), `months` (due by the end of each listed month, e.g. quarterly)

For calendar types, the next due date is the first scheduled day after the last completion. A completion made a little early (the night before) counts for the upcoming day. Grace is small: 1 day for fixed-day items and 7 for monthly ones. Daily items stay off the dashboard counts and appear on the Today tab, which resets each day.

## Data safety
- The storage key `lifesked_v1` is unchanged. Migrations are one-time and versioned (`state.migrations`), and dedupe by seed key and title. A copy of the pre-migration data is saved to `lifesked_v1_backup_pre_v2` and `lifesked_v1_backup_pre_<migration-id>` (never overwritten).
- Migrations: `2026-11-household-v1` (cleaning schedule, v2.0) and `2026-11-litterrobot-v1` (Litter-Robot 4, v2.1). Retired tasks are moved to `state.archivedTasks` with their history, not deleted.
- Import accepts UnFukt and older LifeSKED backups and runs the same migration.

## Releasing
Bump `VERSION` in `sw.js`, `APP_VERSION` in `js/data.js`, and the `?v=` query strings in `index.html` and `sw.js`. The new service worker activates right away, reloads open windows, and the app shows an "Updated" toast.

## Files
- `index.html`, `css/styles.css`
- `js/data.js`: scheduling and status logic, seed data, storage (`localStorage` key `lifesked_v1`)
- `js/ui.js`: renderers. `js/app.js`: state, modals, events
- `sw.js`, `manifest.json`, `icons/`: offline PWA (`tools/make_icons.py` regenerates the icons)
- `tests/unit.test.js` (`node tests/unit.test.js`) and `tests/e2e.py` (Playwright with system Chrome; writes `screenshots/`). Migration tests use a private backup fixture in `tests/fixtures/`, which is git-ignored. They're skipped if the fixture is missing.

It's a static site with relative paths and no backend, so it can be hosted on GitHub Pages as-is.
