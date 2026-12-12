#!/bin/sh
set -eu

npm --prefix frontend ci --no-fund --no-audit
VITE_API_URL=/api VITE_ASSET_BASE=/static/ npm --prefix frontend run build

if [ "${VERCEL_ENV:-}" = "production" ]; then
    python manage.py migrate --noinput
    python manage.py seed_reviewer_accounts
    python manage.py seed_reviewer_events
fi
