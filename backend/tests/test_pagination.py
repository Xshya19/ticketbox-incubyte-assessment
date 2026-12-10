"""Out-of-range pagination tests (Task 6, plan §9 E28).

An out-of-range *numeric* page must return 200 with empty ``results`` and
the true ``count``; non-numeric / non-positive page values keep DRF's 404.
All tests hit the real API (DRF APIClient) against the real PostgreSQL
test database.
"""

from datetime import timedelta

import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone

from accounts.services import issue_tokens
from events.models import Event

EVENTS_URL = "/api/events"
BOOKINGS_ME_URL = "/api/bookings/me"


def _user_client(api_client, email="user@example.com"):
    user = get_user_model().objects.create_user(
        email=email, full_name="Regular User", password="UserPass1"
    )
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


def _seed_events(count=12):
    for index in range(count):
        _make_event(f"PAG-{index:02d}", days=index + 1)


def _error(response):
    assert hasattr(response, "data"), "expected a JSON error envelope"
    return response.data["error"]


@pytest.mark.django_db
def test_out_of_range_page_returns_empty_page_with_true_count(api_client):
    client = _user_client(api_client)
    _seed_events(12)

    first_page = client.get(EVENTS_URL, {"page": 1, "page_size": 10})
    assert first_page.status_code == 200
    assert first_page.data["count"] == 12

    response = client.get(EVENTS_URL, {"page": 200, "page_size": 10})

    assert response.status_code == 200
    assert set(response.data) == {"count", "next", "previous", "results"}
    assert response.data["results"] == []
    assert response.data["count"] == first_page.data["count"]
    assert response.data["count"] == 12
    assert response.data["next"] is None
    # Previous links back to the last real page (page 2 of 2).
    assert response.data["previous"] is not None
    assert "page=2" in response.data["previous"]


@pytest.mark.django_db
def test_out_of_range_page_on_bookings_list_returns_empty_page(api_client):
    client = _user_client(api_client)
    event = _make_event("PAG-BOOK", days=30)
    booked = client.post(f"/api/events/{event.id}/book", {"tickets": 1}, format="json")
    assert booked.status_code == 201

    first_page = client.get(BOOKINGS_ME_URL, {"page": 1, "page_size": 10})
    assert first_page.status_code == 200
    assert first_page.data["count"] == 1

    response = client.get(BOOKINGS_ME_URL, {"page": 200, "page_size": 10})

    assert response.status_code == 200
    assert response.data["results"] == []
    assert response.data["count"] == first_page.data["count"]
    assert response.data["count"] == 1
    assert response.data["next"] is None


@pytest.mark.django_db
def test_in_range_page_still_returns_its_page(api_client):
    client = _user_client(api_client)
    _seed_events(12)

    response = client.get(EVENTS_URL, {"page": 2, "page_size": 10})

    assert response.status_code == 200
    assert response.data["count"] == 12
    assert len(response.data["results"]) == 2
    assert response.data["next"] is None
    assert response.data["previous"] is not None


@pytest.mark.django_db
def test_non_numeric_page_still_404s(api_client):
    client = _user_client(api_client)
    _seed_events(12)

    response = client.get(EVENTS_URL, {"page": "abc", "page_size": 10})

    assert response.status_code == 404
    assert _error(response)["code"] == "NOT_FOUND"


@pytest.mark.django_db
@pytest.mark.parametrize("page", ["0", "-1"])
def test_non_positive_page_still_404s(api_client, page):
    client = _user_client(api_client)
    _seed_events(12)

    response = client.get(EVENTS_URL, {"page": page, "page_size": 10})

    assert response.status_code == 404
    assert _error(response)["code"] == "NOT_FOUND"


@pytest.mark.django_db
def test_empty_page_param_still_404s(api_client):
    client = _user_client(api_client)
    _seed_events(12)

    response = client.get(EVENTS_URL, {"page": "", "page_size": 10})

    assert response.status_code == 404
    assert _error(response)["code"] == "NOT_FOUND"


@pytest.mark.django_db
def test_empty_queryset_out_of_range_page_returns_empty_page(api_client):
    client = _user_client(api_client)
    # No events exist: the queryset is empty, so there is a single
    # (empty) page and page 200 is out of range.
    response = client.get(EVENTS_URL, {"page": 200, "page_size": 10})

    assert response.status_code == 200
    assert set(response.data) == {"count", "next", "previous", "results"}
    assert response.data["results"] == []
    assert response.data["count"] == 0
    assert response.data["next"] is None
    # ``previous`` clamps to the only real page (page 1), so it carries
    # no ``page=`` parameter at all.
    assert response.data["previous"] is not None
    assert "page=" not in response.data["previous"]


@pytest.mark.django_db
def test_page_last_returns_the_last_page(api_client):
    client = _user_client(api_client)
    _seed_events(12)

    response = client.get(EVENTS_URL, {"page": "last", "page_size": 10})

    assert response.status_code == 200
    assert response.data["count"] == 12
    assert len(response.data["results"]) == 2
    assert response.data["next"] is None
    assert response.data["previous"] is not None
