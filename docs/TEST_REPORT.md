# TicketBox Test Report — Phase 6 fix round 1

- **Date:** 2026-12-11 (IST); 2026-12-10 22:06 UTC
- **Commit:** `82c4934` (`fix: correct deploy doc CORS step reference`)
  — the final code head of this fix round; this report itself lands in
  the following `docs:` commit, as in Phase 6.
- **Branch:** `main`
- **Environment:** Ubuntu 24.04, Python 3.12.3, Node v24.22.1, npm 10.9.4,
  PostgreSQL 16 (native, role + databases `ticketbox` / `ticketbox_test`,
  seeded with 12 demo events), Django runserver on :8000 + Vite dev on
  :5173 for E2E. The dev database held the 12 seeded demo events (11
  upcoming, 1 past hidden) at run time.

## Summary

| Suite | Run | Passed | Failed | Skipped |
|---|---|---|---|---|
| Backend (pytest) | 162 | 162 | 0 | 0 |
| Frontend (Vitest) | 66 | 66 | 0 | 0 |
| E2E (Playwright, chromium) | 17 | 17 | 0 | 0 |
| **Total** | **245** | **245** | **0** | **0** |

- Backend coverage: **99%** overall (2331 statements, 15 missed).
- `ruff check` — clean. `ruff format --check` — 59 files formatted, clean.
- `mypy` — clean, no issues in 42 source files.
- Frontend `npm run build` (`tsc -b && vite build`) — clean.
- Frontend `npm run lint` (eslint) — clean, exit 0.
- E2E suite runs against the real stack (Django + Vite + PostgreSQL);
  every E2E test creates its own users/events with run-unique
  identifiers and deletes them afterwards (bookings cancelled first).
  After the run the dev database was verified back to 11 upcoming
  events with no leftover `E2E-*` / `ADM-*` test data.

## Backend — 162 passed, 99% coverage

Command: `cd backend && .venv/bin/python -m pytest --cov
--cov-report=term-missing -q` → `162 passed in 78.20s`.

Per-module coverage (`coverage report -m`):

| Module | Stmts | Miss | Cover | Missing |
|---|---:|---:|---:|---|
| accounts/__init__.py | 0 | 0 | 100% | |
| accounts/management/__init__.py | 0 | 0 | 100% | |
| accounts/management/commands/__init__.py | 0 | 0 | 100% | |
| accounts/management/commands/make_admin.py | 14 | 0 | 100% | |
| accounts/migrations/0001_initial.py | 6 | 0 | 100% | |
| accounts/migrations/__init__.py | 0 | 0 | 100% | |
| accounts/models.py | 34 | 0 | 100% | |
| accounts/serializers.py | 28 | 0 | 100% | |
| accounts/services.py | 23 | 0 | 100% | |
| accounts/urls.py | 3 | 0 | 100% | |
| accounts/views.py | 43 | 0 | 100% | |
| bookings/__init__.py | 0 | 0 | 100% | |
| bookings/migrations/0001_initial.py | 8 | 0 | 100% | |
| bookings/migrations/__init__.py | 0 | 0 | 100% | |
| bookings/models.py | 22 | 1 | 95% | 49 |
| bookings/serializers.py | 19 | 0 | 100% | |
| bookings/services.py | 39 | 0 | 100% | |
| bookings/urls.py | 5 | 0 | 100% | |
| bookings/views.py | 23 | 0 | 100% | |
| config/__init__.py | 0 | 0 | 100% | |
| config/asgi.py | 4 | 0 | 100% | |
| config/pagination.py | 42 | 3 | 93% | 33, 48, 57 |
| config/settings.py | 26 | 0 | 100% | |
| config/urls.py | 5 | 0 | 100% | |
| config/wsgi.py | 4 | 0 | 100% | |
| core/__init__.py | 0 | 0 | 100% | |
| core/exceptions.py | 50 | 2 | 96% | 91, 97 |
| core/permissions.py | 5 | 0 | 100% | |
| core/serializers.py | 8 | 1 | 88% | 25 |
| core/validators.py | 3 | 0 | 100% | |
| events/__init__.py | 0 | 0 | 100% | |
| events/filters.py | 28 | 0 | 100% | |
| events/management/__init__.py | 0 | 0 | 100% | |
| events/management/commands/__init__.py | 0 | 0 | 100% | |
| events/management/commands/seed_demo.py | 28 | 0 | 100% | |
| events/migrations/0001_initial.py | 9 | 0 | 100% | |
| events/migrations/__init__.py | 0 | 0 | 100% | |
| events/models.py | 42 | 1 | 98% | 80 |
| events/serializers.py | 22 | 0 | 100% | |
| events/services.py | 75 | 0 | 100% | |
| events/urls.py | 5 | 0 | 100% | |
| events/views.py | 62 | 0 | 100% | |
| tests/conftest.py | 5 | 0 | 100% | |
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
| tests/test_pagination.py | 97 | 0 | 100% | |
| tests/test_scaffold.py | 25 | 0 | 100% | |
| tests/test_seed_demo.py | 62 | 0 | 100% | |
| **TOTAL** | **2331** | **15** | **99%** | |

Backend behaviour changed in this fix round (unlike Phase 6, where it
did not): the paginator now rejects an empty `?page=` with DRF's 404
instead of coercing it to page 1 and returning 200 with empty
`results` (`backend/config/pagination.py`). The E28 behaviour is
unchanged: an out-of-range numeric page still returns 200 with empty
`results` and the true `count`. The three uncovered lines in
`config/pagination.py` are defensive branches: line 33 (`page=last`,
no test exercises it), line 48 (a missing `page` param reaching the
fallback, which cannot happen — `super()` would not have raised) and
line 57 (a falsy page size reaching the fallback, likewise
unreachable — `super()` validates the page size first).

## Frontend — 66 passed (14 files)

Command: `cd frontend && npm test` (Vitest run) →
`Test Files 14 passed (14)`, `Tests 66 passed (66)`.

No frontend app code changed in this fix round; the E2E specs were
hardened (see below).

## E2E — 17 passed, 0 skipped

Command: `cd frontend && npm run e2e` (Playwright, chromium) →
`17 passed (49.1s)`.

`tests/e2e/ticketbox.spec.ts` — 6/6 scenarios green:

1. register → browse events → open detail → book 2 tickets → see
   booking in My Bookings
2. book → cancel → seats restored on event
3. search by name returns the right event (no longer hard-codes a
   seed event name — the non-matching name now comes from the
   unfiltered API list)
4. admin creates event → appears on dashboard
5. admin adds seats to sold-out event → Book re-enables
6. sold-out event shows disabled Book button

`tests/e2e/polish.spec.ts` — 11/11 green, 0 skipped:

- dashboard, detail, My Bookings and Admin show a skeleton while loading
- no-results search shows empty-state copy and Clear filters restores
  the grid
- My Bookings empty state shows copy and Browse events action
- dashboard API failure shows an error with a working Retry
- My Bookings API failure shows an error with a working Retry
- every interactive element shows a visible focus ring (dashboard,
  detail, login) — now with the hardened walk (per-element identity
  by document-order index, walk starts at the top of the page, 200
  stops, ends on Tab wrap-around); still no ring-less element found
- reduced motion disables the booking confirmation check-draw
- QA E15: cancel a booking, then re-book the freed seats
- QA E28: pagination beyond the last page returns empty results with
  the correct count
- QA E35: unicode/emoji event name is stored and searchable
- screenshots at 360/768/1280px

## Skipped tests

None. E28 is un-skipped and passing since the E28 fix; no test in
any suite is skipped in this round.

## Polish verification (browser evidence)

- **Skeletons, empty states, error + Retry, reduced motion:**
  unchanged from Phase 6; re-verified green by the E2E suite above.
- **Focus-visible:** the hardened tab walk (unique per-element keys,
  top-of-page start, 200-stop cap with wrap-around end) passes on
  dashboard, detail and login — every interactive element shows a
  visible ring.
- **Lighthouse — dashboard, authenticated** (production preview build,
  backend running): **performance 97, accessibility 100** (targets
  ≥ 85 / ≥ 95 met). This replaces the Phase 6 numbers, which measured
  the login page. Commands used:
  ```bash
  cd frontend && npm run build
  npm run preview -- --port 5173 --strictPort   # backend runserver on :8000
  # Temporary Playwright script (.lh-login.tmp.mjs, deleted after the
  # run): chromium.launchPersistentContext with
  # --remote-debugging-port=9222, log in as admin@ticketbox.dev /
  # Admin@123, wait for the dashboard grid, hold the browser open.
  npx -y lighthouse http://localhost:5173/ --port=9222 \
    --only-categories=performance,accessibility \
    --output=json --output-path=/tmp/lh-dashboard.json
  ```
  Proof the dashboard (not the login page) was measured: the report's
  network log shows the dashboard's authenticated fetches
  (`/api/events?page=1&page_size=10` and `/api/auth/refresh`) and the
  final URL stayed at `/`. Key metrics: first contentful paint 0.8 s,
  largest contentful paint 2.6 s, total blocking time 70 ms,
  cumulative layout shift 0.001, speed index 0.8 s.
- **Screenshots:** `.superpowers/sdd/plan/phase6-shots/` —
  `dashboard-360.png`, `dashboard-768.png`, `dashboard-1280.png`,
  `detail-360.png`, `login-360.png` (re-generated by the E2E run).

## Not verified

- **CI `e2e` job** (`.github/workflows/ci.yml`): added in Phase 6,
  never run — no Docker and no GitHub remote exist locally. Unverified
  until its first GitHub Actions run; do not claim it passes.
- **Live deployment:** none attempted (no Render/Vercel accounts).
  `render.yaml`, `frontend/vercel.json` and `docs/deploy.md` are
  prepared and validated only (YAML/JSON parse; WSGI path
  `config.wsgi:application` verified in the repo). The `docs/deploy.md`
  CORS step reference was corrected in this round (step 5 → step 4).
