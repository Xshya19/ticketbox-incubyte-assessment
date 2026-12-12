# Free hosted review demo

The hosted preview uses Vercel for the React site, Render for the Django API and Neon for PostgreSQL. The database remains in Neon so it avoids Render's 30-day free PostgreSQL expiration. This is a low-traffic review environment. Free services have usage limits and may sleep. This configuration does not promise permanent uptime.

The app has not been deployed yet. You need accounts at GitHub, Render, Neon and Vercel. The deployment settings below are prepared in this repository.

## 1. Connect the repository to GitHub

Create a GitHub repository from the committed project, then push the `main` branch. Do not commit `.env`, database dumps, private deployment credentials or live guest records. The existing assessment bundle can also be shared separately with reviewers.

## 2. Create the Neon database

Create a Neon Free project, add a database, and copy its **pooled** PostgreSQL connection string. Keep the string private. It includes the database password. The current Neon Free plan advertises no fixed expiration, up to 1 GB storage and 100 compute-hours per project each month. Compute scales to zero after five minutes of inactivity. Check Neon’s current [plan details](https://neon.com/docs/introduction/plans) before deployment.

## 3. Deploy the API on Render

1. Connect the GitHub repository to Render and create a Blueprint from `render.yaml`.
2. Enter the Neon connection string as `DATABASE_URL`.
3. Generate a fresh Django key with `openssl rand -hex 32` and enter it as `SECRET_KEY`.
4. Set `ALLOWED_HOSTS` to the Render API hostname.
5. Set `CORS_ALLOWED_ORIGINS` to the eventual Vercel website origin.
6. Keep `DEBUG=False` and `SEED_DEMO=false`, then deploy.

The build installs Django and applies database migrations. An unauthenticated request to `/api/events` should return HTTP 401 with the TicketBox JSON error. Render’s free web service can sleep after 15 minutes without traffic and may take about a minute to wake. The free service has monthly hour limits. See [Render free-service limits](https://render.com/docs/free).

## 4. Deploy the frontend on Vercel

1. Import the same GitHub repository into Vercel and choose `frontend` as the project root.
2. Set the build environment variable `VITE_API_URL` to `https://<render-api-host>/api`.
3. Deploy the frontend and copy its HTTPS origin into the Render `CORS_ALLOWED_ORIGINS` environment variable.
4. Redeploy the API after saving the CORS origin.

The checked-in Vercel configuration builds the Vite app and supports direct navigation to client routes. Review [Vercel’s Vite instructions](https://vercel.com/docs/frameworks/frontend/vite) and the [Hobby plan terms and limits](https://vercel.com/docs/plans/hobby). Hobby is for personal, noncommercial use.

## 5. Create reviewer accounts and events

Register a regular user in the deployed app and check that the user can search, book, view the pass, and cancel a ticket. This is also the easiest reviewer path.

For the admin review, register an operator account and promote it from a local checkout connected to the Neon database:

```bash
cd backend
export DATABASE_URL='paste the Neon pooled connection string'
export SECRET_KEY="$(openssl rand -hex 32)"
export DEBUG=False
python manage.py make_admin reviewer@example.com
unset DATABASE_URL SECRET_KEY DEBUG
```

Replace the example email with the operator account created in the app. The promotion command changes that account’s role in the shared production database. Use a unique password for it. The demo password `Admin@123` belongs to local development seeding and is not configured in production. Sign out and sign back in after promotion, then create a few review events in Admin.

## 6. Check the deployed app

- Open `/login` and `/events/<event-id>` directly.
- Register as a test attendee, book a small number of seats, open the QR pass, and cancel the booking.
- Refresh `/bookings` and the event page. Confirm the booking status and available seats.
- Sign in as the operator. Create and edit an event, add seats, and verify an attendee QR code.
- Sign in as an attendee and confirm that `/admin` does not grant organizer access.

Check service logs and database usage after the test. A free Neon database has no automatic backups on this plan, so keep the demo data disposable. A free deployment is appropriate for demonstrating the assessment. Review provider policies and quotas before relying on it for ongoing public traffic.
