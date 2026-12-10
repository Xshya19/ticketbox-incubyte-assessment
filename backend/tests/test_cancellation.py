"""Tests for POST /api/bookings/{id}/cancel and GET /api/bookings/me."""

import uuid
from datetime import timedelta

import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone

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


def _book(client, event, tickets=2):
    response = client.post(f"/api/events/{event.id}/book", {"tickets": tickets}, format="json")
    assert response.status_code == 201
    return response.data["id"]


def _error(response):
    return response.data["error"]


@pytest.mark.django_db
def test_owner_can_cancel_before_event_starts(api_client):
    client, _user = _authed_client(api_client, "owner1@example.com")
    event = _make_event()
    booking_id = _book(client, event, tickets=2)

    response = client.post(f"/api/bookings/{booking_id}/cancel", {}, format="json")

    assert response.status_code == 200
    assert response.data["status"] == "cancelled"
    assert response.data["cancelled_at"] is not None
    assert response.data["can_cancel"] is False


@pytest.mark.django_db
def test_cancel_returns_tickets_to_seats_available(api_client):
    client, _user = _authed_client(api_client, "owner2@example.com")
    event = _make_event(seats_available=5, total_seats=5)
    booking_id = _book(client, event, tickets=2)
    event.refresh_from_db()
    assert event.seats_available == 3

    response = client.post(f"/api/bookings/{booking_id}/cancel", {}, format="json")

    assert response.status_code == 200
    event.refresh_from_db()
    assert event.seats_available == 5


@pytest.mark.django_db
def test_cancel_twice_fails(api_client):
    client, _user = _authed_client(api_client, "owner3@example.com")
    event = _make_event(seats_available=5, total_seats=5)
    booking_id = _book(client, event, tickets=2)

    assert client.post(f"/api/bookings/{booking_id}/cancel", {}, format="json").status_code == 200
    response = client.post(f"/api/bookings/{booking_id}/cancel", {}, format="json")

    assert response.status_code == 400
    assert _error(response)["code"] == "BOOKING_ALREADY_CANCELLED"
    event.refresh_from_db()
    assert event.seats_available == 5


@pytest.mark.django_db
def test_non_owner_cancel_is_forbidden(api_client):
    client_a, _a = _authed_client(api_client, "owner4a@example.com")
    event = _make_event(seats_available=5, total_seats=5)
    booking_id = _book(client_a, event, tickets=2)
    client_b, _b = _authed_client(api_client, "owner4b@example.com")

    response = client_b.post(f"/api/bookings/{booking_id}/cancel", {}, format="json")

    assert response.status_code == 403
    assert _error(response)["code"] == "NOT_BOOKING_OWNER"
    assert Booking.objects.get(id=booking_id).status == "confirmed"
    event.refresh_from_db()
    assert event.seats_available == 3


@pytest.mark.django_db
def test_cancel_after_event_started_fails(api_client):
    client, _user = _authed_client(api_client, "owner5@example.com")
    event = _make_event(seats_available=5, total_seats=5)
    booking_id = _book(client, event, tickets=2)
    Event.objects.filter(id=event.id).update(date_time=timezone.now() - timedelta(days=1))

    response = client.post(f"/api/bookings/{booking_id}/cancel", {}, format="json")

    assert response.status_code == 400
    assert _error(response)["code"] == "EVENT_STARTED"
    assert Booking.objects.get(id=booking_id).status == "confirmed"


@pytest.mark.django_db
def test_cancel_unknown_booking_is_404(api_client):
    client, _user = _authed_client(api_client, "owner6@example.com")

    response = client.post(f"/api/bookings/{uuid.uuid4()}/cancel", {}, format="json")

    assert response.status_code == 404
    assert _error(response)["code"] == "BOOKING_NOT_FOUND"


@pytest.mark.django_db
def test_cancel_requires_auth(api_client):
    response = api_client.post(f"/api/bookings/{uuid.uuid4()}/cancel", {}, format="json")

    assert response.status_code == 401
    assert _error(response)["code"] == "INVALID_TOKEN"


@pytest.mark.django_db
def test_cancelled_booking_appears_in_my_bookings_as_cancelled(api_client):
    client, _user = _authed_client(api_client, "owner8@example.com")
    event = _make_event()
    booking_id = _book(client, event, tickets=2)

    assert client.post(f"/api/bookings/{booking_id}/cancel", {}, format="json").status_code == 200

    response = client.get("/api/bookings/me")

    assert response.status_code == 200
    mine = {b["id"]: b for b in response.data["results"]}
    assert mine[str(booking_id)]["status"] == "cancelled"
