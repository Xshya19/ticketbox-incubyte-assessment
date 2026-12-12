#!/usr/bin/env bash
# TicketBox — single-click start (Linux).
#
# Run this script from the repository root:
#   ./start.sh
#
# This does the whole README manual setup in order, skipping anything
# already done:
#   .env -> PostgreSQL -> backend/.venv + pip deps -> migrate -> seed
#   -> frontend npm ci -> backend :8000 + frontend :5173 -> open browser
# Safe to re-run while it is already running (it just re-opens the browser).
# Ctrl+C in its terminal stops everything it started.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

BACKEND_URL="http://127.0.0.1:8000"
FRONTEND_URL="http://127.0.0.1:5173"
LOCAL_PG_PORT=55433
LOCAL_PG_DIR="$ROOT/.local-pg"
STARTED_PGCTL=""
BACKEND_PID=""
FRONTEND_PID=""
STOPPED=""

log()  { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
ok()   { printf '\033[1;32m ✓\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m !\033[0m %s\n' "$*"; }
fail() {
  printf '\033[1;31m✗ %s\033[0m\n' "$*" >&2
  # Launched by double-click? Keep the window open so the error can be read.
  if [ -t 0 ]; then read -r -p "Press Enter to close this window..."; fi
  exit 1
}
cleanup() {
  # Each server runs in its own session (setsid) so its whole process tree
  # (npm -> vite, etc.) can be stopped with one process-group kill.
  [ -n "$BACKEND_PID" ]  && kill -TERM -- "-$BACKEND_PID"  2>/dev/null
  [ -n "$FRONTEND_PID" ] && kill -TERM -- "-$FRONTEND_PID" 2>/dev/null
  if [ -n "$STARTED_PGCTL" ]; then
    "$STARTED_PGCTL" -D "$LOCAL_PG_DIR/data" -m fast stop >/dev/null 2>&1 || true
  fi
}
trap 'STOPPED=1' INT TERM
trap cleanup EXIT

port_open() { # host port — a plain TCP probe; any listener counts as "database up"
  (exec 3<>"/dev/tcp/$1/$2") >/dev/null 2>&1
}
ticketbox_frontend_up() {
  curl -fsS --max-time 2 "$FRONTEND_URL/" 2>/dev/null \
    | grep -Fq '<title>TicketBox — Event Ticket Booking</title>'
}
ticketbox_api_up() {
  local probe code type
  probe="$(curl -sS --max-time 2 -w '\n%{http_code} %{content_type}' "$BACKEND_URL/api/events" 2>/dev/null)" || return 1
  code="${probe##*$'\n'}"; code="${code%% *}"
  type="${probe##* }"
  [ "$code" = "401" ] && [[ "$type" == application/json* && "$probe" == *'"code":"INVALID_TOKEN"'* ]]
}
open_browser() {
  if command -v xdg-open >/dev/null 2>&1; then
    (xdg-open "$FRONTEND_URL" >/dev/null 2>&1 &)
  fi
}
summary() {
  ok "TicketBox is up at $FRONTEND_URL"
  printf '    Demo admin: admin@ticketbox.dev / Admin@123\n'
  printf '    Press Ctrl+C here to stop\n'
}

# ---------------------------------------------------------------- prerequisites
for cmd in python3 node npm curl sha256sum; do
  command -v "$cmd" >/dev/null 2>&1 || fail "'$cmd' not found. Install it, then click again. (See README prerequisites.)"
done
python3 -c 'import sys; sys.exit(0 if sys.version_info >= (3, 12) else 1)' \
  || warn "Python $(python3 -V 2>&1 | cut -d' ' -f2) is older than the supported 3.12+; continuing anyway."

# Reuse only services that identify as this app. Never assume an open port
# belongs to TicketBox or launch duplicate servers onto occupied ports.
FRONTEND_READY=""; BACKEND_READY=""
if port_open 127.0.0.1 5173; then
  ticketbox_frontend_up && FRONTEND_READY=1 \
    || fail "Port 5173 is occupied by another service (or not the TicketBox frontend). Stop it before starting TicketBox."
fi
if port_open 127.0.0.1 8000; then
  ticketbox_api_up && BACKEND_READY=1 \
    || fail "Port 8000 is occupied by another service (or not the TicketBox API). Stop it before starting TicketBox."
fi
if [ -n "$BACKEND_READY" ] && [ -n "$FRONTEND_READY" ]; then
  warn "TicketBox is already running."
  open_browser
  exit 0
fi

# ---------------------------------------------------------------- .env
if [ ! -f .env ]; then
  log "No .env found — copying .env.example (local dev values)..."
  cp .env.example .env || fail "Could not create .env from .env.example."
fi
set -a; . ./.env; set +a

# ---------------------------------------------------------------- PostgreSQL
# Reachable at the .env address -> use it. Else Docker Compose if present.
# Else a private cluster under .local-pg/ (no sudo, no Docker needed).
ensure_database() {
  local url="${DATABASE_URL:-postgres://ticketbox:ticketbox_dev@localhost:5432/ticketbox}"
  local host="localhost" port=5432
  if [[ "$url" =~ @([^:/]+)(:([0-9]+))?/ ]]; then
    host="${BASH_REMATCH[1]}"; port="${BASH_REMATCH[3]:-5432}"
  fi
  if port_open "$host" "$port"; then
    ok "PostgreSQL is reachable at $host:$port"
    return
  fi
  log "PostgreSQL is not reachable at $host:$port — looking for another way to provide it..."

  if command -v docker >/dev/null 2>&1; then
    log "Starting PostgreSQL with Docker Compose..."
    if docker compose up -d --wait db >/dev/null 2>&1; then
      # Compose publishes fixed loopback credentials on 5432 — point the
      # app there instead of the (unreachable) .env address probed above.
      export DATABASE_URL="postgres://ticketbox:ticketbox_dev@127.0.0.1:5432/ticketbox"
      ok "Docker PostgreSQL is up (left running afterwards: 'docker compose down' stops it)"
      return
    fi
    warn "Docker Compose could not start the database; falling back to a local cluster."
  fi

  local pgbin=""
  pgbin="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)"
  [ -n "$pgbin" ] && [ -x "$pgbin/initdb" ] || pgbin="$(dirname "$(command -v initdb)")"
  [ -n "$pgbin" ] && [ -x "$pgbin/initdb" ] \
    || fail "No PostgreSQL available: nothing listens on $host:$port, Docker is absent, and no initdb was found. Install Docker or PostgreSQL 16+, then click again."

  mkdir -p "$LOCAL_PG_DIR"
  if [ ! -s "$LOCAL_PG_DIR/data/PG_VERSION" ]; then
    log "Initialising a private local PostgreSQL cluster in .local-pg/ (first run only)..."
    "$pgbin/initdb" -D "$LOCAL_PG_DIR/data" -U ticketbox --auth=trust -E UTF8 >/dev/null \
      || fail "initdb failed — see output above."
  fi
  if ! port_open 127.0.0.1 "$LOCAL_PG_PORT"; then
    # Socket dir /tmp: project paths can exceed PostgreSQL's 107-byte socket-path limit.
    "$pgbin/pg_ctl" -D "$LOCAL_PG_DIR/data" -l "$LOCAL_PG_DIR/postgres.log" \
      -o "-p $LOCAL_PG_PORT -k /tmp" -w start >/dev/null \
      || fail "Could not start the local PostgreSQL (log: $LOCAL_PG_DIR/postgres.log)."
    STARTED_PGCTL="$pgbin/pg_ctl"
    ok "Local PostgreSQL started on port $LOCAL_PG_PORT (data in .local-pg/, stopped when this window closes)"
  fi
  "$pgbin/createdb" -h 127.0.0.1 -p "$LOCAL_PG_PORT" -U ticketbox ticketbox 2>/dev/null || true
  "$pgbin/psql" -h 127.0.0.1 -p "$LOCAL_PG_PORT" -U ticketbox -d ticketbox -tAc 'SELECT 1' >/dev/null 2>&1 \
    || fail "Local PostgreSQL started but database 'ticketbox' is not reachable — see $LOCAL_PG_DIR/postgres.log."
  export DATABASE_URL="postgres://ticketbox@127.0.0.1:${LOCAL_PG_PORT}/ticketbox"
}
ensure_database

# ---------------------------------------------------------------- backend deps, migrate, seed
if [ ! -x backend/.venv/bin/python ]; then
  log "Creating backend virtualenv (first run only)..."
  python3 -m venv backend/.venv || fail "Could not create backend/.venv — is python3-venv installed?"
fi
deps_ok() { backend/.venv/bin/python -c 'import django, rest_framework, psycopg, corsheaders, dj_database_url' >/dev/null 2>&1; }
backend_stamp="backend/.venv/.ticketbox-requirements.sha256"
backend_manifest="$(sha256sum backend/requirements.txt)" || fail "Could not read the backend requirements."
if ! deps_ok || [ "$(cat "$backend_stamp" 2>/dev/null)" != "$backend_manifest" ]; then
  log "Syncing backend dependencies..."
  attempt=1
  until backend/.venv/bin/python -m pip install --prefer-binary --retries 5 -r backend/requirements.txt; do
    [ "$attempt" -lt 3 ] || fail "pip install failed after 3 attempts — see output above."
    warn "pip install attempt $attempt failed — retrying..."
    attempt=$((attempt + 1)); sleep 3
  done
  deps_ok || fail "Could not import the backend dependencies after installation."
  printf '%s\n' "$backend_manifest" > "$backend_stamp" || fail "Could not record the backend dependencies."
fi
ok "Backend dependencies ready"

log "Applying database migrations..."
(cd backend && .venv/bin/python manage.py migrate --noinput) || fail "Migrations failed — see output above."

log "Ensuring the demo admin and events exist..."
(cd backend && SEED_DEMO=true .venv/bin/python manage.py seed_demo) || fail "Seeding failed — see output above."

# ---------------------------------------------------------------- frontend deps
frontend_stamp="frontend/node_modules/.ticketbox-lock.sha256"
frontend_manifest="$(sha256sum frontend/package.json frontend/package-lock.json)" || fail "Could not read the frontend lockfile."
if [ ! -x frontend/node_modules/.bin/vite ] || [ "$(cat "$frontend_stamp" 2>/dev/null)" != "$frontend_manifest" ]; then
  log "Syncing frontend dependencies with npm ci..."
  npm --prefix frontend ci --prefer-offline || fail "npm ci failed — see output above."
  printf '%s\n' "$frontend_manifest" > "$frontend_stamp" || fail "Could not record the frontend dependencies."
fi
ok "Frontend dependencies ready"

# ---------------------------------------------------------------- run both servers
if [ -z "$BACKEND_READY" ]; then
  log "Starting backend on :8000..."
  (cd "$ROOT/backend" && exec setsid .venv/bin/python manage.py runserver 127.0.0.1:8000) &
  BACKEND_PID=$!
fi
if [ -z "$FRONTEND_READY" ]; then
  log "Starting frontend on :5173..."
  (cd "$ROOT/frontend" && exec setsid npm run dev -- --host 127.0.0.1) &
  FRONTEND_PID=$!
fi

READY=""
for _ in $(seq 1 120); do
  [ -n "$STOPPED" ] && exit 130
  [ -z "$BACKEND_PID" ] || kill -0 "$BACKEND_PID" 2>/dev/null || fail "Backend exited during startup — see its output above."
  [ -z "$FRONTEND_PID" ] || kill -0 "$FRONTEND_PID" 2>/dev/null || fail "Frontend exited during startup — see its output above."
  if ticketbox_api_up && ticketbox_frontend_up; then
    READY=1
    summary
    open_browser
    break
  fi
  sleep 1
done
[ -n "$READY" ] || fail "Servers still not responding after 120s — see server output above."

wait -n 2>/dev/null || true
[ -n "$STOPPED" ] || warn "One of the servers stopped — shutting down the other. Re-run ./start.sh to start again."
exit 0
