# TicketBox — Event Ticket Booking System

> [!IMPORTANT]
> [**Open the live TicketBox demo**](https://ticketbox-incubyte-assessment.vercel.app/)

**Reviewer access**

- **Attendee email:** `attendee@ticketbox.demo`
- **Attendee password:** `9r6PJXlr69Rs4arxxMxUvhoN`
- **Organizer email:** `organizer@ticketbox.demo`
- **Organizer password:** `AdA0BorHrD8CAJTDPwbeUCLs`
- **Simple attendee email:** `userdemo@ticketbox.demo`
- **Simple attendee password:** `userdemo`
- **Simple organizer email:** `admindemo@ticketbox.demo`
- **Simple organizer password:** `admindemo`

The simple IDs use the `@ticketbox.demo` suffix because the login form requires an email address. The demo includes 12 sample events across several categories. These shared accounts and events are for assessment review. Bookings and event changes are visible to other reviewers. Sample events are added idempotently on production deploys. Do not use these passwords on other services.

> TicketBox is an event booking app for the Incubyte TDD Kata. It runs locally with Django, PostgreSQL, React, TypeScript and Tailwind. See the [current design review](docs/frontend-visual-refresh.md), [test results](docs/TEST_REPORT.md), and [screenshots](#screenshots).

## What this is

Attendees can register, browse and filter events, book tickets and cancel before the event starts. Each booking includes a group QR pass that staff can verify. Organizers can create, edit and delete events and replenish seats. PostgreSQL enforces inventory rules under concurrent requests. The [frontend audit](docs/frontend-visual-refresh.md) records the design decisions and the [assessment audit](docs/assessment-audit.md) maps the brief to the code.

## Features

- **Auth** — register (with password confirmation), login, JWT access (60 min) + refresh (7 days) tokens with automatic refresh-and-retry on 401.
- **Events** — admin CRUD (create, update, delete with a guard against deleting events that have confirmed bookings), upcoming-only list, detail view.
- **Search & filter** — by name, venue, category, date range and price range; search with no date parameters returns upcoming events only, a date range covering the past includes past events.
- **Booking** — book N tickets in one atomic transaction: row lock + conditional decrement + database CHECK constraint, so seats can never go negative and 10 parallel requests for the last 5 seats yield exactly 5 successes. Sold-out and already-started events cannot be booked; ticket counts must be positive integers.
- **Cancellation** — owners cancel their own bookings before the event starts; seats are refunded immediately. Double-cancel and non-owner cancel are rejected.
- **Admin events and seats** — browse upcoming events across pages, create and edit them, and add seats to events that have not started. Adding seats reopens a sold-out event.
- **My bookings** — newest first, with an expandable QR pass on confirmed bookings and a cancellation confirmation.
- **Ticket verification** — choose a lead attendee during review. An admin can verify the pass using the reference from its QR barcode or the copyable code.
- **Booking interface** — An event spotlight with manual controls, month-by-month listings, a local time calendar, live totals in paise, shareable searches, a printable group pass, and motion that honors the user’s preference.
- **API errors** — JSON responses for the documented API routes include a stable error code, human-readable message, and field details when applicable.

## Tech stack

| Layer | Technology |
|---|---|
| Backend | Python, Django 5.2.20, Django REST Framework 3.18.2, SimpleJWT 5.5.1 |
| Database | PostgreSQL 16 in Docker Compose and CI; PostgreSQL 18.7 used for local checks; Neon configured for a hosted preview |
| Frontend | React 19.3.1, TypeScript 5.8.3, Vite 6.4.6, Tailwind CSS 4.3.5, TanStack Query 5, React Router 7, Axios |
| Testing | pytest 9.1.1, Vitest 5.1.2, Testing Library, Playwright 1.65.2 |
| Quality | Ruff, mypy (with django-stubs), ESLint, TypeScript strict build |
| Deployment | Render (Django API), Neon (PostgreSQL), and Vercel (frontend) — prepared for a hosted review, not deployed |

## Project structure

```text
ticketbox/
├── README.md                  # this file
├── start.sh                   # local Linux launcher
├── .env.example               # dev environment values (copy to .env)
├── docker-compose.yml         # local PostgreSQL 16 (alternative DB path)
├── docker/postgres/init.sql   # creates the ticketbox_test database on first start
├── render.yaml                # Render Blueprint (web service + PostgreSQL)
├── .github/workflows/ci.yml   # backend + frontend + e2e jobs (runs on first push)
├── docs/
│   ├── TEST_REPORT.md         # test report regenerated from a real run
│   ├── deploy.md              # ordered Neon + Render + Vercel deployment steps
│   ├── plan.md                # original implementation plan
│   ├── assessment-audit.md    # brief-to-code coverage and submission status
│   ├── design-and-skill-audit.md
│   └── screenshots/           # browser captures from the local stack
├── prompts/                   # available AI records and provenance
├── scripts/pre-commit.sh      # commit-msg hook: cp scripts/pre-commit.sh .git/hooks/commit-msg && chmod +x .git/hooks/commit-msg
├── backend/
│   ├── config/                # settings, urls, pagination
│   ├── core/                  # error envelope, permissions, shared fields
│   ├── accounts/              # CustomUser, register/login/refresh, make_admin
│   ├── events/                # Event model, CRUD, search, seed_demo
│   ├── bookings/              # Booking model, book/cancel service
│   ├── tests/                 # backend tests (pytest)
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
    ├── tests/                 # Vitest and Playwright suites
    └── vercel.json            # Vercel build config (root directory: frontend)
```

## Getting started (local)

### Prerequisites

- Python 3.12 or later, Node.js 24 with npm, and PostgreSQL 16 or later. Docker can provide PostgreSQL.
- No other services are needed for local use. The backend runs on `http://localhost:8000`, the frontend on `http://localhost:5173`.

### Quick start on Linux

Run `./start.sh` from the repository root. It creates a local `.env` and Python virtual environment, syncs runtime dependencies when the manifests change, migrates the database, and loads missing demo fixtures. It uses an available PostgreSQL server, Docker Compose, or a private cluster initialized from installed PostgreSQL binaries. It then starts Django and Vite and opens the frontend. Press Ctrl+C in its terminal to stop the processes it started. Install `backend/requirements-dev.txt` separately to run pytest and the Python quality checks.

On this Kali workstation, use the TicketBox desktop icon. It points to the installed checkout. It checks both local services, starts any missing service, and opens the app at `http://127.0.0.1:5173`. For a checkout in a different directory, run `./start.sh` there.

### Backend setup

For a native PostgreSQL installation, create the local development role and databases if they do not already exist:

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

`seed_demo` refuses to run unless `DEBUG` is `True` (settings default to `DEBUG=False`; `.env.example` sets `True` for local dev) and `SEED_DEMO=true`. Expected output: `Seeded admin admin@ticketbox.dev and 12 events.` The demo admin is `admin@ticketbox.dev` / `Admin@123` — **dev-only credentials, never use them in production**. To grant the admin role to an existing user, run `python manage.py make_admin <email>` from `backend/` — then log out and log in again for the role to take effect (the role is baked into the JWT/refresh claims). Re-running `seed_demo` creates missing demo events and preserves existing dates, event edits, seat counts, and bookings.

**Docker alternative.** `docker compose up -d --wait db` starts PostgreSQL 16 on loopback port 5432 with the same local role and databases. Then run the same migration, seed and server commands.

### Frontend setup

```bash
cd frontend
npm ci
npm run dev        # Vite dev server on http://localhost:5173
```

No frontend `.env` file is needed locally: `VITE_API_URL` defaults to `http://localhost:8000/api`. To point at a different API, create `frontend/.env` with `VITE_API_URL=<api-base>/api`.

Open `http://localhost:5173` and register an attendee account to try searching, booking and cancellation. The development-only admin account (`admin@ticketbox.dev` / `Admin@123`) is created only by the local seed command.

### Environment variables

| Name | Required | Example | Notes |
|---|---|---|---|
| `SECRET_KEY` | In production | Generate with `openssl rand -hex 32` | With `DEBUG=False`, Django rejects missing, blank, and known development keys. |
| `DEBUG` | No (defaults `True`) | `True` | Set `False` in production (Render does this in `render.yaml`). |
| `ALLOWED_HOSTS` | No (defaults `localhost,127.0.0.1`) | `localhost,127.0.0.1` | Comma-separated. Set to the Render hostname in production. |
| `DATABASE_URL` | No (defaults to local Postgres) | `postgres://ticketbox:ticketbox_dev@localhost:5432/ticketbox` | In hosting, set the encrypted Neon connection string in the Render service. |
| `TICKETBOX_TEST_DB` | No | `ticketbox_test` | A distinct throwaway name isolates a test run. |
| `VITE_API_URL` | No (defaults `http://localhost:8000/api`) | `http://localhost:8000/api` | Frontend only. Production value is the Render service URL + `/api`. |
| `CORS_ALLOWED_ORIGINS` | No (defaults `http://localhost:5173,http://127.0.0.1:5173`) | `http://localhost:5173,http://127.0.0.1:5173` | Comma-separated. Add the Vercel origin in production (see `docs/deploy.md` step 4). |
| `SEED_DEMO` | No (defaults `false`) | `false` | Set `true` only for the one-off `seed_demo` command. Never `true` on a production service. |

## API reference

The local base URL is `http://localhost:8000/api`. Request `Accept: application/json` for JSON. Send a JWT as `Authorization: Bearer <token>` except on Public routes.

| # | Method & path | Auth | Description |
|---|---|---|---|
| 1 | `POST /api/auth/register` | Public | Register; body `{email, full_name, password, password2}` → 201 with `{access, refresh, user}`. |
| 2 | `POST /api/auth/login` | Public | Body `{email, password}` → 200 with `{access, refresh, user}`. Wrong credentials → 400 `INVALID_CREDENTIALS` (401 is not used here — see plan §5.1). |
| 3 | `POST /api/auth/refresh` | Public | Body `{refresh}` → 200 with a new `{access, refresh}` pair. Expired/invalid → 401. |
| 4 | `POST /api/events` | JWT + admin | Create an event. Body: `{code, name, venue, category, date_time, ticket_price, seats_available}`. Non-admin → 403 `FORBIDDEN`. |
| 5 | `GET /api/events` | JWT | List **upcoming** events only, `date_time` ascending, paginated (`?page=N&page_size=M`, default 10, max 50). Sold-out events are included with `seats_available: 0`. |
| 6 | `GET /api/events/search` | JWT | Search/filter: `q` (name or venue), `category`, `venue`, `date_from`, `date_to`, `min_price`, `max_price`. No date parameters → upcoming only; a range covering the past includes past events. The optional IANA `time_zone` selects the local calendar. UTC is the default. Paginated. |
| 7 | `GET /api/events/:id` | JWT | Event detail. Unknown or malformed event ID → 404 `EVENT_NOT_FOUND`. |
| 8 | `PUT /api/events/:id` | JWT + admin | Full update. `total_seats` moves by the same delta as `seats_available`. Include `expected_seats_available` to preserve inventory during a metadata edit or get 409 `INVENTORY_CHANGED` when an intentional seat edit is based on an outdated count. |
| 9 | `DELETE /api/events/:id` | JWT + admin | Delete. Refused with 400 if confirmed bookings exist. |
| 10 | `POST /api/events/:id/book` | JWT | Book tickets with `{tickets, attendee_name?}`. The count is a positive integer and the optional lead name has a 150-character limit. Returns 201 with the booking and atomically decrements seats. |
| 11 | `POST /api/events/:id/add-seats` | JWT + admin | Body `{seats}` (integer ≥ 1). Increases `seats_available` and `total_seats` by that amount. |
| 12 | `GET /api/bookings/me` | JWT | Logged-in user's bookings, newest first, paginated. |
| 13 | `POST /api/bookings/:id/cancel` | JWT (owner only) | Cancel own booking before the event starts; seats are refunded. Non-owner → 403; already cancelled / already started → 400. |
| 14 | `POST /api/bookings/verify` | JWT + admin | Body `{"code": "TBX1:<booking UUID>"}`. Returns the booking and its current status. Malformed code → 400. Unknown booking → 404. |
| 15 | `POST /api/auth/logout` | Refresh token | Revokes the submitted refresh token. |

Pagination envelope: `{ "count", "next", "previous", "results": [...] }`. An out-of-range page returns 200 with empty `results` and the true `count`.

### Error envelope

Handled API errors use the JSON shape below. Django can return its own page for errors outside the API views. The local DRF browsable API also supports HTML requests.

```json
{ "error": { "code": "SEATS_UNAVAILABLE", "message": "Not enough seats available." } }
```

`details` carries per-field messages for validation errors (e.g. `{"tickets": ["Must be a positive integer."]}`); when there are none, the `details` key is omitted entirely.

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
  -d '{"tickets": 2, "attendee_name": "Aayush Tiwari"}'
# → 201 {"id":"...","event":{...},"tickets":2,"attendee_name":"Aayush Tiwari","total_price":"998.00","status":"confirmed","booked_at":"...","cancelled_at":null,"can_cancel":true}

# Too many tickets → the error envelope, seats unchanged
curl -s -X POST http://localhost:8000/api/events/<event-id>/book \
  -H "Authorization: Bearer <token>" -H 'Content-Type: application/json' \
  -d '{"tickets": 9999}'
# → 400 {"error":{"code":"INVALID_TICKET_COUNT","message":"Only <remaining> seats available."}}
```

## Business rules implemented

| Rule | Behaviour | Pinned by |
|---|---|---|
| Booking validation | `tickets` must be a positive integer. Zero, negative, fractional, string, boolean and missing values are rejected with `INVALID_TICKET_COUNT`. | `backend/tests/test_booking.py` |
| Seat decrement | A successful booking decreases `seats_available` by exactly the ticket count; total price is `ticket_price × tickets`, snapshotted at booking time | `test_booking.py::test_booking_succeeds_and_decreases_seats`, `test_booking_total_price_is_price_times_tickets`, `test_booking_total_price_is_snapshotted` |
| Exactly-remaining booking | Booking exactly the remaining seats succeeds and sells the event out | `test_booking.py::test_booking_exactly_remaining_seats_succeeds_and_sells_out` |
| One-more-than-remaining | Booking one more than remains fails with `INVALID_TICKET_COUNT` and changes no seats (`SEATS_UNAVAILABLE` is race-loser-only) | `test_booking.py::test_booking_one_more_than_remaining_fails`, `test_failed_booking_does_not_change_seats` |
| Past / sold-out events | Booking a past event fails (`EVENT_STARTED`); booking a sold-out event fails (`INVALID_TICKET_COUNT`) | `test_booking.py::test_booking_past_event_fails`, `test_booking_sold_out_event_fails` |
| Concurrency | 10 simultaneous attempts for the last 5 seats yield 5 successes, 5 inventory rejections and 5 booking records. An attempt is rejected at its first read or after taking the lock. | `backend/tests/test_booking_concurrency.py` and `backend/tests/test_deep_concurrency.py` |
| Cancellation | Owner can cancel before the event starts; seats are refunded; double-cancel, non-owner cancel and cancel-after-start fail | `test_cancellation.py::test_owner_can_cancel_before_event_starts`, `test_cancel_returns_tickets_to_seats_available`, `test_cancel_twice_fails`, `test_non_owner_cancel_is_forbidden`, `test_cancel_after_event_started_fails` |
| Add seats | Admin adds seats (integer ≥ 1, booleans rejected); `seats_available` and `total_seats` both increase; a sold-out event becomes bookable again | `test_add_seats.py::test_admin_can_add_seats`, `test_add_seats_allows_booking_after_sold_out`, `test_add_seats_rejects_boolean_seats` |
| Admin guards | Create/update/delete/add-seats as a non-admin → 403 `FORBIDDEN`; without a token → 401 | `test_events_create.py`, `test_events_update_delete.py`, `test_add_seats.py::test_non_admin_add_seats_is_forbidden` |
| Upcoming-only list | `GET /api/events` returns only `date_time >= now`, ascending; search without dates does the same | `test_events_list_search.py` |
| Error envelope | Handled API errors use `{error: {code, message}}` with optional `details`. | `test_error_envelope.py` |
| Pagination | Default `page_size=10`, max 50; out-of-range page → 200 with empty results and true count; empty `?page=` → 404 | `test_pagination.py`, `test_scaffold.py::test_default_pagination_limits` |
| Auth & tokens | Register/login/refresh shapes, JWT lifetimes (access 60 min, refresh 7 days), protected endpoints reject missing/malformed/expired tokens with 401 | `test_auth.py` |
| CORS | Preflight from the Vite origin is allowed; other origins are not | `test_cors.py` |
| Production secret | Startup rejects missing, blank, and development keys with `DEBUG=False`. | `backend/tests/test_settings_security.py` |

## Testing

### How to run

Run these commands from the repository root after setting up PostgreSQL and installing the frontend dependencies. The normal backend run excludes the optional `slow` cases.

```bash
python3 -m venv backend/.venv   # once, on a fresh clone
(cd backend && .venv/bin/python -m pip install -r requirements-dev.txt)
(cd backend && .venv/bin/python -m pytest -q --cov-fail-under=90)
(cd backend && .venv/bin/python -m pytest -q -m slow --no-cov)
npm --prefix frontend run test:coverage
(cd backend && .venv/bin/ruff check . && .venv/bin/ruff format --check . && .venv/bin/mypy)
(cd backend && .venv/bin/python manage.py makemigrations --check --dry-run)
npm --prefix frontend run lint
npm --prefix frontend run build
```

For browser tests, set `DATABASE_URL` for a **disposable local PostgreSQL database** and use it to run the manual migrations, demo seed and Django server on port 8000. Leave Vite port 5173 free for Playwright to start it. The suite creates temporary accounts and event fixtures in that database.

```bash
(cd frontend && npx playwright install chromium)
npm --prefix frontend run e2e
```

The [test report](docs/TEST_REPORT.md) records local suite counts, coverage, browser checks and their limits.

## Screenshots

Captured from the running app with seeded events and synthetic accounts in a disposable database.

| Shot | Shows |
|---|---|
| <a href="docs/screenshots/01-dashboard.png"><img src="docs/screenshots/01-dashboard.png" alt="01 · Dashboard" width="420"></a> | Event discovery and the upcoming lineup |
| <a href="docs/screenshots/02-event-detail.png"><img src="docs/screenshots/02-event-detail.png" alt="02 · Event details" width="420"></a> | Event artwork, schedule and ticket picker |
| <a href="docs/screenshots/03-search-results.png"><img src="docs/screenshots/03-search-results.png" alt="03 · Applied filters" width="420"></a> | Individual filter removal and matching concerts |
| <a href="docs/screenshots/04-my-bookings.png"><img src="docs/screenshots/04-my-bookings.png" alt="04 · My bookings with an expanded pass" width="420"></a> | Booking history with one expanded QR pass |
| <a href="docs/screenshots/05-admin.png"><img src="docs/screenshots/05-admin.png" alt="05 · Admin" width="420"></a> | Paginated events table and seat management |
| <a href="docs/screenshots/06-add-event-form.png"><img src="docs/screenshots/06-add-event-form.png" alt="06 · Add event" width="420"></a> | Grouped event details, schedule and inventory fields |
| <a href="docs/screenshots/07-login.png"><img src="docs/screenshots/07-login.png" alt="07 · Login" width="420"></a> | Sign-in form |
| <a href="docs/screenshots/08-dashboard-mobile.png"><img src="docs/screenshots/08-dashboard-mobile.png" alt="08 · Mobile dashboard" width="420"></a> | Playbill listings at 390px |
| <a href="docs/screenshots/09-admin-mobile.png"><img src="docs/screenshots/09-admin-mobile.png" alt="09 · Mobile admin" width="420"></a> | Management cards at 390px |
| <a href="docs/screenshots/10-group-pass.png"><img src="docs/screenshots/10-group-pass.png" alt="10 · Group QR pass" width="420"></a> | Confirmation, lead guest and copyable ticket code |
| <a href="docs/screenshots/11-staff-verification.png"><img src="docs/screenshots/11-staff-verification.png" alt="11 · Staff verification" width="420"></a> | Live ticket status and party details for staff |
| <a href="docs/screenshots/12-review-mobile.png"><img src="docs/screenshots/12-review-mobile.png" alt="Review and editable lead guest at 320px" width="270"></a> | Review and editable lead guest at 320px |
| <a href="docs/screenshots/13-ticket-mobile.png"><img src="docs/screenshots/13-ticket-mobile.png" alt="Issued mobile ticket and print action" width="270"></a> | Issued mobile ticket and print action |
| <a href="docs/screenshots/14-registration.png"><img src="docs/screenshots/14-registration.png" alt="Registration with password visibility controls" width="270"></a> | Registration with password visibility controls |

## Deployment

The live demo runs the React app and Django API in one Vercel project, with Neon PostgreSQL for persistent data. See the [deployment guide](docs/deploy.md) to set up your own instance.

## My AI Usage

**Earlier build.** Muse helped plan and implement the backend and React app. Muse Ember 1.1 via OpenRouter generated the initial booking tests and demo event data, and supplied an event serializer example for review. Muse continued the booking tests and implementation. An OpenCode session assisted with the local launcher. Historical trailer attribution and available records are documented in the [conversation provenance](prompts/provenance/README.md).

**Codex integration.** OpenAI Codex coordinated the work on one TicketBox repository. GPT‑6 Luna and GPT‑6.2 Sol agents split the interface, regression, assessment and release checks. The team found repeat-seed inventory changes, a refresh race across account changes, inaccurate large price totals, stale event controls and truncated admin pagination. The [design audit](docs/design-and-skill-audit.md) links the named references to actual changes and checks.

**Playbill rebuild (2026-12-11).** A later OpenCode session (Muse Spark via the OpenCode harness) ran parallel audit agents over both candidate apps, selected TicketBox on evidence, then rebuilt the frontend from sourced design research — NZ Design Week, DICE, Ruhrtriennale, transitions.dev, Hallmark, make-interfaces-feel-better and Vercel's guidelines, recorded in the [design audit](docs/design-and-skill-audit.md) source map. Fixes were test-first; the pass also caught a stored-session validation bug (numeric backend ids rejected at boot) and added an axe accessibility gate. Its derived session record sits in [prompts](prompts/2026-12-11-opencode-grandmaster-rebuild.md) with the same native-export gap noted below.

**Ticket pass and frontend polish.** Codex coordinated GPT‑6 Luna and GPT‑6.2 Sol agents for design, booking, staff verification and browser checks. OpenAI ImageGen revised the theatre photograph and created four atmospheric category photographs. The final visual pass used GPT‑6 Luna agents to review ticket selection, management forms, launch behavior and browser accessibility. The [frontend design audit](docs/frontend-visual-refresh.md) links the research to the code and records the booking and data choices.

**Workflow reflection.** I used AI to review the assessment, plan the design, implement the interface and booking flow, find cross-account and inventory edge cases, and write regression checks. GPT-6 Luna and GPT-6.2 Sol handled separate frontend and backend work. OpenAI ImageGen created the locally served category photographs. The most useful effect was finding issues such as stale seat counts, account changes between browser tabs, and bookings hidden by cached history, then checking those fixes with tests and real browser flows.

**Transcript status.** The [Codex inventory](prompts/CODEX-TRANSCRIPTS.md) indexes a snapshot of available visible Codex messages. The earlier Muse and Ember files are retained with their provenance. Some are reconstructed, and original records or approved public share links are still missing. The strict transcript requirement remains open.

## Product limits

- Admin management lists upcoming events. The total comes from the API and the page metrics are labeled for the displayed page.
- Deleting an event with confirmed bookings is blocked. A successful event deletion also removes that event's cancelled booking records.
- The application reserves and refunds seats. Payments, allocated seat maps and email notifications are outside the assessed journeys.

## License

TicketBox source is available under the [MIT License](LICENSE).
