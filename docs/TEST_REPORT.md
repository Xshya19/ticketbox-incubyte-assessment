# TicketBox test report

- Date of verification: 2026-12-11
- Application and test commit: `c5416af` (deep audit fix wave on the Playbill rebuild)
- HEAD after that commit is docs/evidence only; no code changed after `c5416af` for the counts below.
- Local environment: Kali GNU/Linux, Python 3.14.10, PostgreSQL 18.7, Node.js 24.23.0, npm 11.21.3, system Chromium
- Browser setup: Django on port 8000, Vite on port 5173, disposable PostgreSQL database containing the local demo fixtures
- GitHub Actions: the workflow is included and awaits its first run on a remote

## Results

| Suite | Passed | Failed | Selection |
| --- | ---: | ---: | --- |
| Backend pytest | 640 | 0 | Default suite. 19 opt-in tests deselected. |
| Backend timed smoke tests | 19 | 0 | `-m slow` in a separate test database. |
| Frontend Vitest | 249 | 0 | 29 test files. |
| Browser journeys | 33 | 0 | Chromium: 31 journey/polish specs + 2 axe-core accessibility scans (zero violations on login, dashboard, detail, bookings, admin). |

The default backend suite covered **97.09%** of 859 statements across the configured Django packages and passed the 90% gate. Frontend branch coverage was 88.02%, function coverage was 89.04%, line coverage was 93.27%, and statement coverage was 91.34%.

## Commands and checks

Run from a repository clone with the prerequisites in the [README](../README.md). Set a local `DATABASE_URL` and install the development requirements before running Python checks.

```sh
(cd backend && .venv/bin/pytest -q --cov-fail-under=90 -p no:cacheprovider)
(cd backend && .venv/bin/pytest -m slow -q --no-cov -p no:cacheprovider)
npm --prefix frontend run test:coverage
(cd backend && .venv/bin/ruff check . && .venv/bin/ruff format --check .)
(cd backend && .venv/bin/mypy && .venv/bin/python manage.py makemigrations --check --dry-run)
npm --prefix frontend run lint
npm --prefix frontend run build
```

Ruff lint and formatting passed with 73 Python files correctly formatted. Mypy found no issues across 48 source files. Django reported no migration changes. ESLint and the TypeScript/Vite build passed. The final build emitted 435.48 kB of JavaScript and 43.70 kB of CSS before compression, or 136.37 kB and 8.57 kB gzip, respectively. Hallmark's sloplint (`--scope app`) reported 0 FAIL findings after fixes (2 REFLEX pure-white-card findings waived on the record in the CSS stamp). AccessLint's live-DOM scan of the login page reported no violations; authenticated surfaces are covered by the axe gate above.

PyJWT emitted two warnings in tests deliberately signing malformed token fixtures with a short signing key. Vitest emitted jsdom navigation warnings from tests that exercise browser location changes.

## Behavior pinned by the regressions

| Behavior | Evidence |
| --- | --- |
| Concurrent booking | Ten attempts against five seats produce five bookings and five rejections, with zero remaining seats. The synchronized concurrency test separately pins the lock-loser error. |
| Inventory and price | Cancellation restores the reserved seats once. Reseeding preserves edited event data and prior bookings. Price snapshots and large frontend totals retain their decimal precision. |
| Auth hardening | Login is throttled per (IP, email), register/refresh per IP; refresh tokens rotate and the presented token is blacklisted; logout revokes server-side; registration enforces Django password validators with a 128-char cap. |
| Account changes | The booking query includes the account identifier. Delayed refresh success, failure and retry from a previous account cannot overwrite, clear or reuse the current session. |
| Event start | The Book action disables and Cancel is removed while a page stays open. Open confirmations close at the cutoff and the action rechecks the deadline before sending work to the server. |
| Navigation and management | Search terms and page restore from the URL and through login. Opening later admin pages and deleting a last-page event are covered. |

## Browser journeys

The suite uses `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium npm --prefix frontend run e2e` with a live local backend and Playwright's Vite server. Tests create isolated event fixtures and synthetic accounts. They try to cancel and delete created fixtures, and the disposable database is used for test users. The browser cases cover registration, search, price and quantity, booking, refunds and restocking, errors and retry, admin checks, refresh, keyboard focus, and reduced motion.

## Responsive and accessibility review

A separate Chromium run used production frontend assets and a dedicated seed database. Dashboard, event detail, bookings and admin were checked at 360×844, 390×844, 768×1024, 1280×900 and 1920×1080 (a 320px source review is recorded in the [frontend audit](frontend-audit.md)). After stacking the event title and badge on narrow screens, the final check found no clipping or horizontal overflow and no console, asset or API errors in those scenarios.

In the confirmation dialog, Enter opened the dialog, Tab and Shift+Tab wrapped, and Escape closed it and returned focus. Reduced motion removed the transition and immediately showed the final success mark.

Hallmark's local rendered audit found a 1.32:1 outline on two login inputs. The new control border computes to 4.07:1 against white and 3.81:1 against the paper surface. The repeated rendered pass cleared the input contrast finding. The 2026-12-11 rebuild re-ran sloplint to 0 FAIL (see the [design audit](design-and-skill-audit.md) source map) and added the axe gate; formal WCAG conformance still needs a human screen-reader pass, which the automated checks do not replace.

## Screenshots and deployment

The [nine screenshots](../README.md#screenshots) are from a local run with a synthetic attendee and demo organizer. The capture database was discarded after verification. Hosting remains optional and has not been tested on Render or Vercel.
