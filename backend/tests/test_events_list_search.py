"""Upcoming-events list, detail and pagination tests (Phase 2, plan §7.2).

Search-filter tests are added in commit #18; this file covers the list
and detail behaviour. All tests hit the real API (DRF APIClient)
against the real PostgreSQL test database.
"""

import uuid
from datetime import timedelta

import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone

from accounts.services import issue_tokens
from events.models import Event

EVENTS_URL = "/api/events"


def _user_client(api_client, role="user", email="user@example.com"):
    user = get_user_model().objects.create_user(
        email=email, full_name="Regular User", password="UserPass1"
    )
    if role != "user":
        user.role = role
        user.save(update_fields=["role"])
    tokens = issue_tokens(user)
    api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
    return api_client


def _make_event(code, days=30, **overrides):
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


def _error(response):
    assert hasattr(response, "data"), "expected a JSON error envelope"
    return response.data["error"]


@pytest.mark.django_db
def test_list_returns_only_upcoming_events(api_client):
    client = _user_client(api_client)
    _make_event("PAST1", days=-1)
    upcoming = _make_event("FUTR1", days=5)

    response = client.get(EVENTS_URL)

    assert response.status_code == 200
    assert set(response.data) == {"count", "next", "previous", "results"}
    assert response.data["count"] == 1
    assert [event["code"] for event in response.data["results"]] == [upcoming.code]


@pytest.mark.django_db
def test_list_is_ordered_by_date_ascending(api_client):
    client = _user_client(api_client)
    _make_event("LATE1", days=30)
    _make_event("EARLY1", days=5)
    _make_event("MID1", days=15)

    response = client.get(EVENTS_URL)

    assert response.status_code == 200
    assert [event["code"] for event in response.data["results"]] == [
        "EARLY1",
        "MID1",
        "LATE1",
    ]


@pytest.mark.django_db
def test_list_includes_sold_out_events(api_client):
    client = _user_client(api_client)
    _make_event("SOLD1", seats_available=0, total_seats=100)

    response = client.get(EVENTS_URL)

    assert response.status_code == 200
    assert response.data["count"] == 1
    assert response.data["results"][0]["seats_available"] == 0
    assert response.data["results"][0]["is_sold_out"] is True


@pytest.mark.django_db
def test_list_is_paginated(api_client):
    client = _user_client(api_client)
    for index in range(12):
        _make_event(f"PAGE-{index:02d}", days=index + 1)

    first_page = client.get(EVENTS_URL)
    assert first_page.status_code == 200
    assert first_page.data["count"] == 12
    assert len(first_page.data["results"]) == 10
    assert first_page.data["next"] is not None
    assert first_page.data["previous"] is None

    second_page = client.get(EVENTS_URL, {"page": 2})
    assert second_page.status_code == 200
    assert len(second_page.data["results"]) == 2
    assert second_page.data["next"] is None
    assert second_page.data["previous"] is not None


@pytest.mark.django_db
def test_list_page_size_is_capped_at_50(api_client):
    client = _user_client(api_client)
    events = [
        Event(
            code=f"CAP-{index:02d}",
            name=f"Event CAP-{index:02d}",
            venue="Town Hall, Bhuj",
            category="concert",
            date_time=timezone.now() + timedelta(days=index + 1),
            ticket_price="100.00",
            seats_available=50,
            total_seats=50,
        )
        for index in range(55)
    ]
    Event.objects.bulk_create(events)

    response = client.get(EVENTS_URL, {"page_size": 100})

    assert response.status_code == 200
    assert response.data["count"] == 55
    assert len(response.data["results"]) == 50


@pytest.mark.django_db
def test_detail_returns_event(api_client):
    client = _user_client(api_client)
    event = _make_event("DET-1", days=10)

    response = client.get(f"{EVENTS_URL}/{event.id}")

    assert response.status_code == 200
    assert response.data["code"] == "DET-1"
    assert response.data["id"] == str(event.id)
    assert response.data["name"] == event.name


@pytest.mark.django_db
def test_detail_unknown_id_is_404(api_client):
    client = _user_client(api_client)

    response = client.get(f"{EVENTS_URL}/{uuid.uuid4()}")

    assert response.status_code == 404
    assert _error(response)["code"] == "EVENT_NOT_FOUND"
