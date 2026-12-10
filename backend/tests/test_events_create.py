"""Event creation tests (Phase 2, plan §7.2).

All tests hit the real API (DRF APIClient) against the real PostgreSQL
test database. No mocks: dates are built relative to ``timezone.now()``.
"""

from datetime import datetime, timedelta

import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone

from accounts.services import issue_tokens

EVENTS_URL = "/api/events"


def _events():
    """Event manager, imported lazily: the model lands in commit #14."""
    from events.models import Event

    return _events()


def _make_user(email="admin@example.com", role="admin"):
    user = get_user_model().objects.create_user(
        email=email, full_name="Admin User", password="AdminPass1"
    )
    if role != "user":
        user.role = role
        user.save(update_fields=["role"])
    return user


def _authed_client(api_client, role="admin", email="admin@example.com"):
    user = _make_user(email=email, role=role)
    tokens = issue_tokens(user)
    api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
    return api_client, user


def _payload(**overrides):
    data = {
        "code": "ROCK25",
        "name": "Rock Night Live",
        "venue": "Town Hall, Bhuj",
        "category": "concert",
        "date_time": (timezone.now() + timedelta(days=30)).isoformat(),
        "ticket_price": "1500.00",
        "seats_available": 200,
    }
    data.update(overrides)
    return data


def _error(response):
    return response.data["error"]


@pytest.mark.django_db
def test_admin_can_create_event(api_client):
    client, _ = _authed_client(api_client)

    response = client.post(EVENTS_URL, _payload(), format="json")

    assert response.status_code == 201
    assert response.data["code"] == "ROCK25"
    assert response.data["name"] == "Rock Night Live"
    assert response.data["venue"] == "Town Hall, Bhuj"
    assert response.data["category"] == "concert"
    assert response.data["ticket_price"] == "1500.00"
    assert response.data["seats_available"] == 200
    assert response.data["total_seats"] == 200
    assert response.data["is_sold_out"] is False
    assert response.data["has_started"] is False
    assert response.data["is_bookable"] is True
    assert response.data["date_time"].endswith("Z")
    assert datetime.fromisoformat(
        response.data["date_time"].replace("Z", "+00:00")
    ) > timezone.now()
    assert response.data["created_at"]
    assert response.data["id"]
    assert _events().filter(code="ROCK25").exists()


@pytest.mark.django_db
def test_non_admin_create_is_forbidden(api_client):
    client, _ = _authed_client(api_client, role="user", email="user@example.com")

    response = client.post(EVENTS_URL, _payload(), format="json")

    assert response.status_code == 403
    assert _error(response)["code"] == "FORBIDDEN"
    assert not _events().exists()


@pytest.mark.django_db
def test_unauthenticated_create_is_unauthorised(api_client):
    response = api_client.post(EVENTS_URL, _payload(), format="json")

    assert response.status_code == 401
    assert _error(response)["code"] == "INVALID_TOKEN"
    assert not _events().exists()


@pytest.mark.django_db
def test_create_rejects_duplicate_code(api_client):
    client, _ = _authed_client(api_client)
    assert client.post(EVENTS_URL, _payload(), format="json").status_code == 201

    response = client.post(EVENTS_URL, _payload(name="Another Night"), format="json")

    assert response.status_code == 400
    assert _error(response)["code"] == "EVENT_CODE_EXISTS"
    assert "ROCK25" in _error(response)["message"]
    assert "code" in _error(response)["details"]
    assert _events().count() == 1


@pytest.mark.django_db
def test_create_rejects_duplicate_code_case_insensitive(api_client):
    client, _ = _authed_client(api_client)
    assert client.post(EVENTS_URL, _payload(), format="json").status_code == 201

    response = client.post(
        EVENTS_URL, _payload(code="rock25", name="Another Night"), format="json"
    )

    assert response.status_code == 400
    assert _error(response)["code"] == "EVENT_CODE_EXISTS"
    assert _events().count() == 1


@pytest.mark.django_db
def test_create_normalises_code_to_uppercase(api_client):
    client, _ = _authed_client(api_client)

    response = client.post(EVENTS_URL, _payload(code="rock25"), format="json")

    assert response.status_code == 201
    assert response.data["code"] == "ROCK25"
    assert _events().get().code == "ROCK25"


@pytest.mark.django_db
@pytest.mark.parametrize("bad_code", ["AB", "RO CK", "rock_25", "ROCK25!"])
def test_create_rejects_bad_code_format(api_client, bad_code):
    client, _ = _authed_client(api_client)

    response = client.post(EVENTS_URL, _payload(code=bad_code), format="json")

    assert response.status_code == 400
    assert _error(response)["code"] == "VALIDATION_ERROR"
    assert "code" in _error(response)["details"]
    assert not _events().exists()


@pytest.mark.django_db
def test_create_rejects_unknown_category(api_client):
    client, _ = _authed_client(api_client)

    response = client.post(EVENTS_URL, _payload(category="opera"), format="json")

    assert response.status_code == 400
    assert _error(response)["code"] == "VALIDATION_ERROR"
    assert "category" in _error(response)["details"]
    assert not _events().exists()


@pytest.mark.django_db
def test_create_rejects_past_date(api_client):
    client, _ = _authed_client(api_client)

    response = client.post(
        EVENTS_URL,
        _payload(date_time=(timezone.now() - timedelta(days=1)).isoformat()),
        format="json",
    )

    assert response.status_code == 400
    assert _error(response)["code"] == "INVALID_DATE"
    assert not _events().exists()


@pytest.mark.django_db
def test_create_rejects_negative_price(api_client):
    client, _ = _authed_client(api_client)

    response = client.post(EVENTS_URL, _payload(ticket_price="-5.00"), format="json")

    assert response.status_code == 400
    assert _error(response)["code"] == "VALIDATION_ERROR"
    assert "ticket_price" in _error(response)["details"]
    assert not _events().exists()


@pytest.mark.django_db
def test_create_rejects_negative_seats(api_client):
    client, _ = _authed_client(api_client)

    response = client.post(EVENTS_URL, _payload(seats_available=-1), format="json")

    assert response.status_code == 400
    assert _error(response)["code"] == "VALIDATION_ERROR"
    assert "seats_available" in _error(response)["details"]
    assert not _events().exists()


@pytest.mark.django_db
def test_create_allows_free_event(api_client):
    client, _ = _authed_client(api_client)

    response = client.post(EVENTS_URL, _payload(ticket_price="0.00"), format="json")

    assert response.status_code == 201
    assert response.data["ticket_price"] == "0.00"


@pytest.mark.django_db
def test_create_allows_zero_seats(api_client):
    client, _ = _authed_client(api_client)

    response = client.post(EVENTS_URL, _payload(seats_available=0), format="json")

    assert response.status_code == 201
    assert response.data["seats_available"] == 0
    assert response.data["total_seats"] == 0
    assert response.data["is_sold_out"] is True
    assert response.data["is_bookable"] is False


@pytest.mark.django_db
def test_create_sets_total_seats_equal_to_seats_available(api_client):
    client, _ = _authed_client(api_client)

    response = client.post(EVENTS_URL, _payload(seats_available=42), format="json")

    assert response.status_code == 201
    assert response.data["total_seats"] == 42
    assert _events().get().total_seats == 42


@pytest.mark.django_db
def test_create_requires_name_and_venue(api_client):
    client, _ = _authed_client(api_client)

    no_name = client.post(EVENTS_URL, _payload(name=""), format="json")
    assert no_name.status_code == 400
    assert _error(no_name)["code"] == "VALIDATION_ERROR"
    assert "name" in _error(no_name)["details"]

    payload = _payload()
    del payload["venue"]
    no_venue = client.post(EVENTS_URL, payload, format="json")
    assert no_venue.status_code == 400
    assert _error(no_venue)["code"] == "VALIDATION_ERROR"
    assert "venue" in _error(no_venue)["details"]
    assert not _events().exists()


@pytest.mark.django_db
def test_create_records_created_by_admin(api_client):
    client, admin = _authed_client(api_client)

    response = client.post(EVENTS_URL, _payload(), format="json")

    assert response.status_code == 201
    assert _events().get().created_by == admin
