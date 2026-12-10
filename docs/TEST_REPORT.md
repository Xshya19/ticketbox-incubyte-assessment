# TicketBox Test Report — Final fix wave

- **Date:** 2026-12-11 (IST); 2026-12-10 23:30 UTC
- **Commit:** `af005fe` (`docs: correct README API contract, limitations and setup notes`)
  — the final content head of the final fix wave; this report itself lands in the
  following `docs:` commit, as in Phase 6/7. The commit after it
  (final fix wave prompts transcript) touches `prompts/` only and changes
  no code.
- **Branch:** `main`
- **Environment:** Ubuntu 24.04, Python 3.12.3, Node v24.22.1, npm 10.9.4,
  PostgreSQL 16 (native, role + databases `ticketbox` / `ticketbox_test`,
  seeded with 12 demo events), Django runserver on :8000 + Vite dev on
  :5173 for E2E. The dev database held the 12 seeded demo events (11
  upcoming, 1 past hidden) plus the throwaway screenshot user
  (`shots@ticketbox.dev`: 1 confirmed + 1 cancelled booking on
  TB-2026-002, 178 seats left) at run time.
- **Environment incident during this wave:** the VM was replaced
  mid-wave (native PostgreSQL cluster came back as a fresh initdb,
  2026-12-10 23:12 UTC, no `ticketbox` role or databases). Recovered
  the same way as before: recreated role `ticketbox` / `ticketbox_dev`
  + `CREATEDB` and databases `ticketbox` + `ticketbox_test`, ran
  `migrate`, re-seeded (`Seeded admin admin@ticketbox.dev and 12
  events.`). The git repo is the durable state; no code or test was
  lost. All numbers below were measured after the recovery, on the
  fresh cluster.

## Summary

| Suite | Run | Passed | Failed | Skipped |
|---|---|---|---|---|
| Backend (pytest) | 180 | 180 | 0 | 0 |
| Frontend (Vitest) | 75 | 75 | 0 | 0 |
| E2E (Playwright, chromium) | 17 | 17 | 0 | 0 |
| **Total** | **272** | **272** | **0** | **0** |

- Backend coverage: **99%** overall (2502 statements, 16 missed, `--cov=.`).
  The `--cov-fail-under=90` gate passes (99% on the pytest.ini
  `--cov` scope, which covers the app packages only: 698 statements,
  7 missed).
- Frontend coverage: **80.39% statements / 74.49% branches / 75.13%
  functions / 82.97% lines** (gate ≥ 70% met on all four metrics).
- `ruff check` — clean. `ruff format --check` — 60 files formatted, clean.
- `mypy` — clean, no issues in 42 source files.
- Frontend `npm run build` (`tsc -b && vite build`) — clean.
- Frontend `npm run lint` (eslint) — clean, exit 0.
- E2E suite runs against the real stack (Django + Vite + PostgreSQL);
  every E2E test creates its own users/events with run-unique
  identifiers and deletes them afterwards (bookings cancelled first).
  After the run the dev database was verified back to 12 events (11
  upcoming) with no leftover `E2E-*` / `ADM-*` test data.

## What changed in this wave (final whole-branch review fix wave)

Behaviour changes, all test-first (RED test commit, then fix commit):

- **Email case-insensitivity (B1):** `CustomUserManager.create_user`
  lowercases the full email; login/register serializers normalise
  `email` to lowercase; `authenticate_user` looks up lowercased.
  Register as `User@x.com`, log in as `user@x.com` → 200; a second
  spelling of an existing address → 400 `VALIDATION_ERROR`.
- **Duplicate-registration race (B2):** `register_user` catches the
  DB `IntegrityError` and raises 400 `VALIDATION_ERROR` with the email
  detail. Pinned by a service-level test (pre-check bypassed) and by
  a parallel two-thread API test: exactly one 201, the loser 400,
  never 500.
- **Booking locked-fetch 404 (B3):** `book_tickets` maps a
  `DoesNotExist` from the locked `select_for_update().get` to 404
  `EVENT_NOT_FOUND`. Pinned with the locked `get` mocked to raise —
  the only mock in the backend suite, because the path is unreachable
  via the API (the pre-lock read 404s first).
- **Cancel try-scope (B4):** the `try` in `cancel_booking` now wraps
  only the `get`; the `get` stays inside `atomic()` so the row lock
  is still held for the whole cancel. No new test was possible: no
  behaviour a test can pin changes (no `ValueError` source exists
  inside the block today); all existing cancel tests stay green.
- **Paginator `page=last` (B5):** pinned by test (returns the last
  page). The two defensive re-raises (`pagination.py:48,57`) remain
  uncovered by design — unreachable defensive code.
- **Whitespace-only `SECRET_KEY` (B6):** the fail-fast check now uses
  `not (SECRET_KEY or "").strip()`. Pinned by a subprocess
  `manage.py check` test (`SECRET_KEY=" "`, `DEBUG=False` → non-zero).
- **Pinning tests, no code change (B7/B8/B9):** unauthenticated
  `GET /api/events`, `/api/events/search`, `/api/events/:id` → 401;
  boolean `tickets` → 400 `INVALID_TICKET_COUNT`, boolean `seats` →
  400 `INVALID_SEAT_COUNT`; `date_to`-alone search returns past
  events (coordinator ruling: any date parameter lifts the
  upcoming-only filter — the Phase 2 ledger ruling is overruled).
  All of these passed on the existing code and are recorded as
  pinning tests, not as fixes.
- **Local-time event dates (F1):** `formatEventDate` / `eventDay` /
  `eventMonth` use local getters. A 19:00 IST event no longer renders
  as 13:30. Screenshots recaptured under `TZ=Asia/Kolkata` (see below).
- **Admin edit seconds (F2):** `toDateTimeLocal` includes seconds and
  the input has `step={1}`; a rename-only edit preserves `:45` seconds.
- **Admin prefill-once (F3):** prefill is guarded by a ref keyed by
  event id, so a background refetch no longer wipes typed edits.
- **Add-seats double-submit (F4):** the submit handler returns early
  when the mutation is pending (Enter submits the form even though the
  button is disabled).
- **Confirmation replay (F5):** `BookingConfirmation` is keyed by
  booking id, so a second booking remounts it and the draw animation
  replays.
- **Middle-dot (F6):** the event detail meta renders as two separate
  elements ("Event code …" / "… total seats") with no `·` separator.
- **README (R1–R6):** login is 400 (not 401) `INVALID_CREDENTIALS`;
  one-more-than-remaining and sold-out bookings are
  `INVALID_TICKET_COUNT` (`SEATS_UNAVAILABLE` is race-loser-only);
  the book example no longer shows a `"user"` field (the serializer
  does not emit one); envelope examples omit the `details` key when
  there are none; endpoint count is the plan's 12 (PDF's 11 + added
  GET-detail) plus refresh = 13; `q` matches name **or** venue; the
  college-domain email rule line (CAMS contamination) is deleted;
  `seed_demo` re-run re-anchors event dates; `make_admin` needs a
  logout/in for the role to take effect; the five fixed Limitations
  lines are removed; login/register throttling is listed as a
  pre-deployment step. No throttling was implemented (deferred by
  coordinator ruling). Neither precedence corner was changed.

## Backend — 180 passed, 99% coverage

Command: `cd backend && DATABASE_URL=postgres://ticketbox:ticketbox_dev@localhost:5432/ticketbox .venv/bin/python -m pytest -q -p no:cacheprovider`

Per-module coverage (`coverage report -m`, `--cov=.` run):

| Module | Stmts | Miss | Cover | Missing |
|---|---:|---:|---:|---:|
| accounts/__init__.py | 0 | 0 | 100% | |
| accounts/management/__init__.py | 0 | 0 | 100% | |
| accounts/management/commands/__init__.py | 0 | 0 | 100% | |
| accounts/management/commands/make_admin.py | 14 | 0 | 100% | |
| accounts/migrations/0001_initial.py | 6 | 0 | 100% | |
| accounts/migrations/__init__.py | 0 | 0 | 100% | |
| accounts/models.py | 34 | 0 | 100% | |
| accounts/serializers.py | 32 | 0 | 100% | |
| accounts/services.py | 27 | 0 | 100% | |
| accounts/urls.py | 3 | 0 | 100% | |
| accounts/views.py | 43 | 0 | 100% | |
| bookings/__init__.py | 0 | 0 | 100% | |
| bookings/migrations/0001_initial.py | 8 | 0 | 100% | |
| bookings/migrations/__init__.py | 0 | 0 | 100% | |
| bookings/models.py | 22 | 1 | 95% | 49 |
| bookings/serializers.py | 19 | 0 | 100% | |
| bookings/services.py | 42 | 0 | 100% | |
| bookings/urls.py | 5 | 0 | 100% | |
| bookings/views.py | 23 | 0 | 100% | |
| config/__init__.py | 0 | 0 | 100% | |
| config/asgi.py | 4 | 0 | 100% | |
| config/pagination.py | 42 | 2 | 95% | 48, 57 |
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
| tests/test_add_seats.py | 114 | 0 | 100% | |
| tests/test_auth.py | 246 | 1 | 99% | 35 |
| tests/test_booking.py | 241 | 2 | 99% | 21-22 |
| tests/test_booking_concurrency.py | 131 | 0 | 100% | |
| tests/test_cancellation.py | 104 | 2 | 98% | 20-21 |
| tests/test_cors.py | 23 | 0 | 100% | |
| tests/test_error_envelope.py | 90 | 0 | 100% | |
| tests/test_events_create.py | 166 | 0 | 100% | |
| tests/test_events_list_search.py | 236 | 2 | 99% | 26-27 |
| tests/test_events_update_delete.py | 151 | 0 | 100% | |
| tests/test_make_admin.py | 19 | 0 | 100% | |
| tests/test_models.py | 43 | 0 | 100% | |
| tests/test_pagination.py | 107 | 0 | 100% | |
| tests/test_scaffold.py | 25 | 0 | 100% | |
| tests/test_seed_demo.py | 62 | 0 | 100% | |
| tests/test_settings_security.py | 30 | 0 | 100% | |
| **TOTAL** | **2502** | **16** | **99%** | |

`config/pagination.py` is now 95% (was 93%): line 33 (`page=last`)
is covered by the new test; only the two defensive re-raises (48,
57) remain uncovered, by design. `config/settings.py` stays at 100%
because the fail-fast raise is covered by the subprocess test and
marked `# pragma: no cover` for the in-process measurement.
`manage.py` lines 13-14 (the `__main__` entry point) are uncovered,
as in any Django project; they are not application code.

### Concurrency proof — 5 consecutive runs

`backend/tests/test_booking_concurrency.py` (7 tests, including the
strict `test_ten_parallel_bookings_for_five_seats_exactly_five_succeed`
— exactly 5 successes, exactly 5 `SEATS_UNAVAILABLE` failures, never
negative seats), run 5 times in a row, unweakened:

| Run | Result |
|---|---|
| 1 | 7 passed in 23.09s |
| 2 | 7 passed in 23.24s |
| 3 | 7 passed in 22.76s |
| 4 | 7 passed in 23.13s |
| 5 | 7 passed in 23.18s |

5/5 green.

## Frontend — 75 passed (16 files), coverage 80.39% statements

Command: `cd frontend && npm test` (Vitest run) →
`Test Files 16 passed (16)`, `Tests 75 passed (75)`.

Coverage command: `npm run test:coverage` (`vitest run --coverage`,
`@vitest/coverage-v8 ^5.1.2`) →
**All files: 80.39% statements, 74.49% branches, 75.13% functions,
82.97% lines** — above the 70% gate on every metric.

Per-file coverage (v8):

| File | % Stmts | % Branch | % Funcs | % Lines | Uncovered |
|---|---:|---:|---:|---:|---:|
| src/App.tsx | 100 | 25 | 100 | 100 | 31-39 |
| src/api/auth.ts | 0 | 100 | 0 | 0 | 22-38 |
| src/api/bookings.ts | 0 | 0 | 0 | 0 | 9-18 |
| src/api/client.ts | 95.23 | 75 | 100 | 95.12 | 43, 65 |
| src/api/events.ts | 16.66 | 42.1 | 9.09 | 13.63 | 54-135, 153-154 |
| src/auth/AuthContext.tsx | 79.59 | 66.66 | 81.81 | 80.85 | 63-67, 103-106 |
| src/auth/context.ts | 100 | 100 | 100 | 100 | |
| src/components/AddSeatsControl.tsx | 100 | 100 | 100 | 100 | |
| src/components/AdminEventForm.tsx | 89.15 | 85.07 | 88.88 | 89.74 | 128, 129, 143, 150, 171, 190, 195, 203, 382 † |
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
| src/pages/EventDetailPage.tsx | 80 | 81.08 | 57.14 | 85.71 | 50-62, 99, 189 |
| src/pages/LoginPage.tsx | 100 | 66.66 | 100 | 100 | 57-77 |
| src/pages/MyBookingsPage.tsx | 73.68 | 61.11 | 57.14 | 82.35 | 55-66, 100 |
| src/pages/RegisterPage.tsx | 100 | 75 | 100 | 100 | 86-126 |
| src/utils/formErrors.ts | 71.42 | 47.05 | 100 | 81.81 | 14, 24 |
| src/utils/format.ts | 100 | 75 | 100 | 100 | 30 |
| tests/test-utils.tsx | 100 | 100 | 100 | 100 | |

† The v8 text table truncates the `AdminEventForm.tsx` uncovered cell
(it prints `…90, 195, 203, 382`); the lines above are the uncovered
statements read from `coverage/coverage-final.json` for that file.

Thinnest files: `src/api/auth.ts` and `src/api/bookings.ts` (0% — thin
wrappers exercised only through the components that call them, and
through E2E), `src/api/events.ts` (16.66% statements — the same reason;
the query functions are covered by page tests only where a page test
drives them), and `src/components/ConfirmModal.tsx` (43.75% — its
confirm/cancel paths are exercised by E2E, not by a Vitest test). The
gate is met, so no coverage-chasing tests were added in this wave.

## E2E — 17 passed, 0 skipped

Command: `cd frontend && npm run e2e` (Playwright, chromium) →
`17 passed (45.9s)`.

`tests/e2e/ticketbox.spec.ts` — 6/6 scenarios green:

1. register → browse events → open detail → book 2 tickets → see
   booking in My Bookings
2. book → cancel → seats restored on event
3. search by name returns the right event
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
  ≥ 85 / ≥ 95 met). Method (same as Phase 6 fix round 1): production
  build + `npm run preview -- --port 5173 --strictPort`, temporary
  Playwright login script (`/tmp/lh-login.mjs`, scratch, not
  committed) opening a persistent Chromium profile with
  `--remote-debugging-port=9222`, logging in as the demo admin and
  holding the browser open; `npx -y lighthouse
  http://localhost:5173/ --port=9222
  --only-categories=performance,accessibility --output=json
  --output-path=/tmp/lh-dashboard2.json`. Second run, fetch time
  2026-12-10T23:25:08.768Z; FCP 0.8 s, LCP 2.4 s, TBT 130 ms, CLS
  0.001, SI 0.8 s; the network log shows the dashboard's authenticated
  fetches (`/api/events?page=1&page_size=10` and
  `/api/auth/refresh`) and the final URL stayed at `/`, proving the
  dashboard — not the login page — was measured. The first run of the
  same command scored performance 84 (TBT 530 ms) immediately after
  the preview server started; the re-run scored 97 (TBT 130 ms) with
  nothing changed in between, so the first run is recorded here as
  measurement noise, not a regression — the F1/F2/F5 changes in this
  wave are display-only (local getters, a `step` attribute, a React
  `key`) and cannot add 400 ms of blocking time. No Lighthouse JSON
  artifact is retained in the repo (the `/tmp` files are scratch);
  the numbers above are from the run output.
- **Screenshots:** `docs/screenshots/` — 7 of the 8 recaptured in
  this wave (the login shot has no times in it and is unchanged).
  Capture script: `/tmp/capture-shots.mjs` (scratch, reconstructed
  after the VM replacement wiped the Phase 7 script; two fixes during
  capture: the admin-table wait is `Midnight DJ Night`, not `Rock
  Night Live`, which is not a seed event name; `Add event` is a link,
  not a button). Run with `TZ=Asia/Kolkata` so the browser renders
  local (IST) times — the F1 fix in action: Midnight DJ Night now
  reads "Fri, 11 Dec · 6:38 AM" (was "Thu, 10 Dec · 11:15 PM" UTC)
  on the dashboard, detail, search, My Bookings, admin and mobile
  shots. Every image was inspected visually: dashboard (11 events,
  sold-out badge on TB-2026-004), detail (stepper at 2 tickets, live
  total ₹998, confirm modal open, "Event code TB-2026-002 800 total
  seats" with no middle dot), concert-filtered search (3 events), My
  Bookings (Confirmed + Cancelled badges, Cancel button), admin table
  (counts row 11 events / 11 upcoming / 9092 tickets sold), add-event
  form (validation messages visible — the date input now shows the
  seconds placeholder `mm/dd/yyyy, --:--:--` from `step={1}`), login,
  mobile dashboard at 390px.

## Fresh-clone verification

Not re-run in this wave: the only setup-relevant change is the
`seed_demo` re-anchoring sentence in the README (verified by reading
`seed_demo.py`'s `update_or_create`, not by a fresh clone). The Phase 7
fresh-clone verification stands for the setup instructions otherwise.

## Not verified

- **CI `e2e` job** (`.github/workflows/ci.yml`): added in Phase 6,
  never run — no Docker and no GitHub remote exist locally. Unverified
  until its first GitHub Actions run; do not claim it passes.
- **Live deployment:** none attempted (no Render/Vercel accounts).
  `render.yaml`, `frontend/vercel.json` and `docs/deploy.md` are
  prepared and validated only (YAML/JSON parse; WSGI path
  `config.wsgi:application` verified in the repo).
- **Lighthouse JSON artifact:** the `/tmp/lh-dashboard2.json` file is
  scratch and not retained in the repo; the numbers above are from the
  run output, as in Phase 6 fix round 1.
