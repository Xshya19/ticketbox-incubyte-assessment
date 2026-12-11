"""Deep data-integrity audit (domain 08, plan §4.2 / §7 / §9).

Probes the database layer directly, bypassing serializers and services
where the point is what the DB itself guarantees:

* DB CHECK constraints (negative seats / price / totals, and the
  seats_available <= total_seats constraint the plan implies but may
  not declare),
* unique constraints at the DB level, including case behaviour,
* migration correctness (clean apply on an empty DB, no pending
  model changes, applied state matches the models),
* seed idempotency (second run: no duplicates, dates re-anchor),
* orphaned rows after cancel / delete, FK behaviour on user delete,
* audit-trail completeness (what is actually recorded),
* total_price snapshot integrity,
* seats-math invariants (available + sold == total) after operation
  sequences.

Tests that FAIL here are the audit findings: they encode the behaviour
the plan requires and the current code does not deliver. Production
code is intentionally NOT changed by this file.
"""

import os
import subprocess
import sys
from datetime import timedelta
from decimal import Decimal
from pathlib import Path

import pytest
from django.contrib.auth import get_user_model
from django.core.management import CommandError, call_command
from django.db import IntegrityError, connection, transaction
from django.db.migrations.executor import MigrationExecutor
from django.test import override_settings
from django.utils import timezone

from bookings.models import Booking
from bookings.services import book_tickets, cancel_booking
from core.exceptions import DomainError
from events.models import Event
from events.services import add_seats, delete_event, update_event

BACKEND_DIR = Path(__file__).resolve().parents[1]
MIG_DB_NAME = f"{os.environ.get('TICKETBOX_TEST_DB', 'ticketbox_test')}_mig"


def _migration_database_url():
    """Use this run's PostgreSQL endpoint and credentials for the isolated DB."""
    from urllib.parse import urlsplit, urlunsplit

    configured = os.environ.get("DATABASE_URL")
    if not configured:
        pytest.skip("DATABASE_URL is required for the isolated migration test")
    parts = urlsplit(configured)
    return urlunsplit((parts.scheme, parts.netloc, f"/{MIG_DB_NAME}", parts.query, parts.fragment))


# ---------------------------------------------------------------- helpers


def _make_event(**overrides):
    defaults = {
        "code": "DATA01",
        "name": "Data Integrity Night",
        "venue": "Town Hall, Bhuj",
        "category": "concert",
        "date_time": timezone.now() + timedelta(days=30),
        "ticket_price": "1000.00",
        "seats_available": 10,
        "total_seats": 10,
    }
    defaults.update(overrides)
    return Event.objects.create(**defaults)


def _make_user(email="data@example.com", **overrides):
    defaults = {"full_name": "Data User", "password": "TestPass1"}
    defaults.update(overrides)
    return get_user_model().objects.create_user(email=email, **defaults)


def _book(user, event, tickets):
    return book_tickets(user=user, event_id=event.id, tickets=tickets)


def models_sum(field):  # tiny indirection so the invariant stays readable
    from django.db.models import Sum

    return Sum(field)


def _assert_seats_invariant(event, *, msg=""):
    """available + confirmed-sold == total; 0 <= available <= total."""
    event.refresh_from_db()
    sold = (
        Booking.objects.filter(event=event, status=Booking.Status.CONFIRMED)
        .aggregate(total=models_sum("tickets"))["total"]
        or 0
    )
    assert event.seats_available >= 0, f"negative seats_available {msg}"
    assert event.seats_available <= event.total_seats, (
        f"seats_available {event.seats_available} > total_seats "
        f"{event.total_seats} {msg}"
    )
    assert event.seats_available + sold == event.total_seats, (
        f"available({event.seats_available}) + sold({sold}) != "
        f"total({event.total_seats}) {msg}"
    )


def _check_constraints(table):
    with connection.cursor() as cur:
        cur.execute(
            "SELECT conname FROM pg_constraint "
            "WHERE conrelid = %s::regclass AND contype = 'c'",
            [table],
        )
        return {row[0] for row in cur.fetchall()}


# ------------------------------------------------------- CHECK constraints


@pytest.mark.django_db
def test_check_negative_seats_available_blocked_at_db_level():
    with pytest.raises(IntegrityError):
        _make_event(code="NEG01", seats_available=-1, total_seats=10)


@pytest.mark.django_db
def test_check_negative_total_seats_blocked_at_db_level():
    with pytest.raises(IntegrityError):
        _make_event(code="NEG02", seats_available=0, total_seats=-5)


@pytest.mark.django_db
def test_check_negative_price_blocked_at_db_level():
    with pytest.raises(IntegrityError):
        _make_event(code="NEG03", ticket_price="-1.00")


@pytest.mark.django_db
def test_check_negative_seats_blocked_on_update_bypassing_validators():
    event = _make_event()
    # Inner atomic block: without it the IntegrityError aborts the
    # test's outer transaction and the refresh below would fail with
    # TransactionManagementError instead of proving the row survived.
    with transaction.atomic():
        with pytest.raises(IntegrityError):
            Event.objects.filter(pk=event.pk).update(seats_available=-1)
    event.refresh_from_db()
    assert event.seats_available == 10


@pytest.mark.django_db
def test_check_constraint_names_exist_in_postgres():
    names = _check_constraints("events_event")
    assert "event_ticket_price_gte_0" in names
    assert "event_seats_available_gte_0" in names
    assert "event_total_seats_gte_0" in names


@pytest.mark.django_db
def test_check_negative_booking_tickets_blocked_at_db_level():
    user = _make_user()
    event = _make_event()
    with pytest.raises(IntegrityError):
        Booking.objects.create(user=user, event=event, tickets=-2, total_price="0.00")


@pytest.mark.django_db
def test_check_seats_available_must_not_exceed_total_seats():
    with pytest.raises(IntegrityError):
        _make_event(code="OVER01", seats_available=250, total_seats=200)


@pytest.mark.django_db
def test_check_booking_total_price_must_not_be_negative():
    user = _make_user()
    event = _make_event()
    with pytest.raises(IntegrityError):
        Booking.objects.create(user=user, event=event, tickets=1, total_price="-1.00")


@pytest.mark.django_db
def test_check_zero_ticket_booking_blocked_at_db_level():
    user = _make_user()
    event = _make_event()
    with pytest.raises(IntegrityError):
        Booking.objects.create(user=user, event=event, tickets=0, total_price="0.00")


@pytest.mark.django_db
def test_update_event_negative_seats_is_not_misreported_as_duplicate_code():
    """The DB CHECK correctly blocks a negative update, but
    update_event() catches every IntegrityError and re-raises it as
    EVENT_CODE_EXISTS — the wrong error for a seats violation."""
    event = _make_event()
    with pytest.raises(DomainError) as excinfo:
        update_event(event, seats_available=-1)
    assert excinfo.value.code == "VALIDATION_ERROR", (
        f"negative seats must be a validation error, got {excinfo.value.code!r}"
    )


# --------------------------------------------------------- unique constraints


@pytest.mark.django_db
def test_unique_code_duplicate_rejected_at_db_level():
    _make_event(code="DUP01")
    with pytest.raises(IntegrityError):
        _make_event(code="DUP01")


@pytest.mark.django_db
def test_unique_code_case_insensitive_through_save_normalisation():
    _make_event(code="ROCK25")
    with pytest.raises(IntegrityError):
        _make_event(code="rock25")  # save() uppercases -> collides


@pytest.mark.django_db
def test_unique_code_index_exists_in_postgres():
    with connection.cursor() as cur:
        cur.execute(
            "SELECT indexdef FROM pg_indexes WHERE tablename = 'events_event'"
        )
        defs = " ".join(row[0] for row in cur.fetchall())
    assert "UNIQUE" in defs and "code" in defs


@pytest.mark.django_db
def test_db_level_case_insensitive_code_uniqueness():
    """QuerySet.update() must not bypass case-insensitive uniqueness."""
    _make_event(code="CASE01")
    other = _make_event(code="CASE02")
    with pytest.raises(IntegrityError), transaction.atomic():
        Event.objects.filter(pk=other.pk).update(code="case01")
    assert Event.objects.filter(code__iexact="case01").count() == 1


@pytest.mark.django_db
def test_db_level_case_insensitive_email_uniqueness():
    """Direct ORM writes must not bypass case-insensitive email uniqueness."""
    User = get_user_model()
    User.objects.create(email="Case@Test.com", full_name="A", password="x")
    with pytest.raises(IntegrityError), transaction.atomic():
        User.objects.create(email="case@test.com", full_name="B", password="x")
    assert User.objects.filter(email__iexact="case@test.com").count() == 1


# ------------------------------------------------------------- migrations


@pytest.mark.django_db
def test_makemigrations_check_reports_no_model_changes():
    # Raises SystemExit(1) if the models differ from the migrations.
    call_command("makemigrations", "--check", "--dry-run", verbosity=0)


@pytest.mark.django_db
def test_migration_state_matches_models_no_unapplied_migrations():
    executor = MigrationExecutor(connection)
    assert executor.migration_plan(executor.loader.graph.leaf_nodes()) == []


@pytest.mark.django_db
def test_migrations_apply_cleanly_on_empty_database():
    """Fresh empty DB -> `migrate` succeeds and the three CHECK
    constraints land. Runs in a subprocess so the migration runs
    against a genuinely empty database, not the pytest test DB."""
    migration_url = _migration_database_url()
    from urllib.parse import urlsplit

    db_parts = urlsplit(migration_url)
    pg_env = dict(
        os.environ,
        PGHOST=db_parts.hostname or "localhost",
        PGPORT=str(db_parts.port or 5432),
    )
    if db_parts.username:
        pg_env["PGUSER"] = db_parts.username
    if db_parts.password:
        pg_env["PGPASSWORD"] = db_parts.password
    env = dict(os.environ, DATABASE_URL=migration_url, DEBUG="True")
    subprocess.run(
        ["dropdb", "--if-exists", MIG_DB_NAME],
        env=pg_env,
        check=False,
        capture_output=True,
        text=True,
    )
    try:
        created = subprocess.run(
            ["createdb", MIG_DB_NAME],
            env=pg_env,
            capture_output=True,
            text=True,
        )
        assert created.returncode == 0, created.stderr
        migrated = subprocess.run(
            [sys.executable, "manage.py", "migrate", "--noinput"],
            cwd=BACKEND_DIR,
            env=env,
            capture_output=True,
            text=True,
        )
        assert migrated.returncode == 0, migrated.stdout + migrated.stderr
        # Second migrate is a no-op (idempotent) and constraints exist.
        again = subprocess.run(
            [sys.executable, "manage.py", "migrate", "--noinput"],
            cwd=BACKEND_DIR,
            env=env,
            capture_output=True,
            text=True,
        )
        assert again.returncode == 0, again.stdout + again.stderr
        assert "No migrations to apply" in again.stdout
        probed = subprocess.run(
            [
                "psql",
                "-d",
                MIG_DB_NAME,
                "-t",
                "-A",
                "-c",
                "SELECT count(*) FROM pg_constraint WHERE conrelid = "
                "'events_event'::regclass AND contype = 'c';",
            ],
            env=pg_env,
            capture_output=True,
            text=True,
        )
        assert probed.stdout.strip() == "4", probed.stdout + probed.stderr
    finally:
        subprocess.run(
            ["dropdb", "--if-exists", MIG_DB_NAME],
            env=pg_env,
            check=False,
            capture_output=True,
            text=True,
        )


# --------------------------------------------------------- seed idempotency


@pytest.fixture
def seed_env(monkeypatch):
    monkeypatch.setenv("SEED_DEMO", "true")


@pytest.mark.django_db
@override_settings(DEBUG=True)
def test_seed_second_run_counts_identical_and_admin_intact(seed_env):
    call_command("seed_demo")
    first = {
        "events": Event.objects.count(),
        "admins": get_user_model().objects.filter(email="admin@ticketbox.dev").count(),
    }
    call_command("seed_demo")
    assert Event.objects.count() == first["events"] == 12
    assert get_user_model().objects.filter(email="admin@ticketbox.dev").count() == 1
    admin = get_user_model().objects.get(email="admin@ticketbox.dev")
    assert admin.role == "admin"
    assert admin.check_password("Admin@123")


@pytest.mark.django_db
@override_settings(DEBUG=True)
def test_seed_second_run_reanchors_dates_and_restores_mutated_fields(seed_env):
    call_command("seed_demo")
    soon = Event.objects.get(code="TB-2026-002")
    # Mutate one event's date and price, delete another, then re-seed.
    Event.objects.filter(pk=soon.pk).update(
        date_time=timezone.now() + timedelta(days=30), ticket_price="1.00"
    )
    Event.objects.filter(code="TB-2026-012").delete()
    assert Event.objects.count() == 11
    call_command("seed_demo")
    assert Event.objects.count() == 12
    soon.refresh_from_db()
    delta = (soon.date_time - timezone.now()).total_seconds()
    assert 0 < delta < 3 * 3600  # re-anchored to ~2 hours from now
    assert soon.ticket_price == Decimal("499")


@pytest.mark.django_db
@override_settings(DEBUG=True)
def test_seed_second_run_preserves_mutated_admin_profile(seed_env):
    """Seeding should not overwrite administrator profile edits."""
    call_command("seed_demo")
    admin = get_user_model().objects.get(email="admin@ticketbox.dev")
    admin.full_name = "Someone Else"
    admin.save(update_fields=["full_name"])
    call_command("seed_demo")
    admin.refresh_from_db()
    assert admin.full_name == "Someone Else"


# ------------------------------------------------- orphans after cancel/delete


@pytest.mark.django_db
def test_cancel_keeps_booking_row_restores_seats_no_orphans():
    user = _make_user()
    event = _make_event()
    booking = _book(user, event, 3)
    assert event.seats_available == 10  # pre-lock read snapshot; refresh below
    event.refresh_from_db()
    assert event.seats_available == 7
    cancelled = cancel_booking(user=user, booking_id=booking.id)
    assert cancelled.status == Booking.Status.CANCELLED
    assert cancelled.cancelled_at is not None
    event.refresh_from_db()
    assert event.seats_available == 10
    assert Booking.objects.filter(pk=booking.pk).exists()
    assert Booking.objects.get(pk=booking.pk).event_id == event.id
    assert not Booking.objects.filter(event__isnull=True).exists()
    _assert_seats_invariant(event, msg="after cancel")


@pytest.mark.django_db
def test_double_cancel_refunds_seats_exactly_once():
    user = _make_user()
    event = _make_event()
    booking = _book(user, event, 2)
    cancel_booking(user=user, booking_id=booking.id)
    # DomainError.__str__ is the human message, not the code — assert
    # on .code, not pytest.raises(match=...).
    with pytest.raises(DomainError) as excinfo:
        cancel_booking(user=user, booking_id=booking.id)
    assert excinfo.value.code == "BOOKING_ALREADY_CANCELLED"
    event.refresh_from_db()
    assert event.seats_available == 10
    _assert_seats_invariant(event, msg="after double-cancel attempt")


@pytest.mark.django_db
def test_event_with_only_cancelled_bookings_deletes_cleanly_no_orphans():
    user = _make_user()
    event = _make_event()
    booking = _book(user, event, 2)
    cancel_booking(user=user, booking_id=booking.id)
    delete_event(event)
    assert not Event.objects.filter(pk=event.pk).exists()
    assert not Booking.objects.filter(pk=booking.pk).exists()
    assert not Booking.objects.filter(event_id=event.id).exists()


@pytest.mark.django_db
def test_event_with_confirmed_bookings_delete_blocked_bookings_intact():
    user = _make_user()
    event = _make_event()
    booking = _book(user, event, 2)
    with pytest.raises(DomainError) as excinfo:
        delete_event(event)
    assert excinfo.value.code == "HAS_CONFIRMED_BOOKINGS"
    assert Event.objects.filter(pk=event.pk).exists()
    assert Booking.objects.filter(pk=booking.pk).exists()
    event.refresh_from_db()
    assert event.seats_available == 8
    _assert_seats_invariant(event, msg="after blocked delete")


@pytest.mark.django_db
def test_event_with_mixed_confirmed_and_cancelled_bookings_delete_blocked():
    user = _make_user()
    event = _make_event()
    kept = _book(user, event, 1)
    gone = _book(user, event, 1)
    cancel_booking(user=user, booking_id=gone.id)
    with pytest.raises(DomainError) as excinfo:
        delete_event(event)
    assert excinfo.value.code == "HAS_CONFIRMED_BOOKINGS"
    assert Booking.objects.filter(pk=kept.pk).exists()
    assert Booking.objects.filter(pk=gone.pk).exists()


# --------------------------------------------------------------- audit trail


@pytest.mark.django_db
def test_no_audit_log_model_exists():
    """The app has NO audit-log model/table: there is no record of
    who booked/cancelled/updated/deleted what beyond the live rows
    themselves. This test documents the absence (it passes); the
    finding is recorded in the domain report, not as a failing test."""
    from django.apps import apps

    model_names = {m.__name__ for m in apps.get_models()}
    assert not (model_names & {"AuditLog", "AuditEntry", "EventHistory", "BookingHistory"})
    tables = connection.introspection.table_names()
    assert not [t for t in tables if "audit" in t or "history" in t]


@pytest.mark.django_db
def test_create_update_book_cancel_timestamps_and_actor_are_recorded():
    admin = _make_user(email="admin-data@example.com")
    from events.services import create_event

    event = create_event(
        admin=admin,
        code="AUD01",
        name="Audit Night",
        venue="Hall",
        category="concert",
        date_time=timezone.now() + timedelta(days=10),
        ticket_price="500.00",
        seats_available=5,
    )
    assert event.created_by_id == admin.id
    assert event.created_at is not None and event.updated_at is not None
    user = _make_user(email="buyer-data@example.com")
    booking = _book(user, event, 1)
    assert booking.booked_at is not None
    assert booking.cancelled_at is None
    cancel_booking(user=user, booking_id=booking.id)
    booking.refresh_from_db()
    assert booking.cancelled_at is not None
    assert booking.status == Booking.Status.CANCELLED


@pytest.mark.django_db
def test_delete_leaves_no_trace_of_the_event_or_its_bookings():
    """Deleting an event (only cancelled bookings) destroys the rows
    with no audit record anywhere — the deletion is unrecoverable and
    unlogged. Documents the gap; see domain report."""
    user = _make_user()
    event = _make_event()
    booking = _book(user, event, 1)
    cancel_booking(user=user, booking_id=booking.id)
    event_id, booking_id = event.id, booking.id
    delete_event(event)
    assert not Event.objects.filter(pk=event_id).exists()
    assert not Booking.objects.filter(pk=booking_id).exists()
    from django.apps import apps

    assert not any("udit" in m.__name__ for m in apps.get_models())


# ------------------------------------------------- FK behaviour: user delete


@pytest.mark.django_db
def test_deleting_user_with_confirmed_bookings_leaks_seats():
    """Booking.user is CASCADE (plan §4.2), but nothing refunds the
    seats: deleting the user deletes their confirmed bookings while
    seats_available stays reduced, so available + sold != total."""
    user = _make_user()
    event = _make_event()  # 10 seats
    _book(user, event, 3)
    event.refresh_from_db()
    assert event.seats_available == 7
    user.delete()
    assert not Booking.objects.filter(event=event).exists()
    _assert_seats_invariant(event, msg="after deleting user with confirmed bookings")


@pytest.mark.django_db
def test_deleting_user_with_only_cancelled_bookings_keeps_invariant():
    user = _make_user()
    event = _make_event()
    booking = _book(user, event, 3)
    cancel_booking(user=user, booking_id=booking.id)
    user.delete()
    assert not Booking.objects.filter(event=event).exists()
    _assert_seats_invariant(event, msg="after deleting user with cancelled bookings")


@pytest.mark.django_db
def test_deleting_admin_keeps_events_with_created_by_set_null():
    admin = _make_user(email="creator-data@example.com")
    from events.services import create_event

    event = create_event(
        admin=admin,
        code="OWN01",
        name="Owned Night",
        venue="Hall",
        category="concert",
        date_time=timezone.now() + timedelta(days=10),
        ticket_price="100.00",
        seats_available=5,
    )
    admin.delete()
    event.refresh_from_db()
    assert Event.objects.filter(pk=event.pk).exists()
    assert event.created_by is None


# ------------------------------------------------ total_price snapshot


@pytest.mark.django_db
def test_event_price_change_after_booking_leaves_booking_total_unchanged():
    user = _make_user()
    event = _make_event(ticket_price="1000.00")
    booking = _book(user, event, 2)
    assert booking.total_price == Decimal("2000.00")
    update_event(event, ticket_price=Decimal("2500.00"))
    booking.refresh_from_db()
    assert booking.total_price == Decimal("2000.00")
    event.refresh_from_db()
    assert event.ticket_price == Decimal("2500.00")


@pytest.mark.django_db
def test_new_booking_after_price_change_uses_new_price_old_unchanged():
    user = _make_user()
    event = _make_event(ticket_price="1000.00")
    first = _book(user, event, 1)
    update_event(event, ticket_price=Decimal("3000.00"))
    second = _book(user, event, 1)
    first.refresh_from_db()
    assert first.total_price == Decimal("1000.00")
    assert second.total_price == Decimal("3000.00")


@pytest.mark.django_db
def test_add_seats_does_not_rewrite_booking_totals():
    user = _make_user()
    event = _make_event(ticket_price="1000.00")
    booking = _book(user, event, 2)
    add_seats(event=event, seats=5)
    booking.refresh_from_db()
    assert booking.total_price == Decimal("2000.00")


# --------------------------------------------------- seats math invariants


@pytest.mark.django_db
def test_seats_invariant_holds_through_book_cancel_add_seats_put_sequence():
    user = _make_user()
    event = _make_event()  # 10 / 10
    _assert_seats_invariant(event, msg="at creation")
    first = _book(user, event, 3)
    _assert_seats_invariant(event, msg="after booking 3")
    _book(user, event, 2)
    _assert_seats_invariant(event, msg="after booking 2 more")
    cancel_booking(user=user, booking_id=first.id)
    _assert_seats_invariant(event, msg="after cancelling 3")
    add_seats(event=event, seats=5)  # 13 available / 15 total, 2 sold
    _assert_seats_invariant(event, msg="after add_seats 5")
    update_event(event, seats_available=10)  # total moves by same delta
    _assert_seats_invariant(event, msg="after PUT seats_available=10")
    event.refresh_from_db()
    assert (event.seats_available, event.total_seats) == (10, 12)


@pytest.mark.django_db
def test_seats_invariant_holds_when_event_sells_out_then_cancels():
    user = _make_user()
    event = _make_event(seats_available=4, total_seats=4)
    booking = _book(user, event, 4)
    event.refresh_from_db()
    assert event.seats_available == 0
    _assert_seats_invariant(event, msg="sold out")
    cancel_booking(user=user, booking_id=booking.id)
    _assert_seats_invariant(event, msg="after full cancel")


@pytest.mark.django_db
def test_seed_demo_events_violate_seats_invariant_by_design():
    """Seeded demo events pre-bake 'sold' seats (e.g. 42 available of
    300 total) with NO booking rows, so available + confirmed-sold !=
    total for seeded data. Any invariant check run against the seeded
    dev DB fails; the invariant only holds for service-created data."""
    from django.core.management import call_command as _cc

    with override_settings(DEBUG=True):
        import os as _os

        _os.environ["SEED_DEMO"] = "true"
        _cc("seed_demo")
    event = Event.objects.get(code="TB-2026-001")
    sold = (
        Booking.objects.filter(event=event, status=Booking.Status.CONFIRMED).count()
    )
    assert sold == 0
    _assert_seats_invariant(event, msg="seeded TB-2026-001")
