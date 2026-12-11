# Optional hosted demo

The Render and Vercel configuration is included for a preview. The assessment demo runs locally with the steps in the [README](../README.md). This hosting path has yet to be tested against live accounts.

## 1. Start the API and database

1. Push the repository to a GitHub repository you control. Review the project and the AI conversation records before making the repository public.
2. In Render, create a Blueprint from the repository. The Blueprint configures a Python service and PostgreSQL 16. The build installs the runtime requirements and applies migrations.
3. Set `SECRET_KEY` to a fresh value from `openssl rand -hex 32`, `ALLOWED_HOSTS` to the assigned API hostname, and `CORS_ALLOWED_ORIGINS` to the eventual frontend origin. Keep `DEBUG=False` and `SEED_DEMO=false`.
4. Wait for the service to start. An unauthenticated request to `/api/events` should return HTTP 401.

Plan for a cold start of about one minute on the free web service and a 30-day expiry on the free PostgreSQL database. See [Render's free-tier limits](https://render.com/docs/free).

## 2. Start the frontend

1. Import the repository into Vercel with `frontend` as the root directory. The configuration builds the Vite app and serves the same entry point for client routes.
2. Set `VITE_API_URL` to the Render service URL with `/api` appended. Deploy and copy the frontend's HTTPS origin into `CORS_ALLOWED_ORIGINS` on Render.
3. Check a direct visit to `/login`, then sign in and reload `/bookings` and an event detail URL. See [Vercel's Vite SPA routing guide](https://vercel.com/docs/frameworks/frontend/vite#using-vite-to-make-spas).

## 3. Set up an operator and load events

Register an operator account through the deployed frontend and use a unique password. Promote that existing account with `python manage.py make_admin <operator-email>`, then sign out and back in before creating events in TicketBox.

On a paid Render web service, run the command from the service's shell. For the free service, use a local backend virtual environment connected to the Render database. Temporarily add your IP to the database's external allow list, and set `DATABASE_URL` to its external TLS connection string with `sslmode=require`, `DEBUG=False`, and `SECRET_KEY` to a fresh local management key. Enter credentials through your shell's protected input, then remove the temporary allow-list entry and clear the local variables. Render's free web service has no shell. See [Render shell access](https://render.com/docs/ssh) and [Render Postgres connection controls](https://render.com/docs/postgresql-creating-connecting).

The local `seed_demo` command is restricted to development. Create a few example events in the deployed Admin page. A useful demo includes an event with several available seats and one whose availability reaches zero after booking.

## 4. Smoke check the preview

Use a separate attendee account to search for an event, book two tickets, view the booking, and cancel it. Confirm the seats return. Also verify that the attendee cannot access the Admin page. The workflow in `.github/workflows/ci.yml` is mirrors the main suites in the [test report](TEST_REPORT.md) (backend/frontend locally; the e2e job mirrors the local Playwright run but has not executed on GitHub yet).

Before operating a public service, use supported runtime pins and configure authentication rate limits, HTTPS settings and monitoring for that environment. Django's built-in admin styling needs a static-file setup if you choose to expose that interface. TicketBox's React Admin page is already part of the Vercel build.
