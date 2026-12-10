"""Tests for POST /api/events/{event_id}/book."""

import uuid
from datetime import datetime, timedelta
from decimal import Decimal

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


def _error(response):
    return response.data["error"]


@pytest.mark.django_db
def test_booking_succeeds_and_decreases_seats(api_client):
    client, _user = _authed_client(api_client, "booker1@example.com")
    event = _make_event(seats_available=5, total_seats=5)
    url = f"/api/events/{event.id}/book"

    response = client.post(url, {"tickets": 2}, format="json")

    assert response.status_code == 201
    event.refresh_from_db()
    assert event.seats_available == 3


@pytest.mark.django_db
def test_booking_returns_201_with_booking_shape(api_client):
    client, _user = _authed_client(api_client, "booker2@example.com")
    event = _make_event()
    event.refresh_from_db()
    url = f"/api/events/{event.id}/book"

    response = client.post(url, {"tickets": 2}, format="json")

    assert response.status_code == 201
    data = response.data
    assert str(uuid.UUID(str(data["id"]))) == str(data["id"])
    assert data["event"]["id"] == str(event.id)
    assert data["event"]["code"] == "ROCK25"
    assert data["event"]["name"] == "Rock Night Live"
    assert data["event"]["venue"] == "Town Hall, Bhuj"
    assert (
        datetime.fromisoformat(data["event"]["date_time"].replace("Z", "+00:00")) == event.date_time
    )
    assert data["tickets"] == 2
    assert data["total_price"] == "3000.00"
    assert data["status"] == "confirmed"
    assert data["booked_at"] is not None
    assert data["cancelled_at"] is None
    assert data["can_cancel"] is True


@pytest.mark.django_db
def test_booking_total_price_is_price_times_tickets(api_client):
    client, _user = _authed_client(api_client, "booker3@example.com")
    event = _make_event(ticket_price="1500.00")
    url = f"/api/events/{event.id}/book"

    response = client.post(url, {"tickets": 3}, format="json")

    assert response.status_code == 201
    assert response.data["total_price"] == "4500.00"


@pytest.mark.django_db
def test_booking_total_price_is_snapshotted(api_client):
    client, _user = _authed_client(api_client, "booker4@example.com")
    event = _make_event(ticket_price="1500.00")
    url = f"/api/events/{event.id}/book"

    response = client.post(url, {"tickets": 2}, format="json")

    assert response.status_code == 201
    booking_id = response.data["id"]
    event.ticket_price = Decimal("9999.00")
    event.save(update_fields=["ticket_price"])

    booking = Booking.objects.get(id=booking_id)
    assert booking.total_price == Decimal("3000.00")


@pytest.mark.django_db
def test_booking_exactly_remaining_seats_succeeds_and_sells_out(api_client):
    client, _user = _authed_client(api_client, "booker5@example.com")
    event = _make_event(seats_available=2, total_seats=2)
    url = f"/api/events/{event.id}/book"

    response = client.post(url, {"tickets": 2}, format="json")

    assert response.status_code == 201
    event.refresh_from_db()
    assert event.seats_available == 0
    assert event.is_sold_out is True


@pytest.mark.django_db
def test_booking_one_more_than_remaining_fails(api_client):
    client, _user = _authed_client(api_client, "booker6@example.com")
    event = _make_event(seats_available=2, total_seats=2)
    url = f"/api/events/{event.id}/book"

    response = client.post(url, {"tickets": 3}, format="json")

    assert response.status_code == 400
    assert response.data["error"]["code"] == "INVALID_TICKET_COUNT"
    assert _error(response)["code"] == "INVALID_TICKET_COUNT"
    event.refresh_from_db()
    assert event.seats_available == 2


@pytest.mark.django_db
def test_booking_rejects_zero_tickets(api_client):
    client, _user = _authed_client(api_client, "booker7@example.com")
    event = _make_event(seats_available=5, total_seats=5)
    url = f"/api/events/{event.id}/book"

    response = client.post(url, {"tickets": 0}, format="json")

    assert response.status_code == 400
    assert response.data["error"]["code"] == "INVALID_TICKET_COUNT"
    event.refresh_from_db()
    assert event.seats_available == 5


@pytest.mark.django_db
def test_booking_rejects_negative_tickets(api_client):
    client, _user = _authed_client(api_client, "booker8@example.com")
    event = _make_event(seats_available=5, total_seats=5)
    url = f"/api/events/{event.id}/book"

    response = client.post(url, {"tickets": -1}, format="json")

    assert response.status_code == 400
    assert response.data["error"]["code"] == "INVALID_TICKET_COUNT"
    event.refresh_from_db()
    assert event.seats_available == 5


@pytest.mark.django_db
def test_booking_rejects_fractional_tickets(api_client):
    client, _user = _authed_client(api_client, "booker9@example.com")
    event = _make_event(seats_available=5, total_seats=5)
    url = f"/api/events/{event.id}/book"

    response = client.post(url, {"tickets": 2.5}, format="json")

    assert response.status_code == 400
    assert response.data["error"]["code"] == "INVALID_TICKET_COUNT"
    event.refresh_from_db()
    assert event.seats_available == 5


@pytest.mark.django_db
def test_booking_rejects_string_tickets(api_client):
    client, _user = _authed_client(api_client, "booker10@example.com")
    event = _make_event(seats_available=5, total_seats=5)
    url = f"/api/events/{event.id}/book"

    response = client.post(url, {"tickets": "2"}, format="json")

    assert response.status_code == 400
    assert response.data["error"]["code"] == "INVALID_TICKET_COUNT"
    event.refresh_from_db()
    assert event.seats_available == 5


@pytest.mark.django_db
def test_booking_rejects_missing_tickets(api_client):
    client, _user = _authed_client(api_client, "booker11@example.com")
    event = _make_event(seats_available=5, total_seats=5)
    url = f"/api/events/{event.id}/book"

    response = client.post(url, {}, format="json")

    assert response.status_code == 400
    assert response.data["error"]["code"] == "INVALID_TICKET_COUNT"
    event.refresh_from_db()
    assert event.seats_available == 5


@pytest.mark.django_db
def test_failed_booking_does_not_change_seats(api_client):
    client, _user = _authed_client(api_client, "booker12@example.com")
    event = _make_event(seats_available=4, total_seats=4)
    url = f"/api/events/{event.id}/book"

    response = client.post(url, {"tickets": 0}, format="json")

    assert response.status_code == 400
    assert response.data["error"]["code"] == "INVALID_TICKET_COUNT"
    event.refresh_from_db()
    assert event.seats_available == 4

    response = client.post(url, {"tickets": 5}, format="json")

    assert response.status_code == 400
    assert response.data["error"]["code"] == "INVALID_TICKET_COUNT"
    event.refresh_from_db()
    assert event.seats_available == 4


@pytest.mark.django_db
def test_booking_unknown_event_is_404(api_client):
    client, _user = _authed_client(api_client, "booker13@example.com")
    url = f"/api/events/{uuid.uuid4()}/book"

    response = client.post(url, {"tickets": 1}, format="json")

    assert response.status_code == 404
    assert response.data["error"]["code"] == "EVENT_NOT_FOUND"


@pytest.mark.django_db
def test_booking_requires_auth(api_client):
    event = _make_event()
    url = f"/api/events/{event.id}/book"

    response = api_client.post(url, {"tickets": 1}, format="json")

    assert response.status_code == 401
    assert response.data["error"]["code"] == "INVALID_TOKEN"


@pytest.mark.django_db
def test_booking_stores_user_event_tickets_status_and_time(api_client):
    client, user = _authed_client(api_client, "booker15@example.com")
    event = _make_event(ticket_price="1500.00")
    url = f"/api/events/{event.id}/book"

    response = client.post(url, {"tickets": 2}, format="json")

    assert response.status_code == 201
    # ticket_price is a Decimal only after reload (str "1500.00" until then).
    event.refresh_from_db()
    booking = Booking.objects.get(id=response.data["id"])
    assert booking.user == user
    assert booking.event == event
    assert booking.tickets == 2
    assert booking.total_price == event.ticket_price * 2
    assert booking.status == "confirmed"
    assert booking.booked_at is not None


@pytest.mark.django_db
def test_booking_past_event_fails(api_client):
    client, _user = _authed_client(api_client, "booker16@example.com")
    event = _make_event(days=-1, seats_available=5, total_seats=5)
    url = f"/api/events/{event.id}/book"

    response = client.post(url, {"tickets": 1}, format="json")

    assert response.status_code == 400
    assert response.data["error"]["code"] == "EVENT_STARTED"
    event.refresh_from_db()
    assert event.seats_available == 5


@pytest.mark.django_db
def test_booking_sold_out_event_fails(api_client):
    client, _user = _authed_client(api_client, "booker17@example.com")
    event = _make_event(seats_available=0, total_seats=0)
    url = f"/api/events/{event.id}/book"

    response = client.post(url, {"tickets": 1}, format="json")

    assert response.status_code == 400
    assert response.data["error"]["code"] == "INVALID_TICKET_COUNT"
    assert "sold out" in response.data["error"]["message"].lower()
    event.refresh_from_db()
    assert event.seats_available == 0


def test_book_tickets_uses_shared_strict_integer_field():
    """Pin: the tickets field is the single shared StrictIntegerField.

    The strict-int rule must have one home (``core.serializers``) so a
    future bool/float edge-case fix cannot land in one app only.
    """
    from bookings.serializers import BookTicketsSerializer
    from core.serializers import StrictIntegerField

    field = BookTicketsSerializer().fields["tickets"]
    assert type(field) is StrictIntegerField


@pytest.mark.django_db
def test_booking_rejects_boolean_tickets(api_client):
    """B8 pin: a JSON boolean is not an integer (StrictIntegerField
    rejects bool via `type(data) is int`), so it must fail with
    INVALID_TICKET_COUNT, not book a seat."""
    client, _user = _authed_client(api_client, "booker-bool@example.com")
    event = _make_event(seats_available=5, total_seats=5)
    url = f"/api/events/{event.id}/book"

    response = client.post(url, {"tickets": True}, format="json")

    assert response.status_code == 400
    assert response.data["error"]["code"] == "INVALID_TICKET_COUNT"
    event.refresh_from_db()
    assert event.seats_available == 5


@pytest.mark.django_db
def test_book_tickets_locked_fetch_missing_event_is_404(api_client):
    """B3 pin: the event is deleted between the pre-lock read and the
    locked fetch. Unreachable via the API (the pre-lock read 404s
    first), so the locked `get` is mocked to raise DoesNotExist — and
    ONLY here is a mock acceptable, for exactly that reason. The
    service must map it to 404 EVENT_NOT_FOUND, not a 500.
    """
    from unittest import mock

    from bookings.services import book_tickets
    from core.exceptions import DomainError

    client, user = _authed_client(api_client, "booker-lock@example.com")
    event = _make_event(seats_available=5, total_seats=5)

    # Patch only the manager's select_for_update (not the whole Event
    # class: the service's `except Event.DoesNotExist` needs the real
    # class object to catch against).
    locked = mock.MagicMock()
    locked.get.side_effect = Event.DoesNotExist
    with mock.patch.object(Event.objects, "select_for_update", return_value=locked):
        with pytest.raises(DomainError) as exc_info:
            book_tickets(user=user, event_id=event.id, tickets=1)

    assert exc_info.value.code == "EVENT_NOT_FOUND"
    assert exc_info.value.status_code == 404
