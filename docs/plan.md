# TicketBox — Event Ticket Booking System: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Win the Incubyte "TDD Kata: Event Ticket Booking System" assessment with a full-stack, TDD-built booking app — Django + DRF backend on PostgreSQL, React + Tailwind frontend — with a visible Red-Green-Refactor commit history, ≥90% backend coverage, a live deployment, and full AI transparency.

**Architecture:** Layered Django backend (views → serializers → services → models) with row-locked, transaction-safe booking; React SPA (Vite + TypeScript + TanStack Query) consuming a versioned REST API; PostgreSQL everywhere (local Docker, CI, production).

**Tech Stack:** Python 3.12, Django 5.2, Django REST Framework, djangorestframework-simplejwt, PostgreSQL 16, pytest + pytest-django + pytest-cov; React 19 + TypeScript + Vite, Tailwind CSS 4, TanStack Query, Vitest + React Testing Library, Playwright; Render (backend + DB) + Vercel (frontend); GitHub Actions CI.

**Spec:** `~/workspace/user/files/Event_Ticket_Booking_System_Incubyte_Assessment_0_00em.pdf` — the Incubyte TDD Kata assessment. This plan argues from that PDF; executors read both. Working title for the product: **TicketBox**.

## Global Constraints

- Fresh repository. First commit dated **after** the assessment was received. Never reuse or adapt an earlier Incubyte kata repo (Sweet Shop, Car Dealership, etc.) — instant rejection.
- A real database is mandatory. **In-memory databases are not sufficient.** PostgreSQL in dev, CI and production.
- Frontend **must** be React + HTML5 + CSS3 + Tailwind. No other frontend framework.
- Every AI-assisted commit carries a co-author trailer (format in §7.4).
- `prompts/` at repo root holds **every** AI session on this assessment, unedited, exactly as exported. This planning conversation counts — it is session #1.
- `README.md` **must** contain a section titled exactly `My AI Usage`.
- No code copied from other repositories or developers. AI assistance is allowed and expected; plagiarism is immediate rejection.
- TDD is graded from the commit history: tests must visibly precede implementation (Red-Green-Refactor), especially for backend logic.
- No deadline was given by the user at plan time — effort is stated in focused work-days, not calendar dates (§8).

## Review Focus

These are the five input classes / failure modes the spec implies but no single task's tests obviously exercise. Each is pinned to a test in the owning task (§7, §9).

1. **Two users booking the last seat at the same instant** — the second request must fail cleanly with seats never going negative, even under real parallel requests.
2. **A booking made, then the event's price changed by an admin** — the booking's stored total price must not change (price is snapshotted at booking time).
3. **An admin deletes an event that already has confirmed bookings** — deleting must be refused, not silently destroy bookings.
4. **A search with a date range that includes past events** — the list endpoint hides past events, but search must not silently drop them or silently include them; the behaviour is pinned by decision (§2.3).
5. **A ticket count that is not a whole number** (`2.5`, `"2"`, `0`, `-1`) — every variant must be rejected and seats must not move.

---

# 1. Goal & how winning is judged

## 1.1 What the assessors reward

The PDF grades five things, in rough order of weight (inferred from emphasis in the text):

| # | What is rewarded | How it is evidenced | Weight |
|---|---|---|---|
| 1 | **TDD discipline** | Commit history shows failing tests first, then minimal implementation, then refactor — repeatedly, especially in backend logic | Highest |
| 2 | **Correctness of business rules** | All five business rules work, including the hard ones (unique code, ticket-count validation, no past-event booking, cancellation refunds seats, no double-cancel) | Highest |
| 3 | **Test quality & coverage** | "High test coverage with meaningful tests" — tests that assert behaviour, not mocks; edge cases covered; a test report in the README | High |
| 4 | **Clean code / SOLID** | Layered backend (services separated from views), clear naming, small focused files, meaningful comments, no god-files | High |
| 5 | **Working demo + docs** | App actually runs (locally and, for brownie points, live on a public URL); README with setup, screenshots, test report, "My AI Usage" | High |
| 6 | **AI transparency** | Co-author trailers on AI commits; complete unedited `prompts/` history; honest "My AI Usage" reflection | Gate (fail = rejection) |
| 7 | **Frontend quality** | Responsive, visually appealing SPA; all specified behaviours (search/filter, ticket picker, disabled states, admin UI) | Medium–High |
| 8 | **Differentiators** (not required, but they win) | Real concurrency safety under parallel booking; live deployment; seed/demo data; clean API error envelope; E2E smoke tests | Tie-breaker |

## 1.2 Exact rejection traps (do not trip any of these)

| Trap | Consequence | Prevention in this plan |
|---|---|---|
| Reused / adapted repo from an earlier Incubyte kata | Immediate rejection | Brand-new repo `ticketbox`; first commit after assessment receipt; no code copied from CAMS or any kata (§8 Phase 0) |
| Edited, summarised or converted `prompts/` history | Immediate rejection | Save every session exactly as exported, from session #1 (this plan). Never summarise, never edit except redacting credentials/paths (§10.4) |
| Missing co-author trailers on AI-assisted commits | AI-policy violation | Trailer on every AI commit; a pre-commit hook checks for it (§7.4) |
| Missing "My AI Usage" section in README | Deliverable incomplete | README template in §10.1; checklist item in §10.6 |
| In-memory database | Fails core requirement | PostgreSQL everywhere; SQLite explicitly banned in the repo (CI fails if `sqlite` appears in settings) |
| Plagiarised code | Immediate rejection | All code written fresh (by hand or with AI assistance and then reviewed); no copying from GitHub repos |
| No visible Red-Green-Refactor in history | TDD grade collapses | Commit narrative in §7.5 — every feature lands as `test:` commit first, then `feat:` commit |
| First commit dated before assessment receipt | Fresh-submission violation | Create the repo only after the assessment is in hand; verify `git log --reverse` dates before submission |

## 1.3 Win condition (definition of "done" for the whole entry)

The entry wins when **all** of these are simultaneously true:

- [ ] All 12 endpoints work against PostgreSQL, with the full API contract in §5 verified by tests
- [ ] Backend coverage ≥ 90% (target 95%), frontend ≥ 70%, test report in README
- [ ] ≥ 130 backend tests, ≥ 40 frontend tests, ≥ 6 E2E smoke tests, all green in CI
- [ ] Concurrency test passes: 10 parallel threads booking the last 5 seats → exactly 5 succeed, 0 negative seats
- [ ] Commit history reads as a TDD narrative (test commit → feat commit, repeated ~45 times)
- [ ] Live demo URL works (Render backend + Vercel frontend) with a seeded demo admin and demo events
- [ ] README complete with screenshots, setup instructions, test report, "My AI Usage"
- [ ] `prompts/` complete and unedited; every AI commit has its trailer
- [ ] Pre-submission checklist (§10.6) fully ticked

---

# 2. Requirements distilled

## 2.1 Endpoints (12 — every one is mandatory)

| # | Method & path | Auth | Role | Purpose |
|---|---|---|---|---|
| 1 | `POST /api/auth/register` | Public | — | Register a new user, return user + JWT pair |
| 2 | `POST /api/auth/login` | Public | — | Log in, return JWT pair + user |
| 3 | `POST /api/events` | JWT | Admin | Create an event |
| 4 | `GET /api/events` | JWT | Any | List upcoming events (paginated, date ascending) |
| 5 | `GET /api/events/search` | JWT | Any | Search/filter events (see §2.2) |
| 6 | `GET /api/events/:id` | JWT | Any | Event detail — *implied by the frontend detail/booking flow; add it* |
| 7 | `PUT /api/events/:id` | JWT | Admin | Update an event |
| 8 | `DELETE /api/events/:id` | JWT | Admin | Delete an event (refused if confirmed bookings exist) |
| 9 | `POST /api/events/:id/book` | JWT | Any | Book N tickets; seats decrease atomically |
| 10 | `POST /api/events/:id/add-seats` | JWT | Admin | Add seats to an event |
| 11 | `GET /api/bookings/me` | JWT | Any | Logged-in user's bookings (newest first) |
| 12 | `POST /api/bookings/:id/cancel` | JWT | Any (owner only) | Cancel own booking, refund seats |

Endpoint 6 is not listed in the PDF's endpoint table but is required in practice: the frontend event-detail page and the booking flow need a single-event read, and it costs one viewset action. It is included deliberately and documented in the README as an addition.

## 2.2 Business rules (verbatim from the PDF, restated as checkable assertions)

| # | Rule | Checkable assertion |
|---|---|---|
| BR-1 | Unique event code | Creating or updating an event with an existing code → `400` + `EVENT_CODE_EXISTS`. No duplicate ever persists (DB unique constraint as backstop). |
| BR-2 | Ticket count | `tickets` must be an integer ≥ 1 and ≤ `seats_available`. `0`, negative, fractional (`2.5`), non-numeric (`"two"`) → `400` + `INVALID_TICKET_COUNT` or `SEATS_UNAVAILABLE`, and `seats_available` is unchanged. |
| BR-3 | No past events | Booking an event whose `date_time` has passed → `400` + `EVENT_STARTED`. The Book button is also disabled in the UI. |
| BR-4 | Booking record | Every successful booking stores: user, event, ticket count, `total_price` = ticket price **at booking time** × tickets, booking datetime, status `confirmed`/`cancelled`. |
| BR-5 | Cancellation | Only the booking's owner can cancel; only before the event starts. Cancel → status `cancelled`, tickets returned to `seats_available`. Cancelling twice → `400` + `BOOKING_ALREADY_CANCELLED`. Cancelling someone else's booking → `403`. Cancelling after the event started → `400` + `EVENT_STARTED`. |
| BR-6 | Seats decrease on booking | Successful booking decreases `seats_available` by exactly the ticket count, atomically (see §4.4). |
| BR-7 | Add seats (admin) | `POST /api/events/:id/add-seats` with `{"seats": 50}` increases `seats_available` (and `total_seats`) by that amount. `seats` must be an integer ≥ 1. Non-admin → `403`. |
| BR-8 | Admin-only enforcement | `POST/PUT/DELETE /api/events` and `add-seats` as a non-admin user → `403` + `FORBIDDEN`. As no token → `401`. |
| BR-9 | Upcoming list | `GET /api/events` returns only events with `date_time >= now`, ordered by `date_time` ascending. Sold-out events are included (with `seats_available: 0`) so the UI can show them as sold out. |

## 2.3 Ambiguities in the PDF — decisions (locked here, not re-decided during build)

| # | Ambiguity | Decision (locked) | Rationale |
|---|---|---|---|
| A1 | How does anyone become an admin? Registration has no role field in the PDF. | **Role is never settable via the API.** `role` defaults to `user`. Admin is granted only by the management command `python manage.py make_admin <email>` and by the dev seed command. Registration payloads containing `role` have the field silently ignored. | Prevents privilege escalation; the standard secure pattern; assessors check for it. |
| A2 | Search semantics: what does each parameter match, and how do they combine? | `q` = case-insensitive substring on **name OR venue**. `category` = exact match against the category choices. `venue` = case-insensitive substring. `date_from`/`date_to` = inclusive ISO dates (`YYYY-MM-DD`) on the event date. `min_price`/`max_price` = inclusive decimals. **All supplied filters combine with AND.** Results ordered by `date_time` asc, paginated (10/page). | The most defensible reading of "search by name, venue, category, date range, or price range". |
| A3 | Does search return past events? | **Yes, if the date range covers them.** Search has no upcoming-only filter (unlike `GET /api/events`). A search with no date parameters returns upcoming events only, for consistency with the list. | Keeps the list endpoint's "upcoming" contract while letting search be a real query tool. |
| A4 | Pagination | `GET /api/events`, `GET /api/events/search`, `GET /api/bookings/me` are all paginated: `?page=N&page_size=M`, default `page_size=10`, max `50`. Envelope: `{count, next, previous, results}`. | Standard DRF pagination; the frontend needs it for the dashboard. |
| A5 | Error format | One envelope for all errors: `{"error": {"code": "SNAKE_CODE", "message": "human-readable", "details": {...} }}`. Validation errors put field errors under `details`. Codes are pinned in §5.3. | A consistent envelope is a visible quality signal; assessors test error paths. |
| A6 | Can an event's code change on update? | **Yes**, but the new code must still be unique (BR-1 applies to update too). Codes are normalised to **uppercase** on save (`rock25` → `ROCK25`), and uniqueness is case-insensitive because of normalisation. | Follows the PDF literally ("adding or updating … must be rejected"). |
| A7 | Can an event's date be moved to the past? | **No.** Create and update both validate `date_time` must be in the future (with a 1-minute grace for clock skew). Past-date create/update → `400` + `INVALID_DATE`. | A past event can never be booked (BR-3), so creating one is meaningless. |
| A8 | Delete an event with confirmed bookings? | **Refused** with `400` + `HAS_CONFIRMED_BOOKINGS`. Admin must cancel/refund bookings first (no such endpoint is specified, so in practice: delete is blocked and the UI explains why). Events with zero confirmed bookings delete cleanly (`204`). | Deleting would silently destroy other users' bookings — the worst possible behaviour. |
| A9 | Can seats be added to a past event? | **No** → `400` + `EVENT_STARTED`. Adding seats to a past event is meaningless. | Consistent with BR-3. |
| A10 | Free events (price 0)? | **Allowed.** `ticket_price >= 0` (decimal, 2 places). `total_price` may be `0.00`. | The PDF sets no minimum price; blocking free events would be inventing a rule. |
| A11 | Event code format | `3–20` chars, uppercase letters, digits and hyphens only (`^[A-Z0-9-]{3,20}$`), normalised to uppercase. | Prevents junk codes; gives the admin form a clear validation message. |
| A12 | Booking exactly the remaining seats | **Allowed.** Booking `tickets == seats_available` succeeds and the event becomes sold out (`seats_available: 0`). | BR-2 says "must not exceed the seats available" — equal is not exceeding. |
| A13 | Token lifetimes | Access token 60 min, refresh token 7 days. No rotation, no blacklist (documented limitation in README). | Simple, standard SimpleJWT defaults with explicit lifetimes. |
| A14 | What is "the date and time of booking"? | `booked_at`, server timestamp (UTC), set at creation, never editable. | Server time is the only trustworthy clock. |
| A15 | Category values | Fixed choices: `concert`, `conference`, `sports`, `theatre`, `other`. Any other value → `400`. The frontend filter uses exactly these five. | The PDF's examples plus an escape hatch; a closed list makes search/filter reliable. |

## 2.4 Frontend behaviours (from the PDF, checkable)

- [ ] Register form: email, full name, password, password confirmation; shows field errors; on success logs the user in and goes to the dashboard.
- [ ] Login form: email + password; wrong credentials show a clear error; on success goes to the dashboard.
- [ ] Dashboard/homepage: grid of upcoming events with name, venue, category badge, date/time, price, seats remaining; sorted by date ascending.
- [ ] Search & filter: text search (name/venue), category select, venue text, date range (from/to), price range (min/max); a "Clear filters" action; results update from the API (not client-side filtering of a cached list).
- [ ] Book flow: each event card has a **Book** button opening a ticket picker (stepper − / +, max = seats available); a confirmation step shows event, ticket count and **total price**; confirming calls the API; success shows a confirmation + toast and refreshes seats.
- [ ] Book button **disabled** when sold out (`seats_available == 0`, label "Sold out") or when the event has started (label "Event started").
- [ ] My Bookings page: the user's bookings newest-first, each showing event name/date, tickets, total price, status badge; a **Cancel** button only on bookings that can still be cancelled (confirmed + event not started); cancelling asks for confirmation, then updates the list and restores seats.
- [ ] Admin UI (visible only to `role == admin`): event table with edit/delete; "Add event" form (all fields, with validation messages); "Add seats" control on each event; delete blocked with an explanatory message when confirmed bookings exist.
- [ ] Global: persistent login (token in `localStorage`, auto-attached to requests); `401` anywhere → redirect to login; loading skeletons; empty states with copy ("No events match your search"); error states with retry.
- [ ] Responsive: usable at 360px wide (mobile), 768px (tablet), 1280px (desktop). No horizontal scroll at any width.

## 2.5 Non-goals (explicitly out of scope — do not build these)

- Payments / checkout / refunds (booking is free at this stage; price is informational + total computation).
- Email notifications, seat maps / seat selection, waitlists, promo codes, reviews/ratings.
- Multi-currency, timezones beyond UTC storage + local display, i18n.
- Social login, password reset flow (note as a README "future work" line only).
- Admin analytics dashboard (a simple counts row on the admin page is enough).

---

# 3. Tech stack decision

## 3.1 Approaches considered (brainstorming: lay out the approaches)

| Approach | What it is | Trade-offs | Verdict |
|---|---|---|---|
| **A. Python + Django + DRF + PostgreSQL** | The user's proven stack (CAMS: Django 5.2, 224 tests, 96.6% coverage). DRF viewsets + serializers; `select_for_update` for concurrency; pytest. | + Fastest path to high-quality, well-tested code; the user already thinks in Django; ORM transactions are the cleanest concurrency story; + huge hiring familiarity. − Heavier than FastAPI; DRF is an extra layer to configure. | **PRIMARY — recommended** |
| **B. Python + FastAPI + SQLAlchemy 2.0 + PostgreSQL** | Modern async Python; Pydantic validation; fast startup. | + Async is fashionable; Pydantic validation is excellent; + lighter than Django. − The user has no FastAPI track record; async testing + async transactions make the concurrency test harder to write correctly; auth/roles must be hand-built (no batteries). | Runner-up |
| **C. Node.js + TypeScript + Express + Prisma + PostgreSQL** | The JS-ecosystem default; Jest/Vitest; Prisma migrations. | + One language across the stack; strong assessor familiarity. − The user has no Node backend track record; Prisma transactions + row locking are less ergonomic than Django's; more surface area to learn under competition pressure. | Rejected — learning risk |
| **D. Node.js + TypeScript + NestJS + PostgreSQL** | Opinionated, DI-heavy, very "SOLID-looking" structure. | + Architecture story is strong on paper. − Steepest learning curve of all four; the most boilerplate; highest risk of half-finished code. | Rejected — learning risk |
| **E. Ruby on Rails + PostgreSQL** | Convention-heavy, fast to scaffold. | + Scaffolding speed. − The user has no Ruby experience at all; debugging in an unfamiliar language under pressure is the worst risk. | Rejected |

**Recommendation: Approach A (Django + DRF).** The deciding factor is not fashion, it is evidence: the user has already shipped a Django system with 224 passing tests and 96.6% coverage. In a competition, the stack the builder already masters produces the most tests, the cleanest code and the fewest debugging hours — and those three things are exactly what is graded. The runner-up is **B (FastAPI)**, which would be the pick only if the user wanted to demonstrate async Python; it is not worth the risk here.

## 3.2 Pinned stack (versions are minimums; pin exact versions in lockfiles at scaffolding)

| Layer | Choice | Version | Why |
|---|---|---|---|
| Language | Python | 3.12.x | User's proven version (CAMS ran on 3.12.3); Django 5.2 supports it |
| Backend framework | Django | 5.2.x | LTS, user knows it deeply |
| API layer | Django REST Framework | 3.16.x | Serializers = validation + representation in one place |
| Auth | djangorestframework-simplejwt | 5.5.x | Standard JWT for DRF; access + refresh |
| Database | PostgreSQL | 16 | Real row locking (`SELECT … FOR UPDATE`), `CHECK` constraints, `F()` atomic updates |
| Local DB | PostgreSQL in Docker Compose | 16-alpine | Same engine locally, in CI and in production — zero dialect drift |
| Backend testing | pytest + pytest-django + pytest-cov + factory-boy | pytest 8.x, pytest-django 4.x, pytest-cov 6.x, factory-boy 3.3.x | Fast, expressive; factory-boy kills fixture boilerplate |
| Lint/format | Ruff (lint + format) + mypy (strict-ish, core modules) | Ruff 0.x | One tool replaces flake8/black/isort; CI gate |
| Frontend | React + TypeScript + Vite | React 19, TS 5.7, Vite 6 | Mandatory React; Vite is the fastest dev loop |
| Styling | Tailwind CSS 4 (via `@tailwindcss/vite`) | 4.x | Mandatory Tailwind; v4's CSS-first config fits the design-token approach (§6.3) |
| Frontend data | TanStack Query + Axios | Query 5.x, Axios 1.x | Server-state caching, loading/error states, retries — the dashboard needs this |
| Frontend testing | Vitest + React Testing Library + jsdom | Vitest 3.x, RTL 16 | Component + hook tests; mirrors the backend TDD story |
| E2E | Playwright | 1.49+ | 6 happy-path smoke tests against the real running stack |
| CI | GitHub Actions | — | Backend tests + coverage gate, frontend tests, lint, build |
| Backend hosting | Render (free tier) | Web service + PostgreSQL free tier | Free, Postgres included, deploys from GitHub |
| Frontend hosting | Vercel (free tier) | — | Free, instant, preview deploys per PR |
| Fonts | @fontsource/archivo + @fontsource/inter | — | Self-hosted fonts, no CDN dependency (the CAMS live test showed CDN fonts can fail) |

## 3.3 Deployment topology (free tier)

```
User ──▶ Vercel (React SPA, static) ──▶ Render (Django + DRF + Gunicorn)
                                              │
                                              ▼
                                        Render PostgreSQL 16
```

- Frontend env var: `VITE_API_URL=https://<render-service>.onrender.com/api`
- Backend env vars: `DATABASE_URL`, `SECRET_KEY`, `ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS` (the Vercel URL), `JWT_ACCESS_MINUTES=60`, `JWT_REFRESH_DAYS=7`
- Render free web services sleep after inactivity: the README and the demo script note a ~30–60 s cold start on first hit. Mitigation: the README links the live demo with that note; the assessors' first click is expected to be slow — say so honestly rather than hiding it.
- Fallback if Render free tier is unavailable at build time: Railway free tier (same shape), or Fly.io. The plan's commands use Render; the fallback is a one-line change in the README.

---

# 4. Architecture

## 4.1 Repository layout

```
ticketbox/
├── README.md
├── prompts/                      # every AI session, unedited (see §10.4)
├── .github/workflows/ci.yml      # backend + frontend CI
├── docker-compose.yml            # postgres:16-alpine (local dev + tests)
├── .env.example                  # every env var, with safe example values
├── backend/
│   ├── manage.py
│   ├── requirements.txt          # pinned: Django, DRF, simplejwt, gunicorn, psycopg
│   ├── requirements-dev.txt      # pytest, pytest-django, pytest-cov, factory-boy, ruff, mypy
│   ├── pytest.ini                # DJANGO_SETTINGS_MODULE, --cov config
│   ├── config/
│   │   ├── settings.py           # base settings; DATABASE_URL via env; no SQLite anywhere
│   │   ├── urls.py               # /api/auth/…, /api/events/…, /api/bookings/…, /admin/
│   │   └── pagination.py         # StandardResultsSetPagination (page_size=10, max=50)
│   ├── core/
│   │   ├── exceptions.py         # custom exception handler → §5.3 error envelope
│   │   ├── permissions.py        # IsAdmin (role == 'admin')
│   │   └── validators.py         # event-code regex, future-datetime validator
│   ├── accounts/
│   │   ├── models.py             # CustomUser (email login, role field)
│   │   ├── serializers.py        # RegisterSerializer, LoginSerializer, UserSerializer
│   │   ├── views.py              # RegisterView, LoginView (thin — delegate to services)
│   │   ├── services.py           # register_user(), authenticate_user()
│   │   ├── urls.py
│   │   └── management/commands/make_admin.py
│   ├── events/
│   │   ├── models.py             # Event (code unique, CHECK seats>=0, price>=0)
│   │   ├── serializers.py        # EventSerializer, EventCreateSerializer, AddSeatsSerializer
│   │   ├── views.py              # EventViewSet (list/search/retrieve/create/update/destroy)
│   │   ├── services.py           # create_event(), update_event(), delete_event(), add_seats()
│   │   ├── filters.py            # search parameter parsing + queryset building
│   │   ├── urls.py
│   │   └── management/commands/seed_demo.py
│   ├── bookings/
│   │   ├── models.py             # Booking (user, event, tickets, total_price, status, booked_at, cancelled_at)
│   │   ├── serializers.py        # BookingSerializer, BookTicketsSerializer
│   │   ├── views.py              # BookingViewSet (me, cancel), BookTicketView
│   │   ├── services.py           # book_tickets() — THE concurrency-critical function (§4.4)
│   │   │                         # cancel_booking() — refund logic
│   │   └── urls.py
│   └── tests/                    # pytest layout, one file per behaviour area (§7.2)
│       ├── conftest.py           # fixtures: api_client, user, admin, event_factory, auth headers
│       ├── test_auth.py  test_events_create.py  test_events_list_search.py
│       ├── test_events_update_delete.py  test_booking.py  test_booking_concurrency.py
│       ├── test_cancellation.py  test_permissions.py  test_add_seats.py
├── frontend/
│   ├── package.json  vite.config.ts  tailwind.css  tsconfig.json
│   ├── src/
│   │   ├── main.tsx  App.tsx  index.css
│   │   ├── api/client.ts         # axios instance + auth interceptor + 401 redirect
│   │   ├── api/events.ts  api/bookings.ts  api/auth.ts
│   │   ├── auth/AuthContext.tsx  auth/ProtectedRoute.tsx  auth/AdminRoute.tsx
│   │   ├── components/           # EventCard, TicketPicker, SearchFilters, BookingCard,
│   │   │                         # AdminEventForm, ConfirmModal, Toast, EmptyState, Skeleton
│   │   ├── pages/                # LoginPage, RegisterPage, DashboardPage, EventDetailPage,
│   │   │                         # MyBookingsPage, AdminPage
│   │   ├── hooks/                # useEvents, useSearch, useMyBookings, useBookTicket, useCancelBooking
│   │   └── styles/tokens.css     # design tokens (§6.3)
│   └── tests/                    # vitest + RTL, mirrors src/ (§7.3)
└── docs/
    ├── TEST_REPORT.md            # generated test report (§10.2)
    └── screenshots/              # source screenshots for the README (§10.3)
```

**Layering rule (SOLID, enforced in review):** views never touch the ORM directly — they call a service function; services own transactions and business rules; serializers own input validation and representation only; models own fields, constraints and tiny derived properties. A view that imports a model for anything other than a type hint is a review failure.

## 4.2 Data model

### User — `accounts.CustomUser` (extends `AbstractUser`, `USERNAME_FIELD = 'email'`)

| Field | Type / constraint | Notes |
|---|---|---|
| `id` | AutoField (int) | — |
| `email` | EmailField, unique, indexed | Login identifier |
| `full_name` | CharField(150) | Display name |
| `password` | Django hashed password | Never returned by any serializer |
| `role` | CharField choices `user` / `admin`, default `user` | **Never settable via API** (A1) |
| `is_active`, `date_joined` | Django defaults | — |

### Event — `events.Event`

| Field | Type / constraint | Notes |
|---|---|---|
| `id` | UUIDField, primary key, default `uuid4` | Non-enumerable public IDs |
| `code` | CharField(20), **unique**, indexed | Normalised to uppercase on save; regex `^[A-Z0-9-]{3,20}$` (A11) |
| `name` | CharField(200) | Required, min length 2 |
| `venue` | CharField(200) | Required |
| `category` | CharField(20), choices `concert / conference / sports / theatre / other` | (A15) |
| `date_time` | DateTimeField, indexed | Must be in the future on create/update (A7); stored UTC |
| `ticket_price` | DecimalField(10, 2), `>= 0` (DB CHECK) | (A10) free events allowed |
| `seats_available` | IntegerField, `>= 0` (DB CHECK) | Decremented only inside `book_tickets()` |
| `total_seats` | IntegerField, `>= 0` | Capacity; set = `seats_available` at creation; increased by add-seats |
| `created_by` | FK → User (admin), `SET_NULL`, nullable | Audit: who created it |
| `created_at`, `updated_at` | auto timestamps | — |

### Booking — `bookings.Booking`

| Field | Type / constraint | Notes |
|---|---|---|
| `id` | UUIDField, primary key, default `uuid4` | — |
| `user` | FK → User, `CASCADE`, indexed | Owner |
| `event` | FK → Event, `CASCADE`, indexed | — |
| `tickets` | PositiveIntegerField | ≥ 1 |
| `total_price` | DecimalField(10, 2) | **Snapshotted** at booking: `event.ticket_price × tickets` (BR-4) |
| `status` | CharField choices `confirmed` / `cancelled`, default `confirmed` | — |
| `booked_at` | DateTimeField, auto_now_add, indexed | Server UTC time |
| `cancelled_at` | DateTimeField, nullable | Set on cancel |

**Indexes (explicit, in `Meta.indexes`):** `Event(code)` unique; `Event(date_time)`; `Booking(user, -booked_at)`; `Booking(event, status)`.

**Derived properties (model, read-only):** `Event.is_sold_out` → `seats_available == 0`; `Event.has_started` → `date_time <= now()`; `Event.is_bookable` → `not has_started and seats_available > 0`; `Booking.can_cancel` → `status == 'confirmed' and not event.has_started`.

## 4.3 JWT design

- Library: `djangorestframework-simplejwt`. `REST_FRAMEWORK.DEFAULT_AUTHENTICATION_CLASSES = (JWTAuthentication,)`.
- Access token: 60 min, carries `user_id`, `email`, `role` (role in the token avoids a DB hit on every admin check; the permission class still re-checks `request.user.role` from the DB for admin mutations — belt and braces).
- Refresh token: 7 days, endpoint `POST /api/auth/refresh` (SimpleJWT default) — included even though the PDF doesn't list it; needed for a usable SPA.
- Login response: `{"access": "…", "refresh": "…", "user": {"id", "email", "full_name", "role"}}`.
- Register response: `201` with the same shape (user is logged in immediately).
- Frontend stores tokens in `localStorage` (`ticketbox_access`, `ticketbox_refresh`); the axios interceptor attaches `Authorization: Bearer <access>`; on `401` it tries one refresh, then redirects to `/login`.
- Password policy: minimum 8 chars, at least one letter and one digit (validated in `RegisterSerializer`; the error message says so).

## 4.4 Concurrency strategy — the key differentiator

**The problem:** two users book the last seat at the same instant. A naive read-then-write (`if seats >= n: seats -= n; save()`) loses the race and oversells.

**The mechanism (three layers, all in `bookings/services.py::book_tickets`):**

1. **Row lock (primary):** the whole booking runs inside `transaction.atomic()` and starts with
   `event = Event.objects.select_for_update().get(pk=event_id)`.
   In PostgreSQL this takes a row-level lock; the second concurrent transaction **blocks** until the first commits, then re-reads the row with the updated seat count. The seats check therefore always sees the truth.
2. **Atomic conditional decrement (belt):** the decrement itself is issued as
   `Event.objects.filter(pk=event.pk, seats_available__gte=tickets).update(seats_available=F('seats_available') - tickets)`.
   If the filter matches 0 rows, the booking fails — this is safe even if the lock were somehow bypassed, because the `UPDATE … WHERE seats_available >= n` is a single atomic statement.
3. **DB CHECK constraint (braces):** `seats_available >= 0` is a database-level `CHECK`. Even a bug in application code cannot persist a negative seat count; the transaction would raise `IntegrityError` and roll back.

Order inside the transaction: lock row → validate event not started → validate ticket count (int ≥ 1, ≤ seats) → conditional decrement → create `Booking` with snapshotted `total_price` → commit. Any validation failure raises a domain exception that the view maps to the §5.3 error envelope; the transaction rolls back and **no seats move** (BR-2's "seats available must not change" on invalid requests).

**Why not other approaches:** optimistic locking (a `version` column + retry loop) works but adds retry complexity and a worse UX under contention; a Redis lock adds infrastructure the kata doesn't need; a single atomic `UPDATE` alone (layer 2) is sufficient for the decrement but not for the *validation* (past-event check, price snapshot) which needs a consistent read — hence the row lock as the primary mechanism.

**Cancellation** mirrors it: `transaction.atomic()` + `select_for_update()` on the **booking** row → check owner/status/event-not-started → set `cancelled` + `cancelled_at` → `Event.objects.filter(pk=…).update(seats_available=F('seats_available') + tickets)`. The row lock makes double-cancel impossible even if two cancel requests arrive simultaneously (the second sees `status == 'cancelled'`).

**Proof (the test that makes this a differentiator, §7.2):** `test_booking_concurrency.py` uses `TransactionTestCase` (not `TestCase` — `TestCase` wraps each test in one transaction, which hides real concurrency) against real PostgreSQL: 10 threads, 1 ticket each, 5 seats. Assert exactly 5 succeed, 5 fail with `SEATS_UNAVAILABLE`, `seats_available == 0`, exactly 5 `Booking` rows, zero negative values. This test is run in CI against the Compose Postgres service — never against SQLite, which serialises writes and would mask the race.

---

# 5. API contract

Base URL: `/api`. All responses are JSON. All datetimes are ISO 8601 UTC (`2026-12-20T19:00:00Z`). Money is a JSON string with 2 decimals (`"1500.00"`) to avoid float rounding — the frontend parses it with `Number()` for display only.

## 5.1 Auth

### `POST /api/auth/register` — public

Request:
```json
{ "email": "aayush@example.com", "full_name": "Aayush Tiwari", "password": "Passw0rd!", "password2": "Passw0rd!" }
```
- `201` — `{"access": "…", "refresh": "…", "user": {"id": 1, "email": "…", "full_name": "…", "role": "user"}}`
- `400` — `VALIDATION_ERROR`: email already registered (`details.email`), passwords don't match, password < 8 chars / no digit, invalid email format. Any `role` field in the payload is ignored.

### `POST /api/auth/login` — public

Request: `{ "email": "…", "password": "…" }`
- `200` — same shape as register success.
- `400` — `INVALID_CREDENTIALS` ("Email or password is incorrect.") — one generic message for both wrong-email and wrong-password (no user enumeration).
- `401` is **not** used here; SimpleJWT's `TokenObtainPairView` returns 401 for bad credentials, so this endpoint is a thin wrapper that converts it to `400 INVALID_CREDENTIALS` for a friendlier contract. (Locked decision — note it in the README API section.)

### `POST /api/auth/refresh` — public (refresh token in body)

Request: `{ "refresh": "…" }` → `200 {"access": "…"}`; invalid/expired refresh → `401 INVALID_TOKEN`.

## 5.2 Events

**Event representation** (all event responses):
```json
{
  "id": "9b2f…uuid…", "code": "ROCK25", "name": "Rock Night Live",
  "venue": "Town Hall, Bhuj", "category": "concert",
  "date_time": "2026-12-20T19:00:00Z", "ticket_price": "1500.00",
  "seats_available": 42, "total_seats": 200,
  "is_sold_out": false, "has_started": false, "is_bookable": true,
  "created_at": "2026-12-10T10:00:00Z"
}
```

### `POST /api/events` — JWT + admin

Request: `{code, name, venue, category, date_time, ticket_price, seats_available}` (`seats_available` at creation also sets `total_seats`).
- `201` — event representation.
- `400` — `VALIDATION_ERROR` (bad category, bad code format, past date, negative price/seats); `EVENT_CODE_EXISTS` (duplicate code).
- `401` no/invalid token; `403` non-admin.

### `GET /api/events` — JWT, any role

- `200` — paginated upcoming events only (`date_time >= now`), `date_time` ascending. Query params: `page`, `page_size`.
- `401` no/invalid token.

### `GET /api/events/search` — JWT, any role

Query params: `q`, `category`, `venue`, `date_from` (YYYY-MM-DD), `date_to`, `min_price`, `max_price`, `page`, `page_size`.
- `200` — paginated, `date_time` ascending. No date params → upcoming only (A3).
- `400` — `VALIDATION_ERROR`: bad date format, `date_from > date_to`, `min_price > max_price`, non-numeric price, unknown category.

### `GET /api/events/:id` — JWT, any role

- `200` — event representation. `404` — `EVENT_NOT_FOUND`.

### `PUT /api/events/:id` — JWT + admin

Request: full event fields (same validation as create; `code` may change but must stay unique — A6).
- `200` — updated representation. `400` — validation / `EVENT_CODE_EXISTS` / `INVALID_DATE`. `404` — `EVENT_NOT_FOUND`. `401`/`403` as above.
- Note: `PUT` is full-update per the PDF. Partial updates use the same endpoint with all fields supplied by the admin form; the frontend always sends the full object.

### `DELETE /api/events/:id` — JWT + admin

- `204` — no body (event had no confirmed bookings).
- `400` — `HAS_CONFIRMED_BOOKINGS` ("This event has confirmed bookings and cannot be deleted."). `404` — `EVENT_NOT_FOUND`. `401`/`403` as above.

### `POST /api/events/:id/book` — JWT, any role

Request: `{ "tickets": 2 }`
- `201` — booking representation (§5.4). Seats decrease atomically (§4.4).
- `400` — `INVALID_TICKET_COUNT` (not an integer, < 1, or > seats_available — message says which); `EVENT_STARTED`; `EVENT_NOT_FOUND` is `404`.
- `401` no/invalid token.

### `POST /api/events/:id/add-seats` — JWT + admin

Request: `{ "seats": 50 }`
- `200` — updated event representation (`seats_available` and `total_seats` both increased).
- `400` — `INVALID_SEAT_COUNT` (not an integer, < 1); `EVENT_STARTED` (A9). `404` — `EVENT_NOT_FOUND`. `401`/`403` as above.

## 5.3 Bookings

**Booking representation:**
```json
{
  "id": "…uuid…", "event": {"id": "…", "code": "ROCK25", "name": "Rock Night Live",
    "venue": "Town Hall, Bhuj", "date_time": "2026-12-20T19:00:00Z"},
  "tickets": 2, "total_price": "3000.00", "status": "confirmed",
  "booked_at": "2026-12-10T10:05:00Z", "cancelled_at": null,
  "can_cancel": true
}
```

### `GET /api/bookings/me` — JWT, any role

- `200` — paginated, newest first (`-booked_at`). Includes cancelled bookings (status badge shows it).

### `POST /api/bookings/:id/cancel` — JWT, owner only

- `200` — updated booking representation (status `cancelled`, `cancelled_at` set). Seats are returned.
- `400` — `BOOKING_ALREADY_CANCELLED`; `EVENT_STARTED`. `403` — `NOT_BOOKING_OWNER`. `404` — `BOOKING_NOT_FOUND`. `401` no/invalid token.

## 5.4 Error envelope (A5) — every error, no exceptions

```json
{ "error": { "code": "EVENT_CODE_EXISTS",
             "message": "An event with code 'ROCK25' already exists.",
             "details": { "code": ["An event with this code already exists."] } } }
```

| Code | HTTP | Meaning |
|---|---|---|
| `VALIDATION_ERROR` | 400 | Field-level validation failed; `details` holds per-field messages |
| `INVALID_TICKET_COUNT` | 400 | `tickets` not an integer, < 1, or > seats available |
| `SEATS_UNAVAILABLE` | 400 | Race loser: seats ran out between read and write (concurrency path) |
| `INVALID_SEAT_COUNT` | 400 | `seats` in add-seats not an integer ≥ 1 |
| `INVALID_DATE` | 400 | Event date in the past on create/update; `date_from > date_to` in search |
| `EVENT_CODE_EXISTS` | 400 | Duplicate event code on create/update |
| `EVENT_STARTED` | 400 | Booking / add-seats / cancel attempted on an event that has started |
| `BOOKING_ALREADY_CANCELLED` | 400 | Cancel called twice |
| `HAS_CONFIRMED_BOOKINGS` | 400 | Delete attempted on an event with confirmed bookings |
| `INVALID_CREDENTIALS` | 400 | Wrong email/password at login |
| `INVALID_TOKEN` | 401 | Missing, malformed or expired JWT (all protected endpoints) |
| `FORBIDDEN` | 403 | Authenticated but not allowed (non-admin on admin endpoints; non-owner cancel is `NOT_BOOKING_OWNER`) |
| `NOT_BOOKING_OWNER` | 403 | Cancel attempted by someone other than the booking's owner |
| `EVENT_NOT_FOUND` | 404 | Event id does not exist |
| `BOOKING_NOT_FOUND` | 404 | Booking id does not exist |
| `NOT_FOUND` | 404 | Unknown route |
| `INTERNAL_ERROR` | 500 | Unexpected server error (message is generic; details never leak tracebacks) |

Implementation: one `core/exceptions.py` custom DRF exception handler that converts every `APIException`, `ValidationError`, `Http404`, `PermissionDenied` and domain exception (`bookings/services.py` raises `BookingError(code, message)`) into this envelope. The handler is itself tested (§7.2, "error envelope" tests).

---

# 6. Frontend plan

## 6.1 Grounding (frontend-design skill)

**Subject:** live events — concerts, conferences, sport, theatre. **Audience:** people deciding what to go to and booking in under a minute. **Primary job:** make an event feel worth going to, then get out of the way of booking.

**The one bold element:** every event is a **ticket stub**. The card's left edge is a perforated stub: a big day-number, the month, and a dashed tear line with two punched notches. Everything else on the page is quiet and disciplined so the stub reads. No gradient hero, no generic SaaS card grid, no all-caps eyebrow labels, no middle-dot meta strings, no "→" on buttons. Copy is plain and active-voice: buttons say what happens ("Book 2 tickets", "Cancel booking"), errors say what went wrong and how to fix it.

## 6.2 Routes & pages

| Route | Page | Who | What it does |
|---|---|---|---|
| `/login` | `LoginPage` | Public | Email + password; error on bad credentials; link to register |
| `/register` | `RegisterPage` | Public | Email, full name, password, confirm; field errors; auto-login on success |
| `/` | `DashboardPage` | Auth | Search + filters bar, event grid, pagination; "Book" on each card |
| `/events/:id` | `EventDetailPage` | Auth | Full event detail, ticket picker, price summary, confirm booking |
| `/bookings` | `MyBookingsPage` | Auth | Own bookings newest-first, status badges, cancel with confirm |
| `/admin` | `AdminPage` | Admin | Events table (edit/delete/add-seats inline), "Add event" button, counts row (total events / upcoming / tickets sold) |
| `/admin/events/new` | `AdminEventForm` (create mode) | Admin | Full event form with validation |
| `/admin/events/:id/edit` | `AdminEventForm` (edit mode) | Admin | Same form pre-filled; code field editable (A6) |
| `*` | 404 page | — | "That page doesn't exist." + link home |

Route guards: `ProtectedRoute` (any logged-in user) and `AdminRoute` (role `admin`, else redirect to `/` with a toast "Admins only").

## 6.3 Design system (tokens — `frontend/src/styles/tokens.css`, Tailwind 4 `@theme`)

**Colour** (warm paper + ink + one vivid "on-sale" red-orange; teal only for "available", amber only for "few left"):

| Token | Value | Use |
|---|---|---|
| `--color-paper` | `#FBF7EF` | Page background |
| `--color-card` | `#FFFFFF` | Cards, panels |
| `--color-ink` | `#1B1A17` | Headings, body text |
| `--color-muted` | `#6E6A61` | Secondary text |
| `--color-line` | `#E7DFCF` | Borders, perforation dashes (warm, not grey) |
| `--color-primary` | `#D92D20` | Primary buttons, price, active states ("on-sale" red) |
| `--color-primary-hover` | `#B42318` | Button hover |
| `--color-teal` | `#0E7490` | "Available" / seats-remaining |
| `--color-amber` | `#B45309` | "Only a few left" (≤ 10 seats) |
| `--color-success` | `#15803D` | Confirmed badge |
| `--color-danger` | `#B42318` | Cancel, destructive actions |
| `--color-focus` | `#1D4ED8` | Keyboard focus ring (visible, 2px) |

**Type:** Archivo (display — event names, day numbers, page titles; weights 700/800/900, tight tracking −0.02em) + Inter (body/UI; 400/500/600). Scale: display 40/32, h1 28, h2 20, body 16, small 14, tiny 12. Line lengths < 80ch. Sentence case everywhere; no all-caps labels.

**Layout:** max-width 1200px, left-aligned, 24px gutters; grid 1 col (mobile) → 2 (≥768px) → 3 (≥1100px). Event card: horizontal stub — 92px date block on the left, dashed perforation, content on the right; on mobile the stub stacks with the date as a row. Radius: 12px cards, 999px badges, 8px inputs/buttons. One orchestrated motion only: the booking confirmation check draws in once; everything else is instant (hover states are colour changes, not slides). `prefers-reduced-motion` disables the confirmation animation.

**Ticket stub anatomy (ASCII):**
```
┌──────────────────────────────────────────┐
│ 20   ┊  Rock Night Live          [concert]│
│ DEC  ┊  Town Hall, Bhuj                  │
│      ┊  Fri, 20 Dec · 7:00 PM            │
│      ┊  ₹1,500  ·  42 seats left         │
│      ┊              [ Book 2 tickets ]   │
└──────────────────────────────────────────┘
  ▲ date block   ┊ = dashed perforation
```

## 6.4 Components (exact names — `frontend/src/components/`)

| Component | Responsibility |
|---|---|
| `EventCard.tsx` | Stub card; props: `event`; renders date block, category badge, price, seats state; Book button with the three states (§6.5) |
| `TicketPicker.tsx` | Stepper (− / +, keyboard accessible, `aria-label`s), ticket count clamped to `1…seats_available`; live total price; "Book N tickets" submit |
| `SearchFilters.tsx` | Text search, category select, venue input, date from/to, price min/max, "Clear filters" — all controlled, applied on submit (not on every keystroke) |
| `BookingCard.tsx` | Booking row: event, date, tickets, total, status badge; Cancel button only when `can_cancel` |
| `AdminEventForm.tsx` | Create/edit form; field errors from the API `details` map; code input auto-uppercases |
| `AddSeatsControl.tsx` | Inline number input + "Add seats" button on the admin table row |
| `ConfirmModal.tsx` | Generic confirm dialog (booking confirm, cancel booking, delete event) — focus-trapped, Esc closes |
| `Toast.tsx` | Success/error toasts ("Booked 2 tickets for Rock Night Live", "Booking cancelled — 2 seats returned") |
| `EmptyState.tsx` | Empty search / no bookings / no events, with one clear next action |
| `Skeleton.tsx` | Loading skeletons for the event grid and booking list |
| `Pagination.tsx` | Prev/next + page numbers, driven by the API `count/next/previous` |

## 6.5 State management & API layer

- **Server state:** TanStack Query. Keys: `['events', filters]`, `['event', id]`, `['bookings', 'me']`. `staleTime` 30 s for events; mutations (`useBookTicket`, `useCancelBooking`, `useAddSeats`) invalidate the relevant keys on success. No global store, no Redux.
- **Client state:** `AuthContext` (user + tokens + login/logout/refresh); local component state for forms, picker, modal, toasts.
- **API client (`api/client.ts`):** one axios instance, base URL from `VITE_API_URL`; request interceptor attaches the access token; response interceptor: on `401`, one refresh attempt with the refresh token, then redirect to `/login` and clear storage. All API errors surface through the §5.4 envelope: `error.response.data.error.message` is shown verbatim in toasts/form errors.
- **Auth persistence:** tokens in `localStorage`; on app load, if a refresh token exists, silently refresh and fetch the user (so a reload keeps the session).

## 6.6 UX details that decide the grade

- **Book button states (the PDF explicitly tests these):** bookable → "Book tickets" (primary red); sold out → disabled, label "Sold out", card gets a "Sold out" ribbon; started → disabled, label "Event started"; loading → disabled, spinner. Disabled buttons have `aria-disabled` + a tooltip explaining why.
- **Ticket picker:** stepper min 1, max = `seats_available`; typing a number outside the range clamps it with a message ("Only 42 seats left"); total price updates live (`₹1,500 × 2 = ₹3,000`); confirm modal repeats the total before the API call — the user never books a price they didn't see.
- **Low seats:** `seats_available ≤ 10` shows amber "Only N left"; `0` shows the sold-out state.
- **Cancel flow:** Cancel button only when `can_cancel` is true; confirm modal says "2 seats will be returned to Rock Night Live."; on success the booking flips to "Cancelled" and the event's seat count refreshes.
- **Search UX:** filters apply on "Search" submit (avoids a request per keystroke); "Clear filters" resets to the unfiltered upcoming list; result count line ("12 events"); empty result state: "No events match your search. Try widening the dates or clearing the price filter." + Clear button.
- **Loading / error:** skeletons while loading (never a blank page); API failure shows "Couldn't load events." + Retry button; form errors appear under the field that caused them (from `details`), with a summary at the top for non-field errors.
- **Accessibility basics:** every input has a `<label>`; stepper buttons have `aria-label="Decrease tickets"`; modals trap focus and close on Esc; colour is never the only signal (sold out = text + ribbon, not just grey); contrast AA on all text; focus ring visible on every interactive element; reduced-motion respected.
- **Admin UX:** admin table shows code, name, date, price, seats `available/total`, and actions (Edit, Add seats, Delete); delete on an event with confirmed bookings shows the API's message verbatim ("This event has confirmed bookings and cannot be deleted."); the "Add event" form validates the code format live (auto-uppercase, regex hint).

## 6.7 Frontend test targets (§7.3)

Vitest + RTL: component tests for `EventCard` (all three button states), `TicketPicker` (clamping, total maths), `SearchFilters` (submit payload), `BookingCard` (cancel visibility), `AdminEventForm` (validation messages); page tests for login/register error paths; hook tests for the auth refresh flow. E2E (Playwright, §7.3): register → browse → book → cancel, and admin create → book → add-seats.

---

# 7. TDD execution plan

## 7.1 The rules (test-driven-development skill — non-negotiable)

1. **Iron law:** no production code without a failing test first. Code written before its test is deleted, not adapted.
2. **Red-Green-Refactor, every cycle:** write ONE minimal failing test → run it, watch it fail for the right reason (feature missing, not a typo) → write the minimal code to pass → run the whole suite → refactor only while green → commit.
3. **One behaviour per test.** A test name containing "and" is two tests. Test names read as behaviour: `test_booking_fails_when_event_has_started`, never `test_book_3`.
4. **Assert on real behaviour, not mocks.** The backend tests hit the real API (DRF `APIClient`) against the real PostgreSQL test database. Mocks are allowed only for the clock (`freezegun` / `django.utils.timezone` override) and for nothing else in the backend.
5. **Verify RED every time.** A test that passes on first run is testing existing behaviour — fix the test. A test that errors (not fails) is fixed until it fails correctly.
6. **Full suite before every commit.** The command is the bare `pytest` (backend) / `npm test` (frontend), not just the file being worked on. A red test anywhere blocks the commit.
7. **Every bug found later gets a failing test first** (reproduce → fix → green). No fix without a test.

## 7.2 Backend test list (pytest, `backend/tests/`, target: **≥ 130 tests**)

Conventions: `conftest.py` provides `api_client` (unauthenticated), `auth_client` (logged-in user), `admin_client`, `user`, `admin`, `event_factory` (factory-boy), `past_event`, `sold_out_event`. All tests use the real Postgres test DB (Compose service `db_test`); `TestCase` is the default, `TransactionTestCase` only for `test_booking_concurrency.py`.

| File | Tests (name → asserts) | Count |
|---|---|---|
| `test_auth.py` | `register_creates_user_and_returns_tokens` · `register_rejects_duplicate_email` · `register_rejects_mismatched_passwords` · `register_rejects_short_password` · `register_rejects_password_without_digit` · `register_rejects_invalid_email` · `register_ignores_role_field` (payload `role: admin` → user created as `user`) · `register_returns_201_with_user_shape` · `login_returns_tokens_for_valid_credentials` · `login_rejects_wrong_password` · `login_rejects_unknown_email` · `login_error_message_is_generic` (same message for both cases) · `refresh_returns_new_access_token` · `refresh_rejects_invalid_token` · `protected_endpoint_rejects_missing_token` (401) · `protected_endpoint_rejects_malformed_token` (401) · `expired_access_token_is_rejected` (short-lived token fixture) · `register_password_is_hashed` (DB check, not plaintext) | 18 |
| `test_events_create.py` | `admin_can_create_event` (201 + representation) · `non_admin_create_is_forbidden` (403) · `unauthenticated_create_is_unauthorised` (401) · `create_rejects_duplicate_code` (400 `EVENT_CODE_EXISTS`) · `create_rejects_duplicate_code_case_insensitive` (`rock25` vs `ROCK25`) · `create_normalises_code_to_uppercase` · `create_rejects_bad_code_format` (too short, spaces, lowercase symbols) · `create_rejects_unknown_category` · `create_rejects_past_date` · `create_rejects_negative_price` · `create_rejects_negative_seats` · `create_allows_free_event` (price 0) · `create_allows_zero_seats` (sold-out-at-creation event) · `create_sets_total_seats_equal_to_seats_available` · `create_requires_name_and_venue` (missing field → 400 with field detail) · `create_records_created_by_admin` | 16 |
| `test_events_list_search.py` | `list_returns_only_upcoming_events` (past event excluded) · `list_is_ordered_by_date_ascending` · `list_includes_sold_out_events` · `list_is_paginated` (12 events → 10 + 2, envelope shape) · `list_page_size_is_capped_at_50` · `search_by_name_substring` · `search_by_venue_substring` · `search_q_is_case_insensitive` · `search_by_category` · `search_by_date_range` (inclusive bounds) · `search_by_price_range` (inclusive bounds) · `search_combines_filters_with_and` · `search_rejects_date_from_after_date_to` · `search_rejects_min_price_above_max_price` · `search_rejects_bad_date_format` · `search_with_no_params_returns_upcoming_only` · `search_can_return_past_events_when_range_covers_them` (A3) · `search_empty_result_returns_empty_list_not_error` · `detail_returns_event` · `detail_unknown_id_is_404` | 20 |
| `test_events_update_delete.py` | `admin_can_update_event` · `update_rejects_duplicate_code` · `update_allows_unchanged_code` (same code on same event is fine) · `update_rejects_past_date` · `update_rejects_negative_price` · `non_admin_update_is_forbidden` · `update_unknown_id_is_404` · `admin_can_delete_event_without_bookings` (204) · `delete_blocked_when_confirmed_bookings_exist` (400 `HAS_CONFIRMED_BOOKINGS`, bookings intact) · `delete_allowed_when_only_cancelled_bookings_exist` · `non_admin_delete_is_forbidden` · `delete_unknown_id_is_404` | 12 |
| `test_booking.py` | `booking_succeeds_and_decreases_seats` · `booking_returns_201_with_booking_shape` · `booking_total_price_is_price_times_tickets` · `booking_total_price_is_snapshotted` (change event price after booking → booking total unchanged) · `booking_exactly_remaining_seats_succeeds_and_sells_out` (A12) · `booking_one_more_than_remaining_fails` · `booking_rejects_zero_tickets` · `booking_rejects_negative_tickets` · `booking_rejects_fractional_tickets` (2.5) · `booking_rejects_string_tickets` ("2") · `booking_rejects_missing_tickets` · `failed_booking_does_not_change_seats` (BR-2, checked after every failure above) · `booking_past_event_fails` (400 `EVENT_STARTED`) · `booking_sold_out_event_fails` · `booking_unknown_event_is_404` · `booking_requires_auth` (401) · `booking_stores_user_event_tickets_status_and_time` (DB assertions on all BR-4 fields) | 17 |
| `test_booking_concurrency.py` | `ten_parallel_bookings_for_five_seats_exactly_five_succeed` (TransactionTestCase, ThreadPoolExecutor, barrier) · `parallel_bookings_never_produce_negative_seats` (DB CHECK holds; final `seats_available == 0`) · `parallel_bookings_create_exactly_five_booking_rows` · `concurrent_duplicate_event_code_creates_only_one_event` (two threads, same code → one 201, one 400) | 4 |
| `test_cancellation.py` | `owner_can_cancel_before_event_starts` (status cancelled, `cancelled_at` set) · `cancel_returns_tickets_to_seats_available` · `cancel_twice_fails` (400 `BOOKING_ALREADY_CANCELLED`, seats returned only once) · `non_owner_cancel_is_forbidden` (403 `NOT_BOOKING_OWNER`, booking untouched) · `cancel_after_event_started_fails` (400 `EVENT_STARTED`) · `cancel_unknown_booking_is_404` · `cancel_requires_auth` (401) · `cancelled_booking_appears_in_my_bookings_as_cancelled` | 8 |
| `test_add_seats.py` | `admin_can_add_seats` (both `seats_available` and `total_seats` increase) · `add_seats_rejects_zero` · `add_seats_rejects_negative` · `add_seats_rejects_fractional` · `non_admin_add_seats_is_forbidden` (403) · `add_seats_to_past_event_fails` (A9) · `add_seats_unknown_event_is_404` · `add_seats_allows_booking_after_sold_out` (sold-out event + add seats → bookable again) | 8 |
| `test_permissions.py` | `admin_endpoints_reject_regular_user` (parameterised over POST/PUT/DELETE/add-seats → 403) · `admin_endpoints_reject_anonymous` (401) · `regular_user_can_read_events_and_book` · `admin_can_also_book_as_a_user` · `role_in_token_matches_db_role` | 5 |
| `test_error_envelope.py` | `validation_error_uses_envelope` (shape: `error.code/message/details`) · `not_found_uses_envelope` · `unknown_route_is_404_envelope` · `server_never_leaks_tracebacks` (force a 500 in a test view → generic `INTERNAL_ERROR`) | 4 |
| `test_models.py` | `event_code_unique_constraint_at_db_level` (IntegrityError on direct create) · `seats_available_check_constraint_blocks_negative` (IntegrityError) · `price_check_constraint_blocks_negative` · `event_is_sold_out_property` · `event_has_started_property` · `booking_can_cancel_property` | 6 |
| **Backend total** | | **118** |

Plus ~15–20 tests that emerge during implementation (serializers, pagination edge cases, seed command, `make_admin` command) → **target 130–140 backend tests**. If the count lands below 130, the gap is a scope failure, not a rounding error — add the missing behaviour tests before moving to the frontend.

## 7.3 Frontend + E2E test list (target: **≥ 40 frontend, 6 E2E**)

| Area | Tests | Count |
|---|---|---|
| `EventCard.test.tsx` | renders name/venue/date/price/seats · "Book tickets" enabled when bookable · disabled "Sold out" when 0 seats · disabled "Event started" when past · "Only N left" amber state at ≤ 10 seats · category badge renders | 6 |
| `TicketPicker.test.tsx` | stepper increments/decrements · cannot go below 1 · cannot exceed seats_available · typing out-of-range clamps with message · total price updates live · submit calls `onConfirm` with count | 6 |
| `SearchFilters.test.tsx` | submits the filter payload on Search · Clear resets all fields · date validation message when from > to | 3 |
| `BookingCard.test.tsx` | shows event/tickets/total/status · Cancel hidden when `can_cancel` false · Cancel shown when true · cancelled badge renders | 4 |
| `AdminEventForm.test.tsx` | shows field errors from API `details` · code input auto-uppercases · submit disabled while saving | 3 |
| `LoginPage / RegisterPage` | wrong credentials show error · register mismatch shows error · successful login stores tokens + navigates | 5 |
| `api/client.test.ts` | attaches Bearer token · on 401 tries refresh once · on refresh failure redirects to /login | 3 |
| `DashboardPage.test.tsx` | shows skeletons while loading · shows empty state on no results · shows error + retry on failure · pagination next/prev | 4 |
| `MyBookingsPage.test.tsx` | lists bookings newest first · cancel flow updates list · cancelled bookings show badge, no Cancel button | 3 |
| `AdminPage.test.tsx` | non-admin redirected · table renders events · delete blocked message shown | 3 |
| **Frontend total** | | **40** |
| Playwright E2E (`e2e/`) | `register → browse events → open detail → book 2 tickets → see booking in My Bookings` · `book → cancel → seats restored on event` · `search by name returns the right event` · `admin creates event → appears on dashboard` · `admin adds seats to sold-out event → Book re-enables` · `sold-out event shows disabled Book button` | 6 |

## 7.4 Coverage targets & measurement

| Suite | Target | Gate | Command |
|---|---|---|---|
| Backend | **≥ 90%** (aim 95%) | CI fails below 90% | `pytest --cov=backend --cov-report=term-missing --cov-report=html --cov-fail-under=90` |
| Frontend | **≥ 70%** statements | CI fails below 70% | `npm run test:coverage -- --coverage.thresholds.statements=70` |
| E2E | 6 scenarios green | CI runs them against the Compose stack | `npx playwright test` |

Coverage is measured on **meaningful** tests only: a test that asserts on a mock or on a tautology does not count toward the target in spirit, even if the tool counts the line. The `coverage report -m` output is committed as `docs/TEST_REPORT.md` (§10.2) — lines missing coverage are listed by name, and any missing line in `services.py` is a build failure, not a report entry.

## 7.5 Commit narrative — the TDD story the assessors read

**Rules for every commit:** one logical change; message in imperative mood, prefixed `test:` / `feat:` / `fix:` / `refactor:` / `docs:` / `chore:`; the `test:` commit lands first and is verified red in CI logs; the `feat:` commit references the test. **Every AI-assisted commit** ends with two blank lines and the trailer:

```
Co-authored-by: Muse <muse@users.noreply.github.com>
```

(Use the actual AI tool's name per session; this planning session is Muse. If a later session uses a different tool, that tool's name goes in the trailer for those commits.)

**Pre-commit hook** (`.git/hooks/pre-commit`, committed as `scripts/pre-commit.sh` and installed in Phase 0): if the commit message body contains no `Co-authored-by:` trailer and the commit touches `backend/` or `frontend/src/`, the hook prints a warning and asks for confirmation — it does not silently block human-only commits, but it makes a missing trailer a deliberate choice, not an accident. (The hook cannot know whether AI was used; honesty is enforced by the builder, and the `prompts/` folder is the audit trail.)

**Sequenced narrative (Phases 0–7; ~48 commits):**

| # | Commit | Phase |
|---|---|---|
| 1 | `chore: initialise ticketbox repo with README skeleton and .gitignore` | 0 |
| 2 | `docs: add implementation plan and prompts folder with planning session` | 0 |
| 3 | `chore: add docker-compose postgres and backend scaffold` | 0 |
| 4 | `test: failing test for custom user model with email login` | 1 |
| 5 | `feat: add CustomUser with role field and email as username` | 1 |
| 6 | `test: failing tests for registration validation` | 1 |
| 7 | `feat: add registration endpoint with validation` | 1 |
| 8 | `test: failing tests for login and JWT refresh` | 1 |
| 9 | `feat: add login and token refresh endpoints` | 1 |
| 10 | `test: failing test for role never settable via registration` | 1 |
| 11 | `feat: strip role from registration serializer` | 1 |
| 12 | `chore: add make_admin management command` | 1 |
| 13 | `test: failing tests for event creation and unique code` | 2 |
| 14 | `feat: add Event model with unique code and checks` | 2 |
| 15 | `feat: add admin-only event creation endpoint` | 2 |
| 16 | `test: failing tests for upcoming-events list and pagination` | 2 |
| 17 | `feat: add paginated upcoming events list` | 2 |
| 18 | `test: failing tests for event search filters` | 2 |
| 19 | `feat: add event search with combined filters` | 2 |
| 20 | `test: failing tests for event update and delete rules` | 2 |
| 21 | `feat: add event update and guarded delete` | 2 |
| 22 | `test: failing tests for booking validation and seat decrement` | 3 |
| 23 | `feat: add booking service with row lock and atomic decrement` | 3 |
| 24 | `test: failing tests for past-event and sold-out booking` | 3 |
| 25 | `feat: enforce bookability rules in booking service` | 3 |
| 26 | `test: failing concurrency test — 10 threads, 5 seats` | 3 |
| 27 | `fix: make booking safe under parallel requests (select_for_update + conditional update)` | 3 |
| 28 | `test: failing tests for cancellation rules` | 3 |
| 29 | `feat: add cancellation with seat refund` | 3 |
| 30 | `test: failing tests for admin add-seats` | 3 |
| 31 | `feat: add admin add-seats endpoint` | 3 |
| 32 | `test: failing tests for error envelope shape` | 3 |
| 33 | `feat: add global exception handler with error envelope` | 3 |
| 34 | `test: failing tests for EventCard button states` | 4 |
| 35 | `feat: add dashboard with event grid and stub cards` | 4 |
| 36 | `test: failing tests for TicketPicker clamping and totals` | 4 |
| 37 | `feat: add ticket picker and booking confirmation flow` | 4 |
| 38 | `test: failing tests for search filters form` | 4 |
| 39 | `feat: add search and filter bar` | 4 |
| 40 | `test: failing tests for auth pages and token refresh` | 4 |
| 41 | `feat: add login/register pages and auth context` | 4 |
| 42 | `test: failing tests for My Bookings and cancel flow` | 5 |
| 43 | `feat: add My Bookings page with cancel` | 5 |
| 44 | `test: failing tests for admin event form and table` | 5 |
| 45 | `feat: add admin dashboard with event management` | 5 |
| 46 | `test: add Playwright end-to-end smoke tests` | 6 |
| 47 | `chore: deploy backend to Render and frontend to Vercel` | 6 |
| 48 | `docs: complete README with screenshots, test report and My AI Usage` | 7 |

Refactor commits (`refactor: extract booking validation into service`, etc.) are inserted between the paired commits whenever a green step leaves duplication — they are not pre-listed because they are discovered during the work, but the rule is: **refactor only on green, and never in the same commit as a behaviour change.**

---

# 8. Phase-by-phase build order

Effort is in **focused work-days** (one focused day ≈ 5–6 hours of deep work). No calendar dates — the user has not given a deadline. Total: **≈ 8.5–10 focused days**. Do not start a phase until the previous phase's Definition of Done is met; the phases are ordered so each one is testable on its own.

## Phase 0 — Repo, scaffolding, discipline (0.5 day)

**Goal:** a fresh, empty-but-correct foundation with CI, prompts discipline and the guardrails that prevent rejection.

- [ ] Create the GitHub repo **`ticketbox`** (public — needed for the GitHub-link submission option; if the user later chooses the bundle option, the repo stays public anyway and the bundle is generated from it). Verify the first commit timestamp is after the assessment receipt.
- [ ] `git init`, `README.md` skeleton (title, one-line description, placeholder sections from §10.1), `.gitignore` (Python, Node, `.env`, `__pycache__`, `coverage/`).
- [ ] Commit #1 (`chore: initialise ticketbox repo…`) and #2 (`docs: add implementation plan and prompts folder…`). Copy this plan to `docs/plan.md` in the repo. Save **this planning conversation** as the first file in `prompts/` (exported exactly as the tool saves it; see §10.4).
- [ ] `docker-compose.yml`: `db` service `postgres:16-alpine`, port 5432, volume `pgdata`, healthcheck `pg_isready`; `db_test` is the same image on port 5433 for the test database (or one service with two databases — decide at scaffolding: two databases `ticketbox` and `ticketbox_test` on one service is simpler; use that).
- [ ] Backend scaffold: `django-admin startproject config backend` (restructure to the §4.1 layout), `requirements.txt` + `requirements-dev.txt` pinned, `pytest.ini`, `ruff` config (`pyproject.toml`), `.env.example` with every variable.
- [ ] Frontend scaffold: `npm create vite@latest frontend -- --template react-ts`, install Tailwind 4 (`tailwindcss`, `@tailwindcss/vite`), TanStack Query, axios, `@fontsource/archivo`, `@fontsource/inter`, Vitest + RTL + jsdom, Playwright. Verify `npm run dev` serves the starter page.
- [ ] GitHub Actions `ci.yml`: two jobs — `backend` (Postgres service, `pip install`, `ruff check`, `mypy`, `pytest --cov-fail-under=90`) and `frontend` (`npm ci`, `npm run lint`, `npm test`, `npm run build`). Push and watch it go green on the scaffold.
- [ ] Install the pre-commit trailer hook (§7.5) and the "no SQLite" guard (a CI step that fails if `sqlite` appears in `backend/config/settings.py`).
- [ ] **Definition of done:** repo public, CI green on an empty scaffold, `docker compose up -d` gives a healthy Postgres, `pytest` runs (0 tests, exit 0), `prompts/` contains session #1, plan committed.

## Phase 1 — Auth (1 day)

**Goal:** registration, login, JWT, roles, admin creation — all tested before the next phase touches events.

- [ ] Test-first per §7.2 `test_auth.py` (commits #4–#11 in the narrative): CustomUser model → registration → login/refresh → role-stripping.
- [ ] Files: `accounts/models.py`, `serializers.py`, `services.py`, `views.py`, `urls.py`, `management/commands/make_admin.py`.
- [ ] Seed: `events/management/commands/seed_demo.py` is **started** here (admin user only) and finished in Phase 2.
- [ ] Verify manually: `curl` register → login → call a protected endpoint with and without the token; wrong password returns the generic message.
- [ ] **Definition of done:** all 18 auth tests green; `make_admin` works; `pytest --cov` shows `accounts/` at 100%.

## Phase 2 — Events CRUD + search (1.5 days)

**Goal:** the full event lifecycle and the search engine, with every business rule on codes/dates/prices tested.

- [ ] Test-first per §7.2: `test_events_create.py` (16) → `test_events_list_search.py` (20) → `test_events_update_delete.py` (12). Commits #13–#21.
- [ ] Files: `events/models.py` (constraints + indexes), `serializers.py`, `filters.py`, `services.py`, `views.py` (ViewSet with `search` action), `core/pagination.py`, `core/validators.py`.
- [ ] Finish `seed_demo.py`: admin `admin@ticketbox.dev` / `Admin@123` (dev only, guarded by `SEED_DEMO=true` and refused when `DEBUG=false`) + 12 demo events across all 5 categories, spread over the next 60 days, one sold-out, one starting in 2 hours, one past event (to prove the list hides it).
- [ ] Verify manually: create an event as admin; duplicate code → 400; search `?q=rock&category=concert&min_price=500`; list hides the past event.
- [ ] **Definition of done:** 48 event tests green; search behaves per A2/A3; coverage of `events/` ≥ 95%.

## Phase 3 — Booking + concurrency + cancellation (1.5 days)

**Goal:** the heart of the kata — booking, the concurrency guarantee, cancellation, add-seats, the error envelope.

- [ ] Test-first per §7.2: `test_booking.py` (17) → `test_booking_concurrency.py` (4) → `test_cancellation.py` (8) → `test_add_seats.py` (8) → `test_error_envelope.py` (4) → `test_models.py` (6). Commits #22–#33.
- [ ] Files: `bookings/models.py`, `serializers.py`, `services.py` (`book_tickets`, `cancel_booking`), `views.py`, `core/exceptions.py`.
- [ ] The concurrency test is written **before** the locking code (commit #26 red, #27 green) — this is the single most valuable commit pair in the whole history. Run it 5 times in a row; it must pass 5/5 (flaky = fail).
- [ ] Verify manually: book the last 2 seats from two terminals in parallel (a small shell loop with `curl` in the background); confirm one succeeds and one fails, seats end at 0.
- [ ] **Definition of done:** all 47 booking-area tests green; concurrency test passes 5 consecutive runs; `bookings/` + `events/services.py` coverage 100% on the service functions.

## Phase 4 — Frontend core: auth, dashboard, search, booking (1.5 days)

**Goal:** a usable SPA for regular users — the assessors' first impression.

- [ ] Test-first per §7.3: `EventCard`, `TicketPicker`, `SearchFilters`, auth pages, `DashboardPage`, `api/client` (commits #34–#41).
- [ ] Files: `api/*`, `auth/*`, `components/EventCard, TicketPicker, SearchFilters, ConfirmModal, Toast, EmptyState, Skeleton, Pagination`, `pages/LoginPage, RegisterPage, DashboardPage, EventDetailPage`, `hooks/*`, `styles/tokens.css`.
- [ ] Design tokens (§6.3) are implemented first and the stub-card is built once, then reused — do not restyle per page.
- [ ] Verify manually in the browser at 360px, 768px, 1280px: register → dashboard → search → detail → pick 2 tickets → confirm → success toast → seats decrease on the card.
- [ ] **Definition of done:** 30+ frontend tests green; the full user journey works against the real backend; no console errors; responsive at all three widths.

## Phase 5 — Frontend bookings + admin (1 day)

**Goal:** My Bookings with cancel, and the complete admin UI.

- [ ] Test-first per §7.3: `BookingCard`, `MyBookingsPage`, `AdminEventForm`, `AdminPage` (commits #42–#45).
- [ ] Files: `components/BookingCard, AdminEventForm, AddSeatsControl`, `pages/MyBookingsPage, AdminPage`.
- [ ] Verify manually: book → My Bookings → cancel → seats return; admin creates an event → it appears on the dashboard; admin deletes an event with bookings → blocked with the API message; admin adds seats to a sold-out event → Book re-enables.
- [ ] **Definition of done:** all 40 frontend tests green; every §2.4 behaviour demonstrable in the browser; admin routes redirect non-admins.

## Phase 6 — Polish, E2E, deployment (1 day)

**Goal:** the entry is demonstrable end-to-end by a stranger, and live on the internet.

- [ ] Playwright E2E (6 scenarios, §7.3) against the Compose stack; fix every failure with a failing-test-first cycle.
- [ ] Polish pass: loading skeletons everywhere, empty states with copy, error + retry states, focus-visible check, reduced-motion check, `lighthouse` quick run (target: performance ≥ 85, accessibility ≥ 95 on the dashboard).
- [ ] Deploy: Render web service (Gunicorn, `backend/`), Render PostgreSQL, run migrations + `seed_demo` on the live DB; Vercel frontend with `VITE_API_URL` set; verify the live demo end-to-end (register → book → cancel) from a fresh browser.
- [ ] Fix the Render cold-start note in the README (honest, §3.3).
- [ ] **Definition of done:** E2E green in CI and locally; live demo URL works end-to-end; `docs/TEST_REPORT.md` generated from a real run.

## Phase 7 — Docs, screenshots, submission (0.5 day)

**Goal:** the submission package is complete and verified against the rejection traps.

- [ ] README completed per §10.1 (including "My AI Usage" and the test report).
- [ ] Screenshots per §10.3 (8 images, desktop + one mobile).
- [ ] `prompts/` audit: every session present, unedited, named by tool + date; this planning session included.
- [ ] Pre-submission checklist (§10.6) — every box ticked, in order, with the git-bundle verification step if the bundle option is chosen.
- [ ] Final full run: fresh clone → follow the README setup verbatim → all tests green → app runs. (If the README lies anywhere, fix the README, not the process.)
- [ ] **Definition of done:** submission link (GitHub URL or verified `.bundle` file) ready to send; a second person (or a fresh checkout) can reproduce the whole thing from the README alone.

---

# 9. QA & edge cases checklist

Every row is verified by the named test (or, where marked "manual", by a scripted browser check in Phase 6). A row with no test and no manual check is not done.

| # | Edge case | Expected behaviour | Verified by |
|---|---|---|---|
| E1 | Book 0 tickets | 400 `INVALID_TICKET_COUNT`, seats unchanged | `test_booking_rejects_zero_tickets` |
| E2 | Book −1 tickets | 400, seats unchanged | `test_booking_rejects_negative_tickets` |
| E3 | Book 2.5 tickets | 400, seats unchanged | `test_booking_rejects_fractional_tickets` |
| E4 | Book `"2"` (string) | 400 (strict integer; DRF does not coerce) | `test_booking_rejects_string_tickets` |
| E5 | Book exactly the remaining seats | 201, event sold out | `test_booking_exactly_remaining_seats…` |
| E6 | Book 1 more than remaining | 400, seats unchanged | `test_booking_one_more_than_remaining_fails` |
| E7 | Two users, last seat, same instant | One 201, one 400; seats 0, never negative | `test_booking_concurrency.py` (5/5 runs) |
| E8 | Book a past event | 400 `EVENT_STARTED` | `test_booking_past_event_fails` |
| E9 | Book a sold-out event | 400 `SEATS_UNAVAILABLE`/`INVALID_TICKET_COUNT` | `test_booking_sold_out_event_fails` |
| E10 | Book with expired token | 401 `INVALID_TOKEN` | `test_expired_access_token_is_rejected` |
| E11 | Book with no token | 401 | `test_booking_requires_auth` |
| E12 | Cancel twice | 2nd → 400 `BOOKING_ALREADY_CANCELLED`; seats returned once only | `test_cancel_twice_fails` |
| E13 | Cancel someone else's booking | 403 `NOT_BOOKING_OWNER`; booking untouched | `test_non_owner_cancel_is_forbidden` |
| E14 | Cancel after event started | 400 `EVENT_STARTED`; seats not returned | `test_cancel_after_event_started_fails` |
| E15 | Cancel a booking, then re-book the freed seats | Succeeds; seats math consistent | manual (Phase 6) |
| E16 | Create event with duplicate code | 400 `EVENT_CODE_EXISTS` | `test_events_create…duplicate_code` |
| E17 | Update event to another event's code | 400 `EVENT_CODE_EXISTS` | `test_events_update…duplicate_code` |
| E18 | Update event keeping its own code | 200 (not a false duplicate) | `test_update_allows_unchanged_code` |
| E19 | Create event with past date | 400 `INVALID_DATE` | `test_create_rejects_past_date` |
| E20 | Admin-only endpoint as regular user | 403 on POST/PUT/DELETE/add-seats | `test_permissions.py` (parameterised) |
| E21 | Register with `role: admin` in payload | Created as `user` | `test_register_ignores_role_field` |
| E22 | Add seats: 0 / −5 / 2.5 | 400 `INVALID_SEAT_COUNT` | `test_add_seats.py` |
| E23 | Add seats to past event | 400 `EVENT_STARTED` | `test_add_seats_to_past_event_fails` |
| E24 | Delete event with confirmed bookings | 400 `HAS_CONFIRMED_BOOKINGS`; bookings intact | `test_delete_blocked_when_confirmed…` |
| E25 | Delete event with only cancelled bookings | 204 | `test_delete_allowed_when_only_cancelled…` |
| E26 | Search `date_from > date_to` | 400 `INVALID_DATE` | `test_search_rejects_date_from_after_date_to` |
| E27 | Search `min_price > max_price` | 400 | `test_search_rejects_min_price_above_max_price` |
| E28 | Pagination beyond last page | 200 with empty `results`, correct `count` | manual (Phase 6) |
| E29 | Price changed after booking | Booking `total_price` unchanged | `test_booking_total_price_is_snapshotted` |
| E30 | Free event (price 0) booking | 201, `total_price "0.00"` | `test_create_allows_free_event` + manual |
| E31 | Book button on sold-out event (UI) | Disabled, "Sold out" | `EventCard.test.tsx` + E2E |
| E32 | Book button on started event (UI) | Disabled, "Event started" | `EventCard.test.tsx` |
| E33 | Refresh token expired | 401, redirect to login | `api/client.test.ts` + manual |
| E34 | Very long event name (250 chars) | 400 validation (max 200) | add to `test_events_create.py` during Phase 2 |
| E35 | Unicode / emoji in event name & search | Stored and searchable (UTF-8 throughout) | manual (Phase 6) |

**QA pass (Phase 6, scripted):** run the full backend suite, frontend suite, E2E suite, `ruff check`, `mypy`, production build, then the manual browser checklist above at 360/768/1280px. Any failure goes through the TDD cycle (failing test → fix → green), never a silent code edit.

---

# 10. Docs & submission

## 10.1 README structure (exact sections, in order)

```markdown
# TicketBox — Event Ticket Booking System
> One-line description + live demo link + badges (CI status, coverage)

## What this is
## Features
## Tech stack
## Project structure
## Getting started (local)
  ### Prerequisites (Python 3.12, Node 22, Docker)
  ### Backend setup (venv, pip install, docker compose up, migrate, seed, run)
  ### Frontend setup (npm ci, env file, npm run dev)
  ### Environment variables (table: name, required, example)
## API reference (table of 12 endpoints + error envelope + example requests)
## Business rules implemented (table, mapped to tests)
## Testing
  ### How to run (backend / frontend / E2E)
  ### Test report (summary table + link to docs/TEST_REPORT.md)
## Screenshots
## Deployment (Render + Vercel, links, cold-start note)
## My AI Usage          ← mandatory, exact title
## Limitations & future work
## License
```

## 10.2 "My AI Usage" — required contents

Write it honestly and specifically (the interview will probe it). It must contain:

1. **Tools used:** Muse (Meta's agent; planning, implementation, debugging), and any other tool used per session (name each one).
2. **How each was used, by phase:** e.g. "Muse drafted this implementation plan and the API contract; I reviewed and locked the ambiguity decisions myself." / "Muse generated the first failing tests for the booking service; I wrote the service implementation by hand." / "I asked Muse to debug the concurrency test failure; it identified the missing `select_for_update`."
3. **What was NOT delegated:** the ambiguity decisions (§2.3), the stack choice, the design direction, and the final review of every AI-generated diff — state these explicitly.
4. **Reflection:** how AI changed the workflow (speed on boilerplate, test-writing discipline, what it got wrong and how that was caught, e.g. an AI-suggested approach that was rejected and why).
5. **Verification statement:** "Every AI-generated change was reviewed by me, run through the test suite, and committed by me. No code was committed without being read."

## 10.3 Test report (`docs/TEST_REPORT.md`)

Generated from a real run, not hand-written:
```bash
cd backend && pytest --cov=. --cov-report=term-missing --cov-report=html > ../docs/pytest-output.txt 2>&1
cd ../frontend && npm run test:coverage > ../docs/vitest-output.txt 2>&1
```
`TEST_REPORT.md` contains: date, commit hash, backend totals (tests run/passed/failed, coverage % overall + per-module table), frontend totals, E2E totals, and the list of any skipped tests with reasons. Regenerate it in Phase 7 from the final commit — never copy an old report.

## 10.4 Screenshots plan (8 images, `docs/screenshots/`)

| # | Shot | Width | Shows |
|---|---|---|---|
| 1 | Dashboard (desktop) | 1280 | Event grid, stub cards, search bar |
| 2 | Event detail + ticket picker | 1280 | Stepper, live total, confirm modal |
| 3 | Search results (filtered) | 1280 | Category filter applied, result count |
| 4 | My Bookings | 1280 | Confirmed + cancelled badges, Cancel button |
| 5 | Admin dashboard | 1280 | Events table, Add event, Add seats |
| 6 | Add event form | 1280 | Validation messages visible |
| 7 | Login / register | 1280 | Clean auth screens |
| 8 | Dashboard (mobile) | 390 | Responsive stub cards, no overflow |

Take them against the **live deployment** where possible (proves the deployment works), otherwise local with the seeded data. No screenshots with lorem ipsum or empty states unless the empty state is the point.

## 10.5 prompts/ folder discipline (rejection-grade)

- **From the very first session.** Session #1 is this planning conversation: export it exactly as the tool saves it and place it in `prompts/` in Phase 0, commit #2. If the tool cannot export, paste the complete conversation into `prompts/2026-12-10-planning-muse.md` and name the tool in the filename.
- **One file per session**, named `YYYY-MM-DD-<short-topic>-<tool>.md` (or the tool's native export format: `.md`, `.json`, `.jsonl`, `.txt` — whatever the tool produces, unconverted).
- **Never** summarise, edit, reformat or convert a session. Only redactions allowed: credentials, personal information, local file paths.
- **Every session** means every session — planning, scaffolding, debugging, a 2-minute question. If in doubt, save it.
- Before submission, count the files in `prompts/` against the builder's own session log; a missing session is fixed by exporting it then, not by writing a summary.

## 10.6 Submission options & pre-submission checklist

**Option 1 — GitHub link (preferred):** repo is public; submit the URL. **Option 2 — Git bundle:** `git bundle create Tiwari-Aayush-Udayraj.bundle --all`, then `git bundle verify Tiwari-Aayush-Udayraj.bundle` (must print "The bundle is okay"), then upload the file at the assessment's upload link. The bundle is generated from the same repo either way — decide the option in §12, but prepare both (a public repo + a verified bundle costs nothing extra).

**Pre-submission checklist — tick in order, no shortcuts:**

- [ ] Fresh clone of the repo → follow the README setup verbatim → app runs, all tests green
- [ ] `git log --reverse` — first commit is dated after the assessment was received
- [ ] No file in the repo came from an earlier kata (search for "sweet", "car dealership", "CAMS" strings — zero hits)
- [ ] Backend coverage ≥ 90% (`pytest --cov-fail-under=90` passes), frontend ≥ 70%
- [ ] Concurrency test passes 5 consecutive runs
- [ ] Every commit message is clear; every AI-assisted commit has its `Co-authored-by:` trailer (audit: `git log --format=%B | grep -c "Co-authored-by"` vs the count of AI sessions)
- [ ] `prompts/` contains every session, unedited; count matches the builder's session log
- [ ] README has the exact section `My AI Usage`, screenshots, setup instructions, test report
- [ ] Live demo URL works end-to-end from a fresh browser (register → book → cancel)
- [ ] No secrets in the repo (`.env` gitignored; `SECRET_KEY` is env-only; no tokens in `prompts/` — redact if present)
- [ ] No `sqlite` in backend settings; `docker-compose.yml` Postgres is the only database
- [ ] If submitting a bundle: `git bundle verify` prints "The bundle is okay"

---

# 11. Risks & mitigations

| # | Risk | Likelihood / impact | Mitigation |
|---|---|---|---|
| R1 | **Concurrency bug ships** — the race is mishandled and overselling is possible | Medium / **Critical** (it is the kata's hardest rule) | Three-layer mechanism (§4.4); the concurrency test is written before the code and run 5×; a manual two-terminal parallel `curl` check in Phase 3; the DB CHECK constraint as a backstop |
| R2 | **prompts/ history gap** — a session is missed or edited, triggering rejection | Medium / **Critical** | Discipline starts in Phase 0 commit #2; one file per session, named by date+tool; the §10.6 checklist counts files against the session log; this planning conversation is session #1 and is saved first |
| R3 | **Deployment failure** — Render free tier unavailable, build fails, or cold starts make the demo look broken | Medium / High | Deploy in Phase 6, not Phase 7 — a full day of slack to fix it; Railway as a named fallback; the README states the cold-start honestly; the local setup is the primary demo and the live URL is the bonus |
| R4 | **Time overrun** — the frontend or the E2E suite eats the schedule | Medium / Medium | Phases are ordered by grade weight (backend first, frontend second, polish last); if time runs short, cut E2E from 6 scenarios to 3 and cut the admin counts row — never cut backend tests or the concurrency test |
| R5 | **Flaky concurrency test** — passes locally, fails in CI (timing, DB pool) | Low–Medium / Medium | `TransactionTestCase` + real Postgres in CI (not SQLite); threads synchronised with a `Barrier` so they truly collide; 5 consecutive green runs required before the phase is done; if it flakes, the test is fixed, not deleted |
| R6 | **Docker unavailable on the build machine** (no Postgres locally) | Low / Medium | Fallback: SQLite for local dev only, with CI running the full suite against Postgres — but the concurrency test is then CI-only and must be watched there; document the fallback in the README. Preferred: install Docker Desktop / use the existing VM's Docker if present (verify in Phase 0) |
| R7 | **Scope creep** — adding payments, seat maps, notifications "to impress" | Medium / Medium | Non-goals are listed in §2.5; any addition needs a one-line justification against the grading rubric, and the rubric does not reward any of them |

---

# 12. Open questions for the user

These are decisions only the user can make. **None of them blocks the plan** — each has a locked default in the plan (noted below) that the build uses unless the user says otherwise.

1. **Deadline / submission date?** — The plan is sized at ≈ 8.5–10 focused days, but there is no calendar date. If there is a deadline, say it and the phases get calendar dates.
2. **Solo or team?** — The plan assumes solo (one builder, AI-assisted). If teammates join, the phase split changes (one person backend, one frontend) and the commit trailers must name who used AI on each commit.
3. **GitHub link or git bundle?** — Default: public GitHub repo (and generate a verified bundle as well, so both options are ready). If the user prefers the code private, the bundle is the submission and the repo can stay private until then — but CI still needs a repo to run in.
4. **Deployment preference?** — Default: Render (backend + Postgres) + Vercel (frontend), both free. If the user already has a preferred host (Railway, Fly.io, Netlify), say so before Phase 6.
5. **Design direction — approve the ticket-stub system?** — §6.3 proposes warm paper + ink + "on-sale" red, Archivo/Inter, perforated stub cards. If the user wants a different mood (dark "night-out" theme, minimal monochrome, something else), that decision belongs before Phase 4, not during it.
6. **Product name?** — Working title is "TicketBox". If the user wants a different name, it is a one-line change now and a painful rename later.
7. **Seed data — happy with the demo admin (`admin@ticketbox.dev` / `Admin@123`) and 12 demo events?** — Default yes; the credentials are dev-only and documented. If the user wants different demo content (e.g. college events in Bhuj), say so before Phase 2.

---

## Self-review (writing-plans skill)

1. **Spec coverage:** every endpoint (§2.1), every business rule (§2.2), every frontend behaviour (§2.4) maps to a phase and a test file in §7.2/§7.3. The added `GET /api/events/:id` and `POST /api/auth/refresh` are documented as deliberate additions.
2. **Step scan:** phases are written as checkable steps with files, commands and definitions of done; no step asks for "appropriate validation" without naming the rule.
3. **Type consistency:** field names (`code`, `date_time`, `ticket_price`, `seats_available`, `total_seats`, `total_price`, `booked_at`, `cancelled_at`, `can_cancel`), error codes (§5.4) and component names (§6.4) are used identically in every section.
4. **Review Focus:** the five items in the header each have a named test (§7.2/§7.3, §9).
5. **Proportion:** the plan is long because the brief demands micro-to-macro detail and the parent task explicitly asked for it; code bodies are not written — only signatures, test names, assertions and commands.
