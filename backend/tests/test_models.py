"""Model pinning tests: DB constraints and properties (Phase 3, plan §7.2)."""

from datetime import timedelta

import pytest
from django.db import IntegrityError
from django.utils import timezone

from bookings.models import Booking
from events.models import Event


def _make_event(**overrides):
    defaults = {
        "code": "ROCK25",
        "name": "Rock Night Live",
        "venue": "Town Hall, Bhuj",
        "category": "concert",
        "date_time": timezone.now() + timedelta(days=30),
        "ticket_price": "1500.00",
        "seats_available": 200,
        "total_seats": 200,
    }
    defaults.update(overrides)
    return Event.objects.create(**defaults)


@pytest.mark.django_db
def test_event_code_unique_constraint_at_db_level():
    _make_event(code="ROCK25")
    with pytest.raises(IntegrityError):
        _make_event(code="ROCK25")


@pytest.mark.django_db
def test_seats_available_check_constraint_blocks_negative():
    with pytest.raises(IntegrityError):
        _make_event(seats_available=-1, total_seats=0)


@pytest.mark.django_db
def test_price_check_constraint_blocks_negative():
    with pytest.raises(IntegrityError):
        _make_event(ticket_price="-1.00")


@pytest.mark.django_db
def test_event_is_sold_out_property():
    assert _make_event(code="SOLD25", seats_available=0, total_seats=0).is_sold_out is True
    assert _make_event(code="OPEN25", seats_available=5, total_seats=5).is_sold_out is False


@pytest.mark.django_db
def test_event_has_started_property():
    assert _make_event(code="PAST25", date_time=timezone.now() - timedelta(days=1)).has_started is True
    assert _make_event(code="FUT25").has_started is False


@pytest.mark.django_db
def test_booking_can_cancel_property():
    from django.contrib.auth import get_user_model

    user = get_user_model().objects.create_user(
        email="model@example.com", full_name="Test User", password="testpass123"
    )
    event = _make_event()
    booking = Booking.objects.create(
        user=user, event=event, tickets=2, total_price="3000.00"
    )
    assert booking.can_cancel is True
    booking.status = Booking.Status.CANCELLED
    assert booking.can_cancel is False
    past_event = _make_event(
        code="PAST26", date_time=timezone.now() - timedelta(days=1)
    )
    past_booking = Booking.objects.create(
        user=user, event=past_event, tickets=1, total_price="1500.00"
    )
    assert past_booking.can_cancel is False
