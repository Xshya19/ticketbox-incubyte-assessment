"""Tests for POST /api/events/{event_id}/book."""

import json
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


@pytest.mark.django_db
def test_booking_preserves_trimmed_unicode_attendee_name(api_client):
    client, _user = _authed_client(api_client, "named-booking@example.com")
    event = _make_event()
    response = client.post(
        f"/api/events/{event.id}/book",
        {"tickets": 2, "attendee_name": "  Zoë 李-Santos  "},
        format="json",
    )

    assert response.status_code == 201
    assert response.data.get("attendee_name") == "Zoë 李-Santos"
    booking = Booking.objects.get(pk=response.data["id"])
    assert booking.attendee_name == "Zoë 李-Santos"
    own_bookings = client.get("/api/bookings/me")
    assert own_bookings.data["results"][0]["attendee_name"] == "Zoë 李-Santos"
    cancelled = client.post(f"/api/bookings/{booking.pk}/cancel")
    assert cancelled.data["attendee_name"] == "Zoë 李-Santos"


@pytest.mark.django_db
def test_tickets_only_booking_snapshots_the_account_name(api_client):
    client, user = _authed_client(api_client, "legacy-booking@example.com")
    event = _make_event()
    response = client.post(f"/api/events/{event.id}/book", {"tickets": 1}, format="json")

    assert response.status_code == 201
    assert response.data.get("attendee_name") == "Test User"
    user.full_name = "Renamed User"
    user.save(update_fields=["full_name"])
    own_bookings = client.get("/api/bookings/me")
    assert own_bookings.data["results"][0]["attendee_name"] == "Test User"


@pytest.mark.django_db
@pytest.mark.parametrize(
    "name",
    [" ", None, 123, "a" * 151, "Zoë\n", "Jo\u0085Smith", "Jo\u2028Smith", "A\x00B", "A\ud800B"],
)
def test_invalid_attendee_name_does_not_book_or_consume_seats(api_client, name):
    client, _user = _authed_client(api_client, "invalid-name@example.com")
    event = _make_event(seats_available=5, total_seats=5)
    response = client.post(
        f"/api/events/{event.id}/book",
        json.dumps({"tickets": 2, "attendee_name": name}),
        content_type="application/json",
    )

    assert response.status_code == 400
    assert _error(response)["code"] == "INVALID_ATTENDEE_NAME"
    assert "attendee_name" in _error(response)["details"]
    event.refresh_from_db()
    assert event.seats_available == 5
    assert not Booking.objects.exists()


@pytest.mark.django_db
def test_booking_returns_existing_ticket_error_when_both_fields_are_invalid(api_client):
    client, _user = _authed_client(api_client, "invalid-fields@example.com")
    event = _make_event()
    response = client.post(
        f"/api/events/{event.id}/book",
        {"tickets": "2", "attendee_name": ""},
        format="json",
    )

    assert response.status_code == 400
    assert _error(response)["code"] == "INVALID_TICKET_COUNT"


@pytest.mark.django_db
def test_barcode_verification_requires_an_admin_even_for_booking_owner(api_client):
    owner = _make_user("verify-owner@example.com")
    event = _make_event()
    booking = Booking.objects.create(user=owner, event=event, tickets=2, total_price="3000.00")
    payload = {"code": f"TBX1:{booking.pk}"}

    assert api_client.post("/api/bookings/verify", payload, format="json").status_code == 401
    api_client.force_authenticate(user=owner)
    assert api_client.post("/api/bookings/verify", payload, format="json").status_code == 403


@pytest.mark.django_db
def test_admin_can_verify_group_booking_repeatedly_without_updating_it(api_client):
    client, _admin = _authed_client(api_client, "verify-admin@example.com", role="admin")
    owner = _make_user("verify-attendee@example.com")
    event = _make_event()
    booking = Booking.objects.create(user=owner, event=event, tickets=3, total_price="4500.00")
    payload = {"code": f"TBX1:{str(booking.pk).upper()}"}

    first = client.post("/api/bookings/verify", payload, format="json")
    second = client.post("/api/bookings/verify", payload, format="json")

    assert first.status_code == second.status_code == 200
    assert first.data == second.data
    assert first.data["id"] == str(booking.pk)
    assert first.data["attendee_name"] == ""
    assert first.data["event"]["id"] == str(event.pk)
    assert first.data["tickets"] == 3
    assert first.data["status"] == "confirmed"
    booking.refresh_from_db()
    event.refresh_from_db()
    assert booking.status == "confirmed"
    assert booking.cancelled_at is None
    assert event.seats_available == 200
    assert Booking.objects.count() == 1
    assert client.get("/api/bookings/verify").status_code == 405


@pytest.mark.django_db
def test_admin_verification_reports_cancelled_booking_with_attendee_name(api_client):
    client, _owner = _authed_client(api_client, "cancel-verify-owner@example.com")
    event = _make_event()
    booked = client.post(
        f"/api/events/{event.id}/book",
        {"tickets": 2, "attendee_name": "Riley Chen"},
        format="json",
    )
    assert booked.status_code == 201
    booking_id = booked.data["id"]
    assert client.post(f"/api/bookings/{booking_id}/cancel").status_code == 200
    client, _admin = _authed_client(client, "cancel-verify-admin@example.com", role="admin")

    response = client.post("/api/bookings/verify", {"code": f"TBX1:{booking_id}"}, format="json")

    assert response.status_code == 200
    assert response.data["attendee_name"] == "Riley Chen"
    assert response.data["status"] == "cancelled"
    assert response.data["cancelled_at"] is not None


@pytest.mark.django_db
def test_admin_verification_rejects_malformed_codes_and_distinguishes_unknown_uuid(api_client):
    client, _admin = _authed_client(api_client, "verify-format@example.com", role="admin")
    for payload in (
        {},
        [],
        {"code": 1},
        {"code": "tbx1:01234567-89ab-cdef-0123-456789abcdef"},
        {"code": "TBX1:0123456789abcdef0123456789abcdef"},
        {"code": "TBX1:01234567-89ab-cdef-0123-456789abcdef\n"},
    ):
        response = client.post("/api/bookings/verify", payload, format="json")
        assert response.status_code == 400
        assert _error(response)["code"] == "INVALID_BOOKING_CODE"

    response = client.post(
        "/api/bookings/verify",
        {"code": "TBX1:01234567-89ab-cdef-0123-456789abcdef"},
        format="json",
    )
    assert response.status_code == 404
    assert _error(response)["code"] == "BOOKING_NOT_FOUND"
