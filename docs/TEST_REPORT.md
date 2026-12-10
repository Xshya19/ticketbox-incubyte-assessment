# TicketBox Test Report — Phase 6

- **Date:** 2026-12-11 (IST); 2026-12-10 21:35 UTC
- **Commit:** `c33b06e` (`chore: prepare Render and Vercel deployment configs`)
- **Branch:** `main`
- **Environment:** Ubuntu 24.04, Python 3.12.3, Node v24.22.1, npm 10.9.4,
  PostgreSQL 16 (native, rebuilt after the VM was replaced mid-task —
  role + databases recreated, migrations re-run, `seed_demo` re-run),
  Django runserver on :8000 + Vite dev on :5173 for E2E.
  The dev database held the 12 seeded demo events (11 upcoming, 1 past
  hidden) at run time.

## Summary

| Suite | Run | Passed | Failed | Skipped |
|---|---|---|---|---|
| Backend (pytest) | 154 | 154 | 0 | 0 |
| Frontend (Vitest) | 66 | 66 | 0 | 0 |
| E2E (Playwright, chromium) | 17 | 16 | 0 | 1 |
| **Total** | **237** | **236** | **0** | **1** |

- Backend coverage: **99%** overall (2197 statements, 12 missed).
- `ruff check` — clean. `ruff format --check` — 58 files formatted, clean.
- `mypy` — clean, no issues in 42 source files.
- Frontend `npm run build` (`tsc -b && vite build`) — clean.
- Frontend `npm run lint` (eslint) — clean, exit 0.
- E2E suite runs against the real stack (Django + Vite + PostgreSQL);
  every E2E test creates its own users/events with run-unique
  identifiers and deletes them afterwards (bookings cancelled first).
  After the run the dev database was verified back to 11 upcoming
  events with no leftover `E2E-*` / `ADM-*` test data.

## Backend — 154 passed, 99% coverage

Command: `cd backend && .venv/bin/python -m pytest --cov
--cov-report=term-missing -q` → `154 passed in 74.77s`.

Per-module coverage (`coverage report -m`):

| Module | Stmts | Miss | Cover | Missing |
|---|---:|---:|---:|---|
| accounts/make_admin.py | 14 | 0 | 100% | |
| accounts/migrations/0001_initial.py | 6 | 0 | 100% | |
| accounts/models.py | 34 | 0 | 100% | |
| accounts/serializers.py | 28 | 0 | 100% | |
| accounts/services.py | 23 | 0 | 100% | |
| accounts/urls.py | 3 | 0 | 100% | |
| accounts/views.py | 43 | 0 | 100% | |
| bookings/models.py | 22 | 1 | 95% | 49 |
| bookings/serializers.py | 19 | 0 | 100% | |
| bookings/services.py | 39 | 0 | 100% | |
| bookings/urls.py | 5 | 0 | 100% | |
| bookings/views.py | 23 | 0 | 100% | |
| config/asgi.py | 4 | 0 | 100% | |
| config/pagination.py | 5 | 0 | 100% | |
| config/settings.py | 26 | 0 | 100% | |
| config/urls.py | 5 | 0 | 100% | |
| config/wsgi.py | 4 | 0 | 100% | |
| core/exceptions.py | 50 | 2 | 96% | 91, 97 |
| core/permissions.py | 5 | 0 | 100% | |
| core/serializers.py | 8 | 1 | 88% | 25 |
| core/validators.py | 3 | 0 | 100% | |
| events/filters.py | 28 | 0 | 100% | |
| events/models.py | 42 | 1 | 98% | 80 |
| events/serializers.py | 22 | 0 | 100% | |
| events/services.py | 75 | 0 | 100% | |
| events/urls.py | 5 | 0 | 100% | |
| events/views.py | 62 | 0 | 100% | |
| events/seed_demo.py | 28 | 0 | 100% | |
| tests/test_add_seats.py | 105 | 0 | 100% | |
| tests/test_auth.py | 196 | 1 | 99% | 35 |
| tests/test_booking.py | 217 | 2 | 99% | 21–22 |
| tests/test_booking_concurrency.py | 131 | 0 | 100% | |
| tests/test_cancellation.py | 104 | 2 | 98% | 20–21 |
| tests/test_cors.py | 23 | 0 | 100% | |
| tests/test_error_envelope.py | 90 | 0 | 100% | |
| tests/test_events_create.py | 166 | 0 | 100% | |
| tests/test_events_list_search.py | 212 | 2 | 99% | 26–27 |
| tests/test_events_update_delete.py | 151 | 0 | 100% | |
| tests/test_make_admin.py | 19 | 0 | 100% | |
| tests/test_models.py | 43 | 0 | 100% | |
| tests/test_scaffold.py | 25 | 0 | 100% | |
| tests/test_seed_demo.py | 62 | 0 | 100% | |
| **TOTAL** | **2197** | **12** | **99%** | |

No backend behaviour was changed in Phase 6.

## Frontend — 66 passed (14 files)

Command: `cd frontend && npm test` (Vitest run) →
`Test Files 14 passed (14)`, `Tests 66 passed (66)`.

Includes the 1 new Phase 6 test: admin empty state with copy and
"Add event" action (`tests/AdminPage.test.tsx`, 7 tests in that file).

## E2E — 16 passed, 1 skipped

Command: `cd frontend && npm run e2e` (Playwright, chromium) →
`1 skipped, 16 passed (46.7s)`.

`tests/e2e/ticketbox.spec.ts` — 6/6 scenarios green:

1. register → browse events → open detail → book 2 tickets → see
   booking in My Bookings
2. book → cancel → seats restored on event
3. search by name returns the right event
4. admin creates event → appears on dashboard
5. admin adds seats to sold-out event → Book re-enables
6. sold-out event shows disabled Book button

`tests/e2e/polish.spec.ts` — 10/10 run, 1 skipped:

- dashboard, detail, My Bookings and Admin show a skeleton while loading
- no-results search shows empty-state copy and Clear filters restores
  the grid
- My Bookings empty state shows copy and Browse events action
- dashboard API failure shows an error with a working Retry
- My Bookings API failure shows an error with a working Retry
- every interactive element shows a visible focus ring (dashboard,
  detail, login)
- reduced motion disables the booking confirmation check-draw
- QA E15: cancel a booking, then re-book the freed seats
- QA E35: unicode/emoji event name is stored and searchable
- screenshots at 360/768/1280px

## Skipped tests

| Test | Reason |
|---|---|
| QA E28: pagination beyond the last page returns empty results with the correct count (`tests/e2e/polish.spec.ts`, `test.fixme`) | **Backend bug, out of scope for Phase 6:** `GET /api/events?page=200` returns `404 {"code":"NOT_FOUND","message":"Invalid page."}` (DRF's default paginator) where plan §9 E28 requires `200` with empty `results` and the correct `count`. Verified by curl against the live dev server. The brief forbids backend behaviour changes in this task, so the check is parked as `fixme` with the exact assertion that must pass once the backend paginator is fixed. |

No other tests were skipped.

## Polish verification (browser evidence)

- **Skeletons:** verified on dashboard, detail, My Bookings, Admin via
  delayed API responses (Playwright route delay).
- **Empty states:** exact copy verified in the browser for no-results
  search ("No events match your search" + "No events match your search.
  Try widening the dates or clearing the price filter." + Clear filters)
  and no bookings ("You have no bookings yet." + "You haven't booked
  any tickets yet. Browse events and grab a seat." + Browse events).
  Admin empty state ("No events yet." + "There are no events yet.
  Create the first one." + Add event) verified by the Vitest test —
  it cannot be shown in the browser against the shared seeded DB.
- **Error + Retry:** verified on dashboard and My Bookings via aborted
  API responses; Retry reloads the data.
- **Focus-visible:** tab walk over dashboard, detail and login pages —
  every interactive element shows a visible ring (Tailwind
  `focus-visible:ring-2` where set; the browser's default
  `:focus-visible` outline on the plain header/auth links).
- **Reduced motion:** with `prefers-reduced-motion: reduce` emulated,
  the booking confirmation circle has `animation-name: none` and a
  finished `stroke-dashoffset` of `0px`.
- **Lighthouse** (unauthenticated, so the auth wall means the login page
  is what gets measured, not the dashboard): production preview build —
  **performance 98, accessibility 100** (targets ≥ 85 / ≥ 95 met).
  Vite dev server for comparison — performance 50, accessibility 100
  (dev-mode numbers are not representative of production).
- **Screenshots:** `.superpowers/sdd/plan/phase6-shots/` —
  `dashboard-360.png`, `dashboard-768.png`, `dashboard-1280.png`,
  `detail-360.png`, `login-360.png`. Layouts are clean at all three
  widths, no overflow or overlap.

## Not verified

- **CI `e2e` job** (`.github/workflows/ci.yml`): added in this phase,
  never run — no Docker and no GitHub remote exist locally. Unverified
  until its first GitHub Actions run; do not claim it passes.
- **Live deployment:** none attempted (no Render/Vercel accounts).
  `render.yaml`, `frontend/vercel.json` and `docs/deploy.md` are
  prepared and validated only (YAML/JSON parse; WSGI path
  `config.wsgi:application` verified in the repo).
- **E28** (above): fails against the current backend; backend fix
  pending.
