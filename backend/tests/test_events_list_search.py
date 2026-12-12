"""Upcoming-events list, detail and pagination tests (Phase 2, plan §7.2).

Search-filter tests are added in commit #18; this file covers the list
and detail behaviour. All tests hit the real API (DRF APIClient)
against the real PostgreSQL test database.
"""

import uuid
from datetime import UTC, datetime, timedelta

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


SEARCH_URL = "/api/events/search"


def _seed_search_events():
    _make_event("SRCH-ROCK", days=10, name="Rock Night Live", ticket_price="1500.00")
    _make_event(
        "SRCH-JAZZ",
        days=20,
        name="Jazz Evening",
        venue="Riverfront Hall",
        ticket_price="800.00",
    )
    _make_event(
        "SRCH-TECH",
        days=30,
        name="Tech Conference 2026",
        venue="Convention Centre",
        category="conference",
        ticket_price="2500.00",
    )
    _make_event(
        "SRCH-FOOT",
        days=40,
        name="Football Derby",
        venue="City Stadium",
        category="sports",
        ticket_price="300.00",
    )
    _make_event(
        "SRCH-PAST",
        days=-5,
        name="Old Rock Festival",
        ticket_price="500.00",
    )


def _search_codes(response):
    return [event["code"] for event in response.data["results"]]


@pytest.mark.django_db
def test_date_search_uses_the_visitors_calendar_including_dst(api_client):
    client = _user_client(api_client)
    # Clocks go forward in Chicago. This calendar day is 23 hours long.
    _make_event("BEFORE", date_time=datetime(2030, 3, 10, 5, 59, tzinfo=UTC))
    _make_event("OPEN", date_time=datetime(2030, 3, 10, 6, tzinfo=UTC))
    _make_event("LATE", date_time=datetime(2030, 3, 11, 4, 59, tzinfo=UTC))
    _make_event("NEXT", date_time=datetime(2030, 3, 11, 5, tzinfo=UTC))
    dates = {"date_from": "2030-03-10", "date_to": "2030-03-10"}

    response = client.get(SEARCH_URL, {**dates, "time_zone": "America/Chicago"})
    assert response.status_code == 200
    assert _search_codes(response) == ["OPEN", "LATE"]
    assert _search_codes(client.get(SEARCH_URL, dates)) == ["BEFORE", "OPEN"]


@pytest.mark.django_db
def test_bad_search_timezone_is_a_field_error(api_client):
    client = _user_client(api_client)
    response = client.get(SEARCH_URL, {"date_from": "2030-03-10", "time_zone": "Mars/Olympus"})
    assert response.status_code == 400
    assert "time_zone" in _error(response)["details"]


@pytest.mark.django_db
def test_search_by_name_substring(api_client):
    client = _user_client(api_client)
    _seed_search_events()

    response = client.get(SEARCH_URL, {"q": "night"})

    assert response.status_code == 200
    assert _search_codes(response) == ["SRCH-ROCK"]


@pytest.mark.django_db
def test_search_by_venue_substring(api_client):
    client = _user_client(api_client)
    _seed_search_events()

    response = client.get(SEARCH_URL, {"venue": "riverfront"})

    assert response.status_code == 200
    assert _search_codes(response) == ["SRCH-JAZZ"]


@pytest.mark.django_db
def test_search_q_is_case_insensitive(api_client):
    client = _user_client(api_client)
    _seed_search_events()

    response = client.get(SEARCH_URL, {"q": "ROCK"})

    assert response.status_code == 200
    assert _search_codes(response) == ["SRCH-ROCK"]


@pytest.mark.django_db
def test_search_by_category(api_client):
    client = _user_client(api_client)
    _seed_search_events()

    response = client.get(SEARCH_URL, {"category": "concert"})

    assert response.status_code == 200
    assert _search_codes(response) == ["SRCH-ROCK", "SRCH-JAZZ"]


@pytest.mark.django_db
def test_search_by_date_range(api_client):
    client = _user_client(api_client)
    _seed_search_events()
    date_from = (timezone.now() + timedelta(days=10)).date().isoformat()
    date_to = (timezone.now() + timedelta(days=20)).date().isoformat()

    response = client.get(SEARCH_URL, {"date_from": date_from, "date_to": date_to})

    assert response.status_code == 200
    assert _search_codes(response) == ["SRCH-ROCK", "SRCH-JAZZ"]


@pytest.mark.django_db
def test_search_by_price_range(api_client):
    client = _user_client(api_client)
    _seed_search_events()

    response = client.get(SEARCH_URL, {"min_price": "1500", "max_price": "1500"})

    assert response.status_code == 200
    assert _search_codes(response) == ["SRCH-ROCK"]


@pytest.mark.django_db
def test_search_combines_filters_with_and(api_client):
    client = _user_client(api_client)
    _seed_search_events()

    response = client.get(SEARCH_URL, {"q": "rock", "category": "concert", "min_price": "1000"})

    assert response.status_code == 200
    assert _search_codes(response) == ["SRCH-ROCK"]


@pytest.mark.django_db
def test_search_rejects_date_from_after_date_to(api_client):
    client = _user_client(api_client)
    _seed_search_events()
    date_from = (timezone.now() + timedelta(days=20)).date().isoformat()
    date_to = (timezone.now() + timedelta(days=10)).date().isoformat()

    response = client.get(SEARCH_URL, {"date_from": date_from, "date_to": date_to})

    assert response.status_code == 400
    assert _error(response)["code"] == "INVALID_DATE"


@pytest.mark.django_db
def test_search_rejects_min_price_above_max_price(api_client):
    client = _user_client(api_client)
    _seed_search_events()

    response = client.get(SEARCH_URL, {"min_price": "2000", "max_price": "1000"})

    assert response.status_code == 400
    assert _error(response)["code"] == "VALIDATION_ERROR"


@pytest.mark.django_db
def test_search_rejects_bad_date_format(api_client):
    client = _user_client(api_client)
    _seed_search_events()

    response = client.get(SEARCH_URL, {"date_from": "2026-13-40"})

    assert response.status_code == 400
    assert _error(response)["code"] == "VALIDATION_ERROR"


@pytest.mark.django_db
def test_search_rejects_unknown_category(api_client):
    client = _user_client(api_client)
    _seed_search_events()

    response = client.get(SEARCH_URL, {"category": "opera"})

    assert response.status_code == 400
    assert _error(response)["code"] == "VALIDATION_ERROR"


@pytest.mark.django_db
def test_search_rejects_non_numeric_price(api_client):
    client = _user_client(api_client)
    _seed_search_events()

    response = client.get(SEARCH_URL, {"min_price": "cheap"})

    assert response.status_code == 400
    assert _error(response)["code"] == "VALIDATION_ERROR"


@pytest.mark.django_db
def test_search_with_no_params_returns_upcoming_only(api_client):
    client = _user_client(api_client)
    _seed_search_events()

    response = client.get(SEARCH_URL)

    assert response.status_code == 200
    assert _search_codes(response) == [
        "SRCH-ROCK",
        "SRCH-JAZZ",
        "SRCH-TECH",
        "SRCH-FOOT",
    ]


@pytest.mark.django_db
def test_search_can_return_past_events_when_range_covers_them(api_client):
    client = _user_client(api_client)
    _seed_search_events()
    date_from = (timezone.now() - timedelta(days=10)).date().isoformat()
    date_to = (timezone.now() - timedelta(days=1)).date().isoformat()

    response = client.get(SEARCH_URL, {"date_from": date_from, "date_to": date_to})

    assert response.status_code == 200
    assert _search_codes(response) == ["SRCH-PAST"]


@pytest.mark.django_db
def test_search_empty_result_returns_empty_list_not_error(api_client):
    client = _user_client(api_client)
    _seed_search_events()

    response = client.get(SEARCH_URL, {"q": "zzzz-no-such-event"})

    assert response.status_code == 200
    assert response.data["count"] == 0
    assert response.data["results"] == []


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


# --- Final fix wave: unauthenticated 401 pins (B7) + date_to-alone (B9) ---


@pytest.mark.django_db
def test_unauthenticated_list_returns_401(api_client):
    response = api_client.get(EVENTS_URL)

    assert response.status_code == 401
    assert _error(response)["code"] == "INVALID_TOKEN"


@pytest.mark.django_db
def test_unauthenticated_search_returns_401(api_client):
    response = api_client.get(SEARCH_URL, {"q": "rock"})

    assert response.status_code == 401
    assert _error(response)["code"] == "INVALID_TOKEN"


@pytest.mark.django_db
def test_unauthenticated_detail_returns_401(api_client):
    event = _make_event("DET-401", days=10)

    response = api_client.get(f"{EVENTS_URL}/{event.id}")

    assert response.status_code == 401
    assert _error(response)["code"] == "INVALID_TOKEN"


@pytest.mark.django_db
def test_search_date_to_alone_returns_past_events(api_client):
    """B9 pin (coordinator ruling): ANY date parameter lifts the
    upcoming-only filter — date_to alone is enough. The Phase 2 ledger
    ruling (only date_from lifts it) is overruled by plan A3 + §5.4
    ("no date parameters → upcoming only"; "Search has no
    upcoming-only filter"), and the code already implements the plan's
    reading, so this test pins behaviour, it does not change it.
    """
    client = _user_client(api_client)
    _seed_search_events()
    date_to = (timezone.now() - timedelta(days=1)).date().isoformat()

    response = client.get(SEARCH_URL, {"date_to": date_to})

    assert response.status_code == 200
    assert _search_codes(response) == ["SRCH-PAST"]
