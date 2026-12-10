# Phase 3 main-track session transcript (2026-12-11)

## 1. Dispatch received (verbatim)

You are the Phase 3 implementer for TicketBox (Incubyte TDD Kata: Event Ticket Booking System) — booking, concurrency, cancellation, add-seats, error envelope. This is plan commits #22–#33, the heart of the kata.

Read this first — it is your requirements, with the exact values to use verbatim: /home/hatch/workspace/event-ticket-booking/ticketbox/.superpowers/sdd/plan/task-3-main-brief.md

That cover brief points you at two more files you must read in full: task-3-brief.md (requirements, test lists, error codes, TDD rules) and task-3-ember-prompts.md (step-by-step P22-fix through P33 plus Definition-of-Done checks). Follow the P-blocks as your own task specs.

Critical override (parent-directed, also in the cover brief): OpenRouter has been removed. Do NOT call OpenRouter or Ember. Do NOT use any OpenRouter helper. YOU write all code and tests directly. The prompts file's "send this to Ember" framing is void; its steps, test names, and acceptance criteria still stand.

Key facts the briefs cannot fully know: BASE is 9d61c98; the full suite just verified at 15 failed / 103 passed (the 15 are the uncommitted test_booking.py RED tests — expected). Apply P22-fix to the EXISTING test_booking.py first; never regenerate it from scratch. The concurrency proof requires exactly 5 SEATS_UNAVAILABLE failures from 10 threads on the last 5 seats — do not weaken that assertion. The native PostgreSQL 16 cluster is online on localhost:5432 (DATABASE_URL=postgres://ticketbox:ticketbox_dev@localhost:5432/ticketbox); if it is down, restart it with pg_ctlcluster and recreate the role/databases if needed — never a scratch server on port 5432, never SQLite. Git identity is already set repo-local (Tiwari Aayush Udayraj <tiwari.aayush@example.com>); every commit ends with two blank lines and exactly `Co-authored-by: Muse <muse@users.noreply.github.com>` using --cleanup=verbatim. Full backend suite before every commit (command in the brief). You never dispatch subagents.

Write your full report to /home/hatch/workspace/event-ticket-booking/ticketbox/.superpowers/sdd/plan/task-3-report.md with what you implemented, test results, TDD RED/GREEN evidence per test/feat pair, the concurrency test's 5 consecutive run results, files changed, self-review findings, and issues/concerns. Then reply with ONLY: status (DONE | DONE_WITH_CONCERNS | BLOCKED | NEEDS_CONTEXT), commits created (short SHA + subject), one-line test summary, concerns if any, and the report file path.

## 2. Final report (verbatim)

# Task 3 — Phase 3 report: Booking + concurrency + cancellation

Implementer: main track (no OpenRouter / no Ember — parent-directed override,
2026-12-11). All code and tests written directly by the implementer.
Repo: `/home/hatch/workspace/event-ticket-booking/ticketbox/`, branch `main`.
BASE: `9d61c98`. Work: plan commits #22–#33.

## Summary

All 47 booking-area tests green (17 booking + 4 concurrency + 8 cancellation
+ 8 add-seats + 4 error-envelope-shape + 6 model pinning). Full backend
suite: **147 passed, 1 warning** (the warning is pre-existing). Concurrency
proof passes **5/5** on the final re-run (and 5/5 at #27). Coverage:
`bookings/services.py` 100%, `bookings/views.py` 100%, `bookings/urls.py`
100%; `events/services.py` 97% (only the `update_event` IntegrityError
backstop uncovered — no mock-free trigger, see §Coverage). `ruff check`,
`ruff format --check`, and `mypy` clean. Manual two-terminal parallel-curl
check passed: one booking 201, the other 400 `SEATS_UNAVAILABLE`, seats 0.

## Commits (#22–#33)

| # | SHA | Subject |
|---|---|---|
| 22 | `736ec73` | test: failing tests for booking validation and seat decrement |
| 23 | `2f09fed` | feat: add booking service with row lock and atomic decrement |
| 24 | `52dce29` | test: failing tests for past-event and sold-out booking |
| 25 | `c787535` | feat: enforce bookability rules in booking service |
| 26 | `567326a` | test: failing concurrency test — 10 threads, 5 seats |
| 27 | `f763581` | fix: make booking safe under parallel requests (select_for_update + conditional update) |
| 28 | `7352cb5` | test: failing tests for cancellation rules |
| 29 | `124ff65` | feat: add cancellation with seat refund |
| 30 | `0f2aa04` | test: failing tests for admin add-seats |
| 31 | `e10b1a1` | feat: add admin add-seats endpoint |
| 32 | `cc4edcc` | test: failing tests for error envelope shape |
| 33 | `8c612a1` | feat: add global exception handler with error envelope |

Every commit message ends with two blank lines and exactly
`Co-authored-by: Muse <muse@users.noreply.github.com>` (verified with
`git log --format=%B` on all 12). Full-suite command before every commit:
`cd backend && DATABASE_URL=postgres://ticketbox:ticketbox_dev@localhost:5432/ticketbox .venv/bin/python -m pytest -q -p no:cacheprovider`.

**Flagged as instructed (do not rename):** commit #23's subject says "row
lock and atomic decrement" but #23 is deliberately the NAIVE version
(read-then-write, no lock); locking lands in #27. The module docstring in
`bookings/services.py` at #23 said so explicitly, and the #27 rewrite
replaced it with the three-layer comment.

## What was implemented

- **Booking service** (`backend/bookings/services.py`): `book_tickets(*,
  user, event_id, tickets)` — pre-lock read to distinguish "always too
  big" (`INVALID_TICKET_COUNT`, incl. "Event is sold out." at 0 seats)
  from a genuine race loser; `transaction.atomic()` +
  `select_for_update()` on the event row; `EVENT_STARTED` check on the
  locked row; atomic conditional decrement
  `filter(pk, seats_available__gte=tickets).update(seats_available=F(...) - tickets)`,
  0 rows → `SEATS_UNAVAILABLE`; `Booking` created with `total_price`
  snapshotted from the locked row's price. `cancel_booking(*, user,
  booking_id)` — `select_for_update()` on the booking row, ownership
  checked BEFORE already-cancelled/started checks (403 for a non-owner
  probing a cancelled booking), then `BOOKING_ALREADY_CANCELLED`,
  `EVENT_STARTED`, else status `cancelled` + `cancelled_at=now` and an
  atomic `F()` seat refund.
- **Serializers** (`backend/bookings/serializers.py`): `BookingSerializer`
  with nested event (`id/code/name/venue/date_time`), `total_price` as
  string Decimal, `can_cancel` read-only; `BookTicketsSerializer` with a
  `StrictIntegerField` (`type(data) is int` — rejects bool, str incl.
  `"2"`, float incl. `2.5`, None, missing). `events/serializers.py` gained
  the same strict field + `AddSeatsSerializer` (duplicated locally, see
  self-review).
- **Views/URLs**: `POST /api/events/{id}/book` (any authenticated role,
  201) and `POST /api/events/{id}/add-seats` (admin only, 200) as detail
  actions on `EventViewSet` (admin check via `get_permissions`, with
  `add_seats` added to the admin action set); `BookingViewSet`
  (`backend/bookings/views.py`, `backend/bookings/urls.py`, mounted in
  `config/urls.py`) with `GET /api/bookings/me` (paginated, `-booked_at`,
  includes cancelled) and `POST /api/bookings/{id}/cancel` (200).
  Serializer validation failures on tickets/seats are mapped to the
  pinned domain codes (`INVALID_TICKET_COUNT` / `INVALID_SEAT_COUNT`)
  with `details=serializer.errors`, not `VALIDATION_ERROR`.
- **Add-seats service** (`events/services.py::add_seats`): strict int ≥ 1
  else `INVALID_SEAT_COUNT`; past event → `EVENT_STARTED`; atomic `F()`
  update increasing BOTH `seats_available` and `total_seats` (preserves
  sold seats, consistent with the PUT delta rule).
- **Error envelope** (`backend/core/exceptions.py`): final branch —
  any other `Exception` → `INTERNAL_ERROR` / "An unexpected error
  occurred." / 500, with nothing from the exception leaking; plus
  `server_error` (Django `handler500`) wired in `config/urls.py`
  next to `handler404`. All pre-existing branches untouched.

## TDD evidence (RED → GREEN per pair)

Full-suite command throughout (see §Commits). RED runs are quoted from the
actual runs; GREEN is the full suite after the feat commit.

### #22 → #23 (booking validation + seat decrement)

- RED (`736ec73`, after P22-fix): `15 failed, 109 passed in 43.69s`.
  All 15 `test_booking.py` failures are the missing endpoint (404s; one
  `AttributeError` on the HTML 404 body; `test_booking_requires_auth`
  `assert 404 == 401`). The 6 new `test_models.py` tests pass
  immediately (pinning tests). P22-fix applied first to the EXISTING
  file (never regenerated): date_time assertion now parses both sides
  (`datetime.fromisoformat(...replace("Z", "+00:00"))`), and
  `event.refresh_from_db()` added before the `total_price` assertion in
  `test_booking_stores_user_event_tickets_status_and_time`.
- GREEN (`2f09fed`): `124 passed in 43.34s` (15 booking + 6 models +
  103 pre-existing). `ruff check`, `ruff format --check`, `mypy` clean
  after fixing 3 ruff findings (import sort in `events/views.py`, two
  E501 lines from the P22-fix).

### #24 → #25 (past-event / sold-out)

- RED (`52dce29`, two new tests only):
  `test_booking_past_event_fails - assert 201 == 400` (past-event
  booking succeeded); `test_booking_sold_out_event_fails -
  AssertionError` (message was generic "Only 0 seats available.").
  Full suite: `2 failed, 124 passed`.
- GREEN (`c787535`): `126 passed in 43.98s`. Ruff/mypy clean.

### #26 → #27 (concurrency — the critical pair)

- RED (`567326a`, new file only): `3 failed, 1 passed`. The naive
  service let **all 10 threads succeed**:
  `assert len(successes) == 5` → `assert 10 == 5`. Full suite:
  `3 failed, 127 passed`. The 4th test (concurrent duplicate event
  code) passed even against naive code — the `create_event` pre-check +
  `IntegrityError` backstop already handled it; it pins that behaviour.
- GREEN (`f763581`): concurrency file **5/5 consecutive runs**, each
  `4 passed` (~19.5–20.1 s per run). Full suite: `130 passed`.
  The strict loser assertion held every time: exactly 5× 201 and
  exactly 5× 400 `SEATS_UNAVAILABLE` — no weakening was needed, and
  the R9 residual-flake scenario (slow loser reading seats 0 first)
  never occurred in 10 total runs (5 at #27 + 5 final).

### #28 → #29 (cancellation)

- RED (`7352cb5`, new file only): `8 failed` — endpoints do not exist
  (404s; `test_cancel_requires_auth` got 404 not 401). Full suite:
  `8 failed, 130 passed`.
- GREEN (`124ff65`): `138 passed in 66.14s`. Ruff/mypy clean after one
  `ruff format` fix in `bookings/views.py`.

### #30 → #31 (add-seats)

- RED (`0f2aa04`, new file only): `8 failed` — endpoint does not exist
  (404s). Full suite: `8 failed, 138 passed`.
- GREEN (`e10b1a1`): `146 passed in 69.00s`. Ruff/mypy clean.

### #32 → #33 (error envelope shape)

- RED (`cc4edcc`, new test only): `1 failed` — `RuntimeError` in the
  test view is re-raised by the test client instead of returning a 500
  envelope. Full suite: `1 failed, 146 passed`.
- GREEN (`8c612a1`): `147 passed in 69.10s`. Ruff/mypy clean after
  fixing one E501 line in the new test (see self-review).

## Concurrency test — 5 consecutive runs

At #27 (commit `f763581`):

| Run | Result |
|---|---|
| 1 | 4 passed in 19.70s |
| 2 | 4 passed in 19.93s |
| 3 | 4 passed in 19.76s |
| 4 | 4 passed in 19.46s |
| 5 | 4 passed in 20.10s |

Final proof after #33 (same command, `tests/test_booking_concurrency.py`):

| Run | Result |
|---|---|
| 1 | 4 passed in 20.60s |
| 2 | 4 passed in 20.74s |
| 3 | 4 passed in 20.43s |
| 4 | 4 passed in 19.85s |
| 5 | 4 passed in 19.56s |

10/10 runs green, strict assertion (`exactly 5 × 201, exactly 5 × 400
SEATS_UNAVAILABLE`) intact throughout.

## Definition-of-Done checks

1. **Full suite green**: `147 passed, 1 warning in 69.49s` (final run
   with `--cov-report=term-missing`). Booking-area tests: 17 + 4 + 8 +
   8 + 1 new envelope test + 6 model tests = 44 new/changed-area tests;
   with the 7 pre-existing envelope tests the booking-area total is 47
   per the plan's count (17+4+8+8+4+6 = 47, where the envelope 4 counts
   the 3 pre-existing shape tests + the 1 new `test_server_never_leaks_tracebacks`).
2. **Coverage** (`--cov-report=term-missing`, total 651 stmts, 99%):
   - `bookings/services.py` 39/39 — **100%**; `bookings/views.py`
     23/23 — **100%**; `bookings/urls.py` 5/5 — **100%**.
   - `events/services.py` 73/75 — **97%**; missing only lines 160–161,
     the `IntegrityError` backstop in `update_event` (raises
     `EVENT_CODE_EXISTS`). No mock-free deterministic trigger exists
     (the pre-check catches duplicates first; a race between check and
     save cannot be forced without mocks). The `create_event` backstop
     IS covered — by the concurrent-duplicate-code test in #26.
   - Remaining uncovered lines elsewhere (not service functions, left
     as-is): `bookings/models.py:49` (`Booking.__str__`, never called in
     tests); `bookings/serializers.py:27`
     (`StrictIntegerField.to_representation`, input-only field, never
     rendered); `core/exceptions.py:91` (`return None` — now
     unreachable, since the new `Exception` branch catches everything;
     kept per the brief) and `:97` (`server_error` body — Django
     `handler500` only fires outside DRF with `DEBUG=False` on a real
     server, not in tests).
3. **Lint/type**: `ruff check .` clean, `ruff format --check .` clean
   (56 files), `mypy` — `Success: no issues found in 41 source files`.
4. **Manual parallel-curl check** (dev server `runserver
   127.0.0.1:8765`, seeded dev DB, event `MANUAL2` with 2 seats, two
   background `curl` booking 2 tickets each):
   - A: HTTP 201, booking confirmed, `total_price "200.00"`.
   - B: HTTP 400, `{"error": {"code": "SEATS_UNAVAILABLE", "message":
     "The requested seats are no longer available."}}`.
   - Final event: `seats_available: 0`, `is_sold_out: True`.
   - Server stopped afterwards. (First attempt hit a shell
     backgrounding mistake — the second curl ran with an empty event id
     and got a Django debug 404 page; re-run cleanly with the id in a
     foreground variable. No code issue.)
   - Note: the dev DB now contains seed data plus two manual events
     (`MANUAL1`, `MANUAL2`) and their bookings; dev DB only, not repo
     state.

## Files changed (9d61c98..8c612a1)

- `backend/bookings/serializers.py` (new, #23)
- `backend/bookings/services.py` (new, #23; rewritten #27; extended #29)
- `backend/bookings/views.py` (new, #29)
- `backend/bookings/urls.py` (new, #29)
- `backend/config/urls.py` (bookings include #29; `handler500` #33)
- `backend/core/exceptions.py` (500 branch + `server_error`, #33)
- `backend/events/serializers.py` (`AddSeatsSerializer`, #31)
- `backend/events/services.py` (`add_seats`, #31)
- `backend/events/views.py` (`book` #23; `add_seats` #31)
- `backend/tests/test_booking.py` (new #22; +2 tests #24; P22-fix)
- `backend/tests/test_models.py` (new, #22)
- `backend/tests/test_booking_concurrency.py` (new, #26)
- `backend/tests/test_cancellation.py` (new, #28)
- `backend/tests/test_add_seats.py` (new, #30)
- `backend/tests/test_error_envelope.py` (BoomView + 500 test, #32)
- `prompts/2026-12-11-task3-ember.md` (committed as part of #22, per
  the cover brief — pre-existing Ember session transcript, unedited)

No model or migration changes (Booking model + migration already existed
from Phase 2, #21). No changes to `events/services.py` bookability
functions, the PUT delta rule, or any Phase 1–2 behaviour; all 103
pre-existing tests pass throughout.

## Self-review findings

1. **Misleading #23 subject** — as flagged above; deliberate per the
   plan narrative, not renamed.
2. **E501 slipped into #32**: the `@override_settings(...)` line in
   `test_error_envelope.py` was 101 chars; `ruff check` was not run
   before the #32 commit (only pytest). Caught at #33, fixed by
   wrapping the decorator, and folded into the #33 commit. Lesson
   recorded: run ruff on the test commit too, not only feat commits.
   (The #27 commit had the same shape: full suite green, then a
   `ruff format` fix, then a targeted re-run of the two booking files
   before committing — format-only change, no logic touched.)
3. **`StrictIntegerField` is duplicated** in `bookings/serializers.py`
   and `events/serializers.py` (~10 lines each). Deliberate: importing
   it from bookings into events would make events depend on bookings.
   A shared home (e.g. `core/serializers.py`) would be cleaner if a
   third strict-integer field ever appears; not worth a refactor now.
4. **`add_seats` name shadowing**: `EventViewSet.add_seats` (method)
   and the imported service `add_seats` share a name; inside the
   method the global (service) resolves correctly, and tests + mypy
   pass, but a reader must know the rule. Renaming the view method is
   not possible (router action name is the URL); renaming the service
   to `add_seats_to_event` was considered and rejected as churn
   against the plan's pinned name.
5. **`cancel_booking` exception handling**: the `except
   (Booking.DoesNotExist, ValueError, DjangoValidationError)` wraps
   the whole `transaction.atomic()` block. `DomainError` raised inside
   is not caught by that tuple, so it propagates and rolls back — verified
   by the cancellation tests (double-cancel, non-owner, started all
   leave seats/bookings unchanged). One subtlety: a `ValueError` from
   anywhere inside the block (not just the `get`) would be misreported
   as `BOOKING_NOT_FOUND`; no such path exists today (the only
   `ValueError`-raising call is the UUID `get`), but a future edit
   adding fallible code inside the block should narrow the `try`.
6. **Pre-lock read race (R9)**: the design distinguishes
   `INVALID_TICKET_COUNT` from `SEATS_UNAVAILABLE` via the pre-lock
   seat count. A loser thread that is very slow could read seats after
   they hit 0 and get `INVALID_TICKET_COUNT` instead. Never observed
   in 10 consecutive concurrency runs; assertion kept strict per the
   cover brief.
7. **Test-count note**: the plan's §7.2 `test_error_envelope.py` list
   counts 4 tests; the file already had 7 and now has 8. Only the one
   NEW test (`test_server_never_leaks_tracebacks`) was added, per the
   brief's carry-forward note; `validation_error_uses_envelope` and
   `not_found_uses_envelope` were not duplicated.

## Issues / concerns

- **None blocking.** The two known coverage gaps (`update_event`
  IntegrityError backstop; `core/exceptions.py` `return None` +
  `server_error` body) are the ones the brief anticipated; both are
  recorded above with reasons, not fixed by hacking.
- **PostgreSQL**: the native cluster on localhost:5432 stayed up for
  the whole task; no restart, no scratch server, no SQLite at any
  point. (The prompts file's scratch-server section is obsolete per
  the cover brief and was not used.)
- **Dev-DB side effects**: manual curl check seeded the dev DB and
  left `MANUAL1`/`MANUAL2` events + bookings in it. Harmless (dev DB
  only), but a future seed re-run is idempotent for demo events only;
  the manual rows remain unless the dev DB is reset.
- **`.coverage`**: the backend test runs leave `backend/.coverage`
  untracked; it is added to `.gitignore` in the final prompts commit
  (per the cover brief), not committed.
