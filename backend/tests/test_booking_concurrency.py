"""Concurrency tests for booking (plan §4.4 proof, §7.2).

Uses ``@pytest.mark.django_db(transaction=True)`` (not plain
``django_db``): a plain test wraps everything in one transaction,
which hides real concurrency — the threads must see committed data
and each open their own connection. Runs against real PostgreSQL,
never SQLite. Each thread builds its own APIClient and token.
"""

import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import pytest
from django.contrib.auth import get_user_model
from django.db import connection, transaction
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.services import issue_tokens
from bookings.models import Booking
from events.models import Event


def _make_user(email, role="user"):
    user = get_user_model().objects.create_user(
        email=email, full_name="Test User", password="testpass123"
    )
    if role != "user":
        user.role = role
        user.save(update_fields=["role"])
    return user


def _make_event(code="RACE25", seats_available=5, total_seats=5):
    return Event.objects.create(
        code=code,
        name="Race Night",
        venue="Town Hall, Bhuj",
        category="concert",
        date_time=timezone.now() + timedelta(days=30),
        ticket_price="1500.00",
        seats_available=seats_available,
        total_seats=total_seats,
    )


def _book_one(args):
    """Worker: book 1 ticket as one user. Returns (status, error code).

    The connection is closed in a ``finally``: without it each thread
    leaves its PostgreSQL session open and pytest-django cannot drop
    the test database at teardown (``database is being accessed by
    other users`` warning).
    """
    token, event_id, barrier = args
    connection.close()
    try:
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        barrier.wait(timeout=30)
        response = client.post(f"/api/events/{event_id}/book", {"tickets": 1}, format="json")
        code = None
        if isinstance(response.data, dict):
            error = response.data.get("error")
            if isinstance(error, dict):
                code = error.get("code")
        return response.status_code, code
    finally:
        connection.close()


def _run_parallel_bookings(event, count=10):
    """Fire ``count`` parallel 1-ticket bookings at ``event``."""
    tokens = [issue_tokens(_make_user(f"racer{i}@example.com"))["access"] for i in range(count)]
    barrier = threading.Barrier(count)
    args = [(token, event.id, barrier) for token in tokens]
    with ThreadPoolExecutor(max_workers=count) as pool:
        return list(pool.map(_book_one, args))


@pytest.mark.django_db(transaction=True)
def test_ten_parallel_bookings_for_five_seats_exactly_five_succeed():
    event = _make_event()

    results = _run_parallel_bookings(event, count=10)

    successes = [r for r in results if r[0] == 201]
    # A worker can reach its first read after the other five have booked the seats.
    # The synchronized test in test_deep_concurrency pins the lock-loser code.
    failures = [
        r for r in results if r[0] == 400 and r[1] in {"SEATS_UNAVAILABLE", "INVALID_TICKET_COUNT"}
    ]
    assert len(successes) == 5
    assert len(failures) == 5
    event.refresh_from_db()
    assert event.seats_available == 0


@pytest.mark.django_db(transaction=True)
def test_parallel_bookings_never_produce_negative_seats():
    event = _make_event(code="RACE26")

    _run_parallel_bookings(event, count=10)

    event.refresh_from_db()
    assert event.seats_available == 0
    assert event.seats_available >= 0
    assert Booking.objects.filter(event=event).count() <= 5


@pytest.mark.django_db(transaction=True)
def test_parallel_bookings_create_exactly_five_booking_rows():
    event = _make_event(code="RACE27")

    _run_parallel_bookings(event, count=10)

    bookings = Booking.objects.filter(event=event)
    assert bookings.count() == 5
    assert all(b.status == "confirmed" for b in bookings)


def _create_duplicate_event(args):
    """Worker: create an event with code DUEL25 as an admin.

    The connection is closed in a ``finally`` (see ``_book_one``):
    without it the thread's PostgreSQL session leaks past teardown.
    """
    token, barrier = args
    connection.close()
    try:
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        barrier.wait(timeout=30)
        return client.post(
            "/api/events",
            {
                "code": "DUEL25",
                "name": "Duel Night",
                "venue": "Town Hall, Bhuj",
                "category": "concert",
                "date_time": (timezone.now() + timedelta(days=30)).isoformat(),
                "ticket_price": "1500.00",
                "seats_available": 100,
            },
            format="json",
        )
    finally:
        connection.close()


@pytest.mark.django_db(transaction=True)
def test_concurrent_duplicate_event_code_creates_only_one_event():
    tokens = [
        issue_tokens(_make_user(f"dueller{i}@example.com", role="admin"))["access"]
        for i in range(2)
    ]
    barrier = threading.Barrier(2)
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(_create_duplicate_event, [(t, barrier) for t in tokens]))

    statuses = sorted(r.status_code for r in responses)
    assert statuses == [201, 400]
    loser = next(r for r in responses if r.status_code == 400)
    assert loser.data["error"]["code"] == "EVENT_CODE_EXISTS"
    assert Event.objects.filter(code="DUEL25").count() == 1


@pytest.mark.django_db(transaction=True)
def test_parallel_bookings_leave_no_open_database_sessions():
    """Pin: worker threads close their connections (fix-round finding 3).

    Before the fix, each worker thread left its PostgreSQL session
    open, so pytest-django could not drop ``ticketbox_test`` at
    teardown (``OperationalError: database is being accessed by other
    users`` warning). After the fix the only session left is this
    test's own connection.
    """
    event = _make_event(code="RACE28")

    _run_parallel_bookings(event, count=10)

    with connection.cursor() as cursor:
        cursor.execute(
            "SELECT count(*) FROM pg_stat_activity "
            "WHERE datname = current_database() AND pid <> pg_backend_pid()"
        )
        (other_sessions,) = cursor.fetchone()
    assert other_sessions == 0


def _hold_uncommitted_event(code, ready):
    """Holder thread: insert an event but keep the transaction open.

    The row stays invisible to other connections (read committed)
    until this thread commits, so a concurrent service call passes
    its pre-check and then blocks on the unique index — the only
    mock-free way to reach the ``IntegrityError`` backstops in
    ``events/services.py`` deterministically.
    """
    connection.close()
    try:
        with transaction.atomic():
            Event.objects.create(
                code=code,
                name="Held Event",
                venue="Town Hall, Bhuj",
                category="concert",
                date_time=timezone.now() + timedelta(days=30),
                ticket_price="1500.00",
                seats_available=10,
                total_seats=10,
            )
            ready.set()
            # Give the main thread time to reach its INSERT/UPDATE
            # and block on this row before the commit releases it.
            time.sleep(2)
    finally:
        connection.close()


@pytest.mark.django_db(transaction=True)
def test_create_event_backstop_hit_by_concurrent_uncommitted_duplicate():
    """Pin: the create-event IntegrityError backstop (services.py:68-70).

    The API duplicate-code test only reaches the backstop when both
    threads happen to pass the pre-check first, so its coverage is
    run-to-run flaky. Holding the duplicate row uncommitted forces
    the backstop every run, mock-free.
    """
    from core.exceptions import DomainError
    from events.services import create_event

    admin = _make_user("backstop-admin@example.com", role="admin")
    ready = threading.Event()
    holder = threading.Thread(target=_hold_uncommitted_event, args=("BACKSTOP25", ready))
    holder.start()
    assert ready.wait(timeout=10)

    with pytest.raises(DomainError) as excinfo:
        create_event(
            admin=admin,
            code="BACKSTOP25",
            name="Backstop Night",
            venue="Town Hall, Bhuj",
            category="concert",
            date_time=timezone.now() + timedelta(days=30),
            ticket_price="1500.00",
            seats_available=10,
        )
    assert excinfo.value.code == "EVENT_CODE_EXISTS"
    holder.join(timeout=10)
    assert Event.objects.filter(code="BACKSTOP25").count() == 1


@pytest.mark.django_db(transaction=True)
def test_update_event_backstop_hit_by_concurrent_uncommitted_duplicate():
    """Pin: the update-event IntegrityError backstop (services.py:160-161).

    Same uncommitted-row trick as the create backstop: the pre-check
    cannot see the holder's row, so ``update_event`` proceeds to
    ``save()`` and the unique constraint fires instead.
    """
    from core.exceptions import DomainError
    from events.services import update_event

    event = _make_event(code="UPD25")
    ready = threading.Event()
    holder = threading.Thread(target=_hold_uncommitted_event, args=("UPD26", ready))
    holder.start()
    assert ready.wait(timeout=10)

    with pytest.raises(DomainError) as excinfo:
        update_event(event, code="UPD26")
    assert excinfo.value.code == "EVENT_CODE_EXISTS"
    holder.join(timeout=10)
    event.refresh_from_db()
    assert event.code == "UPD25"
