"""Deep concurrency stress beyond the §4.4 proof (plan §4.4, §5.4, §7, §9 E7).

Domain 4 of the deep test audit. NEW tests only — this file does not
edit production code or any other test file.

Uses ``@pytest.mark.django_db(transaction=True)`` (TransactionTestCase
semantics) against real PostgreSQL, never SQLite: threads must see
committed data and each open their own connection. Each worker builds
its own APIClient and token and closes its connection in a ``finally``
(see test_booking_concurrency.py — leaked sessions block teardown).

THE STRICT EXACTLY-5 RULE: wherever 10 threads race for the last 5
seats, the assertion is exactly 5 successes and exactly 5 failures
with code ``SEATS_UNAVAILABLE``. It is NOT relaxed. ``book_tickets``
has a pre-lock read that raises ``INVALID_TICKET_COUNT`` when a
thread arrives after the seats are already gone, so a slow thread
under load can surface that code instead of ``SEATS_UNAVAILABLE`` —
if that ever happens, the test fails and the run is recorded as a
finding, not as a reason to weaken the assertion.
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
from bookings.services import book_tickets
from core.exceptions import DomainError
from events.services import delete_event, update_event

_counter = [0]


def _uniq(prefix):
    _counter[0] += 1
    return f"{prefix}{_counter[0]}"


def _make_user(email, role="user"):
    user = get_user_model().objects.create_user(
        email=email, full_name="Test User", password="testpass123"
    )
    if role != "user":
        user.role = role
        user.save(update_fields=["role"])
    return user


def _make_event(code, seats_available=5, total_seats=None):
    return Event.objects.create(
        code=code,
        name="Race Night",
        venue="Town Hall, Bhuj",
        category="concert",
        date_time=timezone.now() + timedelta(days=30),
        ticket_price="1500.00",
        seats_available=seats_available,
        total_seats=seats_available if total_seats is None else total_seats,
    )


def _err_code(response):
    if isinstance(response.data, dict):
        error = response.data.get("error")
        if isinstance(error, dict):
            return error.get("code")
    return None


def _book_one(args):
    """Worker: book ``tickets`` as one user. Returns (status, error code)."""
    token, event_id, tickets, barrier = args
    connection.close()
    try:
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        barrier.wait(timeout=60)
        response = client.post(
            f"/api/events/{event_id}/book", {"tickets": tickets}, format="json"
        )
        return response.status_code, _err_code(response)
    finally:
        connection.close()


def _cancel_one(args):
    """Worker: cancel one booking. Returns (status, error code)."""
    token, booking_id, barrier = args
    connection.close()
    try:
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        barrier.wait(timeout=60)
        response = client.post(f"/api/bookings/{booking_id}/cancel", {}, format="json")
        return response.status_code, _err_code(response)
    finally:
        connection.close()


def _add_seats_one(args):
    """Worker: add seats as an admin. Returns (status, error code)."""
    token, event_id, seats, barrier = args
    connection.close()
    try:
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        barrier.wait(timeout=60)
        response = client.post(
            f"/api/events/{event_id}/add-seats", {"seats": seats}, format="json"
        )
        return response.status_code, _err_code(response)
    finally:
        connection.close()


def _create_event_one(args):
    """Worker: create an event with a fixed code as an admin."""
    token, code, barrier = args
    connection.close()
    try:
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        barrier.wait(timeout=60)
        response = client.post(
            "/api/events",
            {
                "code": code,
                "name": "Duel Night",
                "venue": "Town Hall, Bhuj",
                "category": "concert",
                "date_time": (timezone.now() + timedelta(days=30)).isoformat(),
                "ticket_price": "1500.00",
                "seats_available": 100,
            },
            format="json",
        )
        return response.status_code, _err_code(response)
    finally:
        connection.close()


def _run_bookings(event, count, tickets=1):
    """Fire ``count`` parallel bookings of ``tickets`` each at ``event``."""
    tag = _uniq("racer")
    tokens = [
        issue_tokens(_make_user(f"{tag}-{i}@example.com"))["access"] for i in range(count)
    ]
    barrier = threading.Barrier(count)
    args = [(token, event.id, tickets, barrier) for token in tokens]
    with ThreadPoolExecutor(max_workers=count) as pool:
        return list(pool.map(_book_one, args))


def _check_proof(results, count, seats):
    """Strict §4.4 proof assertion: exactly ``seats`` succeed, the rest
    fail with SEATS_UNAVAILABLE — nothing else, no other code."""
    successes = [r for r in results if r[0] == 201]
    failures = [r for r in results if r[0] == 400 and r[1] == "SEATS_UNAVAILABLE"]
    assert len(successes) == seats, f"successes={len(successes)} results={results}"
    assert len(failures) == count - seats, (
        f"SEATS_UNAVAILABLE failures={len(failures)} results={results}"
    )
    assert len(successes) + len(failures) == count, f"unexpected results: {results}"


# ---------------------------------------------------------------------------
# §4.4 proof repeated 20 times
# ---------------------------------------------------------------------------


@pytest.mark.django_db(transaction=True)
def test_proof_repeated_twenty_times():
    """§4.4 proof, 20 consecutive repetitions, fresh event/users each run.

    Per run: 10 threads × 1 ticket on the last 5 seats → exactly 5
    successes, exactly 5 SEATS_UNAVAILABLE, seats 0, exactly 5 booking
    rows. Any deviation in any run fails the test and the per-run table
    in the failure message records which run deviated and how.
    """
    table = []
    for run in range(1, 21):
        event = _make_event(code=_uniq("PROOF"))
        results = _run_bookings(event, count=10)
        successes = sum(1 for r in results if r[0] == 201)
        unavailable = sum(1 for r in results if r[1] == "SEATS_UNAVAILABLE")
        other = [r for r in results if r[0] != 201 and r[1] != "SEATS_UNAVAILABLE"]
        event.refresh_from_db()
        rows = Booking.objects.filter(event=event).count()
        table.append(
            f"run {run:2d}: ok={successes} unavailable={unavailable} "
            f"other={other} seats={event.seats_available} rows={rows}"
        )
        assert successes == 5, f"run {run}: successes={successes}\n" + "\n".join(table)
        assert unavailable == 5, f"run {run}: unavailable={unavailable}\n" + "\n".join(table)
        assert not other, f"run {run}: unexpected codes {other}\n" + "\n".join(table)
        assert event.seats_available == 0, f"run {run}: seats={event.seats_available}"
        assert rows == 5, f"run {run}: booking rows={rows}"
    # The table is the evidence; print it so -s runs show the 20x record.
    print("\n" + "\n".join(table))


# ---------------------------------------------------------------------------
# Higher thread counts
# ---------------------------------------------------------------------------


@pytest.mark.django_db(transaction=True)
def test_twenty_threads_on_last_five_seats():
    event = _make_event(code=_uniq("T20"))
    results = _run_bookings(event, count=20)
    _check_proof(results, count=20, seats=5)
    event.refresh_from_db()
    assert event.seats_available == 0
    assert Booking.objects.filter(event=event).count() == 5


@pytest.mark.django_db(transaction=True)
def test_fifty_threads_on_last_five_seats():
    event = _make_event(code=_uniq("T50"))
    results = _run_bookings(event, count=50)
    _check_proof(results, count=50, seats=5)
    event.refresh_from_db()
    assert event.seats_available == 0
    assert Booking.objects.filter(event=event).count() == 5


@pytest.mark.django_db(transaction=True)
def test_twenty_threads_booking_two_tickets_each_on_ten_seats():
    """20 threads × 2 tickets on 10 seats: exactly 5 succeed, 15 lose,
    seats 0, exactly 5 booking rows of 2 tickets each."""
    event = _make_event(code=_uniq("T2X"), seats_available=10)
    results = _run_bookings(event, count=20, tickets=2)
    _check_proof(results, count=20, seats=5)
    event.refresh_from_db()
    assert event.seats_available == 0
    bookings = Booking.objects.filter(event=event)
    assert bookings.count() == 5
    assert all(b.tickets == 2 for b in bookings)


# ---------------------------------------------------------------------------
# Mixed booking + cancel races
# ---------------------------------------------------------------------------


def _mixed_booking_cancel_iteration():
    """One iteration: a 3-ticket booking exists on a 5-seat event; then
    5 book-1 threads race 1 cancel thread. Returns a dict of outcomes."""
    event = _make_event(code=_uniq("MIX"))
    owner = _make_user(f"{_uniq('mix-owner')}@example.com")
    owner_token = issue_tokens(owner)["access"]
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {owner_token}")
    resp = client.post(f"/api/events/{event.id}/book", {"tickets": 3}, format="json")
    assert resp.status_code == 201, resp.data
    booking_id = resp.data["id"]

    tag = _uniq("mixer")
    book_tokens = [
        issue_tokens(_make_user(f"{tag}-{i}@example.com"))["access"] for i in range(5)
    ]
    barrier = threading.Barrier(6)
    book_args = [(t, event.id, 1, barrier) for t in book_tokens]
    cancel_args = [(owner_token, booking_id, barrier)]
    with ThreadPoolExecutor(max_workers=6) as pool:
        book_futures = [pool.submit(_book_one, a) for a in book_args]
        cancel_future = pool.submit(_cancel_one, cancel_args[0])
        book_results = [f.result() for f in book_futures]
        cancel_result = cancel_future.result()

    event.refresh_from_db()
    confirmed = Booking.objects.filter(event=event, status="confirmed")
    confirmed_tickets = sum(b.tickets for b in confirmed)
    return {
        "book_results": book_results,
        "cancel_result": cancel_result,
        "seats": event.seats_available,
        "confirmed_tickets": confirmed_tickets,
        "booking_rows": Booking.objects.filter(event=event).count(),
    }


@pytest.mark.django_db(transaction=True)
def test_mixed_booking_and_cancel_seats_math_consistent():
    """Booking threads race a cancel thread: the cancel must succeed
    exactly once, seats must never go negative, and the invariant
    seats_available + confirmed tickets == 5 must hold at the end
    (the 3 cancelled tickets are returned exactly once, whatever
    order the threads ran in). Repeated 5x."""
    for iteration in range(5):
        out = _mixed_booking_cancel_iteration()
        assert out["cancel_result"] == (200, None), (
            f"iter {iteration}: cancel={out['cancel_result']}"
        )
        assert out["seats"] >= 0, f"iter {iteration}: negative seats {out}"
        assert out["seats"] + out["confirmed_tickets"] == 5, (
            f"iter {iteration}: seats + confirmed != 5: {out}"
        )
        assert out["booking_rows"] == 1 + sum(
            1 for r in out["book_results"] if r[0] == 201
        ), f"iter {iteration}: row count mismatch: {out}"
        # Every booking failure must be the race code, never anything else.
        bad = [r for r in out["book_results"] if r[0] != 201 and r[1] != "SEATS_UNAVAILABLE"]
        assert not bad, f"iter {iteration}: unexpected booking codes {bad}: {out}"


# ---------------------------------------------------------------------------
# Double-cancel races
# ---------------------------------------------------------------------------


@pytest.mark.django_db(transaction=True)
def test_double_cancel_race_exactly_one_succeeds():
    """Two threads cancel the same 2-ticket booking at once: exactly
    one 200, one 400 BOOKING_ALREADY_CANCELLED, seats returned exactly
    once (5 - 2 + 2 = 5). Repeated 5x with a fresh booking each time."""
    for iteration in range(5):
        event = _make_event(code=_uniq("DC"))
        owner = _make_user(f"{_uniq('dc-owner')}@example.com")
        token = issue_tokens(owner)["access"]
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        resp = client.post(f"/api/events/{event.id}/book", {"tickets": 2}, format="json")
        assert resp.status_code == 201, resp.data
        booking_id = resp.data["id"]

        barrier = threading.Barrier(2)
        args = [(token, booking_id, barrier), (token, booking_id, barrier)]
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(_cancel_one, args))

        assert sorted(r[0] for r in results) == [200, 400], (
            f"iter {iteration}: cancel statuses {results}"
        )
        loser = next(r for r in results if r[0] == 400)
        assert loser[1] == "BOOKING_ALREADY_CANCELLED", (
            f"iter {iteration}: loser code {loser}"
        )
        event.refresh_from_db()
        assert event.seats_available == 5, (
            f"iter {iteration}: seats={event.seats_available} (expected 5: "
            "tickets returned exactly once)"
        )
        booking = Booking.objects.get(pk=booking_id)
        assert booking.status == "cancelled"
        assert Booking.objects.filter(event=event, status="confirmed").count() == 0


# ---------------------------------------------------------------------------
# Cancel-then-rebook races
# ---------------------------------------------------------------------------


@pytest.mark.django_db(transaction=True)
def test_cancel_then_rebook_race_no_oversell():
    """A 5-ticket booking sells the event out; then 1 cancel thread
    races 5 book-1 threads. The freed seats may be re-taken, but the
    invariant seats_available + confirmed tickets == 5 must hold, no
    oversell, no negative seats. Repeated 5x."""
    for iteration in range(5):
        event = _make_event(code=_uniq("CR"))
        owner = _make_user(f"{_uniq('cr-owner')}@example.com")
        owner_token = issue_tokens(owner)["access"]
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {owner_token}")
        resp = client.post(f"/api/events/{event.id}/book", {"tickets": 5}, format="json")
        assert resp.status_code == 201, resp.data
        booking_id = resp.data["id"]
        event.refresh_from_db()
        assert event.seats_available == 0

        tag = _uniq("rebooker")
        book_tokens = [
            issue_tokens(_make_user(f"{tag}-{i}@example.com"))["access"] for i in range(5)
        ]
        barrier = threading.Barrier(6)
        with ThreadPoolExecutor(max_workers=6) as pool:
            book_futures = [
                pool.submit(_book_one, (t, event.id, 1, barrier)) for t in book_tokens
            ]
            cancel_future = pool.submit(_cancel_one, (owner_token, booking_id, barrier))
            book_results = [f.result() for f in book_futures]
            cancel_result = cancel_future.result()

        assert cancel_result == (200, None), (
            f"iter {iteration}: cancel={cancel_result}"
        )
        event.refresh_from_db()
        confirmed = Booking.objects.filter(event=event, status="confirmed")
        confirmed_tickets = sum(b.tickets for b in confirmed)
        assert event.seats_available >= 0, f"iter {iteration}: negative seats"
        assert event.seats_available + confirmed_tickets == 5, (
            f"iter {iteration}: seats({event.seats_available}) + confirmed"
            f"({confirmed_tickets}) != 5; bookings={book_results}"
        )
        assert confirmed_tickets <= 5, f"iter {iteration}: oversold: {confirmed_tickets}"
        bad = [r for r in book_results if r[0] != 201 and r[1] != "SEATS_UNAVAILABLE"]
        assert not bad, f"iter {iteration}: unexpected booking codes {bad}"


# ---------------------------------------------------------------------------
# Concurrent duplicate event-code creation, many threads
# ---------------------------------------------------------------------------


@pytest.mark.django_db(transaction=True)
def test_ten_threads_duplicate_event_code_exactly_one_created():
    """10 admin threads create the same event code at once: exactly one
    201, nine 400 EVENT_CODE_EXISTS, exactly one Event row."""
    code = _uniq("DUEL")
    tag = _uniq("dueller")
    tokens = [
        issue_tokens(_make_user(f"{tag}-{i}@example.com", role="admin"))["access"]
        for i in range(10)
    ]
    barrier = threading.Barrier(10)
    args = [(t, code, barrier) for t in tokens]
    with ThreadPoolExecutor(max_workers=10) as pool:
        results = list(pool.map(_create_event_one, args))

    successes = [r for r in results if r[0] == 201]
    failures = [r for r in results if r[0] == 400 and r[1] == "EVENT_CODE_EXISTS"]
    assert len(successes) == 1, f"successes={len(successes)} results={results}"
    assert len(failures) == 9, f"failures={len(failures)} results={results}"
    assert Event.objects.filter(code=code).count() == 1


# ---------------------------------------------------------------------------
# Concurrent add-seats + booking
# ---------------------------------------------------------------------------


@pytest.mark.django_db(transaction=True)
def test_concurrent_add_seats_and_booking_seats_math_consistent():
    """5 book-1 threads race 3 admin add-10-seats threads on a 5-seat
    event. Final invariant: seats_available + confirmed tickets == 35
    (5 + 3×10) and total_seats == 35. Repeated 3x."""
    for iteration in range(3):
        event = _make_event(code=_uniq("AS"))
        tag = _uniq("adder")
        book_tokens = [
            issue_tokens(_make_user(f"{tag}-b{i}@example.com"))["access"] for i in range(5)
        ]
        admin_tokens = [
            issue_tokens(_make_user(f"{tag}-a{i}@example.com", role="admin"))["access"]
            for i in range(3)
        ]
        barrier = threading.Barrier(8)
        with ThreadPoolExecutor(max_workers=8) as pool:
            book_futures = [
                pool.submit(_book_one, (t, event.id, 1, barrier)) for t in book_tokens
            ]
            add_futures = [
                pool.submit(_add_seats_one, (t, event.id, 10, barrier))
                for t in admin_tokens
            ]
            book_results = [f.result() for f in book_futures]
            add_results = [f.result() for f in add_futures]

        assert all(r[0] == 200 for r in add_results), (
            f"iter {iteration}: add-seats results {add_results}"
        )
        event.refresh_from_db()
        confirmed = Booking.objects.filter(event=event, status="confirmed")
        confirmed_tickets = sum(b.tickets for b in confirmed)
        assert event.seats_available >= 0, f"iter {iteration}: negative seats"
        assert event.seats_available + confirmed_tickets == 35, (
            f"iter {iteration}: seats({event.seats_available}) + confirmed"
            f"({confirmed_tickets}) != 35; bookings={book_results}"
        )
        assert event.total_seats == 35, (
            f"iter {iteration}: total_seats={event.total_seats} (expected 35)"
        )


@pytest.mark.django_db(transaction=True)
def test_concurrent_add_seats_only_no_lost_updates():
    """10 admin threads each add 10 seats at once: total_seats and
    seats_available must both increase by exactly 100 — no lost update."""
    event = _make_event(code=_uniq("ASO"), seats_available=5)
    tag = _uniq("solo-adder")
    tokens = [
        issue_tokens(_make_user(f"{tag}-{i}@example.com", role="admin"))["access"]
        for i in range(10)
    ]
    barrier = threading.Barrier(10)
    args = [(t, event.id, 10, barrier) for t in tokens]
    with ThreadPoolExecutor(max_workers=10) as pool:
        results = list(pool.map(_add_seats_one, args))

    assert all(r[0] == 200 for r in results), f"add-seats results {results}"
    event.refresh_from_db()
    assert event.seats_available == 105, f"seats_available={event.seats_available}"
    assert event.total_seats == 105, f"total_seats={event.total_seats}"


@pytest.mark.django_db(transaction=True)
def test_concurrent_booking_is_not_lost_by_event_update(monkeypatch):
    """An edit based on a stale event cannot overwrite a booking decrement."""
    event = _make_event(code=_uniq("UPDLOCK"))
    user = _make_user(f"{_uniq('update-racer')}@example.com")
    update_reached_save = threading.Event()
    allow_update_save = threading.Event()
    original_save = Event.save

    def pause_update_save(instance, *args, **kwargs):
        if instance.pk == event.pk and instance.name == "Updated after lock":
            update_reached_save.set()
            assert allow_update_save.wait(timeout=5)
        return original_save(instance, *args, **kwargs)

    monkeypatch.setattr(Event, "save", pause_update_save)
    stale = Event.objects.get(pk=event.pk)

    def update():
        connection.close()
        try:
            return update_event(stale, name="Updated after lock")
        finally:
            connection.close()

    def book():
        connection.close()
        try:
            return book_tickets(user=user, event_id=event.pk, tickets=1)
        finally:
            connection.close()

    with ThreadPoolExecutor(max_workers=2) as pool:
        update_future = pool.submit(update)
        assert update_reached_save.wait(timeout=5)
        book_future = pool.submit(book)
        time.sleep(0.1)
        assert not book_future.done(), "booking was not serialized behind the event update"
        allow_update_save.set()
        update_future.result(timeout=5)
        book_future.result(timeout=5)

    event.refresh_from_db()
    assert event.seats_available == 4
    assert event.total_seats == 5
    assert Booking.objects.filter(event=event).count() == 1


@pytest.mark.django_db(transaction=True)
def test_booking_cannot_succeed_while_event_deletion_passes_guard(monkeypatch):
    """Deletion and booking cannot pass each other's checks concurrently."""
    event = _make_event(code=_uniq("DELLOCK"))
    user = _make_user(f"{_uniq('delete-racer')}@example.com")
    delete_reached_sql = threading.Event()
    allow_delete = threading.Event()
    original_delete = Event.delete

    def pause_delete(instance, *args, **kwargs):
        if instance.pk == event.pk:
            delete_reached_sql.set()
            assert allow_delete.wait(timeout=5)
        return original_delete(instance, *args, **kwargs)

    monkeypatch.setattr(Event, "delete", pause_delete)

    def delete():
        connection.close()
        try:
            current = Event.objects.get(pk=event.pk)
            delete_event(current)
        finally:
            connection.close()

    def book():
        connection.close()
        try:
            try:
                book_tickets(user=user, event_id=event.pk, tickets=1)
                return "BOOKED"
            except DomainError as exc:
                return exc.code
        finally:
            connection.close()

    with ThreadPoolExecutor(max_workers=2) as pool:
        delete_future = pool.submit(delete)
        assert delete_reached_sql.wait(timeout=5)
        book_future = pool.submit(book)
        time.sleep(0.1)
        assert not book_future.done(), "booking passed an in-progress event deletion"
        allow_delete.set()
        delete_future.result(timeout=5)
        assert book_future.result(timeout=5) == "EVENT_NOT_FOUND"

    assert not Event.objects.filter(pk=event.pk).exists()
    assert not Booking.objects.filter(event_id=event.pk).exists()
