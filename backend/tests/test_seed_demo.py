"""seed_demo management command tests (Phase 2, carried from Phase 1).

The seed is dev-only: it refuses to run unless DEBUG is True and
SEED_DEMO=true. It creates the admin and 12 demo events across all 5
categories, including one sold-out event, one starting in 2 hours and
one past event (which the list endpoint hides).
"""

from collections import Counter
from datetime import timedelta
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from django.core.management import CommandError, call_command
from django.test import override_settings
from django.utils import timezone

from bookings.models import Booking
from bookings.services import book_tickets
from events.models import Event
from events.services import update_event

ADMIN_EMAIL = "admin@ticketbox.dev"
ADMIN_PASSWORD = "Admin@123"


@pytest.fixture
def seed_env(monkeypatch):
    monkeypatch.setenv("SEED_DEMO", "true")


@pytest.mark.django_db
@override_settings(DEBUG=True)
def test_seed_creates_admin_and_twelve_events(api_client, seed_env):
    call_command("seed_demo")

    admin = get_user_model().objects.get(email=ADMIN_EMAIL)
    assert admin.role == "admin"
    assert admin.check_password(ADMIN_PASSWORD)
    assert Event.objects.count() == 12
    assert set(Event.objects.values_list("category", flat=True)) == {
        "concert",
        "conference",
        "sports",
        "theatre",
        "other",
    }
    assert Event.objects.filter(seats_available=0).count() == 1
    assert Event.objects.filter(date_time__lt=timezone.now()).count() == 1
    assert Counter(Event.objects.values_list("category", flat=True)) == {
        "theatre": 3,
        "concert": 3,
        "sports": 2,
        "conference": 2,
        "other": 2,
    }
    soon = Event.objects.get(code="TB-2026-002")
    assert (soon.date_time - timezone.now()).total_seconds() < 3 * 3600


@pytest.mark.django_db
@override_settings(DEBUG=True)
def test_seed_refuses_without_env_flag(monkeypatch):
    monkeypatch.delenv("SEED_DEMO", raising=False)

    with pytest.raises(CommandError, match="SEED_DEMO=true"):
        call_command("seed_demo")

    assert not Event.objects.exists()
    assert not get_user_model().objects.filter(email=ADMIN_EMAIL).exists()


@pytest.mark.django_db
@override_settings(DEBUG=False)
def test_seed_refuses_when_debug_is_false(seed_env):
    with pytest.raises(CommandError, match="DEBUG"):
        call_command("seed_demo")

    assert not Event.objects.exists()
    assert not get_user_model().objects.filter(email=ADMIN_EMAIL).exists()


@pytest.mark.django_db
@override_settings(DEBUG=True)
def test_seed_is_idempotent(seed_env):
    call_command("seed_demo")
    call_command("seed_demo")

    assert Event.objects.count() == 12
    assert get_user_model().objects.filter(email=ADMIN_EMAIL).count() == 1


@pytest.mark.django_db
@override_settings(DEBUG=True)
def test_seed_preserves_booked_event_on_second_run(seed_env):
    call_command("seed_demo")
    event = Event.objects.get(code="TB-2026-002")
    edited_date = timezone.now() + timedelta(days=7)
    update_event(
        event,
        name="Rescheduled concert",
        venue="New venue",
        date_time=edited_date,
        ticket_price=Decimal("125.50"),
        seats_available=195,
    )
    user = get_user_model().objects.create_user(
        email="seed-booker@example.com", full_name="Demo Booker", password="UserPass1"
    )
    booking = book_tickets(user=user, event_id=event.pk, tickets=2)
    other_event = Event.objects.get(code="TB-2026-003")
    original_date = other_event.date_time

    call_command("seed_demo")

    event.refresh_from_db()
    other_event.refresh_from_db()
    booking.refresh_from_db()
    assert event.seats_available == 193
    assert event.total_seats == 815
    assert event.name == "Rescheduled concert"
    assert event.venue == "New venue"
    assert event.date_time == edited_date
    assert event.ticket_price == Decimal("125.50")
    assert other_event.date_time == original_date
    assert booking.event_id == event.pk
    assert booking.user_id == user.pk
    assert booking.status == Booking.Status.CONFIRMED
    assert booking.tickets == 2
    assert booking.total_price == Decimal("251.00")


@pytest.mark.django_db
@override_settings(DEBUG=True)
def test_seed_past_event_is_hidden_from_list(api_client, seed_env):
    from accounts.services import issue_tokens

    call_command("seed_demo")
    user = get_user_model().objects.create_user(
        email="user@example.com", full_name="Regular User", password="UserPass1"
    )
    tokens = issue_tokens(user)
    api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")

    response = api_client.get("/api/events", {"page_size": 50})

    assert response.status_code == 200
    codes = [event["code"] for event in response.data["results"]]
    assert "TB-2026-001" not in codes
    assert "TB-2026-002" in codes
    assert "TB-2026-004" in codes
