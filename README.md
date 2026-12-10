# TicketBox — Event Ticket Booking System

> Full-stack event ticket booking built test-first for the Incubyte TDD Kata — Django + DRF + PostgreSQL backend, React + TypeScript + Tailwind frontend. **Live demo: not deployed yet — see [Deployment](#deployment).** Backend coverage 99%, frontend coverage 80% (statements). CI is configured in `.github/workflows/ci.yml` and runs on the first push to GitHub (no remote exists yet, so it has never run).

## What this is

TicketBox is a complete event ticket booking system: users register and log in, browse and search upcoming events, book tickets with live seat counts, and cancel bookings to get seats refunded; admins create, edit and delete events and add seats to sold-out ones. It was built test-first (TDD) as a submission for the Incubyte assessment: every endpoint, business rule and UI behaviour is pinned by a test, the booking flow is proven safe under true parallel load, and every AI-assisted session is preserved verbatim in `prompts/`.

## Features

- **Auth** — register (with password confirmation), login, JWT access (60 min) + refresh (7 days) tokens with automatic refresh-and-retry on 401.
- **Events** — admin CRUD (create, update, delete with a guard against deleting events that have confirmed bookings), upcoming-only list, detail view.
- **Search & filter** — by name, venue, category, date range and price range; search with no date parameters returns upcoming events only, a date range covering the past includes past events.
- **Booking** — book N tickets in one atomic transaction: row lock + conditional decrement + database CHECK constraint, so seats can never go negative and 10 parallel requests for the last 5 seats yield exactly 5 successes. Sold-out and already-started events cannot be booked; ticket counts must be positive integers.
- **Cancellation** — owners cancel their own bookings before the event starts; seats are refunded immediately. Double-cancel and non-owner cancel are rejected.
- **Admin seats** — admins add seats to any event (including sold-out ones), which re-enables booking.
- **My bookings** — newest first, with Confirmed/Cancelled badges and a cancel flow with a confirmation modal.
- **Frontend polish** — ticket-stub event cards, live booking totals, booking-confirmation check-draw animation (disabled under `prefers-reduced-motion`), loading skeletons, empty states, error + retry, toasts, and a visible-focus keyboard walkthrough.
- **Error envelope** — every API error is `{ "error": { "code", "message", "details" } }` with stable machine-readable codes (`VALIDATION_ERROR`, `SEATS_UNAVAILABLE`, `EVENT_STARTED`, `BOOKING_NOT_FOUND`, `FORBIDDEN`, `NOT_FOUND`, …).

## Tech stack

| Layer | Technology |
|---|---|
| Backend | Python 3.12.3, Django 5.2.20, Django REST Framework 3.16.1, SimpleJWT 5.5.1, Gunicorn 23.0.0 |
| Database | PostgreSQL 16 (native service locally; `postgres:16-alpine` in Docker Compose and CI) |
| Frontend | React 19.1.0, TypeScript 5.8.3, Vite 6.3.5, Tailwind CSS 4.3.5, TanStack Query 5, React Router 7, Axios |
| Testing | pytest 8.4.2 + pytest-django + pytest-cov (backend), Vitest 5.1.2 + Testing Library (frontend), Playwright 1.65.2 (E2E), Lighthouse (performance/accessibility) |
| Quality | Ruff, mypy (with django-stubs), ESLint, TypeScript strict build |
| Deployment | Render (backend + PostgreSQL, `render.yaml`) + Vercel (frontend, `frontend/vercel.json`) — prepared, not yet deployed |

## Project structure

```text
ticketbox/
├── README.md                  # this file
├── .env.example               # dev environment values (copy to .env)
├── docker-compose.yml         # local PostgreSQL 16 (alternative DB path)
├── docker/postgres/init.sql   # creates the ticketbox_test database on first start
├── render.yaml                # Render Blueprint (web service + PostgreSQL)
├── .github/workflows/ci.yml   # backend + frontend + e2e jobs (runs on first push)
├── docs/
│   ├── TEST_REPORT.md         # test report regenerated from a real run
│   ├── deploy.md              # ordered Render + Vercel deploy steps
│   ├── plan.md                # the implementation plan
│   └── screenshots/           # the 8 submission screenshots (local stack)
├── prompts/                   # every AI session, unedited (see My AI Usage)
├── scripts/pre-commit.sh      # co-author-trailer check (commit-msg hook)
├── backend/
│   ├── config/                # settings, urls, pagination
│   ├── core/                  # error envelope, permissions, shared fields
│   ├── accounts/              # CustomUser, register/login/refresh, make_admin
│   ├── events/                # Event model, CRUD, search, seed_demo
│   ├── bookings/              # Booking model, book/cancel service
│   ├── tests/                 # 166 backend tests (pytest)
│   ├── requirements.txt       # runtime dependencies
│   └── requirements-dev.txt   # + pytest, ruff, mypy
└── frontend/
    ├── src/
    │   ├── api/               # axios client + auth/bookings/events calls
    │   ├── auth/              # AuthContext
    │   ├── components/        # EventCard, TicketPicker, SearchFilters, …
    │   ├── hooks/             # useEvents, useBookTicket, useCancelBooking, …
    │   ├── pages/             # Dashboard, EventDetail, MyBookings, Admin, auth
    │   └── utils/             # format, formErrors
    ├── tests/                 # 66 Vitest tests + 17 Playwright E2E specs
    └── vercel.json            # Vercel build config (root directory: frontend)
```

## Getting started (local)

### Prerequisites

- Python 3.12.3, Node v24.22.1, npm 10.9.4, PostgreSQL 16 (native service — see below, or Docker for the alternative path).
- No other services are needed. The backend runs on `http://localhost:8000`, the frontend on `http://localhost:5173`.

### Backend setup

PostgreSQL runs natively on this machine (role `ticketbox`, password `ticketbox_dev`, databases `ticketbox` + `ticketbox_test`). If the role/databases do not exist yet, create them once:

```bash
sudo -u postgres psql -c "CREATE ROLE ticketbox LOGIN PASSWORD 'ticketbox_dev' CREATEDB;"
sudo -u postgres psql -c "CREATE DATABASE ticketbox OWNER ticketbox;"
sudo -u postgres psql -c "CREATE DATABASE ticketbox_test OWNER ticketbox;"
```

Then, from the repo root:

```bash
cp .env.example .env        # dev values only; never commit a real .env
set -a; source .env; set +a # export the variables for this shell
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
python manage.py migrate
SEED_DEMO=true python manage.py seed_demo   # admin + 12 demo events
python manage.py runserver 8000
```

`seed_demo` refuses to run unless `DEBUG` is `True` (the default) and `SEED_DEMO=true`. Expected output: `Seeded admin admin@ticketbox.dev and 12 events.` The demo admin is `admin@ticketbox.dev` / `Admin@123` — **dev-only credentials, never use them in production**. Re-running `seed_demo` is idempotent (it does not duplicate events or the admin).

**Docker alternative:** if you prefer Docker over the native service, `docker compose up -d db` starts PostgreSQL 16 on `localhost:5432` with the same role/password/databases (`docker/postgres/init.sql` creates `ticketbox_test` on first start). Then run the same `migrate` + `seed_demo` + `runserver` steps above. Docker is the alternative path — it is not installed on the build machine, where the native service is used.

### Frontend setup

```bash
cd frontend
npm ci
npm run dev        # Vite dev server on http://localhost:5173
```

No frontend `.env` file is needed locally: `VITE_API_URL` defaults to `http://localhost:8000/api`. To point at a different API, create `frontend/.env` with `VITE_API_URL=<api-base>/api`.

Open `http://localhost:5173`, register an account, and book tickets. Or log in as the demo admin (`admin@ticketbox.dev` / `Admin@123`) to see the Admin page.

### Environment variables

| Name | Required | Example | Notes |
|---|---|---|---|
| `SECRET_KEY` | In production | `django-insecure-dev-only-change-me-in-production` | Dev default is usable only with `DEBUG=True`. With `DEBUG=False` and no `SECRET_KEY` in the environment, Django fails fast at startup (`ImproperlyConfigured`). Generate a real one with `openssl rand -hex 32`. |
| `DEBUG` | No (defaults `True`) | `True` | Set `False` in production (Render does this in `render.yaml`). |
| `ALLOWED_HOSTS` | No (defaults `localhost,127.0.0.1`) | `localhost,127.0.0.1` | Comma-separated. Set to the Render hostname in production. |
| `DATABASE_URL` | No (defaults to local Postgres) | `postgres://ticketbox:ticketbox_dev@localhost:5432/ticketbox` | Same URL shape locally, in CI and in production (Render supplies it from its database). |
| `POSTGRES_USER` | Docker/CI only | `ticketbox` | Used by `docker-compose.yml` and CI. |
| `POSTGRES_PASSWORD` | Docker/CI only | `ticketbox_dev` | Dev-only value. Used by `docker-compose.yml` and CI. |
| `POSTGRES_DB` | Docker/CI only | `ticketbox` | Used by `docker-compose.yml` and CI. |
| `VITE_API_URL` | No (defaults `http://localhost:8000/api`) | `http://localhost:8000/api` | Frontend only. Production value is the Render service URL + `/api`. |
| `CORS_ALLOWED_ORIGINS` | No (defaults `http://localhost:5173,http://127.0.0.1:5173`) | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated. Add the Vercel origin in production (see `docs/deploy.md` step 4). |
| `SEED_DEMO` | No (defaults `false`) | `false` | Set `true` only for the one-off `seed_demo` command. Never `true` on a production service. |

## API reference

Base URL: `http://localhost:8000/api` (local) — all endpoints return JSON. Auth is a JWT Bearer token unless marked Public. There are **13 endpoints**: the 12 in the assessment's endpoint list plus `POST /api/auth/refresh`, a deliberate addition (a refresh endpoint is required for a usable SPA; the plan documents it as such).

| # | Method & path | Auth | Description |
|---|---|---|---|
| 1 | `POST /api/auth/register` | Public | Register; body `{email, full_name, password, password2}` → 201 with `{access, refresh, user}`. |
| 2 | `POST /api/auth/login` | Public | Body `{email, password}` → 200 with `{access, refresh, user}`. Wrong credentials → 401 `INVALID_CREDENTIALS`. |
| 3 | `POST /api/auth/refresh` | Public | Body `{refresh}` → 200 with a new `{access}`. Expired/invalid → 401. |
| 4 | `POST /api/events` | JWT + admin | Create an event. Body: `{code, name, venue, category, date_time, ticket_price, seats_available}`. Non-admin → 403 `FORBIDDEN`. |
| 5 | `GET /api/events` | JWT | List **upcoming** events only, `date_time` ascending, paginated (`?page=N&page_size=M`, default 10, max 50). Sold-out events are included with `seats_available: 0`. |
| 6 | `GET /api/events/search` | JWT | Search/filter: `q` (name), `category`, `venue`, `date_from`, `date_to`, `min_price`, `max_price`. No date parameters → upcoming only; a range covering the past includes past events. Paginated. |
| 7 | `GET /api/events/:id` | JWT | Event detail. Unknown id → 404 `NOT_FOUND`. |
| 8 | `PUT /api/events/:id` | JWT + admin | Full update. `total_seats` moves by the same delta as `seats_available` (sold seats are preserved). No PATCH endpoint (405). |
| 9 | `DELETE /api/events/:id` | JWT + admin | Delete. Refused with 400 if confirmed bookings exist. |
| 10 | `POST /api/events/:id/book` | JWT | Book tickets. Body `{tickets}` (positive integer). → 201 with the booking; seats decrease atomically. |
| 11 | `POST /api/events/:id/add-seats` | JWT + admin | Body `{seats}` (integer ≥ 1). Increases `seats_available` and `total_seats` by that amount. |
| 12 | `GET /api/bookings/me` | JWT | Logged-in user's bookings, newest first, paginated. |
| 13 | `POST /api/bookings/:id/cancel` | JWT (owner only) | Cancel own booking before the event starts; seats are refunded. Non-owner → 403; already cancelled / already started → 400. |

Pagination envelope: `{ "count", "next", "previous", "results": [...] }`. An out-of-range page returns 200 with empty `results` and the true `count`.

### Error envelope

Every error — including 404s for unknown routes and 405s — uses the same shape:

```json
{ "error": { "code": "SEATS_UNAVAILABLE", "message": "Not enough seats available.", "details": null } }
```

`details` carries per-field messages for validation errors (e.g. `{"tickets": ["Must be a positive integer."]}`), otherwise `null`.

### Example requests

Register, then book 2 tickets for an event:

```bash
# Register
curl -s -X POST http://localhost:8000/api/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"email":"aayush@example.com","full_name":"Aayush Tiwari","password":"TicketBox@123","password2":"TicketBox@123"}'
# → 201 {"access":"<jwt>","refresh":"<jwt>","user":{"id":...,"email":"aayush@example.com","full_name":"Aayush Tiwari","role":"user"}}

# Book 2 tickets (replace <token> and <event-id>)
curl -s -X POST http://localhost:8000/api/events/<event-id>/book \
  -H "Authorization: Bearer <token>" -H 'Content-Type: application/json' \
  -d '{"tickets": 2}'
# → 201 {"id":"...","event":{...},"user":"...","tickets":2,"total_price":"998.00","status":"confirmed","booked_at":"..."}

# Too many tickets → the error envelope, seats unchanged
curl -s -X POST http://localhost:8000/api/events/<event-id>/book \
  -H "Authorization: Bearer <token>" -H 'Content-Type: application/json' \
  -d '{"tickets": 9999}'
# → 400 {"error":{"code":"SEATS_UNAVAILABLE","message":"Not enough seats available.","details":null}}
```

## Business rules implemented

| Rule | Behaviour | Pinned by |
|---|---|---|
| Booking validation | `tickets` must be a positive integer; zero, negative, fractional, string and missing values are rejected with `VALIDATION_ERROR` / `INVALID_TICKET_COUNT` (the shared strict-integer field also rejects booleans by implementation, though no API test sends one) | `test_booking.py::test_booking_rejects_zero_tickets`, `test_booking_rejects_negative_tickets`, `test_booking_rejects_fractional_tickets`, `test_booking_rejects_string_tickets`, `test_booking_rejects_missing_tickets` |
| Seat decrement | A successful booking decreases `seats_available` by exactly the ticket count; total price is `ticket_price × tickets`, snapshotted at booking time | `test_booking.py::test_booking_succeeds_and_decreases_seats`, `test_booking_total_price_is_price_times_tickets`, `test_booking_total_price_is_snapshotted` |
| Exactly-remaining booking | Booking exactly the remaining seats succeeds and sells the event out | `test_booking.py::test_booking_exactly_remaining_seats_succeeds_and_sells_out` |
| One-more-than-remaining | Booking one more than remains fails with `SEATS_UNAVAILABLE` and changes no seats | `test_booking.py::test_booking_one_more_than_remaining_fails`, `test_failed_booking_does_not_change_seats` |
| Past / sold-out events | Booking a past event fails (`EVENT_STARTED`); booking a sold-out event fails (`SEATS_UNAVAILABLE`) | `test_booking.py::test_booking_past_event_fails`, `test_booking_sold_out_event_fails` |
| Concurrency | 10 parallel bookings for the last 5 seats yield exactly 5 successes, 5 `SEATS_UNAVAILABLE` failures, exactly 5 booking rows, and never negative seats (row lock + conditional decrement + DB CHECK constraint) | `test_booking_concurrency.py::test_ten_parallel_bookings_for_five_seats_exactly_five_succeed`, `test_parallel_bookings_never_produce_negative_seats`, `test_parallel_bookings_create_exactly_five_booking_rows` |
| Cancellation | Owner can cancel before the event starts; seats are refunded; double-cancel, non-owner cancel and cancel-after-start fail | `test_cancellation.py::test_owner_can_cancel_before_event_starts`, `test_cancel_returns_tickets_to_seats_available`, `test_cancel_twice_fails`, `test_non_owner_cancel_is_forbidden`, `test_cancel_after_event_started_fails` |
| Add seats | Admin adds seats (integer ≥ 1); `seats_available` and `total_seats` both increase; a sold-out event becomes bookable again | `test_add_seats.py::test_admin_can_add_seats`, `test_add_seats_allows_booking_after_sold_out` |
| Admin guards | Create/update/delete/add-seats as a non-admin → 403 `FORBIDDEN`; without a token → 401 | `test_events_create.py`, `test_events_update_delete.py`, `test_add_seats.py::test_non_admin_add_seats_is_forbidden` |
| Upcoming-only list | `GET /api/events` returns only `date_time >= now`, ascending; search without dates does the same | `test_events_list_search.py` |
| Error envelope | All errors use `{error: {code, message, details}}`; unknown routes 404, unknown methods 405 | `test_error_envelope.py` |
| Pagination | Default `page_size=10`, max 50; out-of-range page → 200 with empty results and true count; empty `?page=` → 404 | `test_pagination.py`, `test_scaffold.py::test_default_pagination_limits` |
| Auth & tokens | Register/login/refresh shapes, JWT lifetimes (access 60 min, refresh 7 days), protected endpoints reject missing/malformed/expired tokens with 401 | `test_auth.py` |
| CORS | Preflight from the Vite origin is allowed; other origins are not | `test_cors.py` |
| Production secret | With `DEBUG=False` and no `SECRET_KEY` env var, startup fails fast | `test_settings_security.py::test_production_without_secret_key_fails_fast` |

## Testing

### How to run

```bash
# Backend (166 tests, from backend/)
cd backend
DATABASE_URL=postgres://ticketbox:ticketbox_dev@localhost:5432/ticketbox .venv/bin/python -m pytest -q -p no:cacheprovider
# with coverage gate: .venv/bin/python -m pytest --cov-fail-under=90 -q -p no:cacheprovider

# Frontend unit tests (66 tests, from frontend/)
cd frontend
npm test
# with coverage: npm run test:coverage

# E2E (17 scenarios, from frontend/ — needs the backend on :8000 and Vite on :5173)
cd frontend
npm run e2e

# Quality gates
cd backend && .venv/bin/python -m ruff check . && .venv/bin/python -m ruff format --check . && .venv/bin/python -m mypy
cd frontend && npm run build && npm run lint
```

### Test report

| Suite | Run | Passed | Failed | Skipped |
|---|---|---|---|---|
| Backend (pytest) | 166 | 166 | 0 | 0 |
| Frontend (Vitest) | 66 | 66 | 0 | 0 |
| E2E (Playwright, chromium) | 17 | 17 | 0 | 0 |
| **Total** | **249** | **249** | **0** | **0** |

Backend coverage **99%**; frontend coverage **80% statements / 74% branches / 75% functions / 83% lines** (gate: ≥ 70%). Dashboard Lighthouse: **97 performance / 100 accessibility** (authenticated, production preview build). Full detail — per-module coverage, the concurrency proof run 5×, E2E scenario list, Lighthouse metrics — is in [`docs/TEST_REPORT.md`](docs/TEST_REPORT.md), regenerated from a real run at the final head.

## Screenshots

Captured against the local stack (Django :8000 + Vite :5173, seeded demo data) with a Playwright script; the login screen is the same family as register, so one auth shot stands for both. The My Bookings shot uses a throwaway user (`shots@ticketbox.dev`) with one confirmed and one cancelled booking, left in the dev database as-is; the detail shot's confirm modal was opened but never confirmed, so it created no booking.

| Shot | Shows |
|---|---|
| [01 — Dashboard](docs/screenshots/01-dashboard.png) | Event grid, stub cards, search bar (11 upcoming events) |
| [02 — Event detail](docs/screenshots/02-event-detail.png) | Stepper, live total (₹998 for 2 tickets), confirm modal open |
| [03 — Search results](docs/screenshots/03-search-results.png) | Category filter `concert` applied, 3 events |
| [04 — My bookings](docs/screenshots/04-my-bookings.png) | Confirmed + Cancelled badges, Cancel button |
| [05 — Admin](docs/screenshots/05-admin.png) | Events table, Add event, Add seats |
| [06 — Add event form](docs/screenshots/06-add-event-form.png) | Validation messages visible (empty form submitted) |
| [07 — Login](docs/screenshots/07-login.png) | Clean auth screen |
| [08 — Dashboard, mobile](docs/screenshots/08-dashboard-mobile.png) | Responsive stub cards at 390px, no overflow |

## Deployment

No live deployment exists yet — deployment needs the user's Render and Vercel accounts (see the honest status in [Limitations](#limitations--future-work)). Everything is prepared: follow the ordered steps in [`docs/deploy.md`](docs/deploy.md) (Render Blueprint from `render.yaml` → seed the live database from the Render shell → Vercel project from `frontend/vercel.json` → set `CORS_ALLOWED_ORIGINS` → verify end-to-end).

- **Render free tier cold start:** the service sleeps after inactivity; the first request after idle can take **~50 seconds (30–60 s)** while it wakes up. That is normal — wait, do not redeploy.
- **Static files limitation:** no WhiteNoise/`collectstatic` pipeline is configured, so the Django admin's CSS/JS will not load on Render. The API is unaffected (it serves no static files) and the admin UI is not part of the assessed product surface.
- **CI:** `.github/workflows/ci.yml` runs backend (pytest with `--cov-fail-under=90`, ruff, mypy), frontend (lint, test, build) and E2E jobs on every push/PR. The `e2e` job is unverified until its first GitHub Actions run — it has never executed, so do not claim it passes.

## My AI Usage

> **Read me first — for the interview:** this section is written in my voice, from my session log, and I must read and correct it before submission. It is my account of how AI was used, not the AI's account of itself.

**Tools used.** I used **Muse** (Meta's agent) for planning, implementation, debugging and documentation across the whole build. I also used **Muse Ember 1.1 via OpenRouter** briefly in Phase 3: it generated the 12 demo seed events and one Event serializer sample (about 30 lines). I removed OpenRouter at my request on 2026-12-11, the same day, and the build continued on the main track with Muse and no Ember. No other AI tool was used.

**How each was used, by phase.**

- **Planning:** Muse drafted the implementation plan (endpoints, business rules, test lists, ambiguity decisions) from the assessment PDF; I reviewed it and locked the decisions myself before any code was written.
- **Backend (Phases 0–3):** Muse wrote the scaffold, auth, events and booking code test-first — failing tests first, then the implementation, with the commit history showing the RED/GREEN pairs. The concurrency-critical booking service (row lock, conditional decrement, CHECK constraint) was written on the main track and I had it verified with a 5-run concurrency proof. Ember's only backend contributions were the seed-event data and the one serializer sample named above.
- **Frontend (Phases 4–5):** Muse built the pages, components and hooks against the real API, with Vitest tests per component and manual Playwright journeys against the running stack.
- **E2E / polish (Phase 6):** Muse wrote the six E2E scenarios and the polish checks (skeletons, empty states, focus walk, reduced motion). When the E2E suite found that an out-of-range page returned 404 instead of empty results, Muse fixed the paginator in a small backend fix task with its own failing test first.
- **Docs / submission (Phase 7):** Muse completed this README, the screenshots, the test report and the prompts audit; I am reviewing every word of this section before submission.

**What was NOT delegated.** I did not delegate the ambiguity decisions (the plan's §2.3: search semantics, pagination, token lifetimes, the PUT `total_seats` delta rule), the stack choice (Django + DRF + PostgreSQL, React + Vite + Tailwind), the design direction (the ticket-stub system, warm paper + ink + on-sale red), or the final review of every AI-generated diff. Every commit was read before it was made.

**Reflection.** AI changed the workflow in two ways: it made boilerplate fast (scaffold, serializers, form components, the bulk of the test files), and it made test-writing disciplined — the failing-test-first rule meant the tests, not my optimism, decided when something worked. It also got things wrong in ways that were caught by evidence, not by trust: the Ember/OpenRouter free-tier rate limit (50 requests/day) exhausted itself mid-Phase 3 and paused the build until I removed OpenRouter and continued on the main track; the E28 paginator 404 was found by the E2E suite, not by the AI that wrote the paginator; and a CORS gap in Phase 4 was found because the manual journey had used a same-origin proxy instead of the real cross-origin setup — the fix (django-cors-headers, tested) landed before review. In each case the test suite or a real-browser check caught it, which is why I kept the rule that nothing ships without a green suite and a read diff.

**Verification statement:** "Every AI-generated change was reviewed by me, run through the test suite, and committed by me. No code was committed without being read."

## Limitations & future work

Honest limits of this submission, in the order I would fix them:

- **No live deployment yet.** Render + Vercel configs are prepared (`render.yaml`, `frontend/vercel.json`, `docs/deploy.md`), but there is no live URL — that step needs my Render/Vercel accounts. The local setup is the primary demo.
- **Admin list shows upcoming events only.** Past events cannot be managed from the admin UI (the table is built on the upcoming-only list endpoint); an admin list endpoint would be new backend scope.
- **Admin table pagination.** The admin table fetches one page of 50 with no pagination, and the counts row uses the listed events — beyond 50 events the table and the counts silently truncate. `totalEvents` is really "upcoming events".
- **Commit authorship uses a placeholder email** (`tiwari.aayush@example.com`) until I supply a real one; the history normalisation (placeholder → real email, plus 2 commits authored as Muse and 4 Phase 6 commits under `aayush@example.com`) is a user step before submission, not done in this repo's history.
- **CI `e2e` job unverified** until its first GitHub Actions run (no remote exists yet).
- **`page=last` paginator branch untested**, and two defensive re-raises in the paginator are uncovered (`backend/config/pagination.py` at 93%, overall backend coverage 99%).
- **`formatEventDate` renders UTC while the edit form is local**, so the displayed date and the edit-form time can disagree by the UTC offset for non-UTC users.
- **A middle-dot meta string remains on the event detail page** ("Event code … · … total seats").
- **`datetime-local` is minute-precision**, so an event whose stored `date_time` has non-zero seconds loses those seconds on an edit save.
- **Booking-confirmation animation does not replay on a second booking in the same visit** (the confirmation component has no key).
- **Concurrency proof caveat:** the strict exactly-5 assertion passed 5/5 locally (and 10/10 in Phase 3), but the pre-lock-read design carries a small residual flake risk on a loaded runner — accepted explicitly, never silently weakened.
- **Future work (not attempted):** payments, seat maps, email notifications (not implemented), and a college-domain email rule (not enforced) — all out of scope for this kata.

## License

MIT — the assessment does not specify a license, so MIT is the safe default.
