"""Event update and delete tests (Phase 2, plan §7.2).

All tests hit the real API (DRF APIClient) against the real PostgreSQL
test database. The two delete-guard tests import the Booking model
lazily: it lands with the guarded-delete implementation in commit #21,
so those tests fail with ImportError until then.
"""

import uuid
from datetime import timedelta

import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone

from accounts.services import issue_tokens
from events.models import Event

EVENTS_URL = "/api/events"


def _make_user(email, role="user"):
    user = get_user_model().objects.create_user(
        email=email, full_name="Test User", password="TestPass1"
    )
    if role != "user":
        user.role = role
        user.save(update_fields=["role"])
    return user


def _authed_client(api_client, email, role):
    user = _make_user(email, role)
    tokens = issue_tokens(user)
    api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
    return api_client, user


def _make_event(code="ROCK25", days=30, **overrides):
    data = {
        "code": code,
        "name": "Rock Night Live",
        "venue": "Town Hall, Bhuj",
        "category": "concert",
        "date_time": timezone.now() + timedelta(days=days),
        "ticket_price": "1500.00",
        "seats_available": 200,
        "total_seats": 200,
    }
    data.update(overrides)
    return Event.objects.create(**data)


def _update_payload(event, **overrides):
    data = {
        "code": event.code,
        "name": event.name,
        "venue": event.venue,
        "category": event.category,
        "date_time": (timezone.now() + timedelta(days=30)).isoformat(),
        "ticket_price": str(event.ticket_price),
        "seats_available": event.seats_available,
    }
    data.update(overrides)
    return data


def _error(response):
    assert hasattr(response, "data"), "expected a JSON error envelope"
    return response.data["error"]


def _make_booking(event, user, status="confirmed"):
    from bookings.models import Booking

    event.refresh_from_db()  # ticket_price is a Decimal only after reload
    return Booking.objects.create(
        user=user,
        event=event,
        tickets=2,
        total_price=event.ticket_price * 2,
        status=status,
    )


@pytest.mark.django_db
def test_admin_can_update_event(api_client):
    client, _ = _authed_client(api_client, "admin@example.com", "admin")
    event = _make_event()

    response = client.put(
        f"{EVENTS_URL}/{event.id}",
        _update_payload(
            event, name="Rock Night Reloaded", venue="New Hall", ticket_price="1750.00"
        ),
        format="json",
    )

    assert response.status_code == 200
    assert response.data["name"] == "Rock Night Reloaded"
    assert response.data["venue"] == "New Hall"
    assert response.data["ticket_price"] == "1750.00"
    assert response.data["code"] == "ROCK25"
    event.refresh_from_db()
    assert event.name == "Rock Night Reloaded"


@pytest.mark.django_db
def test_update_rejects_duplicate_code(api_client):
    client, _ = _authed_client(api_client, "admin@example.com", "admin")
    _make_event("ROCK25")
    other = _make_event("JAZZ26", name="Jazz Evening")

    response = client.put(
        f"{EVENTS_URL}/{other.id}",
        _update_payload(other, code="ROCK25"),
        format="json",
    )

    assert response.status_code == 400
    assert _error(response)["code"] == "EVENT_CODE_EXISTS"
    other.refresh_from_db()
    assert other.code == "JAZZ26"


@pytest.mark.django_db
def test_update_allows_unchanged_code(api_client):
    client, _ = _authed_client(api_client, "admin@example.com", "admin")
    event = _make_event()

    response = client.put(
        f"{EVENTS_URL}/{event.id}",
        _update_payload(event, name="Same Code, New Name"),
        format="json",
    )

    assert response.status_code == 200
    assert response.data["code"] == "ROCK25"


@pytest.mark.django_db
def test_update_moves_total_seats_by_seats_available_delta(api_client):
    client, _ = _authed_client(api_client, "admin@example.com", "admin")
    # 2 seats already sold: total 200, available 198.
    event = _make_event(seats_available=198, total_seats=200)
    owner = _make_user("owner@example.com")
    _make_booking(event, owner, status="confirmed")

    response = client.put(
        f"{EVENTS_URL}/{event.id}",
        _update_payload(event, seats_available=250, expected_seats_available=198),
        format="json",
    )

    assert response.status_code == 200
    assert response.data["seats_available"] == 250
    # Delta +52 moves total_seats by the same amount; sold stays 2.
    assert response.data["total_seats"] == 252
    assert response.data["total_seats"] - response.data["seats_available"] == 2
    event.refresh_from_db()
    assert event.seats_available == 250
    assert event.total_seats == 252


@pytest.mark.django_db
def test_update_keeps_concurrent_sales_when_admin_leaves_inventory_unchanged(api_client):
    client, _ = _authed_client(api_client, "admin@example.com", "admin")
    event = _make_event(seats_available=10, total_seats=10)
    # The edit page was loaded at 10, then two tickets sold before its PUT.
    event.seats_available = 8
    event.total_seats = 10
    event.save(update_fields=["seats_available", "total_seats"])

    response = client.put(
        f"{EVENTS_URL}/{event.id}",
        _update_payload(
            event,
            venue="Updated venue",
            seats_available=10,
            expected_seats_available=10,
        ),
        format="json",
    )

    assert response.status_code == 200
    assert response.data["seats_available"] == 8
    assert response.data["total_seats"] == 10
    event.refresh_from_db()
    assert event.venue == "Updated venue"
    assert event.seats_available == 8


@pytest.mark.django_db
def test_update_conflicts_when_admin_changes_inventory_after_concurrent_sale(api_client):
    client, _ = _authed_client(api_client, "admin@example.com", "admin")
    event = _make_event(seats_available=10, total_seats=10)
    event.seats_available = 8
    event.total_seats = 10
    event.save(update_fields=["seats_available", "total_seats"])

    response = client.put(
        f"{EVENTS_URL}/{event.id}",
        _update_payload(
            event,
            venue="Must not be saved",
            seats_available=6,
            expected_seats_available=10,
        ),
        format="json",
    )

    assert response.status_code == 409
    assert _error(response)["code"] == "INVENTORY_CHANGED"
    assert "reload" in _error(response)["message"].lower()
    event.refresh_from_db()
    assert event.venue == "Town Hall, Bhuj"
    assert event.seats_available == 8
    assert event.total_seats == 10


@pytest.mark.django_db
def test_update_rejects_past_date(api_client):
    client, _ = _authed_client(api_client, "admin@example.com", "admin")
    event = _make_event()

    response = client.put(
        f"{EVENTS_URL}/{event.id}",
        _update_payload(event, date_time=(timezone.now() - timedelta(days=1)).isoformat()),
        format="json",
    )

    assert response.status_code == 400
    assert _error(response)["code"] == "INVALID_DATE"


@pytest.mark.django_db
def test_update_rejects_negative_price(api_client):
    client, _ = _authed_client(api_client, "admin@example.com", "admin")
    event = _make_event()

    response = client.put(
        f"{EVENTS_URL}/{event.id}",
        _update_payload(event, ticket_price="-10.00"),
        format="json",
    )

    assert response.status_code == 400
    assert _error(response)["code"] == "VALIDATION_ERROR"
    assert "ticket_price" in _error(response)["details"]


@pytest.mark.django_db
def test_non_admin_update_is_forbidden(api_client):
    client, _ = _authed_client(api_client, "user@example.com", "user")
    event = _make_event()

    response = client.put(
        f"{EVENTS_URL}/{event.id}", _update_payload(event, name="Nope"), format="json"
    )

    assert response.status_code == 403
    assert _error(response)["code"] == "FORBIDDEN"
    event.refresh_from_db()
    assert event.name == "Rock Night Live"


@pytest.mark.django_db
def test_update_unknown_id_is_404(api_client):
    client, _ = _authed_client(api_client, "admin@example.com", "admin")
    event = _make_event()

    response = client.put(f"{EVENTS_URL}/{uuid.uuid4()}", _update_payload(event), format="json")

    assert response.status_code == 404
    assert _error(response)["code"] == "EVENT_NOT_FOUND"


@pytest.mark.django_db
def test_admin_can_delete_event_without_bookings(api_client):
    client, _ = _authed_client(api_client, "admin@example.com", "admin")
    event = _make_event()

    response = client.delete(f"{EVENTS_URL}/{event.id}")

    assert response.status_code == 204
    assert not Event.objects.filter(id=event.id).exists()


@pytest.mark.django_db
def test_delete_blocked_when_confirmed_bookings_exist(api_client):
    client, admin = _authed_client(api_client, "admin@example.com", "admin")
    event = _make_event()
    owner = _make_user("owner@example.com")
    booking = _make_booking(event, owner, status="confirmed")

    response = client.delete(f"{EVENTS_URL}/{event.id}")

    assert response.status_code == 400
    assert _error(response)["code"] == "HAS_CONFIRMED_BOOKINGS"
    assert _error(response)["message"] == (
        "This event has confirmed bookings and cannot be deleted."
    )
    assert Event.objects.filter(id=event.id).exists()
    from bookings.models import Booking

    assert Booking.objects.filter(id=booking.id).exists()


@pytest.mark.django_db
def test_delete_allowed_when_only_cancelled_bookings_exist(api_client):
    client, _ = _authed_client(api_client, "admin@example.com", "admin")
    event = _make_event()
    owner = _make_user("owner@example.com")
    _make_booking(event, owner, status="cancelled")

    response = client.delete(f"{EVENTS_URL}/{event.id}")

    assert response.status_code == 204
    assert not Event.objects.filter(id=event.id).exists()


@pytest.mark.django_db
def test_non_admin_delete_is_forbidden(api_client):
    client, _ = _authed_client(api_client, "user@example.com", "user")
    event = _make_event()

    response = client.delete(f"{EVENTS_URL}/{event.id}")

    assert response.status_code == 403
    assert _error(response)["code"] == "FORBIDDEN"
    assert Event.objects.filter(id=event.id).exists()


@pytest.mark.django_db
def test_delete_unknown_id_is_404(api_client):
    client, _ = _authed_client(api_client, "admin@example.com", "admin")

    response = client.delete(f"{EVENTS_URL}/{uuid.uuid4()}")

    assert response.status_code == 404
    assert _error(response)["code"] == "EVENT_NOT_FOUND"
