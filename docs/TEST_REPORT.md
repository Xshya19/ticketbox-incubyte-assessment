# TicketBox Test Report — Phase 7 (final)

- **Date:** 2026-12-11 (IST); 2026-12-10 22:37 UTC
- **Commit:** `6e2ee5e` (`docs: complete README with screenshots, test report and My AI Usage`)
  — the final code head of Phase 7; this report itself lands in the
  following `docs:` commit, as in Phase 6. The two commits after it
  (prompts audit + Phase 7 transcript) touch `prompts/` only and change
  no code.
- **Branch:** `main`
- **Environment:** Ubuntu 24.04, Python 3.12.3, Node v24.22.1, npm 10.9.4,
  PostgreSQL 16 (native, role + databases `ticketbox` / `ticketbox_test`,
  seeded with 12 demo events), Django runserver on :8000 + Vite dev on
  :5173 for E2E. The dev database held the 12 seeded demo events (11
  upcoming, 1 past hidden) plus the throwaway screenshot user
  (`shots@ticketbox.dev`: 1 confirmed + 1 cancelled booking on
  TB-2026-002, 178 seats left) at run time.

## Summary

| Suite | Run | Passed | Failed | Skipped |
|---|---|---|---|---|
| Backend (pytest) | 166 | 166 | 0 | 0 |
| Frontend (Vitest) | 66 | 66 | 0 | 0 |
| E2E (Playwright, chromium) | 17 | 17 | 0 | 0 |
| **Total** | **249** | **249** | **0** | **0** |

- Backend coverage: **99%** overall (2370 statements, 17 missed, `--cov=.`).
  The `--cov-fail-under=90` gate passes (98.84% on the pytest.ini
  `--cov` scope, which covers the app packages only).
- Frontend coverage: **80.26% statements / 73.97% branches / 75.13%
  functions / 82.88% lines** (first measurement ever — coverage tooling
  `@vitest/coverage-v8 ^5.1.2` was added in Phase 7; gate ≥ 70% met on
  all four metrics, no new tests were needed).
- `ruff check` — clean. `ruff format --check` — 60 files formatted, clean.
- `mypy` — clean, no issues in 42 source files.
- Frontend `npm run build` (`tsc -b && vite build`) — clean.
- Frontend `npm run lint` (eslint) — clean, exit 0.
- E2E suite runs against the real stack (Django + Vite + PostgreSQL);
  every E2E test creates its own users/events with run-unique
  identifiers and deletes them afterwards (bookings cancelled first).
  After the run the dev database was verified back to 11 upcoming
  events with no leftover `E2E-*` / `ADM-*` test data.

## Backend — 166 passed, 99% coverage

Command: `cd backend && DATABASE_URL=postgres://ticketbox:ticketbox_dev@localhost:5432/ticketbox .venv/bin/python -m pytest --cov=. --cov-report=term-missing -q -p no:cacheprovider` → `166 passed in 81.06s`.

Per-module coverage (`coverage report -m`):

| Module | Stmts | Miss | Cover | Missing |
|---|---:|---:|---:|---:|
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
| config/settings.py | 28 | 0 | 100% | |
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
| manage.py | 11 | 2 | 82% | 13-14 |
| tests/conftest.py | 5 | 0 | 100% | |
| tests/test_add_seats.py | 105 | 0 | 100% | |
| tests/test_auth.py | 196 | 1 | 99% | 35 |
| tests/test_booking.py | 217 | 2 | 99% | 21-22 |
| tests/test_booking_concurrency.py | 131 | 0 | 100% | |
| tests/test_cancellation.py | 104 | 2 | 98% | 20-21 |
| tests/test_cors.py | 23 | 0 | 100% | |
| tests/test_error_envelope.py | 90 | 0 | 100% | |
| tests/test_events_create.py | 166 | 0 | 100% | |
| tests/test_events_list_search.py | 212 | 2 | 99% | 26-27 |
| tests/test_events_update_delete.py | 151 | 0 | 100% | |
| tests/test_make_admin.py | 19 | 0 | 100% | |
| tests/test_models.py | 43 | 0 | 100% | |
| tests/test_pagination.py | 97 | 0 | 100% | |
| tests/test_scaffold.py | 25 | 0 | 100% | |
| tests/test_seed_demo.py | 62 | 0 | 100% | |
| tests/test_settings_security.py | 26 | 0 | 100% | |
| **TOTAL** | **2370** | **17** | **99%** | |

Backend behaviour changed in Phase 7 (the only behaviour change in
this phase): with `DEBUG=False` and no `SECRET_KEY` environment
variable, Django now fails fast at startup with
`ImproperlyConfigured` (`backend/config/settings.py`); the dev default
remains usable only with `DEBUG=True`. The new
`tests/test_settings_security.py` (4 tests, subprocess `manage.py
check` in each combination) pins it; `config/settings.py` stays at
100% because the fail-fast raise is covered by the subprocess test and
marked `# pragma: no cover` for the in-process measurement. The Render
path is unaffected: `render.yaml` sets `DEBUG: "False"` and prompts for
`SECRET_KEY` (`sync: false`), so the variable is present at deploy
time — verified directly (`manage.py check` exits 1 without the key,
0 with it). `manage.py` lines 13-14 (the `__main__` entry point) are
uncovered, as in any Django project; they are not application code.

### Concurrency proof — 5 consecutive runs

`backend/tests/test_booking_concurrency.py` (7 tests, including the
strict `test_ten_parallel_bookings_for_five_seats_exactly_five_succeed`
— exactly 5 successes, exactly 5 `SEATS_UNAVAILABLE` failures, never
negative seats), run 5 times in a row, unweakened:

| Run | Result |
|---|---|
| 1 | 7 passed in 22.97s |
| 2 | 7 passed in 23.10s |
| 3 | 7 passed in 22.73s |
| 4 | 7 passed in 22.77s |
| 5 | 7 passed in 23.21s |

5/5 green.

## Frontend — 66 passed (14 files), coverage 80.26% statements

Command: `cd frontend && npm test` (Vitest run) →
`Test Files 14 passed (14)`, `Tests 66 passed (66)`.

Coverage command: `npm run test:coverage` (`vitest run --coverage`,
`@vitest/coverage-v8 ^5.1.2`) →
**All files: 80.26% statements, 73.97% branches, 75.13% functions,
82.88% lines** — above the 70% gate on every metric.

Per-file coverage (v8):

| File | % Stmts | % Branch | % Funcs | % Lines | Uncovered |
|---|---:|---:|---:|---:|---|
| src/App.tsx | 100 | 25 | 100 | 100 | 31-39 |
| src/api/auth.ts | 0 | 100 | 0 | 0 | 22-38 |
| src/api/bookings.ts | 0 | 0 | 0 | 0 | 9-18 |
| src/api/client.ts | 95.23 | 75 | 100 | 95.12 | 43, 65 |
| src/api/events.ts | 16.66 | 42.1 | 9.09 | 13.63 | 54-135, 153-154 |
| src/auth/AuthContext.tsx | 79.59 | 66.66 | 81.81 | 80.85 | 63-67, 103-106 |
| src/auth/context.ts | 100 | 100 | 100 | 100 | |
| src/components/AddSeatsControl.tsx | 100 | 100 | 100 | 100 | |
| src/components/AdminEventForm.tsx | 88.88 | 84.61 | 88.88 | 89.47 | 171, 181, 186, 194, 372 |
| src/components/AdminRoute.tsx | 84.61 | 81.81 | 100 | 90 | 17 |
| src/components/BookingCard.tsx | 100 | 87.5 | 100 | 100 | 40 |
| src/components/BookingConfirmation.tsx | 100 | 100 | 100 | 100 | |
| src/components/ConfirmModal.tsx | 43.75 | 30.43 | 66.66 | 40.74 | 36-55 |
| src/components/EmptyState.tsx | 100 | 100 | 100 | 100 | |
| src/components/EventCard.tsx | 91.66 | 95.65 | 100 | 90.9 | 36 |
| src/components/Pagination.tsx | 77.77 | 100 | 66.66 | 71.42 | 18, 29 |
| src/components/ProtectedRoute.tsx | 83.33 | 75 | 100 | 80 | 16 |
| src/components/SearchFilters.tsx | 86.27 | 80.55 | 81.81 | 95.45 | 159-176 |
| src/components/Skeleton.tsx | 100 | 100 | 100 | 100 | |
| src/components/TicketPicker.tsx | 92.85 | 90 | 100 | 92.3 | 22-23 |
| src/components/Toast.tsx | 78.57 | 100 | 62.5 | 90 | 25 |
| src/hooks/useAddSeats.ts | 85.71 | 100 | 75 | 85.71 | 22 |
| src/hooks/useAuth.ts | 75 | 50 | 100 | 100 | 6 |
| src/hooks/useBookTicket.ts | 100 | 100 | 100 | 100 | |
| src/hooks/useCancelBooking.ts | 88.88 | 100 | 75 | 88.88 | 24 |
| src/hooks/useEvents.ts | 100 | 75 | 100 | 100 | 13 |
| src/hooks/useMyBookings.ts | 100 | 100 | 100 | 100 | |
| src/hooks/useSearch.ts | 66.66 | 100 | 33.33 | 100 | |
| src/hooks/useToast.ts | 80 | 50 | 100 | 100 | 11 |
| src/pages/AdminPage.tsx | 75.86 | 75 | 69.23 | 78.57 | 39-41, 97-108, 216 |
| src/pages/DashboardPage.tsx | 64.28 | 91.66 | 40 | 64.28 | 20-21, 24-25, 54 |
| src/pages/EventDetailPage.tsx | 80 | 81.08 | 57.14 | 85.71 | 47-59, 93, 177 |
| src/pages/LoginPage.tsx | 100 | 66.66 | 100 | 100 | 57-77 |
| src/pages/MyBookingsPage.tsx | 73.68 | 61.11 | 57.14 | 82.35 | 55-66, 100 |
| src/pages/RegisterPage.tsx | 100 | 75 | 100 | 100 | 86-126 |
| src/utils/formErrors.ts | 71.42 | 47.05 | 100 | 81.81 | 14, 24 |
| src/utils/format.ts | 100 | 50 | 100 | 100 | 27-28 |
| tests/test-utils.tsx | 100 | 100 | 100 | 100 | |

Thinnest files: `src/api/auth.ts` and `src/api/bookings.ts` (0% — thin
wrappers exercised only through the components that call them, and
through E2E), `src/api/events.ts` (16.66% statements — the same reason;
the query functions are covered by page tests only where a page test
drives them), and `src/components/ConfirmModal.tsx` (43.75% — its
confirm/cancel paths are exercised by E2E, not by a Vitest test). The
gate is met, so no coverage-chasing tests were added in Phase 7.

## E2E — 17 passed, 0 skipped

Command: `cd frontend && npm run e2e` (Playwright, chromium) →
`17 passed (45.9s)`.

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

None. No test in any suite is skipped.

## Polish verification (browser evidence)

- **Skeletons, empty states, error + Retry, reduced motion:**
  unchanged from Phase 6; re-verified green by the E2E suite above.
- **Focus-visible:** the hardened tab walk passes on dashboard, detail
  and login — every interactive element shows a visible ring.
- **Lighthouse — dashboard, authenticated** (production preview build,
  backend running): **performance 97, accessibility 100** (targets
  ≥ 85 / ≥ 95 met). Not re-run in Phase 7: the only behaviour change
  in this phase is the `SECRET_KEY` hardening, which does not touch the
  frontend, so the Phase 6 fix-round-1 numbers stand. (Phase 6 method:
  temporary Playwright login script, `npx lighthouse
  http://localhost:5173/ --port=9222
  --only-categories=performance,accessibility`; network log showed the
  dashboard's authenticated fetches and the final URL stayed at `/`;
  FCP 0.8 s, LCP 2.6 s, TBT 70 ms, CLS 0.001, SI 0.8 s.)
- **Screenshots:** `docs/screenshots/` — 8 fresh Phase 7 captures
  against the local stack (dashboard, event detail with confirm modal,
  concert-filtered search, My Bookings with confirmed + cancelled
  bookings, admin table, add-event form with validation messages,
  login, mobile dashboard at 390px). Every image was inspected
  visually. Capture script: `/tmp/capture-shots.mjs` (scratch, not
  committed).

## Fresh-clone verification

The README setup was followed verbatim in a scratch clone
(`/tmp/ticketbox-fresh-clone`, since deleted) at commit `6e2ee5e`,
with the single recorded deviation of a scratch database
(`ticketbox_clone` instead of `ticketbox`, so the dev database was
untouched): fresh `python3 -m venv` + `pip install -r
requirements-dev.txt`, `migrate`, `SEED_DEMO=true python manage.py
seed_demo` (`Seeded admin admin@ticketbox.dev and 12 events.`),
`npm ci`, backend 166 passed, frontend 66 passed, build + lint clean,
E2E 17 passed, and the dashboard loaded in a browser with zero
console/page errors. No README fix was needed.

## Not verified

- **CI `e2e` job** (`.github/workflows/ci.yml`): added in Phase 6,
  never run — no Docker and no GitHub remote exist locally. Unverified
  until its first GitHub Actions run; do not claim it passes.
- **Live deployment:** none attempted (no Render/Vercel accounts).
  `render.yaml`, `frontend/vercel.json` and `docs/deploy.md` are
  prepared and validated only (YAML/JSON parse; WSGI path
  `config.wsgi:application` verified in the repo).
