"""Tests for POST /api/events/{event_id}/add-seats (admin only)."""

import uuid
from datetime import timedelta

import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone

from accounts.services import issue_tokens
from events.models import Event


def _make_user(email, role="user"):
    user = get_user_model().objects.create_user(
        email=email, full_name="Test User", password="testpass123"
    )
    if role != "user":
        user.role = role
        user.save(update_fields=["role"])
    return user


def _authed_client(api_client, email, role="user"):
    user = _make_user(email, role=role)
    tokens = issue_tokens(user)
    api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
    return api_client, user


def _make_event(code="ROCK25", days=30, **overrides):
    defaults = {
        "code": code,
        "name": "Rock Night Live",
        "venue": "Town Hall, Bhuj",
        "category": "concert",
        "date_time": timezone.now() + timedelta(days=days),
        "ticket_price": "1500.00",
        "seats_available": 200,
        "total_seats": 200,
    }
    defaults.update(overrides)
    return Event.objects.create(**defaults)


def _error(response):
    return response.data["error"]


@pytest.mark.django_db
def test_admin_can_add_seats(api_client):
    client, _user = _authed_client(api_client, "admin1@example.com", role="admin")
    event = _make_event(seats_available=10, total_seats=10)

    response = client.post(f"/api/events/{event.id}/add-seats", {"seats": 50}, format="json")

    assert response.status_code == 200
    assert response.data["seats_available"] == 60
    assert response.data["total_seats"] == 60
    event.refresh_from_db()
    assert event.seats_available == 60
    assert event.total_seats == 60


@pytest.mark.django_db
def test_add_seats_rejects_zero(api_client):
    client, _user = _authed_client(api_client, "admin2@example.com", role="admin")
    event = _make_event(seats_available=10, total_seats=10)

    response = client.post(f"/api/events/{event.id}/add-seats", {"seats": 0}, format="json")

    assert response.status_code == 400
    assert _error(response)["code"] == "INVALID_SEAT_COUNT"
    event.refresh_from_db()
    assert event.seats_available == 10
    assert event.total_seats == 10


@pytest.mark.django_db
def test_add_seats_rejects_negative(api_client):
    client, _user = _authed_client(api_client, "admin3@example.com", role="admin")
    event = _make_event(seats_available=10, total_seats=10)

    response = client.post(f"/api/events/{event.id}/add-seats", {"seats": -5}, format="json")

    assert response.status_code == 400
    assert _error(response)["code"] == "INVALID_SEAT_COUNT"
    event.refresh_from_db()
    assert event.seats_available == 10


@pytest.mark.django_db
def test_add_seats_rejects_fractional(api_client):
    client, _user = _authed_client(api_client, "admin4@example.com", role="admin")
    event = _make_event(seats_available=10, total_seats=10)

    response = client.post(f"/api/events/{event.id}/add-seats", {"seats": 2.5}, format="json")

    assert response.status_code == 400
    assert _error(response)["code"] == "INVALID_SEAT_COUNT"
    event.refresh_from_db()
    assert event.seats_available == 10


@pytest.mark.django_db
def test_non_admin_add_seats_is_forbidden(api_client):
    client, _user = _authed_client(api_client, "user5@example.com")
    event = _make_event(seats_available=10, total_seats=10)

    response = client.post(f"/api/events/{event.id}/add-seats", {"seats": 10}, format="json")

    assert response.status_code == 403
    assert _error(response)["code"] == "FORBIDDEN"
    event.refresh_from_db()
    assert event.seats_available == 10


@pytest.mark.django_db
def test_add_seats_to_past_event_fails(api_client):
    client, _user = _authed_client(api_client, "admin6@example.com", role="admin")
    event = _make_event(days=-1, seats_available=10, total_seats=10)

    response = client.post(f"/api/events/{event.id}/add-seats", {"seats": 10}, format="json")

    assert response.status_code == 400
    assert _error(response)["code"] == "EVENT_STARTED"
    event.refresh_from_db()
    assert event.seats_available == 10


@pytest.mark.django_db
def test_add_seats_unknown_event_is_404(api_client):
    client, _user = _authed_client(api_client, "admin7@example.com", role="admin")

    response = client.post(f"/api/events/{uuid.uuid4()}/add-seats", {"seats": 10}, format="json")

    assert response.status_code == 404
    assert _error(response)["code"] == "EVENT_NOT_FOUND"


@pytest.mark.django_db
def test_add_seats_allows_booking_after_sold_out(api_client):
    client, user = _authed_client(api_client, "user8@example.com")
    event = _make_event(seats_available=0, total_seats=0)

    response = client.post(f"/api/events/{event.id}/book", {"tickets": 1}, format="json")
    assert response.status_code == 400

    admin, _admin = _authed_client(api_client, "admin8@example.com", role="admin")
    response = admin.post(f"/api/events/{event.id}/add-seats", {"seats": 5}, format="json")
    assert response.status_code == 200

    response = client.post(f"/api/events/{event.id}/book", {"tickets": 1}, format="json")
    assert response.status_code == 201
    event.refresh_from_db()
    assert event.seats_available == 4


def test_add_seats_uses_shared_strict_integer_field():
    """Pin: the seats field is the single shared StrictIntegerField.

    Same rule as the booking tickets field (see test_booking.py): one
    home in ``core.serializers``, not a per-app copy.
    """
    from core.serializers import StrictIntegerField
    from events.serializers import AddSeatsSerializer

    field = AddSeatsSerializer().fields["seats"]
    assert type(field) is StrictIntegerField


@pytest.mark.django_db
def test_add_seats_rejects_boolean_seats(api_client):
    """B8 pin: a JSON boolean is not an integer (StrictIntegerField
    rejects bool), so it must fail with INVALID_SEAT_COUNT."""
    client, _user = _authed_client(api_client, "admin-bool@example.com", role="admin")
    event = _make_event(seats_available=10, total_seats=10)

    response = client.post(f"/api/events/{event.id}/add-seats", {"seats": True}, format="json")

    assert response.status_code == 400
    assert response.data["error"]["code"] == "INVALID_SEAT_COUNT"
    event.refresh_from_db()
    assert event.seats_available == 10
