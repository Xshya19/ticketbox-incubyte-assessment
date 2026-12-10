# Deploying TicketBox (Render + Vercel)

Prepared in Phase 6; **no live deployment has been attempted** — there are
no Render/Vercel accounts yet. Follow these steps in order. Nothing
production-specific is hard-coded in the repo: every deploy-time value
below is entered in a dashboard.

> **Honest cold-start note (plan §3.3):** the Render free tier sleeps
> after inactivity. The first request after idle can take **~50 seconds
> (30–60 s)** to answer while the service wakes up. That is normal for
> the free tier — wait for it, then the app is fast. The same applies to
> the very first request after a deploy.

## Prerequisites

- This repo pushed to GitHub.
- A Render account (render.com) and a Vercel account (vercel.com).
- `openssl` (for generating `SECRET_KEY`), or any random-string generator.

## 1. Create the Render services from the Blueprint

1. Render dashboard → **New → Blueprint** → pick this repo.
2. Render reads `render.yaml` and proposes one web service
   (`ticketbox-api`, Python, `backend/` as root) and one PostgreSQL 16
   database (`ticketbox-db`). Confirm.
3. Render prompts for the `sync: false` variables — set them now:
   - `SECRET_KEY` — generate one: `openssl rand -hex 32` (never reuse
     the dev default).
   - `ALLOWED_HOSTS` — the Render hostname, e.g.
     `ticketbox-api.onrender.com` (the exact hostname is shown on the
     service page once it is created; if it differs, update the value).
   - `CORS_ALLOWED_ORIGINS` — leave blank for now; you set it in step 4
     once the Vercel URL exists.
4. Deploy. The build command installs requirements **and runs
   migrations** (`pip install -r requirements.txt && python manage.py
   migrate`); the start command is
   `gunicorn config.wsgi:application --bind 0.0.0.0:$PORT`.
5. Wait for the deploy to go live. Note the service URL, e.g.
   `https://ticketbox-api.onrender.com`.

## 2. Seed the live database

The build runs migrations, but the demo data is seeded by hand, once:

1. On the Render service page, open the **Shell** tab.
2. Run:
   ```bash
   DEBUG=True SEED_DEMO=true python manage.py seed_demo
   ```
   The `DEBUG=True` prefix is needed for this one command only:
   `seed_demo` refuses to run when `DEBUG` is `False`, and the service
   itself stays `DEBUG=False`. (`SEED_DEMO` is `"false"` on the service
   so a redeploy never reseeds the live database.)
3. Expected output: `Seeded admin admin@ticketbox.dev and 12 events.`
   The demo admin is `admin@ticketbox.dev` / `Admin@123`.
4. Sanity-check the API (expect HTTP 401 — the endpoint needs auth,
   which proves the API is up):
   ```bash
   curl -s -o /dev/null -w "%{http_code}\n" https://ticketbox-api.onrender.com/api/events
   ```

## 3. Create the Vercel frontend

1. Vercel dashboard → **Add New → Project** → import this repo.
2. Set **Root Directory** to `frontend` (the config in
   `frontend/vercel.json` — Vite build `npm run build`, output `dist` —
   is picked up from there).
3. In **Environment Variables**, add:
   - `VITE_API_URL` = `https://ticketbox-api.onrender.com/api`
     (your Render service URL from step 1, with `/api` on the end).
     This is deploy-time configuration — no backend URL is hard-coded
     in the repo.
4. Deploy and note the Vercel URL, e.g. `https://ticketbox.vercel.app`.

## 4. Point the backend at the frontend (CORS)

1. Back in Render, open the `ticketbox-api` service → **Environment**.
2. Set `CORS_ALLOWED_ORIGINS` to the Vercel URL from step 3, e.g.
   `https://ticketbox.vercel.app`.
3. Save — Render redeploys the service with the new value.
4. Until this is set, the browser frontend is blocked by CORS even
   though the API itself works.

## 5. Verify the live demo end-to-end

From a fresh browser (no logged-in session):

1. Open the Vercel URL. If the page takes ~50 s to load the first
   time, that is the free-tier cold start (see the note at the top) —
   wait, do not redeploy.
2. **Register** a new account.
3. Open an event, **book 2 tickets**, check the booking shows in
   **My bookings**.
4. **Cancel** the booking and confirm the seats return on the event.
5. Optionally log in as the demo admin (`admin@ticketbox.dev` /
   `Admin@123`) and check the **Admin** page loads.

## Known limitations of this setup

- **Static files:** no `collectstatic` / WhiteNoise pipeline is
  configured (`STATIC_URL` only, no `STATIC_ROOT`), so `collectstatic`
  is deliberately not run. The API serves no static files and is
  unaffected; the Django admin's CSS/JS will not load on Render.
  (The admin UI is not part of the assessed product surface.)
- **Free-tier sleep:** see the cold-start note at the top.
- **First GitHub run:** the CI `e2e` job (`.github/workflows/ci.yml`)
  has never run on GitHub Actions — it is written against the Compose
  stack and is unverified until the first run there.
