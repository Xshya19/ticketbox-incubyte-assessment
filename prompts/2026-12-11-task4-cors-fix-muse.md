# RECONSTRUCTED TRANSCRIPT — Task 4 CORS fix (2026-12-11)

> **This file is a reconstruction, not the original verbatim session export.**
> The original dispatch transcript for this session was not saved to `prompts/`
> when the session ran. It was reconstructed on 2026-12-11 (Phase 7) from the
> surviving records listed below, reproduced in order and unedited except for
> the credential redactions allowed by plan §10.5 (the dev database password
> and the demo admin password are replaced with `<redacted>`). No dispatch
> wording was invented. Where a record does not survive, that is stated
> below instead of filled in.
>
> Sources:
> - .superpowers/sdd/plan/task-4-cors-fix-report.md (implementer report, verbatim)
> - .superpowers/sdd/plan/progress.md (coordinator ledger entries, verbatim excerpt)
> - No dispatch brief file survives for this session (see §1).


---

## 1. Dispatch — NO SURVIVING BRIEF FILE

No dispatch brief file survives for this session: there is no `task-4-cors-fix-brief.md` in `.superpowers/sdd/plan/`, and the dispatch itself was a coordinator message, not a saved brief file. The surviving record of what was asked is the implementer report in §2 (which states the defect, the plan-conformance ruling and the test-first requirements) together with the ledger entries in §3 (the Phase 4 concern and the CORS ruling). The verbatim dispatch wording is therefore NOT recoverable and is not reproduced here.


---

## 2. Implementer report (verbatim)

# Task 4 — CORS fix report (TicketBox backend)

Date: 2026-12-11. Branch: `main`. HEAD before work: `59c2c7a`.
TDD, two commits, no OpenRouter/Ember involved, PostgreSQL only (no SQLite).

## What was wrong

The Vite frontend (`http://localhost:5173`, later Vercel) calls Django on
`http://localhost:8000`, but the backend had no CORS configuration at all —
no `django-cors-headers`, no `CorsMiddleware`, no `CORS_ALLOWED_ORIGINS`
(verified by grep before starting). Browser calls from the frontend origin
were therefore blocked by the browser's same-origin policy. The plan's
deployment section lists `CORS_ALLOWED_ORIGINS` as a backend env var, so
this fix is plan-conformant.

## What changed

| File | Change |
| --- | --- |
| `backend/tests/test_cors.py` (new) | Two pytest + APIClient tests (see below) |
| `backend/requirements.txt` | Added `django-cors-headers==4.9.0` (exact version installed) |
| `backend/config/settings.py` | Added `"corsheaders"` to `INSTALLED_APPS`; added `"corsheaders.middleware.CorsMiddleware"` at the top of `MIDDLEWARE` (first entry, before `CommonMiddleware`, per django-cors-headers docs); added `CORS_ALLOWED_ORIGINS` read from the `CORS_ALLOWED_ORIGINS` env var (comma-separated), defaulting to `["http://localhost:5173", "http://127.0.0.1:5173"]`, parsed with the same strip/ignore-empty pattern as `ALLOWED_HOSTS` |
| `.env.example` (repo root) | Added `CORS_ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173` with a comment noting the production origin should be added at deploy time |

Nothing else was changed.

## Covering tests — `backend/tests/test_cors.py`

Follows the existing test style (`APIClient` via the `api_client` fixture,
`@pytest.mark.django_db` per test, JWT via `accounts.services.issue_tokens`,
same user-creation helper shape as `test_events_list_search.py`). Both hit
`GET /api/events` with a JWT:

1. `test_allowed_origin_gets_allow_origin_header` — `Origin:
   http://localhost:5173` → asserts status 200 and
   `Access-Control-Allow-Origin: http://localhost:5173`.
2. `test_disallowed_origin_gets_no_allow_origin_header` — `Origin:
   http://evil.example.com` → asserts status 200 and the
   `Access-Control-Allow-Origin` header is absent.

## Commands run and their output

### 1. Red state (test first, before the fix)

```
cd backend && DATABASE_URL=postgres://ticketbox:<redacted>@localhost:5432/ticketbox \
  .venv/bin/python -m pytest tests/test_cors.py -q -p no:cacheprovider --no-cov
```

First run failed for the wrong reason — both tests raised
`RuntimeError: Database access not allowed, use the "django_db" mark`
(the repo marks DB access per-test). Added `@pytest.mark.django_db` to
both tests, matching the existing files. Re-run then failed for the right
reason:

```
FAILED tests/test_cors.py::test_allowed_origin_gets_allow_origin_header - KeyError: 'access-control-allow-origin'
1 failed, 1 passed in 1.57s
```

The allowed-origin test failed because no CORS header was present; the
disallowed-origin test already passed (header correctly absent).

### 2. Install

```
.venv/bin/pip install django-cors-headers
# Successfully installed django-cors-headers-4.9.0
```

Pinned as `django-cors-headers==4.9.0` in `backend/requirements.txt`.

### 3. Green state (new tests only)

```
DATABASE_URL=postgres://ticketbox:<redacted>@localhost:5432/ticketbox \
  .venv/bin/python -m pytest tests/test_cors.py -q -p no:cacheprovider --no-cov
# ..  [100%]
# 2 passed in 1.25s
```

### 4. Full backend suite (before the feat commit)

```
cd backend && DATABASE_URL=postgres://ticketbox:<redacted>@localhost:5432/ticketbox \
  .venv/bin/python -m pytest -q -p no:cacheprovider
# TOTAL 648  5  99%
# 154 passed in 73.53s (0:01:13)
```

154 passed, 0 failed.

### 5. Manual curl verification against a dev server

Started `manage.py runserver 127.0.0.1:8000` (with the same `DATABASE_URL`)
and curled it; server stopped afterwards (connection refused on re-check).

Preflight:

```
curl -s -i -X OPTIONS http://127.0.0.1:8000/api/events \
  -H "Origin: http://localhost:5173" \
  -H "Access-Control-Request-Method: GET" \
  -H "Access-Control-Request-Headers: authorization"
```

```
HTTP/1.1 200 OK
Vary: origin
access-control-allow-origin: http://localhost:5173
access-control-allow-headers: accept, authorization, content-type, user-agent, x-csrftoken, x-requested-with
access-control-allow-methods: DELETE, GET, OPTIONS, PATCH, POST, PUT
access-control-max-age: 86400
```

GET with allowed origin (unauthenticated, so 401 is expected — the point is
the header is present):

```
curl -s -i http://127.0.0.1:8000/api/events -H "Origin: http://localhost:5173"
HTTP/1.1 401 Unauthorized
access-control-allow-origin: http://localhost:5173
```

GET with disallowed origin:

```
curl -s -i http://127.0.0.1:8000/api/events -H "Origin: http://evil.example.com"
HTTP/1.1 401 Unauthorized
# (no access-control-allow-origin header — grep for access-control found none)
```

## Commits (TDD narrative)

- `065c098` — `test: failing tests for CORS headers on API responses`
  (new `backend/tests/test_cors.py` only; verified red for the right reason)
- `8df357a` — `feat: add CORS support for the frontend origin`
  (requirements pin, settings, `.env.example`; full suite green before commit)

Both commits end with two blank lines and exactly
`Co-authored-by: Muse <muse@users.noreply.github.com>`, committed with
`--cleanup=verbatim`. Working tree clean after the second commit. Git
identity was already set repo-local; no identity changes were made.

## Concerns

- **Production origin not yet set.** The default only allows the local Vite
  origins. When the frontend deploys to Vercel, `CORS_ALLOWED_ORIGINS` must
  be set in the backend's production environment to include the Vercel
  origin (e.g. `https://ticketbox.vercel.app`); otherwise browser calls from
  production will be blocked exactly as before. The `.env.example` comment
  notes this. No production value was invented here because the real Vercel
  URL is not known yet.
- **`CORS_ALLOW_CREDENTIALS` not enabled.** Not needed: the frontend uses
  JWT bearer tokens in the `Authorization` header, not cookies, so
  credentialed CORS is unnecessary. If cookie auth is ever introduced, this
  will need revisiting.
- **Minor process note:** the first red run failed on the missing
  `django_db` mark rather than on CORS; the mark was added and the true red
  state (`KeyError: 'access-control-allow-origin'`) was confirmed before
  implementing. No code was written before the failing test.


---

## 3. Coordinator ledger entries (verbatim excerpt)

progress.md:152: - Task 4 implementer DONE_WITH_CONCERNS (2026-12-11): 10 commits 72d96b8..59c2c7a (#34–#41 + ribbon fix + docs). 32/32 frontend tests passing, build + lint clean.
progress.md:153: - Concern 1 (correctness): backend has NO CORS config — no django-cors-headers, no CorsMiddleware, no CORS_ALLOWED_ORIGINS anywhere (coordinator verified by grep). The Vite dev server on :5173 cannot call Django on :8000 in a real browser; the implementer's manual journey used a temporary same-origin reverse proxy, so the Phase 4 DoD "journey works against the real backend" was verified through a workaround, not the real setup.
progress.md:154: - Ruling (CORS, plan-implied): the plan's §3.3 backend env vars list CORS_ALLOWED_ORIGINS and the Vercel → Render topology requires it, so adding django-cors-headers config is plan-conformant, not scope creep. A small backend fix task is dispatched BEFORE the Phase 4 review (handling-reports: correctness concerns addressed before review): test-first, django-cors-headers pinned, CorsMiddleware first in MIDDLEWARE, CORS_ALLOWED_ORIGINS env-driven defaulting to localhost:5173, .env.example updated, backend test asserting the Allow-Origin header. Review package will be regenerated over the combined range after the fix lands.
progress.md:155: - Concern 2 (design deviation): booking confirmation check-draw animation not implemented — success feedback is toast only. Plan §6.3 mandates the one orchestrated motion. Left for the task reviewer to judge (likely Minor → fix loop or Phase 6 polish).
progress.md:156: 
progress.md:157: - Task 4 review (2026-12-11): spec ❌, quality Needs fixes. 1 Critical + 5 Important + Minors. CORS fix verified in the diff and correct (settings env parsing, CorsMiddleware first, django-cors-headers==4.9.0 pinned, allowed/disallowed tests). Strengths: refresh-and-retry structure, stub anatomy, picker clamping, tokens exact, interceptor tested via stubbed adapter, stored-user approach.
progress.md:158: - Controller verification (2026-12-11): trailers 12/12 with exactly two blank lines each; frontend 32/32 passed (9 files); build clean (3.31s); lint clean; backend 154 passed, 99% coverage, still green after the CORS fix; screenshots exist in .superpowers/sdd/plan/phase4-shots/ (login + dashboard 360/768/1280 + detail before/after booking).
