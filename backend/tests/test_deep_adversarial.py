"""Domain 1 — backend adversarial and edge cases (deep test audit).

Covers plan §5.4 error codes, §7 test lists and §9 edge cases (E1–E35)
at the boundaries the happy-path suite never probes: ticket-count /
price / seats extremes, date-time edges, the full search/filter matrix,
pagination extremes, unicode and very long strings, malformed bodies,
missing/extra fields, unknown routes and wrong content-types.

Every failure case also asserts the operation left seats and bookings
unchanged. Tests labelled PINNING assert behaviour the plan (or a
coordinator ruling) pins — they are not bug reports. Tests labelled
PROBE assert the only defensible reading of the plan where the plan is
silent; a PROBE failure is an observation, not necessarily a bug.

All tests hit the real API (DRF APIClient) against the real PostgreSQL
test database. No production code is touched by this file.
"""

import uuid
from datetime import timedelta

import pytest
from django.contrib.auth import get_user_model
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.services import issue_tokens
from bookings.models import Booking
from events.models import Event

EVENTS_URL = "/api/events"
SEARCH_URL = "/api/events/search"
BOOKINGS_ME_URL = "/api/bookings/me"

# Every code plan §5.4 allows. An error carrying any other code is a
# contract violation even if the HTTP status looks right.
SECTION_54_CODES = {
    "VALIDATION_ERROR",
    "INVALID_TICKET_COUNT",
    "SEATS_UNAVAILABLE",
    "INVALID_SEAT_COUNT",
    "INVALID_DATE",
    "EVENT_CODE_EXISTS",
    "EVENT_STARTED",
    "BOOKING_ALREADY_CANCELLED",
    "HAS_CONFIRMED_BOOKINGS",
    "INVALID_CREDENTIALS",
    "INVALID_TOKEN",
    "FORBIDDEN",
    "NOT_BOOKING_OWNER",
    "EVENT_NOT_FOUND",
    "BOOKING_NOT_FOUND",
    "NOT_FOUND",
    "INTERNAL_ERROR",
}


def _make_user(email, role="user"):
    user = get_user_model().objects.create_user(
        email=email, full_name="Test User", password="TestPass1"
    )
    if role != "user":
        user.role = role
        user.save(update_fields=["role"])
    return user


def _authed_client(api_client, email, role="user"):
    user = _make_user(email, role=role)
    tokens = issue_tokens(user)
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
    return client, user


def _make_event(code="ADV-001", days=30, **overrides):
    data = {
        "code": code,
        "name": f"Event {code}",
        "venue": "Town Hall, Bhuj",
        "category": "concert",
        "date_time": timezone.now() + timedelta(days=days),
        "ticket_price": "100.00",
        "seats_available": 50,
        "total_seats": 50,
    }
    data.update(overrides)
    return Event.objects.create(**data)


def _event_payload(**overrides):
    payload = {
        "code": "ADV-001",
        "name": "Adversarial Night",
        "venue": "Town Hall, Bhuj",
        "category": "concert",
        "date_time": (timezone.now() + timedelta(days=30)).isoformat(),
        "ticket_price": "100.00",
        "seats_available": 50,
    }
    payload.update(overrides)
    return payload


def _error(response):
    data = response.data if hasattr(response, "data") else response.json()
    assert "error" in data, "expected a JSON error envelope"
    return data["error"]


def _assert_no_side_effects(event, seats_before, bookings_before):
    event.refresh_from_db()
    assert event.seats_available == seats_before
    assert Booking.objects.filter(event=event).count() == bookings_before


# =====================================================================
# 1. Ticket-count boundaries — POST /api/events/{id}/book
# =====================================================================


@pytest.mark.django_db
def test_book_one_ticket_is_the_minimum_success(api_client):
    client, _user = _authed_client(api_client, "adv-one@example.com")
    event = _make_event(seats_available=5, total_seats=5)

    response = client.post(f"{EVENTS_URL}/{event.id}/book", {"tickets": 1}, format="json")

    assert response.status_code == 201
    assert response.data["tickets"] == 1
    event.refresh_from_db()
    assert event.seats_available == 4


@pytest.mark.django_db
def test_book_huge_ticket_count_rejected_without_side_effects(api_client):
    client, _user = _authed_client(api_client, "adv-huge@example.com")
    event = _make_event(seats_available=5, total_seats=5)

    response = client.post(
        f"{EVENTS_URL}/{event.id}/book", {"tickets": 10**9}, format="json"
    )

    # PINNING: a count above the seats available is INVALID_TICKET_COUNT
    # (the pre-lock check), not SEATS_UNAVAILABLE — the latter is only
    # for a genuine race loser (bookings/services.py).
    assert response.status_code == 400
    assert _error(response)["code"] == "INVALID_TICKET_COUNT"
    _assert_no_side_effects(event, 5, 0)


@pytest.mark.django_db
def test_max_price_and_seat_count_fit_booking_total_snapshot(api_client):
    """The maximum supported price × seats fits the booking snapshot column."""
    client, _user = _authed_client(api_client, "adv-max-total@example.com")
    event = _make_event(
        code="ADV-MAX-TOTAL",
        ticket_price="99999999.99",
        seats_available=2_147_483_647,
        total_seats=2_147_483_647,
    )

    response = client.post(
        f"{EVENTS_URL}/{event.id}/book", {"tickets": 2_147_483_647}, format="json"
    )

    assert response.status_code == 201, response.data
    assert response.data["total_price"] == "214748364678525163.53"
    booking = Booking.objects.get(pk=response.data["id"])
    assert str(booking.total_price) == "214748364678525163.53"
    event.refresh_from_db()
    assert event.seats_available == 0


@pytest.mark.django_db
@pytest.mark.parametrize(
    "tickets",
    [0, -1, -100, 2.5, 2.0, "2", "two", True, False, None, [], {}],
)
def test_book_invalid_ticket_values_rejected_without_side_effects(api_client, tickets):
    """BR-2 / §9 E1–E4: 0, negative, fractional, string, bool, null and
    non-scalar ticket counts are all INVALID_TICKET_COUNT and move no
    seats. Bool is PINNING (plan §9 E4 note + StrictIntegerField)."""
    client, _user = _authed_client(api_client, "adv-matrix@example.com")
    event = _make_event(seats_available=5, total_seats=5)

    response = client.post(
        f"{EVENTS_URL}/{event.id}/book", {"tickets": tickets}, format="json"
    )

    assert response.status_code == 400
    assert _error(response)["code"] == "INVALID_TICKET_COUNT"
    _assert_no_side_effects(event, 5, 0)


@pytest.mark.django_db
def test_book_missing_tickets_field_leaves_no_booking(api_client):
    client, _user = _authed_client(api_client, "adv-missing@example.com")
    event = _make_event(seats_available=5, total_seats=5)

    response = client.post(f"{EVENTS_URL}/{event.id}/book", {}, format="json")

    assert response.status_code == 400
    assert _error(response)["code"] == "INVALID_TICKET_COUNT"
    _assert_no_side_effects(event, 5, 0)


@pytest.mark.django_db
def test_book_empty_body_rejected(api_client):
    client, _user = _authed_client(api_client, "adv-empty@example.com")
    event = _make_event(seats_available=5, total_seats=5)

    response = client.generic(
        "POST", f"{EVENTS_URL}/{event.id}/book", data=b"", content_type="application/json"
    )

    assert response.status_code == 400
    assert _error(response)["code"] == "INVALID_TICKET_COUNT"
    _assert_no_side_effects(event, 5, 0)


@pytest.mark.django_db
def test_book_extra_unknown_field_is_ignored(api_client):
    """PROBE: the plan never says unknown book fields are an error;
    DRF serializers ignore them, so the booking should succeed."""
    client, _user = _authed_client(api_client, "adv-extra@example.com")
    event = _make_event(seats_available=5, total_seats=5)

    response = client.post(
        f"{EVENTS_URL}/{event.id}/book",
        {"tickets": 1, "note": "window seat please", "surprise": 42},
        format="json",
    )

    assert response.status_code == 201
    event.refresh_from_db()
    assert event.seats_available == 4


@pytest.mark.django_db
def test_book_malformed_json_uses_a_section_54_code(api_client):
    """§5.4: 'every error, no exceptions' uses the §5.4 code table.
    A malformed JSON body must still come back with a listed code."""
    client, _user = _authed_client(api_client, "adv-badjson@example.com")
    event = _make_event(seats_available=5, total_seats=5)

    response = client.generic(
        "POST",
        f"{EVENTS_URL}/{event.id}/book",
        data=b'{"tickets": 2',
        content_type="application/json",
    )

    assert response.status_code == 400
    assert _error(response)["code"] in SECTION_54_CODES
    _assert_no_side_effects(event, 5, 0)


@pytest.mark.django_db
def test_book_wrong_content_type_uses_a_section_54_code(api_client):
    """PROBE: text/plain is no parser the API supports; whatever the
    status, the error code must be one §5.4 lists."""
    client, _user = _authed_client(api_client, "adv-ctype@example.com")
    event = _make_event(seats_available=5, total_seats=5)

    response = client.generic(
        "POST",
        f"{EVENTS_URL}/{event.id}/book",
        data=b"tickets=2",
        content_type="text/plain",
    )

    assert response.status_code in (400, 415)
    assert _error(response)["code"] in SECTION_54_CODES
    _assert_no_side_effects(event, 5, 0)


@pytest.mark.django_db
def test_failed_bookings_then_a_valid_booking_keep_seat_math(api_client):
    client, _user = _authed_client(api_client, "adv-seq@example.com")
    event = _make_event(seats_available=5, total_seats=5)
    url = f"{EVENTS_URL}/{event.id}/book"

    for bad in (0, -3, 2.5, "2", True, 10**9):
        assert client.post(url, {"tickets": bad}, format="json").status_code == 400
    _assert_no_side_effects(event, 5, 0)

    response = client.post(url, {"tickets": 2}, format="json")
    assert response.status_code == 201
    event.refresh_from_db()
    assert event.seats_available == 3
    assert Booking.objects.filter(event=event).count() == 1


# =====================================================================
# 2. Date/time edges — booking and event start instants
# =====================================================================


@pytest.mark.django_db
def test_book_event_at_exact_start_instant_is_started(api_client):
    """Boundary: has_started is ``date_time <= now``. An event whose
    start instant is 'now' has started and cannot be booked."""
    client, _user = _authed_client(api_client, "adv-now@example.com")
    event = _make_event(days=0)
    event.date_time = timezone.now()
    event.save(update_fields=["date_time"])

    response = client.post(f"{EVENTS_URL}/{event.id}/book", {"tickets": 1}, format="json")

    assert response.status_code == 400
    assert _error(response)["code"] == "EVENT_STARTED"
    _assert_no_side_effects(event, 50, 0)


@pytest.mark.django_db
def test_book_event_starting_in_30_seconds_succeeds(api_client):
    client, _user = _authed_client(api_client, "adv-soon@example.com")
    event = _make_event()
    event.date_time = timezone.now() + timedelta(seconds=30)
    event.save(update_fields=["date_time"])

    response = client.post(f"{EVENTS_URL}/{event.id}/book", {"tickets": 1}, format="json")

    assert response.status_code == 201


@pytest.mark.django_db
def test_book_event_started_30_seconds_ago_rejected(api_client):
    client, _user = _authed_client(api_client, "adv-justpast@example.com")
    event = _make_event()
    event.date_time = timezone.now() - timedelta(seconds=30)
    event.save(update_fields=["date_time"])

    response = client.post(f"{EVENTS_URL}/{event.id}/book", {"tickets": 1}, format="json")

    assert response.status_code == 400
    assert _error(response)["code"] == "EVENT_STARTED"
    _assert_no_side_effects(event, 50, 0)


@pytest.mark.django_db
def test_book_far_future_event_succeeds(api_client):
    client, _user = _authed_client(api_client, "adv-future@example.com")
    event = _make_event()
    event.date_time = timezone.now() + timedelta(days=365 * 5)
    event.save(update_fields=["date_time"])

    response = client.post(f"{EVENTS_URL}/{event.id}/book", {"tickets": 1}, format="json")

    assert response.status_code == 201


# =====================================================================
# 3. Price boundaries — POST /api/events (admin)
# =====================================================================


@pytest.mark.django_db
def test_create_price_fractional_cents_string_rejected(api_client):
    client, _user = _authed_client(api_client, "adv-admin1@example.com", "admin")

    response = client.post(
        EVENTS_URL, _event_payload(ticket_price="10.999"), format="json"
    )

    assert response.status_code == 400
    assert _error(response)["code"] == "VALIDATION_ERROR"
    assert Event.objects.count() == 0


@pytest.mark.django_db
def test_create_price_fractional_cents_number_rejected(api_client):
    client, _user = _authed_client(api_client, "adv-admin2@example.com", "admin")

    response = client.post(
        EVENTS_URL, _event_payload(ticket_price=10.999), format="json"
    )

    assert response.status_code == 400
    assert _error(response)["code"] == "VALIDATION_ERROR"
    assert Event.objects.count() == 0


@pytest.mark.django_db
def test_create_price_at_max_digits_accepted(api_client):
    """DecimalField(10, 2): the largest representable price is
    99999999.99 (8 integer digits)."""
    client, _user = _authed_client(api_client, "adv-admin3@example.com", "admin")

    response = client.post(
        EVENTS_URL, _event_payload(ticket_price="99999999.99"), format="json"
    )

    assert response.status_code == 201
    assert response.data["ticket_price"] == "99999999.99"


@pytest.mark.django_db
def test_create_price_above_max_digits_rejected(api_client):
    client, _user = _authed_client(api_client, "adv-admin4@example.com", "admin")

    response = client.post(
        EVENTS_URL, _event_payload(ticket_price="100000000.00"), format="json"
    )

    assert response.status_code == 400
    assert _error(response)["code"] == "VALIDATION_ERROR"
    assert Event.objects.count() == 0


@pytest.mark.django_db
def test_create_price_numeric_string_is_coerced(api_client):
    """PINNING (DRF behaviour): a numeric string is a valid decimal."""
    client, _user = _authed_client(api_client, "adv-admin5@example.com", "admin")

    response = client.post(
        EVENTS_URL, _event_payload(ticket_price="1500"), format="json"
    )

    assert response.status_code == 201
    assert response.data["ticket_price"] == "1500.00"


@pytest.mark.django_db
def test_create_price_float_number_accepted(api_client):
    client, _user = _authed_client(api_client, "adv-admin6@example.com", "admin")

    response = client.post(
        EVENTS_URL, _event_payload(ticket_price=1500.5), format="json"
    )

    assert response.status_code == 201
    assert response.data["ticket_price"] == "1500.50"


@pytest.mark.django_db
@pytest.mark.parametrize("bad_price", ["abc", "12.34.56", "", True, None])
def test_create_price_bad_values_rejected(api_client, bad_price):
    client, _user = _authed_client(api_client, "adv-admin7@example.com", "admin")

    response = client.post(
        EVENTS_URL, _event_payload(ticket_price=bad_price), format="json"
    )

    assert response.status_code == 400
    assert _error(response)["code"] == "VALIDATION_ERROR"
    assert Event.objects.count() == 0


@pytest.mark.django_db
def test_create_price_one_cent_accepted(api_client):
    client, _user = _authed_client(api_client, "adv-admin8@example.com", "admin")

    response = client.post(
        EVENTS_URL, _event_payload(ticket_price="0.01"), format="json"
    )

    assert response.status_code == 201
    assert response.data["ticket_price"] == "0.01"


# =====================================================================
# 4. Seats boundaries — create and add-seats
# =====================================================================


@pytest.mark.django_db
def test_create_seats_at_int32_max_accepted(api_client):
    client, _user = _authed_client(api_client, "adv-admin9@example.com", "admin")

    response = client.post(
        EVENTS_URL, _event_payload(seats_available=2147483647), format="json"
    )

    assert response.status_code == 201
    assert response.data["seats_available"] == 2147483647
    assert response.data["total_seats"] == 2147483647


@pytest.mark.django_db
def test_create_seats_above_int32_max_rejected(api_client):
    client, _user = _authed_client(api_client, "adv-admin10@example.com", "admin")

    response = client.post(
        EVENTS_URL, _event_payload(seats_available=2147483648), format="json"
    )

    assert response.status_code == 400
    assert _error(response)["code"] == "VALIDATION_ERROR"
    assert Event.objects.count() == 0


@pytest.mark.django_db
@pytest.mark.parametrize("bad_seats", [50.0, 2.5, True, "fifty", None])
def test_create_seats_bad_values_rejected(api_client, bad_seats):
    client, _user = _authed_client(api_client, "adv-admin11@example.com", "admin")

    response = client.post(
        EVENTS_URL, _event_payload(seats_available=bad_seats), format="json"
    )

    assert response.status_code == 400
    assert _error(response)["code"] == "VALIDATION_ERROR"
    assert Event.objects.count() == 0


@pytest.mark.django_db
def test_create_seats_numeric_string_is_rejected(api_client):
    """Seat counts use strict JSON integers across all write endpoints."""
    client, _user = _authed_client(api_client, "adv-admin12@example.com", "admin")

    response = client.post(
        EVENTS_URL, _event_payload(seats_available="50"), format="json"
    )

    assert response.status_code == 400
    assert _error(response)["code"] == "VALIDATION_ERROR"
    assert Event.objects.count() == 0


@pytest.mark.django_db
def test_create_seats_one_accepted(api_client):
    client, _user = _authed_client(api_client, "adv-admin13@example.com", "admin")

    response = client.post(
        EVENTS_URL, _event_payload(seats_available=1), format="json"
    )

    assert response.status_code == 201
    assert response.data["seats_available"] == 1
    assert response.data["is_sold_out"] is False


@pytest.mark.django_db
def test_add_seats_string_rejected_strictly(api_client):
    """PINNING: add-seats uses StrictIntegerField, so unlike create it
    must NOT coerce "5" — BR-7 says seats must be an integer."""
    client, _user = _authed_client(api_client, "adv-admin14@example.com", "admin")
    event = _make_event(seats_available=10, total_seats=10)

    response = client.post(
        f"{EVENTS_URL}/{event.id}/add-seats", {"seats": "5"}, format="json"
    )

    assert response.status_code == 400
    assert _error(response)["code"] == "INVALID_SEAT_COUNT"
    _assert_no_side_effects(event, 10, 0)


@pytest.mark.django_db
def test_add_seats_huge_but_valid_increase(api_client):
    client, _user = _authed_client(api_client, "adv-admin15@example.com", "admin")
    event = _make_event(seats_available=10, total_seats=10)

    response = client.post(
        f"{EVENTS_URL}/{event.id}/add-seats", {"seats": 10**6}, format="json"
    )

    assert response.status_code == 200
    assert response.data["seats_available"] == 1000010
    assert response.data["total_seats"] == 1000010


@pytest.mark.django_db
def test_add_seats_int32_overflow_does_not_500(api_client):
    """Adversarial: adding 2**31-1 seats to a 50-seat event overflows
    the int4 column. The API must answer 400, never a 500."""
    client, _user = _authed_client(api_client, "adv-admin16@example.com", "admin")
    event = _make_event(seats_available=50, total_seats=50)

    response = client.post(
        f"{EVENTS_URL}/{event.id}/add-seats", {"seats": 2147483647}, format="json"
    )

    assert response.status_code == 400
    assert _error(response)["code"] in SECTION_54_CODES
    assert _error(response)["code"] != "INTERNAL_ERROR"
    _assert_no_side_effects(event, 50, 0)


# =====================================================================
# 5. Date/time edges — create / update
# =====================================================================


@pytest.mark.django_db
def test_create_event_at_now_accepted_within_grace(api_client):
    """PINNING (A7): a 1-minute grace for clock skew — an event dated
    'now' is not in the past for validation purposes."""
    client, _user = _authed_client(api_client, "adv-admin17@example.com", "admin")

    response = client.post(
        EVENTS_URL,
        _event_payload(date_time=timezone.now().isoformat()),
        format="json",
    )

    assert response.status_code == 201


@pytest.mark.django_db
def test_create_event_30_seconds_ago_accepted_within_grace(api_client):
    """PINNING (A7 grace): 30 s in the past is inside the 1-minute
    grace, so create succeeds."""
    client, _user = _authed_client(api_client, "adv-admin18@example.com", "admin")

    response = client.post(
        EVENTS_URL,
        _event_payload(
            date_time=(timezone.now() - timedelta(seconds=30)).isoformat()
        ),
        format="json",
    )

    assert response.status_code == 201


@pytest.mark.django_db
def test_create_event_90_seconds_ago_rejected(api_client):
    """90 s in the past is outside the 1-minute grace → INVALID_DATE."""
    client, _user = _authed_client(api_client, "adv-admin19@example.com", "admin")

    response = client.post(
        EVENTS_URL,
        _event_payload(
            date_time=(timezone.now() - timedelta(seconds=90)).isoformat()
        ),
        format="json",
    )

    assert response.status_code == 400
    assert _error(response)["code"] == "INVALID_DATE"
    assert Event.objects.count() == 0


@pytest.mark.django_db
def test_create_event_far_future_year_9999(api_client):
    client, _user = _authed_client(api_client, "adv-admin20@example.com", "admin")

    response = client.post(
        EVENTS_URL,
        _event_payload(date_time="9999-12-31T23:59:59Z"),
        format="json",
    )

    assert response.status_code == 201
    assert response.data["date_time"] == "9999-12-31T23:59:59Z"


@pytest.mark.django_db
def test_create_event_naive_datetime_treated_as_utc(api_client):
    """PROBE: a naive ISO datetime (no offset) is stored as UTC
    (TIME_ZONE=UTC); it must not 400 and must not shift."""
    client, _user = _authed_client(api_client, "adv-admin21@example.com", "admin")

    response = client.post(
        EVENTS_URL,
        _event_payload(date_time="2030-06-01T10:00:00"),
        format="json",
    )

    assert response.status_code == 201
    assert response.data["date_time"] == "2030-06-01T10:00:00Z"


@pytest.mark.django_db
def test_create_event_date_only_string_is_midnight_utc(api_client):
    """PROBE: a bare ISO date is accepted as midnight UTC."""
    client, _user = _authed_client(api_client, "adv-admin22@example.com", "admin")

    response = client.post(
        EVENTS_URL, _event_payload(date_time="2030-06-01"), format="json"
    )

    assert response.status_code == 201
    assert response.data["date_time"] == "2030-06-01T00:00:00Z"


@pytest.mark.django_db
def test_create_event_z_and_offset_are_the_same_instant(api_client):
    """The same instant written as Z and as +05:30 must store equal."""
    client, _user = _authed_client(api_client, "adv-admin23@example.com", "admin")

    first = client.post(
        EVENTS_URL,
        _event_payload(code="ADV-ZULU", date_time="2030-06-01T10:00:00Z"),
        format="json",
    )
    second = client.post(
        EVENTS_URL,
        _event_payload(code="ADV-OFFSET", date_time="2030-06-01T15:30:00+05:30"),
        format="json",
    )

    assert first.status_code == 201
    assert second.status_code == 201
    assert first.data["date_time"] == second.data["date_time"] == "2030-06-01T10:00:00Z"


@pytest.mark.django_db
@pytest.mark.parametrize("bad_date", ["tomorrow", "2030-13-01", "2030-06-01T25:00:00Z", ""])
def test_create_event_bad_datetime_strings_rejected(api_client, bad_date):
    client, _user = _authed_client(api_client, "adv-admin24@example.com", "admin")

    response = client.post(
        EVENTS_URL, _event_payload(date_time=bad_date), format="json"
    )

    assert response.status_code == 400
    assert _error(response)["code"] == "VALIDATION_ERROR"
    assert Event.objects.count() == 0


@pytest.mark.django_db
def test_create_event_null_datetime_rejected(api_client):
    client, _user = _authed_client(api_client, "adv-admin25@example.com", "admin")

    response = client.post(
        EVENTS_URL, _event_payload(date_time=None), format="json"
    )

    assert response.status_code == 400
    assert _error(response)["code"] == "VALIDATION_ERROR"
    assert Event.objects.count() == 0


@pytest.mark.django_db
def test_update_event_date_30_seconds_ago_accepted_within_grace(api_client):
    """PINNING (A7 grace applies to update too)."""
    client, _user = _authed_client(api_client, "adv-admin26@example.com", "admin")
    event = _make_event(code="ADV-UPD1", days=30)

    response = client.put(
        f"{EVENTS_URL}/{event.id}",
        _event_payload(
            code="ADV-UPD1",
            date_time=(timezone.now() - timedelta(seconds=30)).isoformat(),
        ),
        format="json",
    )

    assert response.status_code == 200


@pytest.mark.django_db
def test_update_event_date_90_seconds_ago_rejected(api_client):
    client, _user = _authed_client(api_client, "adv-admin27@example.com", "admin")
    event = _make_event(code="ADV-UPD2", days=30)

    response = client.put(
        f"{EVENTS_URL}/{event.id}",
        _event_payload(
            code="ADV-UPD2",
            date_time=(timezone.now() - timedelta(seconds=90)).isoformat(),
        ),
        format="json",
    )

    assert response.status_code == 400
    assert _error(response)["code"] == "INVALID_DATE"


# =====================================================================
# 6. Search/filter matrix — GET /api/events/search
# =====================================================================


def _seed_matrix():
    _make_event(
        "MX-ROCK", days=10, name="Rock Night Live", venue="Town Hall, Bhuj",
        ticket_price="1500.00",
    )
    _make_event(
        "MX-JAZZ", days=20, name="Jazz Evening", venue="Riverfront Hall",
        ticket_price="800.00",
    )
    _make_event(
        "MX-TECH", days=30, name="Tech Conference 2026", venue="Convention Centre",
        category="conference", ticket_price="2500.00",
    )
    _make_event(
        "MX-FOOT", days=40, name="Football Derby", venue="City Stadium",
        category="sports", ticket_price="300.00",
    )
    _make_event(
        "MX-FREE", days=15, name="Free Community Yoga", venue="City Park",
        category="other", ticket_price="0.00",
    )
    _make_event(
        "MX-PAST", days=-5, name="Old Rock Festival", venue="Town Hall, Bhuj",
        ticket_price="500.00",
    )


def _search_codes(response):
    assert response.status_code == 200
    return [event["code"] for event in response.data["results"]]


def _date(days):
    return (timezone.now() + timedelta(days=days)).date().isoformat()


@pytest.mark.django_db
def test_search_all_filters_combined_with_and(api_client):
    client, _user = _authed_client(api_client, "adv-search1@example.com")
    _seed_matrix()

    response = client.get(
        SEARCH_URL,
        {
            "q": "rock",
            "category": "concert",
            "venue": "town hall",
            "date_from": _date(5),
            "date_to": _date(15),
            "min_price": "1000",
            "max_price": "2000",
        },
    )

    assert _search_codes(response) == ["MX-ROCK"]


@pytest.mark.django_db
def test_search_q_and_venue_combine_with_and(api_client):
    client, _user = _authed_client(api_client, "adv-search2@example.com")
    _seed_matrix()

    # q=rock matches ROCK + PAST (names); venue=riverfront matches
    # only JAZZ — the AND of the two is empty.
    response = client.get(SEARCH_URL, {"q": "rock", "venue": "riverfront"})

    assert response.status_code == 200
    assert response.data["count"] == 0
    assert response.data["results"] == []


@pytest.mark.django_db
def test_search_category_and_price_bounds(api_client):
    client, _user = _authed_client(api_client, "adv-search3@example.com")
    _seed_matrix()

    response = client.get(
        SEARCH_URL, {"category": "concert", "min_price": "1000"}
    )

    assert _search_codes(response) == ["MX-ROCK"]


@pytest.mark.django_db
def test_search_date_from_alone_in_past_lifts_upcoming_filter(api_client):
    """PINNING (B9 coordinator ruling): ANY date parameter lifts the
    upcoming-only filter — date_from alone is enough, exactly like
    date_to alone."""
    client, _user = _authed_client(api_client, "adv-search4@example.com")
    _seed_matrix()

    response = client.get(SEARCH_URL, {"date_from": _date(-10)})

    assert _search_codes(response) == [
        "MX-PAST",
        "MX-ROCK",
        "MX-FREE",
        "MX-JAZZ",
        "MX-TECH",
        "MX-FOOT",
    ]


@pytest.mark.django_db
def test_search_date_from_alone_in_future(api_client):
    client, _user = _authed_client(api_client, "adv-search5@example.com")
    _seed_matrix()

    response = client.get(SEARCH_URL, {"date_from": _date(25)})

    assert _search_codes(response) == ["MX-TECH", "MX-FOOT"]


@pytest.mark.django_db
def test_search_date_from_equals_date_to_is_one_inclusive_day(api_client):
    client, _user = _authed_client(api_client, "adv-search6@example.com")
    _seed_matrix()

    response = client.get(
        SEARCH_URL, {"date_from": _date(10), "date_to": _date(10)}
    )

    assert _search_codes(response) == ["MX-ROCK"]


@pytest.mark.django_db
def test_search_date_range_inclusive_bounds(api_client):
    client, _user = _authed_client(api_client, "adv-search7@example.com")
    _seed_matrix()

    response = client.get(
        SEARCH_URL, {"date_from": _date(10), "date_to": _date(20)}
    )

    assert _search_codes(response) == ["MX-ROCK", "MX-FREE", "MX-JAZZ"]


@pytest.mark.django_db
def test_search_min_price_alone(api_client):
    client, _user = _authed_client(api_client, "adv-search8@example.com")
    _seed_matrix()

    response = client.get(SEARCH_URL, {"min_price": "1500"})

    assert _search_codes(response) == ["MX-ROCK", "MX-TECH"]


@pytest.mark.django_db
def test_search_max_price_alone(api_client):
    client, _user = _authed_client(api_client, "adv-search9@example.com")
    _seed_matrix()

    response = client.get(SEARCH_URL, {"max_price": "500"})

    assert _search_codes(response) == ["MX-FREE", "MX-FOOT"]


@pytest.mark.django_db
def test_search_min_price_zero_includes_free_event(api_client):
    client, _user = _authed_client(api_client, "adv-search10@example.com")
    _seed_matrix()

    response = client.get(SEARCH_URL, {"min_price": "0"})

    assert _search_codes(response) == [
        "MX-ROCK",
        "MX-FREE",
        "MX-JAZZ",
        "MX-TECH",
        "MX-FOOT",
    ]


@pytest.mark.django_db
def test_search_min_price_alone_does_not_lift_upcoming_filter(api_client):
    """PINNING (A3): only date parameters lift the upcoming-only
    filter. A price filter alone must still hide past events, even
    when the past event's price matches."""
    client, _user = _authed_client(api_client, "adv-search11@example.com")
    _seed_matrix()

    response = client.get(SEARCH_URL, {"min_price": "400", "max_price": "600"})

    assert _search_codes(response) == []


@pytest.mark.django_db
def test_search_q_alone_does_not_lift_upcoming_filter(api_client):
    """PINNING (A3): q=rock matches the past Old Rock Festival by
    name, but with no date params only upcoming events return."""
    client, _user = _authed_client(api_client, "adv-search12@example.com")
    _seed_matrix()

    response = client.get(SEARCH_URL, {"q": "rock"})

    assert _search_codes(response) == ["MX-ROCK"]


@pytest.mark.django_db
def test_search_negative_min_price_returns_200(api_client):
    """PROBE: the plan sets no minimum for a price filter; a negative
    bound is degenerate but must not error."""
    client, _user = _authed_client(api_client, "adv-search13@example.com")
    _seed_matrix()

    response = client.get(SEARCH_URL, {"min_price": "-5"})

    assert response.status_code == 200
    assert response.data["count"] == 5


@pytest.mark.django_db
def test_search_price_exact_boundaries_are_inclusive(api_client):
    client, _user = _authed_client(api_client, "adv-search14@example.com")
    _seed_matrix()

    response = client.get(SEARCH_URL, {"min_price": "800", "max_price": "800"})

    assert _search_codes(response) == ["MX-JAZZ"]


@pytest.mark.django_db
def test_search_category_is_case_sensitive(api_client):
    """PROBE: category is a closed ChoiceField; 'Concert' is not one
    of the five values, so it must 400 like any unknown category."""
    client, _user = _authed_client(api_client, "adv-search15@example.com")
    _seed_matrix()

    response = client.get(SEARCH_URL, {"category": "Concert"})

    assert response.status_code == 400
    assert _error(response)["code"] == "VALIDATION_ERROR"


@pytest.mark.django_db
@pytest.mark.parametrize(
    "bad_date", ["20-12-2026", "2026/12/20", "not-a-date", "2026-02-30", "2026-13-01"]
)
def test_search_bad_date_formats_rejected(api_client, bad_date):
    client, _user = _authed_client(api_client, "adv-search16@example.com")
    _seed_matrix()

    response = client.get(SEARCH_URL, {"date_from": bad_date})

    assert response.status_code == 400
    assert _error(response)["code"] == "VALIDATION_ERROR"


@pytest.mark.django_db
def test_search_datetime_string_as_date_param_rejected(api_client):
    client, _user = _authed_client(api_client, "adv-search17@example.com")
    _seed_matrix()

    response = client.get(SEARCH_URL, {"date_from": "2030-01-01T10:00:00Z"})

    assert response.status_code == 400
    assert _error(response)["code"] == "VALIDATION_ERROR"


@pytest.mark.django_db
def test_search_malformed_max_price_rejected(api_client):
    client, _user = _authed_client(api_client, "adv-search18@example.com")
    _seed_matrix()

    response = client.get(SEARCH_URL, {"max_price": "1.5.2"})

    assert response.status_code == 400
    assert _error(response)["code"] == "VALIDATION_ERROR"


@pytest.mark.django_db
def test_search_empty_q_is_ignored(api_client):
    """PROBE: an empty q is falsy and applies no filter — the
    unfiltered upcoming list comes back, not an error."""
    client, _user = _authed_client(api_client, "adv-search19@example.com")
    _seed_matrix()

    response = client.get(SEARCH_URL, {"q": ""})

    assert _search_codes(response) == [
        "MX-ROCK",
        "MX-FREE",
        "MX-JAZZ",
        "MX-TECH",
        "MX-FOOT",
    ]


@pytest.mark.django_db
def test_search_unknown_query_param_is_ignored(api_client):
    """PROBE: an unrecognised query param must not error the search."""
    client, _user = _authed_client(api_client, "adv-search20@example.com")
    _seed_matrix()

    response = client.get(SEARCH_URL, {"foo": "bar", "q": "jazz"})

    assert _search_codes(response) == ["MX-JAZZ"]


@pytest.mark.django_db
def test_search_empty_database_returns_empty_list(api_client):
    client, _user = _authed_client(api_client, "adv-search21@example.com")

    response = client.get(SEARCH_URL, {"q": "rock", "category": "concert"})

    assert response.status_code == 200
    assert response.data["count"] == 0
    assert response.data["results"] == []


@pytest.mark.django_db
def test_search_venue_only(api_client):
    client, _user = _authed_client(api_client, "adv-search22@example.com")
    _seed_matrix()

    response = client.get(SEARCH_URL, {"venue": "CITY"})

    # Venue match is case-insensitive; City Stadium + City Park.
    # Ordered by date: FREE (day 15) before FOOT (day 40).
    assert _search_codes(response) == ["MX-FREE", "MX-FOOT"]


@pytest.mark.django_db
def test_search_all_filters_no_match_returns_empty_not_error(api_client):
    client, _user = _authed_client(api_client, "adv-search23@example.com")
    _seed_matrix()

    response = client.get(
        SEARCH_URL,
        {
            "q": "rock",
            "category": "sports",
            "date_from": _date(1),
            "date_to": _date(5),
            "min_price": "5000",
        },
    )

    assert response.status_code == 200
    assert response.data["count"] == 0
    assert response.data["results"] == []


# =====================================================================
# 7. Pagination edges — list, search, bookings/me
# =====================================================================


def _seed_many(count, prefix="PG"):
    events = [
        Event(
            code=f"{prefix}-{index:02d}",
            name=f"Event {prefix}-{index:02d}",
            venue="Town Hall, Bhuj",
            category="concert",
            date_time=timezone.now() + timedelta(days=index + 1),
            ticket_price="100.00",
            seats_available=50,
            total_seats=50,
        )
        for index in range(count)
    ]
    Event.objects.bulk_create(events)


@pytest.mark.django_db
@pytest.mark.parametrize("page", ["0", "-1", "abc", ""])
def test_search_bad_page_values_404(api_client, page):
    client, _user = _authed_client(api_client, "adv-page1@example.com")
    _seed_many(12, "SPG")

    response = client.get(SEARCH_URL, {"page": page, "page_size": 10})

    assert response.status_code == 404
    assert _error(response)["code"] == "NOT_FOUND"


@pytest.mark.django_db
def test_search_page_beyond_last_returns_empty_page(api_client):
    client, _user = _authed_client(api_client, "adv-page2@example.com")
    _seed_many(12, "SPG")

    response = client.get(SEARCH_URL, {"page": 200, "page_size": 10})

    assert response.status_code == 200
    assert response.data["count"] == 12
    assert response.data["results"] == []
    assert response.data["next"] is None


@pytest.mark.django_db
def test_search_page_last_returns_last_page(api_client):
    client, _user = _authed_client(api_client, "adv-page3@example.com")
    _seed_many(12, "SPG")

    response = client.get(SEARCH_URL, {"page": "last", "page_size": 10})

    assert response.status_code == 200
    assert response.data["count"] == 12
    assert len(response.data["results"]) == 2
    assert response.data["next"] is None


@pytest.mark.django_db
def test_search_page_size_capped_at_50(api_client):
    client, _user = _authed_client(api_client, "adv-page4@example.com")
    _seed_many(55, "SPG")

    response = client.get(SEARCH_URL, {"page_size": 100})

    assert response.status_code == 200
    assert response.data["count"] == 55
    assert len(response.data["results"]) == 50


@pytest.mark.django_db
def test_search_empty_queryset_out_of_range_page(api_client):
    client, _user = _authed_client(api_client, "adv-page5@example.com")

    response = client.get(SEARCH_URL, {"page": 200, "page_size": 10})

    assert response.status_code == 200
    assert response.data["count"] == 0
    assert response.data["results"] == []
    assert response.data["next"] is None


@pytest.mark.django_db
@pytest.mark.parametrize("page_size", ["0", "-5", "abc"])
def test_list_bad_page_size_falls_back_to_default_10(api_client, page_size):
    """PINNING (DRF behaviour): a non-positive or non-numeric
    page_size is ignored and the default page size (10) is used."""
    client, _user = _authed_client(api_client, "adv-page6@example.com")
    _seed_many(12, "LPG")

    response = client.get(EVENTS_URL, {"page_size": page_size})

    assert response.status_code == 200
    assert response.data["count"] == 12
    assert len(response.data["results"]) == 10


@pytest.mark.django_db
def test_list_page_size_51_capped_at_50(api_client):
    client, _user = _authed_client(api_client, "adv-page7@example.com")
    _seed_many(55, "LPG")

    response = client.get(EVENTS_URL, {"page_size": 51})

    assert response.status_code == 200
    assert response.data["count"] == 55
    assert len(response.data["results"]) == 50


@pytest.mark.django_db
def test_list_page_size_1_returns_single_item_pages(api_client):
    client, _user = _authed_client(api_client, "adv-page8@example.com")
    _seed_many(3, "LPG")

    first = client.get(EVENTS_URL, {"page": 1, "page_size": 1})
    assert first.status_code == 200
    assert len(first.data["results"]) == 1
    assert first.data["next"] is not None

    third = client.get(EVENTS_URL, {"page": 3, "page_size": 1})
    assert third.status_code == 200
    assert len(third.data["results"]) == 1
    assert third.data["next"] is None


@pytest.mark.django_db
def test_list_float_page_string_404s(api_client):
    client, _user = _authed_client(api_client, "adv-page9@example.com")
    _seed_many(12, "LPG")

    response = client.get(EVENTS_URL, {"page": "1.5", "page_size": 10})

    assert response.status_code == 404
    assert _error(response)["code"] == "NOT_FOUND"


@pytest.mark.django_db
def test_list_huge_page_number_returns_empty_page(api_client):
    client, _user = _authed_client(api_client, "adv-page10@example.com")
    _seed_many(12, "LPG")

    response = client.get(EVENTS_URL, {"page": 999999, "page_size": 10})

    assert response.status_code == 200
    assert response.data["count"] == 12
    assert response.data["results"] == []


@pytest.mark.django_db
def test_bookings_me_bad_page_404s(api_client):
    client, _user = _authed_client(api_client, "adv-page11@example.com")
    event = _make_event(seats_available=5, total_seats=5)
    assert (
        client.post(f"{EVENTS_URL}/{event.id}/book", {"tickets": 1}, format="json").status_code
        == 201
    )

    response = client.get(BOOKINGS_ME_URL, {"page": 0, "page_size": 10})

    assert response.status_code == 404
    assert _error(response)["code"] == "NOT_FOUND"


@pytest.mark.django_db
def test_bookings_me_page_beyond_last_returns_empty_page(api_client):
    client, _user = _authed_client(api_client, "adv-page12@example.com")
    event = _make_event(seats_available=5, total_seats=5)
    assert (
        client.post(f"{EVENTS_URL}/{event.id}/book", {"tickets": 1}, format="json").status_code
        == 201
    )

    response = client.get(BOOKINGS_ME_URL, {"page": 200, "page_size": 10})

    assert response.status_code == 200
    assert response.data["count"] == 1
    assert response.data["results"] == []


# =====================================================================
# 8. Unicode and very long strings — §9 E34/E35
# =====================================================================


@pytest.mark.django_db
def test_create_name_250_chars_rejected(api_client):
    """§9 E34: names are capped at 200 chars."""
    client, _user = _authed_client(api_client, "adv-uni1@example.com", "admin")

    response = client.post(
        EVENTS_URL, _event_payload(name="N" * 250), format="json"
    )

    assert response.status_code == 400
    assert _error(response)["code"] == "VALIDATION_ERROR"
    assert Event.objects.count() == 0


@pytest.mark.django_db
def test_create_name_200_chars_accepted(api_client):
    client, _user = _authed_client(api_client, "adv-uni2@example.com", "admin")

    response = client.post(
        EVENTS_URL, _event_payload(name="N" * 200), format="json"
    )

    assert response.status_code == 201


@pytest.mark.django_db
def test_create_name_201_chars_rejected(api_client):
    client, _user = _authed_client(api_client, "adv-uni3@example.com", "admin")

    response = client.post(
        EVENTS_URL, _event_payload(name="N" * 201), format="json"
    )

    assert response.status_code == 400
    assert _error(response)["code"] == "VALIDATION_ERROR"
    assert Event.objects.count() == 0


@pytest.mark.django_db
def test_create_name_1_char_rejected(api_client):
    """Plan §4.2: name min length 2."""
    client, _user = _authed_client(api_client, "adv-uni4@example.com", "admin")

    response = client.post(EVENTS_URL, _event_payload(name="X"), format="json")

    assert response.status_code == 400
    assert _error(response)["code"] == "VALIDATION_ERROR"
    assert Event.objects.count() == 0


@pytest.mark.django_db
def test_create_name_2_chars_accepted(api_client):
    client, _user = _authed_client(api_client, "adv-uni5@example.com", "admin")

    response = client.post(EVENTS_URL, _event_payload(name="Yo"), format="json")

    assert response.status_code == 201


@pytest.mark.django_db
def test_create_venue_250_chars_rejected(api_client):
    client, _user = _authed_client(api_client, "adv-uni6@example.com", "admin")

    response = client.post(
        EVENTS_URL, _event_payload(venue="V" * 250), format="json"
    )

    assert response.status_code == 400
    assert _error(response)["code"] == "VALIDATION_ERROR"
    assert Event.objects.count() == 0


@pytest.mark.django_db
def test_create_name_with_emoji_accepted_and_searchable(api_client):
    """§9 E35: emoji in the name is stored and searchable."""
    client, user_client = _authed_client(api_client, "adv-uni7@example.com", "admin")
    name = "Rock Night 🎸🔥 Live"

    created = client.post(
        EVENTS_URL, _event_payload(code="ADV-EMOJI", name=name), format="json"
    )
    assert created.status_code == 201
    assert created.data["name"] == name

    found = client.get(SEARCH_URL, {"q": "🎸"})
    assert _search_codes(found) == ["ADV-EMOJI"]


@pytest.mark.django_db
def test_create_venue_with_emoji_accepted(api_client):
    client, _user = _authed_client(api_client, "adv-uni8@example.com", "admin")

    response = client.post(
        EVENTS_URL,
        _event_payload(code="ADV-VEMOJI", venue="🏟️ City Stadium"),
        format="json",
    )

    assert response.status_code == 201
    assert response.data["venue"] == "🏟️ City Stadium"


@pytest.mark.django_db
def test_create_code_with_emoji_rejected(api_client):
    """A11: codes are ^[A-Z0-9-]{3,20}$ — emoji is not in the set."""
    client, _user = _authed_client(api_client, "adv-uni9@example.com", "admin")

    response = client.post(
        EVENTS_URL, _event_payload(code="ROCK🎸"), format="json"
    )

    assert response.status_code == 400
    assert _error(response)["code"] == "VALIDATION_ERROR"
    assert Event.objects.count() == 0


@pytest.mark.django_db
@pytest.mark.parametrize("code", ["AB", "A" * 21, "C" * 100, "ROCK 25", "ROCK_25"])
def test_create_code_bad_lengths_and_shapes_rejected(api_client, code):
    client, _user = _authed_client(api_client, "adv-uni10@example.com", "admin")

    response = client.post(EVENTS_URL, _event_payload(code=code), format="json")

    assert response.status_code == 400
    assert _error(response)["code"] == "VALIDATION_ERROR"
    assert Event.objects.count() == 0


@pytest.mark.django_db
@pytest.mark.parametrize("code", ["ABC", "A" * 20, "R0CK-25-X"])
def test_create_code_boundary_lengths_accepted(api_client, code):
    client, _user = _authed_client(api_client, "adv-uni11@example.com", "admin")

    response = client.post(EVENTS_URL, _event_payload(code=code), format="json")

    assert response.status_code == 201
    assert response.data["code"] == code


@pytest.mark.django_db
def test_create_unicode_name_searchable(api_client):
    """§9 E35: non-Latin names are stored and found by substring."""
    client, _user = _authed_client(api_client, "adv-uni12@example.com", "admin")

    created = client.post(
        EVENTS_URL,
        _event_payload(code="ADV-JP", name="東京ロックフェス", venue="東京ドーム"),
        format="json",
    )
    assert created.status_code == 201

    found = client.get(SEARCH_URL, {"q": "ロック"})
    assert _search_codes(found) == ["ADV-JP"]


# =====================================================================
# 9. Malformed bodies, missing/extra fields, unknown routes, content-type
# =====================================================================


@pytest.mark.django_db
@pytest.mark.parametrize(
    "missing",
    ["code", "name", "venue", "category", "date_time", "ticket_price", "seats_available"],
)
def test_create_missing_each_required_field(api_client, missing):
    client, _user = _authed_client(api_client, "adv-miss@example.com", "admin")
    payload = _event_payload()
    del payload[missing]

    response = client.post(EVENTS_URL, payload, format="json")

    assert response.status_code == 400
    assert _error(response)["code"] == "VALIDATION_ERROR"
    assert missing in _error(response).get("details", {})
    assert Event.objects.count() == 0


@pytest.mark.django_db
def test_create_extra_unknown_field_is_ignored(api_client):
    """PROBE: the plan never says unknown create fields are an error;
    DRF ignores them."""
    client, _user = _authed_client(api_client, "adv-extra1@example.com", "admin")

    response = client.post(
        EVENTS_URL, _event_payload(surprise_field="hello"), format="json"
    )

    assert response.status_code == 201


@pytest.mark.django_db
def test_create_total_seats_is_read_only_and_ignored(api_client):
    """PINNING (§5.2): total_seats is set = seats_available at
    creation; a client-supplied value must not stick."""
    client, _user = _authed_client(api_client, "adv-extra2@example.com", "admin")

    response = client.post(
        EVENTS_URL, _event_payload(total_seats=999), format="json"
    )

    assert response.status_code == 201
    assert response.data["total_seats"] == 50
    assert response.data["seats_available"] == 50


@pytest.mark.django_db
def test_update_missing_field_rejected_full_update(api_client):
    """PINNING (§5.2): PUT is a full update — a partial payload 400s."""
    client, _user = _authed_client(api_client, "adv-miss2@example.com", "admin")
    event = _make_event(code="ADV-PUT1", days=30)

    response = client.put(
        f"{EVENTS_URL}/{event.id}", {"name": "Only A Name"}, format="json"
    )

    assert response.status_code == 400
    assert _error(response)["code"] == "VALIDATION_ERROR"


@pytest.mark.django_db
def test_update_extra_unknown_field_is_ignored(api_client):
    """PROBE: unknown fields on PUT are ignored like on create."""
    client, _user = _authed_client(api_client, "adv-extra3@example.com", "admin")
    event = _make_event(code="ADV-PUT2", days=30)

    response = client.put(
        f"{EVENTS_URL}/{event.id}",
        _event_payload(code="ADV-PUT2", surprise_field="hello"),
        format="json",
    )

    assert response.status_code == 200
    assert response.data["name"] == "Adversarial Night"


@pytest.mark.django_db
@override_settings(DEBUG=False, ALLOWED_HOSTS=["testserver"])
def test_patch_event_detail_is_not_allowed(api_client):
    """PROBE: the plan specifies PUT (full update) only; PATCH has no
    endpoint and must not silently succeed or 500 — 405 is the
    correct answer for a routed-but-unimplemented method."""
    client, _user = _authed_client(api_client, "adv-patch@example.com", "admin")
    event = _make_event(code="ADV-PATCH", days=30)

    response = client.patch(
        f"{EVENTS_URL}/{event.id}", {"name": "Patched Name"}, format="json"
    )

    assert response.status_code == 405
    assert _error(response)["code"] == "METHOD_NOT_ALLOWED"


@pytest.mark.django_db
def test_add_seats_missing_seats_rejected(api_client):
    client, _user = _authed_client(api_client, "adv-miss3@example.com", "admin")
    event = _make_event(seats_available=10, total_seats=10)

    response = client.post(f"{EVENTS_URL}/{event.id}/add-seats", {}, format="json")

    assert response.status_code == 400
    assert _error(response)["code"] == "INVALID_SEAT_COUNT"
    _assert_no_side_effects(event, 10, 0)


@pytest.mark.django_db
def test_add_seats_extra_unknown_field_is_ignored(api_client):
    """PROBE: unknown fields on add-seats are ignored."""
    client, _user = _authed_client(api_client, "adv-extra4@example.com", "admin")
    event = _make_event(seats_available=10, total_seats=10)

    response = client.post(
        f"{EVENTS_URL}/{event.id}/add-seats",
        {"seats": 5, "reason": "demand"},
        format="json",
    )

    assert response.status_code == 200
    assert response.data["seats_available"] == 15


@pytest.mark.django_db
@override_settings(DEBUG=False, ALLOWED_HOSTS=["testserver"])
def test_unknown_route_post_returns_not_found_envelope(api_client):
    response = api_client.post(
        "/api/definitely-not-a-route", {"x": 1}, format="json"
    )

    assert response.status_code == 404
    assert response.json() == {
        "error": {"code": "NOT_FOUND", "message": "The requested resource was not found."}
    }


@pytest.mark.django_db
@override_settings(DEBUG=False, ALLOWED_HOSTS=["testserver"])
def test_root_path_returns_not_found_envelope(api_client):
    response = api_client.get("/")

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "NOT_FOUND"


@pytest.mark.django_db
@override_settings(DEBUG=False, ALLOWED_HOSTS=["testserver"])
def test_event_detail_non_uuid_id_returns_not_found(api_client):
    """A malformed object id uses the event-specific not-found code."""
    client, _user = _authed_client(api_client, "adv-route1@example.com")

    response = client.get(f"{EVENTS_URL}/not-a-uuid")

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "EVENT_NOT_FOUND"


@pytest.mark.django_db
@override_settings(DEBUG=False, ALLOWED_HOSTS=["testserver"])
def test_event_detail_numeric_id_returns_not_found(api_client):
    client, _user = _authed_client(api_client, "adv-route2@example.com")

    response = client.get(f"{EVENTS_URL}/123")

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "EVENT_NOT_FOUND"


@pytest.mark.django_db
@override_settings(DEBUG=False, ALLOWED_HOSTS=["testserver"])
def test_events_trailing_slash_returns_not_found(api_client):
    """PROBE: the router is slash-less (trailing_slash=False), so
    /api/events/ is an unknown route, not the list."""
    client, _user = _authed_client(api_client, "adv-route3@example.com")

    response = client.get(f"{EVENTS_URL}/")

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "NOT_FOUND"


@pytest.mark.django_db
def test_create_malformed_json_uses_a_section_54_code(api_client):
    client, _user = _authed_client(api_client, "adv-badjson2@example.com", "admin")

    response = client.generic(
        "POST", EVENTS_URL, data=b'{"code": "ADV', content_type="application/json"
    )

    assert response.status_code == 400
    assert _error(response)["code"] in SECTION_54_CODES
    assert Event.objects.count() == 0


@pytest.mark.django_db
def test_create_with_form_encoded_seat_count_is_rejected(api_client):
    """Multipart numeric strings do not satisfy strict integer inputs."""
    client, _user = _authed_client(api_client, "adv-form@example.com", "admin")

    response = client.post(EVENTS_URL, _event_payload(), format="multipart")

    assert response.status_code == 400
    assert _error(response)["code"] == "VALIDATION_ERROR"
    assert Event.objects.count() == 0
