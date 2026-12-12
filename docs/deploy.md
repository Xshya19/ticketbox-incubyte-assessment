# Free hosted review demo

The hosted preview uses **one Vercel project** for the React site and Django API, with Neon PostgreSQL as the persistent database. Vercel detects Django from the root `manage.py`, serves collected React and Django static files through its CDN, and routes application requests through Django. The combined layout has been verified locally. This is a low-traffic review environment; free plans have usage limits and do not promise permanent uptime.

The app has not been deployed yet. You need accounts at GitHub, Neon and Vercel.

## 1. Connect the repository

The repository is already published at [github.com/Xshya19/ticketbox-incubyte-assessment](https://github.com/Xshya19/ticketbox-incubyte-assessment). Import it from the Vercel dashboard. Do not commit `.env`, database dumps, private deployment credentials or live guest records.

## 2. Create the Neon database

Create a Neon Free project, add a database, and copy its **pooled** PostgreSQL connection string. Keep the string private; it includes the database password. Neon currently advertises no fixed expiry for its free database, but has storage and compute limits and scales compute to zero when idle. Check [Neon's plan details](https://neon.com/docs/introduction/plans) before deploying.

## 3. Create the single Vercel project

1. In Vercel choose **Import Project**, then select `ticketbox-incubyte-assessment` from GitHub.
2. Keep **Root Directory** set to `./` (the repository root). Do not set it to `frontend` or `backend`.
3. Vercel detects Django from the root `manage.py`. The checked-in `vercel.json` builds the React app, then Django collects the frontend and backend static files for the Vercel CDN.
4. Add these Production environment variables before deployment:

   | Name | Value |
   | --- | --- |
   | `DATABASE_URL` | Neon pooled PostgreSQL connection string |
   | `SECRET_KEY` | Fresh random string of at least 50 characters |
   | `DEBUG` | `False` |
   | `ALLOWED_HOSTS` | `.vercel.app` |

   Keep the Neon connection string and Django secret private. Vercel sets its own `VERCEL` environment flag. The build command sets the frontend API and static asset paths for the shared domain.

5. Run Django migrations once against the new Neon database from the repository root, then deploy:

   ```bash
   export DATABASE_URL='paste the Neon pooled connection string'
   export SECRET_KEY="$(openssl rand -hex 32)"
   export DEBUG=False
   python manage.py migrate --noinput
   unset DATABASE_URL SECRET_KEY DEBUG
   ```

   The build runs `npm ci` in `frontend`, builds the frontend, and Vercel's Django integration runs `collectstatic`. Open `/`, `/login`, and `/api/events` when deployment finishes. The unauthenticated API request should return HTTP 401 JSON.

Vercel supports Django through its Python runtime and serves collected static files on the CDN. See [Vercel's Django support](https://vercel.com/changelog/zero-configuration-django-support), [Python runtime](https://vercel.com/docs/functions/runtimes/python), and [Hobby plan limits and terms](https://vercel.com/docs/plans/hobby). Hobby is for personal, noncommercial use.

## 4. Create reviewer accounts and events

Register a regular user in the deployed app and check that they can search, book, view the pass and cancel a ticket.

For the admin review, register an operator account and promote it from a local checkout connected to Neon:

```bash
cd backend
export DATABASE_URL='paste the Neon pooled connection string'
export SECRET_KEY="$(openssl rand -hex 32)"
export DEBUG=False
python manage.py make_admin reviewer@example.com
unset DATABASE_URL SECRET_KEY DEBUG
```

Replace the example email with the operator account created in the app. The promotion command changes the account role in the shared production database. Use a unique password. The demo password `Admin@123` is for local development seeding and is not configured in production. Sign out and back in after promotion, then create a few review events in Admin.

## 5. Check the deployed app

- Open `/login` and `/events/<event-id>` directly.
- Register as a test attendee, book a small number of seats, open the QR pass, and cancel the booking.
- Refresh `/bookings` and the event page. Confirm the booking status and available seats.
- Sign in as the operator. Create and edit an event, add seats, and verify an attendee QR code.
- Sign in as an attendee and confirm the account does not have organizer access.

Check Vercel function logs and Neon database usage after the test. Neon Free has no automatic backups, so keep demo data disposable. A free deployment is appropriate for demonstrating the assessment. Review provider policies and quotas before relying on it for ongoing public traffic.
