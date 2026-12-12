"""Domain 7 — API contract audit (deep test audit, plan §5 in full).

Reads plan §5.1-§5.4 line by line and re-verifies, for every one of
the 13 routes (register, login, refresh, create/list/search/detail/
update/delete event, book, add-seats, my-bookings, cancel):

* exact status code for success and for every failure mode;
* exact response envelope (success shape; error shape
  ``{error: {code, message, details?}}`` — ``details`` present only
  when there are field errors, omitted otherwise);
* exact error code from the §5.4 table for every failure, including
  the precedence corners (sold-out booking is INVALID_TICKET_COUNT,
  race loser is SEATS_UNAVAILABLE, login failure is 400
  INVALID_CREDENTIALS not 401, one-more-than-remaining is
  INVALID_TICKET_COUNT);
* exact field names/types in every response (no extra/missing fields
  vs the plan — booking responses carry no ``user`` field; booking
  shape has exactly the BR-4/§5.3 fields);
* pagination envelope shape (count/next/previous/results, page_size
  cap 50);
* every §2.2 business rule re-verified;
* error envelope on unknown routes (404 NOT_FOUND) and on
  method-not-allowed (405).

Tests that assert behaviour the plan does NOT pin are marked
``# UNPINNED`` in a comment and in the report; they document the
observed precedence so the fix wave can decide, not silently bless it.
"""

import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from django.db import connection
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APIClient
from rest_framework_simplejwt.tokens import AccessToken, RefreshToken

from accounts.services import issue_tokens
from bookings.models import Booking
from events.models import Event

REGISTER_URL = "/api/auth/register"
LOGIN_URL = "/api/auth/login"
REFRESH_URL = "/api/auth/refresh"
EVENTS_URL = "/api/events"
SEARCH_URL = "/api/events/search"
BOOKINGS_ME_URL = "/api/bookings/me"

EVENT_FIELDS = {
    "id",
    "code",
    "name",
    "venue",
    "category",
    "date_time",
    "ticket_price",
    "seats_available",
    "total_seats",
    "is_sold_out",
    "has_started",
    "is_bookable",
    "created_at",
}
BOOKING_FIELDS = {
    "attendee_name",
    "id",
    "event",
    "tickets",
    "total_price",
    "status",
    "booked_at",
    "cancelled_at",
    "can_cancel",
}
BOOKING_EVENT_FIELDS = {"id", "code", "name", "venue", "date_time"}
USER_FIELDS = {"id", "email", "full_name", "role"}


# ---------------------------------------------------------------- helpers


def _make_user(email, role="user"):
    user = get_user_model().objects.create_user(
        email=email, full_name="Test User", password="TestPass1"
    )
    if role != "user":
        user.role = role
        user.save(update_fields=["role"])
    return user


def _client_for(api_client, email, role="user"):
    user = _make_user(email, role=role)
    tokens = issue_tokens(user)
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
    return client, user, tokens


def _make_event(code="ROCK25", days=30, **overrides):
    data = {
        "code": code,
        "name": "Rock Night Live",
        "venue": "Town Hall, Bhuj",
        "category": "concert",
        "date_time": timezone.now() + timedelta(days=days),
        "ticket_price": "1500.00",
        "seats_available": 200,
        "total_seats": 200,
    }
    data.update(overrides)
    return Event.objects.create(**data)


def _event_payload(code="ROCK25", **overrides):
    payload = {
        "code": code,
        "name": "Rock Night Live",
        "venue": "Town Hall, Bhuj",
        "category": "concert",
        "date_time": (timezone.now() + timedelta(days=30)).isoformat(),
        "ticket_price": "1500.00",
        "seats_available": 200,
    }
    payload.update(overrides)
    return payload


def _register(api_client, email="aayush@example.com", **overrides):
    payload = {
        "email": email,
        "full_name": "Aayush Tiwari",
        "password": "Passw0rd!",
        "password2": "Passw0rd!",
    }
    payload.update(overrides)
    return api_client.post(REGISTER_URL, payload, format="json")


def _book(client, event, tickets=2):
    return client.post(f"/api/events/{event.id}/book", {"tickets": tickets}, format="json")


def _assert_error(response, status, code, details_keys=None):
    """Pin the §5.4 envelope exactly.

    Top level is exactly {"error"}; error is exactly
    {"code", "message"} plus "details" only when details_keys is
    given (field errors). ``message`` is a non-empty string.
    """
    assert response.status_code == status, response.content
    data = response.data if hasattr(response, "data") else response.json()
    assert set(data.keys()) == {"error"}, data
    error = data["error"]
    expected_keys = {"code", "message"} | ({"details"} if details_keys is not None else set())
    assert set(error.keys()) == expected_keys, error
    assert error["code"] == code, error
    assert isinstance(error["message"], str) and error["message"]
    if details_keys is not None:
        assert isinstance(error["details"], dict)
        assert set(error["details"].keys()) == set(details_keys), error["details"]
    return error


def _assert_page_envelope(response, status=200):
    assert response.status_code == status, response.content
    assert set(response.data.keys()) == {"count", "next", "previous", "results"}, response.data
    assert isinstance(response.data["count"], int)
    assert isinstance(response.data["results"], list)
    return response.data


# ---------------------------------------------------------------- §5.1 auth


@pytest.mark.django_db
def test_register_success_exact_shape_and_types(api_client):
    response = _register(api_client)

    assert response.status_code == 201
    assert set(response.data.keys()) == {"access", "refresh", "user"}, response.data
    assert isinstance(response.data["access"], str) and response.data["access"]
    assert isinstance(response.data["refresh"], str) and response.data["refresh"]
    assert set(response.data["user"].keys()) == USER_FIELDS
    user = response.data["user"]
    assert isinstance(user["id"], int)
    assert user["email"] == "aayush@example.com"
    assert user["full_name"] == "Aayush Tiwari"
    assert user["role"] == "user"
    # Tokens are real JWTs for this user.
    assert int(AccessToken(response.data["access"])["user_id"]) == user["id"]


@pytest.mark.django_db
def test_register_duplicate_email_error_has_field_details(api_client):
    assert _register(api_client).status_code == 201

    response = _register(api_client)

    _assert_error(response, 400, "VALIDATION_ERROR", details_keys={"email"})


@pytest.mark.django_db
def test_register_missing_full_name_is_validation_error_with_details(api_client):
    response = api_client.post(
        REGISTER_URL,
        {"email": "aayush@example.com", "password": "Passw0rd!", "password2": "Passw0rd!"},
        format="json",
    )

    _assert_error(response, 400, "VALIDATION_ERROR", details_keys={"full_name"})


@pytest.mark.django_db
def test_register_missing_password2_is_validation_error_with_details(api_client):
    response = api_client.post(
        REGISTER_URL,
        {"email": "aayush@example.com", "full_name": "Aayush Tiwari", "password": "Passw0rd!"},
        format="json",
    )

    _assert_error(response, 400, "VALIDATION_ERROR", details_keys={"password2"})


@pytest.mark.django_db
def test_register_password_digits_only_is_validation_error(api_client):
    response = _register(api_client, password="12345678", password2="12345678")

    _assert_error(response, 400, "VALIDATION_ERROR", details_keys={"password"})


@pytest.mark.django_db
def test_register_invalid_email_format_is_validation_error(api_client):
    response = _register(api_client, email="not-an-email")

    _assert_error(response, 400, "VALIDATION_ERROR", details_keys={"email"})


@pytest.mark.django_db
def test_login_success_exact_shape(api_client):
    assert _register(api_client).status_code == 201

    response = api_client.post(
        LOGIN_URL, {"email": "aayush@example.com", "password": "Passw0rd!"}, format="json"
    )

    assert response.status_code == 200
    assert set(response.data.keys()) == {"access", "refresh", "user"}, response.data
    assert set(response.data["user"].keys()) == USER_FIELDS
    assert response.data["user"]["email"] == "aayush@example.com"
    assert response.data["user"]["role"] == "user"


@pytest.mark.django_db
def test_login_wrong_password_is_400_not_401_with_no_details(api_client):
    assert _register(api_client).status_code == 201

    response = api_client.post(
        LOGIN_URL, {"email": "aayush@example.com", "password": "Wr0ngPass!"}, format="json"
    )

    error = _assert_error(response, 400, "INVALID_CREDENTIALS")
    assert error["message"] == "Email or password is incorrect."


@pytest.mark.django_db
def test_login_unknown_email_is_400_not_401_with_no_details(api_client):
    response = api_client.post(
        LOGIN_URL, {"email": "nobody@example.com", "password": "Wr0ngPass!"}, format="json"
    )

    error = _assert_error(response, 400, "INVALID_CREDENTIALS")
    assert error["message"] == "Email or password is incorrect."


@pytest.mark.django_db
def test_login_missing_email_is_validation_error_not_invalid_credentials(api_client):
    response = api_client.post(LOGIN_URL, {"password": "Passw0rd!"}, format="json")

    _assert_error(response, 400, "VALIDATION_ERROR", details_keys={"email"})


@pytest.mark.django_db
def test_login_invalid_email_format_is_validation_error(api_client):
    response = api_client.post(
        LOGIN_URL, {"email": "not-an-email", "password": "Passw0rd!"}, format="json"
    )

    _assert_error(response, 400, "VALIDATION_ERROR", details_keys={"email"})


@pytest.mark.django_db
def test_login_empty_password_is_validation_error(api_client):
    assert _register(api_client).status_code == 201

    response = api_client.post(
        LOGIN_URL, {"email": "aayush@example.com", "password": ""}, format="json"
    )

    _assert_error(response, 400, "VALIDATION_ERROR", details_keys={"password"})


@pytest.mark.django_db
def test_refresh_success_returns_access_and_rotated_refresh(api_client):
    """Rotation contract: the response carries the new access token AND
    the replacement refresh token (the presented one is blacklisted)."""
    refresh = _register(api_client).data["refresh"]

    response = api_client.post(REFRESH_URL, {"refresh": refresh}, format="json")

    assert response.status_code == 200
    assert set(response.data.keys()) == {"access", "refresh"}, response.data
    assert response.data["refresh"] != refresh
    token = AccessToken(response.data["access"])
    assert token["email"] == "aayush@example.com"


@pytest.mark.django_db
def test_refresh_invalid_token_is_401_invalid_token_no_details(api_client):
    response = api_client.post(REFRESH_URL, {"refresh": "not-a-token"}, format="json")

    _assert_error(response, 401, "INVALID_TOKEN")


@pytest.mark.django_db
def test_refresh_missing_token_field_is_validation_error(api_client):
    response = api_client.post(REFRESH_URL, {}, format="json")

    _assert_error(response, 400, "VALIDATION_ERROR", details_keys={"refresh"})


@pytest.mark.django_db
def test_refresh_with_access_token_instead_of_refresh_is_401(api_client):
    access = _register(api_client).data["access"]

    response = api_client.post(REFRESH_URL, {"refresh": access}, format="json")

    _assert_error(response, 401, "INVALID_TOKEN")


@pytest.mark.django_db
def test_refresh_expired_refresh_token_is_401_invalid_token(api_client):
    user = _make_user("expiry@example.com")
    refresh = RefreshToken.for_user(user)
    refresh.set_exp(lifetime=timedelta(seconds=-1))

    response = api_client.post(REFRESH_URL, {"refresh": str(refresh)}, format="json")

    _assert_error(response, 401, "INVALID_TOKEN")


# ---------------------------------------------------------------- §5.2 events: create


@pytest.mark.django_db
def test_create_event_success_exact_field_set_and_types(api_client):
    client, _user, _t = _client_for(api_client, "admin@example.com", "admin")

    response = client.post(EVENTS_URL, _event_payload(), format="json")

    assert response.status_code == 201, response.data
    assert set(response.data.keys()) == EVENT_FIELDS, response.data
    data = response.data
    assert str(uuid.UUID(str(data["id"]))) == str(data["id"])
    assert data["code"] == "ROCK25"
    assert data["name"] == "Rock Night Live"
    assert data["venue"] == "Town Hall, Bhuj"
    assert data["category"] == "concert"
    assert isinstance(data["ticket_price"], str) and data["ticket_price"] == "1500.00"
    assert isinstance(data["seats_available"], int) and data["seats_available"] == 200
    assert isinstance(data["total_seats"], int) and data["total_seats"] == 200
    assert data["is_sold_out"] is False
    assert data["has_started"] is False
    assert data["is_bookable"] is True
    assert data["date_time"].endswith("Z")
    assert data["created_at"]


@pytest.mark.django_db
def test_create_event_duplicate_code_error_has_field_details(api_client):
    client, _u, _t = _client_for(api_client, "admin@example.com", "admin")
    assert client.post(EVENTS_URL, _event_payload(), format="json").status_code == 201

    response = client.post(EVENTS_URL, _event_payload(), format="json")

    error = _assert_error(response, 400, "EVENT_CODE_EXISTS", details_keys={"code"})
    assert "ROCK25" in error["message"]


@pytest.mark.django_db
def test_create_event_duplicate_code_lowercase_variant_is_same_code(api_client):
    client, _u, _t = _client_for(api_client, "admin@example.com", "admin")
    assert client.post(EVENTS_URL, _event_payload(), format="json").status_code == 201

    response = client.post(EVENTS_URL, _event_payload(code="rock25"), format="json")

    _assert_error(response, 400, "EVENT_CODE_EXISTS", details_keys={"code"})


@pytest.mark.django_db
def test_create_event_past_date_is_invalid_date_with_details(api_client):
    client, _u, _t = _client_for(api_client, "admin@example.com", "admin")

    response = client.post(
        EVENTS_URL,
        _event_payload(date_time=(timezone.now() - timedelta(days=1)).isoformat()),
        format="json",
    )

    _assert_error(response, 400, "INVALID_DATE", details_keys={"date_time"})


@pytest.mark.django_db
def test_create_event_bad_category_is_validation_error(api_client):
    client, _u, _t = _client_for(api_client, "admin@example.com", "admin")

    response = client.post(EVENTS_URL, _event_payload(category="bogus"), format="json")

    _assert_error(response, 400, "VALIDATION_ERROR", details_keys={"category"})


@pytest.mark.django_db
def test_create_event_bad_code_format_is_validation_error(api_client):
    client, _u, _t = _client_for(api_client, "admin@example.com", "admin")

    response = client.post(EVENTS_URL, _event_payload(code="R!"), format="json")

    _assert_error(response, 400, "VALIDATION_ERROR", details_keys={"code"})


@pytest.mark.django_db
def test_create_event_negative_price_is_validation_error(api_client):
    client, _u, _t = _client_for(api_client, "admin@example.com", "admin")

    response = client.post(EVENTS_URL, _event_payload(ticket_price="-5.00"), format="json")

    _assert_error(response, 400, "VALIDATION_ERROR", details_keys={"ticket_price"})


@pytest.mark.django_db
def test_create_event_price_with_three_decimals_is_validation_error(api_client):
    client, _u, _t = _client_for(api_client, "admin@example.com", "admin")

    response = client.post(EVENTS_URL, _event_payload(ticket_price="10.999"), format="json")

    _assert_error(response, 400, "VALIDATION_ERROR", details_keys={"ticket_price"})


@pytest.mark.django_db
def test_create_event_negative_seats_is_validation_error(api_client):
    client, _u, _t = _client_for(api_client, "admin@example.com", "admin")

    response = client.post(EVENTS_URL, _event_payload(seats_available=-1), format="json")

    _assert_error(response, 400, "VALIDATION_ERROR", details_keys={"seats_available"})


@pytest.mark.django_db
def test_create_event_missing_name_is_validation_error(api_client):
    client, _u, _t = _client_for(api_client, "admin@example.com", "admin")
    payload = _event_payload()
    del payload["name"]

    response = client.post(EVENTS_URL, payload, format="json")

    _assert_error(response, 400, "VALIDATION_ERROR", details_keys={"name"})


@pytest.mark.django_db
def test_create_event_free_event_price_zero_succeeds(api_client):
    client, _u, _t = _client_for(api_client, "admin@example.com", "admin")

    response = client.post(EVENTS_URL, _event_payload(ticket_price="0.00"), format="json")

    assert response.status_code == 201
    assert response.data["ticket_price"] == "0.00"
    assert response.data["is_bookable"] is True


@pytest.mark.django_db
def test_create_event_non_admin_is_403_forbidden_no_details(api_client):
    client, _u, _t = _client_for(api_client, "user@example.com", "user")

    response = client.post(EVENTS_URL, _event_payload(), format="json")

    _assert_error(response, 403, "FORBIDDEN")


@pytest.mark.django_db
def test_create_event_unauthenticated_is_401_invalid_token(api_client):
    response = api_client.post(EVENTS_URL, _event_payload(), format="json")

    _assert_error(response, 401, "INVALID_TOKEN")


@pytest.mark.django_db
def test_create_event_malformed_token_is_401_invalid_token(api_client):
    api_client.credentials(HTTP_AUTHORIZATION="Bearer not-a-token")

    response = api_client.post(EVENTS_URL, _event_payload(), format="json")

    _assert_error(response, 401, "INVALID_TOKEN")


# ---------------------------------------------------------------- §5.2 events: list/detail/search


@pytest.mark.django_db
def test_list_envelope_exact_keys_and_default_page_size(api_client):
    client, _u, _t = _client_for(api_client, "user@example.com")
    for i in range(12):
        _make_event(code=f"EV-{i:02d}", days=i + 1)

    data = _assert_page_envelope(client.get(EVENTS_URL))

    assert data["count"] == 12
    assert len(data["results"]) == 10  # default page_size=10
    assert data["next"] is not None
    assert data["previous"] is None
    assert all(set(item.keys()) == EVENT_FIELDS for item in data["results"])


@pytest.mark.django_db
def test_list_page_size_is_capped_at_50(api_client):
    client, _u, _t = _client_for(api_client, "user@example.com")
    for i in range(55):
        _make_event(code=f"CAP-{i:02d}", days=i + 1)

    data = _assert_page_envelope(client.get(f"{EVENTS_URL}?page_size=100"))

    assert data["count"] == 55
    assert len(data["results"]) == 50


@pytest.mark.django_db
def test_list_page_size_param_is_honoured(api_client):
    client, _u, _t = _client_for(api_client, "user@example.com")
    for i in range(6):
        _make_event(code=f"PS-{i:02d}", days=i + 1)

    data = _assert_page_envelope(client.get(f"{EVENTS_URL}?page_size=5"))

    assert data["count"] == 6
    assert len(data["results"]) == 5
    assert data["next"] is not None
    page2 = _assert_page_envelope(client.get(f"{EVENTS_URL}?page=2&page_size=5"))
    assert len(page2["results"]) == 1
    assert page2["previous"] is not None


@pytest.mark.django_db
def test_list_unauthenticated_is_401_invalid_token(api_client):
    response = api_client.get(EVENTS_URL)

    _assert_error(response, 401, "INVALID_TOKEN")


@pytest.mark.django_db
def test_detail_success_exact_field_set(api_client):
    client, _u, _t = _client_for(api_client, "user@example.com")
    event = _make_event()

    response = client.get(f"{EVENTS_URL}/{event.id}")

    assert response.status_code == 200
    assert set(response.data.keys()) == EVENT_FIELDS, response.data
    assert response.data["id"] == str(event.id)
    assert response.data["code"] == "ROCK25"


@pytest.mark.django_db
def test_detail_unknown_uuid_is_404_event_not_found_no_details(api_client):
    client, _u, _t = _client_for(api_client, "user@example.com")

    response = client.get(f"{EVENTS_URL}/{uuid.uuid4()}")

    _assert_error(response, 404, "EVENT_NOT_FOUND")


@pytest.mark.django_db
def test_detail_non_uuid_id_is_404_event_not_found(api_client):
    """Plan §5.2: GET /api/events/:id with an id that does not exist
    is 404 EVENT_NOT_FOUND. A non-UUID id is such an id."""
    client, _u, _t = _client_for(api_client, "user@example.com")

    response = client.get(f"{EVENTS_URL}/abc")

    _assert_error(response, 404, "EVENT_NOT_FOUND")


@pytest.mark.django_db
def test_detail_past_event_still_returns_200(api_client):
    client, _u, _t = _client_for(api_client, "user@example.com")
    event = _make_event(days=-1)

    response = client.get(f"{EVENTS_URL}/{event.id}")

    assert response.status_code == 200
    assert response.data["has_started"] is True
    assert response.data["is_bookable"] is False


@pytest.mark.django_db
def test_search_envelope_is_paginated(api_client):
    client, _u, _t = _client_for(api_client, "user@example.com")
    _make_event()

    data = _assert_page_envelope(client.get(f"{SEARCH_URL}?q=Rock"))

    assert data["count"] == 1
    assert len(data["results"]) == 1
    assert set(data["results"][0].keys()) == EVENT_FIELDS


@pytest.mark.django_db
def test_search_bad_date_format_is_validation_error(api_client):
    client, _u, _t = _client_for(api_client, "user@example.com")

    response = client.get(f"{SEARCH_URL}?date_from=not-a-date")

    _assert_error(response, 400, "VALIDATION_ERROR", details_keys={"date_from"})


@pytest.mark.django_db
def test_search_date_from_after_date_to_is_invalid_date(api_client):
    client, _u, _t = _client_for(api_client, "user@example.com")

    response = client.get(f"{SEARCH_URL}?date_from=2026-12-20&date_to=2026-12-10")

    _assert_error(response, 400, "INVALID_DATE", details_keys={"date_from"})


@pytest.mark.django_db
def test_search_min_price_above_max_price_is_validation_error(api_client):
    client, _u, _t = _client_for(api_client, "user@example.com")

    response = client.get(f"{SEARCH_URL}?min_price=100&max_price=10")

    _assert_error(response, 400, "VALIDATION_ERROR", details_keys={"min_price"})


@pytest.mark.django_db
def test_search_unknown_category_is_validation_error(api_client):
    client, _u, _t = _client_for(api_client, "user@example.com")

    response = client.get(f"{SEARCH_URL}?category=bogus")

    _assert_error(response, 400, "VALIDATION_ERROR", details_keys={"category"})


@pytest.mark.django_db
def test_search_non_numeric_price_is_validation_error(api_client):
    client, _u, _t = _client_for(api_client, "user@example.com")

    response = client.get(f"{SEARCH_URL}?min_price=abc")

    _assert_error(response, 400, "VALIDATION_ERROR", details_keys={"min_price"})


@pytest.mark.django_db
def test_search_unauthenticated_is_401_invalid_token(api_client):
    response = api_client.get(f"{SEARCH_URL}?q=Rock")

    _assert_error(response, 401, "INVALID_TOKEN")


# ---------------------------------------------------------------- §5.2 events: update/delete


@pytest.mark.django_db
def test_update_success_exact_field_set(api_client):
    client, _u, _t = _client_for(api_client, "admin@example.com", "admin")
    event = _make_event()

    response = client.put(
        f"{EVENTS_URL}/{event.id}",
        _event_payload(code="ROCK26", name="Rock Night Two"),
        format="json",
    )

    assert response.status_code == 200
    assert set(response.data.keys()) == EVENT_FIELDS, response.data
    assert response.data["code"] == "ROCK26"
    assert response.data["name"] == "Rock Night Two"


@pytest.mark.django_db
def test_update_duplicate_code_is_event_code_exists_with_details(api_client):
    client, _u, _t = _client_for(api_client, "admin@example.com", "admin")
    _make_event(code="ROCK25")
    other = _make_event(code="JAZZ25")

    response = client.put(f"{EVENTS_URL}/{other.id}", _event_payload(code="ROCK25"), format="json")

    _assert_error(response, 400, "EVENT_CODE_EXISTS", details_keys={"code"})


@pytest.mark.django_db
def test_update_past_date_is_invalid_date(api_client):
    client, _u, _t = _client_for(api_client, "admin@example.com", "admin")
    event = _make_event()

    response = client.put(
        f"{EVENTS_URL}/{event.id}",
        _event_payload(date_time=(timezone.now() - timedelta(days=1)).isoformat()),
        format="json",
    )

    _assert_error(response, 400, "INVALID_DATE", details_keys={"date_time"})


@pytest.mark.django_db
def test_update_partial_put_missing_fields_is_validation_error(api_client):
    """PUT is full-update (§5.2 note): the admin form always sends the
    full object, so a partial body is a validation error."""
    client, _u, _t = _client_for(api_client, "admin@example.com", "admin")
    event = _make_event()

    response = client.put(f"{EVENTS_URL}/{event.id}", {"name": "Only Name"}, format="json")

    assert response.status_code == 400
    error = response.data["error"]
    assert error["code"] == "VALIDATION_ERROR"
    assert "details" in error
    for field in ("code", "venue", "category", "date_time", "ticket_price", "seats_available"):
        assert field in error["details"], error["details"]


@pytest.mark.django_db
def test_update_unknown_uuid_is_404_event_not_found(api_client):
    client, _u, _t = _client_for(api_client, "admin@example.com", "admin")

    response = client.put(f"{EVENTS_URL}/{uuid.uuid4()}", _event_payload(), format="json")

    _assert_error(response, 404, "EVENT_NOT_FOUND")


@pytest.mark.django_db
def test_update_non_admin_is_403_forbidden(api_client):
    client, _u, _t = _client_for(api_client, "user@example.com", "user")
    event = _make_event()

    response = client.put(f"{EVENTS_URL}/{event.id}", _event_payload(), format="json")

    _assert_error(response, 403, "FORBIDDEN")


@pytest.mark.django_db
def test_update_unauthenticated_is_401_invalid_token(api_client):
    event = _make_event()

    response = api_client.put(f"{EVENTS_URL}/{event.id}", _event_payload(), format="json")

    _assert_error(response, 401, "INVALID_TOKEN")


@pytest.mark.django_db
def test_delete_success_is_204_with_empty_body(api_client):
    client, _u, _t = _client_for(api_client, "admin@example.com", "admin")
    event = _make_event()

    response = client.delete(f"{EVENTS_URL}/{event.id}")

    assert response.status_code == 204
    assert response.content == b""


@pytest.mark.django_db
def test_delete_with_confirmed_bookings_is_400_and_bookings_intact(api_client):
    admin_client, _a, _t = _client_for(api_client, "admin@example.com", "admin")
    user_client, _u, _t2 = _client_for(api_client, "user@example.com", "user")
    event = _make_event(seats_available=5, total_seats=5)
    assert _book(user_client, event, tickets=2).status_code == 201

    response = admin_client.delete(f"{EVENTS_URL}/{event.id}")

    _assert_error(response, 400, "HAS_CONFIRMED_BOOKINGS")
    assert Event.objects.filter(id=event.id).exists()
    assert Booking.objects.filter(event=event, status="confirmed").count() == 1


@pytest.mark.django_db
def test_delete_unknown_uuid_is_404_event_not_found(api_client):
    client, _u, _t = _client_for(api_client, "admin@example.com", "admin")

    response = client.delete(f"{EVENTS_URL}/{uuid.uuid4()}")

    _assert_error(response, 404, "EVENT_NOT_FOUND")


@pytest.mark.django_db
def test_delete_non_admin_is_403_forbidden(api_client):
    client, _u, _t = _client_for(api_client, "user@example.com", "user")
    event = _make_event()

    response = client.delete(f"{EVENTS_URL}/{event.id}")

    _assert_error(response, 403, "FORBIDDEN")


@pytest.mark.django_db
def test_delete_unauthenticated_is_401_invalid_token(api_client):
    event = _make_event()

    response = api_client.delete(f"{EVENTS_URL}/{event.id}")

    _assert_error(response, 401, "INVALID_TOKEN")


# ---------------------------------------------------------------- §5.2 book


@pytest.mark.django_db
def test_book_success_exact_booking_shape_no_user_field(api_client):
    client, user, _t = _client_for(api_client, "booker@example.com")
    event = _make_event()

    response = _book(client, event, tickets=2)

    assert response.status_code == 201, response.data
    assert set(response.data.keys()) == BOOKING_FIELDS, response.data
    assert "user" not in response.data
    assert "user_id" not in response.data
    data = response.data
    assert str(uuid.UUID(str(data["id"]))) == str(data["id"])
    assert set(data["event"].keys()) == BOOKING_EVENT_FIELDS, data["event"]
    assert data["event"]["id"] == str(event.id)
    assert data["event"]["code"] == "ROCK25"
    assert data["event"]["name"] == "Rock Night Live"
    assert data["event"]["venue"] == "Town Hall, Bhuj"
    assert isinstance(data["tickets"], int) and data["tickets"] == 2
    assert isinstance(data["total_price"], str) and data["total_price"] == "3000.00"
    assert data["status"] == "confirmed"
    assert isinstance(data["booked_at"], str) and data["booked_at"]
    assert data["cancelled_at"] is None
    assert data["can_cancel"] is True
    # BR-4: the stored record carries the user even though the
    # response does not expose one.
    booking = Booking.objects.get(id=data["id"])
    assert booking.user == user
    assert booking.total_price == Decimal(str(event.ticket_price)) * 2


@pytest.mark.django_db
def test_book_sold_out_event_is_invalid_ticket_count_no_details(api_client):
    client, _u, _t = _client_for(api_client, "booker@example.com")
    event = _make_event(seats_available=0, total_seats=0)

    response = _book(client, event, tickets=1)

    _assert_error(response, 400, "INVALID_TICKET_COUNT")
    event.refresh_from_db()
    assert event.seats_available == 0


@pytest.mark.django_db
def test_book_one_more_than_remaining_is_invalid_ticket_count(api_client):
    client, _u, _t = _client_for(api_client, "booker@example.com")
    event = _make_event(seats_available=2, total_seats=2)

    response = _book(client, event, tickets=3)

    _assert_error(response, 400, "INVALID_TICKET_COUNT")
    event.refresh_from_db()
    assert event.seats_available == 2


@pytest.mark.django_db
def test_book_zero_tickets_is_invalid_ticket_count_with_field_details(api_client):
    client, _u, _t = _client_for(api_client, "booker@example.com")
    event = _make_event(seats_available=5, total_seats=5)

    response = _book(client, event, tickets=0)

    _assert_error(response, 400, "INVALID_TICKET_COUNT", details_keys={"tickets"})
    event.refresh_from_db()
    assert event.seats_available == 5


@pytest.mark.django_db
def test_book_fractional_tickets_is_invalid_ticket_count(api_client):
    client, _u, _t = _client_for(api_client, "booker@example.com")
    event = _make_event(seats_available=5, total_seats=5)

    response = _book(client, event, tickets=2.5)

    _assert_error(response, 400, "INVALID_TICKET_COUNT", details_keys={"tickets"})
    event.refresh_from_db()
    assert event.seats_available == 5


@pytest.mark.django_db
def test_book_string_tickets_is_invalid_ticket_count(api_client):
    client, _u, _t = _client_for(api_client, "booker@example.com")
    event = _make_event(seats_available=5, total_seats=5)

    response = _book(client, event, tickets="2")

    _assert_error(response, 400, "INVALID_TICKET_COUNT", details_keys={"tickets"})
    event.refresh_from_db()
    assert event.seats_available == 5


@pytest.mark.django_db
def test_book_boolean_tickets_is_invalid_ticket_count(api_client):
    client, _u, _t = _client_for(api_client, "booker@example.com")
    event = _make_event(seats_available=5, total_seats=5)

    response = _book(client, event, tickets=True)

    _assert_error(response, 400, "INVALID_TICKET_COUNT", details_keys={"tickets"})
    event.refresh_from_db()
    assert event.seats_available == 5


@pytest.mark.django_db
def test_book_missing_tickets_is_invalid_ticket_count(api_client):
    client, _u, _t = _client_for(api_client, "booker@example.com")
    event = _make_event(seats_available=5, total_seats=5)

    response = client.post(f"/api/events/{event.id}/book", {}, format="json")

    _assert_error(response, 400, "INVALID_TICKET_COUNT", details_keys={"tickets"})
    event.refresh_from_db()
    assert event.seats_available == 5


@pytest.mark.django_db
def test_book_past_event_is_event_started_no_details(api_client):
    client, _u, _t = _client_for(api_client, "booker@example.com")
    event = _make_event(days=-1, seats_available=5, total_seats=5)

    response = _book(client, event, tickets=1)

    _assert_error(response, 400, "EVENT_STARTED")
    event.refresh_from_db()
    assert event.seats_available == 5


@pytest.mark.django_db
def test_book_past_event_with_zero_tickets_reports_ticket_count_first(api_client):
    # Serializer validation runs before the event-started check, so the
    # field-level ticket error wins.
    client, _u, _t = _client_for(api_client, "booker@example.com")
    event = _make_event(days=-1, seats_available=5, total_seats=5)

    response = _book(client, event, tickets=0)

    _assert_error(response, 400, "INVALID_TICKET_COUNT", details_keys={"tickets"})


@pytest.mark.django_db
def test_book_unknown_event_with_zero_tickets_reports_ticket_count_first(api_client):
    # Serializer validation runs before the event lookup in the book
    # view, so the field error beats EVENT_NOT_FOUND.
    client, _u, _t = _client_for(api_client, "booker@example.com")

    response = client.post(f"/api/events/{uuid.uuid4()}/book", {"tickets": 0}, format="json")

    _assert_error(response, 400, "INVALID_TICKET_COUNT", details_keys={"tickets"})


@pytest.mark.django_db
def test_book_unknown_uuid_event_is_404_event_not_found(api_client):
    client, _u, _t = _client_for(api_client, "booker@example.com")

    response = client.post(f"/api/events/{uuid.uuid4()}/book", {"tickets": 1}, format="json")

    _assert_error(response, 404, "EVENT_NOT_FOUND")


@pytest.mark.django_db
def test_book_non_uuid_event_id_is_404_event_not_found(api_client):
    """Plan §5.2: book on an id that does not exist is 404
    EVENT_NOT_FOUND. A non-UUID id is such an id."""
    client, _u, _t = _client_for(api_client, "booker@example.com")

    response = client.post("/api/events/abc/book", {"tickets": 1}, format="json")

    _assert_error(response, 404, "EVENT_NOT_FOUND")


@pytest.mark.django_db
def test_book_unauthenticated_is_401_invalid_token(api_client):
    event = _make_event()

    response = api_client.post(f"/api/events/{event.id}/book", {"tickets": 1}, format="json")

    _assert_error(response, 401, "INVALID_TOKEN")


@pytest.mark.django_db
def test_book_free_event_returns_zero_total_price(api_client):
    client, _u, _t = _client_for(api_client, "booker@example.com")
    event = _make_event(ticket_price="0.00")

    response = _book(client, event, tickets=3)

    assert response.status_code == 201
    assert response.data["total_price"] == "0.00"


@pytest.mark.django_db
def test_book_exactly_remaining_seats_sells_out(api_client):
    client, _u, _t = _client_for(api_client, "booker@example.com")
    event = _make_event(seats_available=2, total_seats=2)

    response = _book(client, event, tickets=2)

    assert response.status_code == 201
    event.refresh_from_db()
    assert event.seats_available == 0
    assert event.is_sold_out is True


def _book_one_race(args):
    token, event_id, barrier = args
    connection.close()
    try:
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
        barrier.wait(timeout=30)
        response = client.post(f"/api/events/{event_id}/book", {"tickets": 1}, format="json")
        code = None
        if isinstance(response.data, dict) and isinstance(response.data.get("error"), dict):
            code = response.data["error"].get("code")
        return response.status_code, code
    finally:
        connection.close()


@pytest.mark.django_db(transaction=True)
def test_race_loser_for_last_seat_is_seats_unavailable():
    """§5.4 precedence corner: two users, one seat, same instant —
    one 201, the loser 400 SEATS_UNAVAILABLE (not
    INVALID_TICKET_COUNT: the request was valid when read)."""
    event = _make_event(code="RACE-D7", seats_available=1, total_seats=1)
    tokens = [issue_tokens(_make_user(f"racer-d7-{i}@example.com"))["access"] for i in range(2)]
    barrier = threading.Barrier(2)

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(_book_one_race, [(t, event.id, barrier) for t in tokens]))

    assert sorted(status for status, _ in results) == [201, 400]
    loser = next(code for status, code in results if status == 400)
    assert loser == "SEATS_UNAVAILABLE"
    event.refresh_from_db()
    assert event.seats_available == 0
    assert Booking.objects.filter(event=event).count() == 1


# ---------------------------------------------------------------- §5.2 add-seats


@pytest.mark.django_db
def test_add_seats_success_exact_event_shape_both_counts_increase(api_client):
    client, _u, _t = _client_for(api_client, "admin@example.com", "admin")
    event = _make_event(seats_available=10, total_seats=10)

    response = client.post(f"/api/events/{event.id}/add-seats", {"seats": 50}, format="json")

    assert response.status_code == 200
    assert set(response.data.keys()) == EVENT_FIELDS, response.data
    assert response.data["seats_available"] == 60
    assert response.data["total_seats"] == 60


@pytest.mark.django_db
def test_add_seats_zero_is_invalid_seat_count_with_details(api_client):
    client, _u, _t = _client_for(api_client, "admin@example.com", "admin")
    event = _make_event()

    response = client.post(f"/api/events/{event.id}/add-seats", {"seats": 0}, format="json")

    _assert_error(response, 400, "INVALID_SEAT_COUNT", details_keys={"seats"})


@pytest.mark.django_db
def test_add_seats_fractional_is_invalid_seat_count(api_client):
    client, _u, _t = _client_for(api_client, "admin@example.com", "admin")
    event = _make_event()

    response = client.post(f"/api/events/{event.id}/add-seats", {"seats": 2.5}, format="json")

    _assert_error(response, 400, "INVALID_SEAT_COUNT", details_keys={"seats"})


@pytest.mark.django_db
def test_add_seats_string_is_invalid_seat_count(api_client):
    client, _u, _t = _client_for(api_client, "admin@example.com", "admin")
    event = _make_event()

    response = client.post(f"/api/events/{event.id}/add-seats", {"seats": "50"}, format="json")

    _assert_error(response, 400, "INVALID_SEAT_COUNT", details_keys={"seats"})


@pytest.mark.django_db
def test_add_seats_boolean_is_invalid_seat_count(api_client):
    client, _u, _t = _client_for(api_client, "admin@example.com", "admin")
    event = _make_event()

    response = client.post(f"/api/events/{event.id}/add-seats", {"seats": True}, format="json")

    _assert_error(response, 400, "INVALID_SEAT_COUNT", details_keys={"seats"})


@pytest.mark.django_db
def test_add_seats_missing_field_is_invalid_seat_count(api_client):
    client, _u, _t = _client_for(api_client, "admin@example.com", "admin")
    event = _make_event()

    response = client.post(f"/api/events/{event.id}/add-seats", {}, format="json")

    _assert_error(response, 400, "INVALID_SEAT_COUNT", details_keys={"seats"})


@pytest.mark.django_db
def test_add_seats_past_event_is_event_started(api_client):
    client, _u, _t = _client_for(api_client, "admin@example.com", "admin")
    event = _make_event(days=-1, seats_available=5, total_seats=5)

    response = client.post(f"/api/events/{event.id}/add-seats", {"seats": 10}, format="json")

    _assert_error(response, 400, "EVENT_STARTED")
    event.refresh_from_db()
    assert event.seats_available == 5


@pytest.mark.django_db
def test_add_seats_unknown_event_is_404_event_not_found(api_client):
    client, _u, _t = _client_for(api_client, "admin@example.com", "admin")

    response = client.post(f"/api/events/{uuid.uuid4()}/add-seats", {"seats": 10}, format="json")

    _assert_error(response, 404, "EVENT_NOT_FOUND")


@pytest.mark.django_db
def test_add_seats_unknown_event_with_zero_seats_reports_not_found_first(api_client):
    # UNPINNED: add-seats looks the event up BEFORE validating seats
    # (the opposite order from book), so EVENT_NOT_FOUND wins over
    # INVALID_SEAT_COUNT. Documented here; the asymmetry itself is
    # the finding, whichever order the fix wave pins.
    client, _u, _t = _client_for(api_client, "admin@example.com", "admin")

    response = client.post(f"/api/events/{uuid.uuid4()}/add-seats", {"seats": 0}, format="json")

    _assert_error(response, 404, "EVENT_NOT_FOUND")


@pytest.mark.django_db
def test_add_seats_non_admin_is_403_forbidden(api_client):
    client, _u, _t = _client_for(api_client, "user@example.com", "user")
    event = _make_event()

    response = client.post(f"/api/events/{event.id}/add-seats", {"seats": 10}, format="json")

    _assert_error(response, 403, "FORBIDDEN")


@pytest.mark.django_db
def test_add_seats_unauthenticated_is_401_invalid_token(api_client):
    event = _make_event()

    response = api_client.post(f"/api/events/{event.id}/add-seats", {"seats": 10}, format="json")

    _assert_error(response, 401, "INVALID_TOKEN")


# ---------------------------------------------------------------- §5.3 bookings: me + cancel


@pytest.mark.django_db
def test_my_bookings_envelope_newest_first_only_own_includes_cancelled(api_client):
    owner_client, _o, _t = _client_for(api_client, "owner@example.com")
    other_client, _x, _t2 = _client_for(api_client, "other@example.com")
    event = _make_event(seats_available=10, total_seats=10)
    first = _book(owner_client, event, tickets=1)
    assert first.status_code == 201
    second = _book(owner_client, event, tickets=2)
    assert second.status_code == 201
    assert _book(other_client, event, tickets=1).status_code == 201
    # Cancel the first booking so the list must include a cancelled one.
    assert owner_client.post(f"/api/bookings/{first.data['id']}/cancel").status_code == 200

    data = _assert_page_envelope(owner_client.get(BOOKINGS_ME_URL))

    assert data["count"] == 2
    assert data["next"] is None and data["previous"] is None
    assert all(set(item.keys()) == BOOKING_FIELDS for item in data["results"])
    assert "user" not in data["results"][0]
    assert data["results"][0]["id"] == second.data["id"]  # newest first
    assert data["results"][1]["id"] == first.data["id"]
    assert data["results"][1]["status"] == "cancelled"
    assert data["results"][1]["can_cancel"] is False


@pytest.mark.django_db
def test_my_bookings_page_size_is_honoured(api_client):
    client, _u, _t = _client_for(api_client, "owner@example.com")
    event = _make_event(seats_available=10, total_seats=10)
    for _ in range(3):
        assert _book(client, event, tickets=1).status_code == 201

    data = _assert_page_envelope(client.get(f"{BOOKINGS_ME_URL}?page_size=2"))

    assert data["count"] == 3
    assert len(data["results"]) == 2
    assert data["next"] is not None


@pytest.mark.django_db
def test_my_bookings_unauthenticated_is_401_invalid_token(api_client):
    response = api_client.get(BOOKINGS_ME_URL)

    _assert_error(response, 401, "INVALID_TOKEN")


@pytest.mark.django_db
def test_cancel_success_exact_booking_shape_and_seats_returned(api_client):
    client, _u, _t = _client_for(api_client, "owner@example.com")
    event = _make_event(seats_available=5, total_seats=5)
    booking_id = _book(client, event, tickets=2).data["id"]

    response = client.post(f"/api/bookings/{booking_id}/cancel")

    assert response.status_code == 200
    assert set(response.data.keys()) == BOOKING_FIELDS, response.data
    assert response.data["status"] == "cancelled"
    assert response.data["cancelled_at"] is not None
    assert response.data["can_cancel"] is False
    assert response.data["tickets"] == 2
    assert response.data["total_price"] == "3000.00"
    event.refresh_from_db()
    assert event.seats_available == 5


@pytest.mark.django_db
def test_cancel_twice_is_already_cancelled_and_seats_returned_once(api_client):
    client, _u, _t = _client_for(api_client, "owner@example.com")
    event = _make_event(seats_available=5, total_seats=5)
    booking_id = _book(client, event, tickets=2).data["id"]
    assert client.post(f"/api/bookings/{booking_id}/cancel").status_code == 200
    event.refresh_from_db()
    assert event.seats_available == 5

    response = client.post(f"/api/bookings/{booking_id}/cancel")

    _assert_error(response, 400, "BOOKING_ALREADY_CANCELLED")
    event.refresh_from_db()
    assert event.seats_available == 5  # returned once only, not twice


@pytest.mark.django_db
def test_cancel_non_owner_is_403_not_booking_owner_not_forbidden(api_client):
    owner_client, _o, _t = _client_for(api_client, "owner@example.com")
    other_client, _x, _t2 = _client_for(api_client, "other@example.com")
    event = _make_event(seats_available=5, total_seats=5)
    booking_id = _book(owner_client, event, tickets=2).data["id"]

    response = other_client.post(f"/api/bookings/{booking_id}/cancel")

    _assert_error(response, 403, "NOT_BOOKING_OWNER")
    booking = Booking.objects.get(id=booking_id)
    assert booking.status == "confirmed"
    event.refresh_from_db()
    assert event.seats_available == 3


@pytest.mark.django_db
def test_cancel_after_event_started_is_event_started_seats_not_returned(api_client):
    client, _u, _t = _client_for(api_client, "owner@example.com")
    event = _make_event(seats_available=5, total_seats=5)
    booking_id = _book(client, event, tickets=2).data["id"]
    # Move the event into the past after booking.
    event.date_time = timezone.now() - timedelta(hours=1)
    event.save(update_fields=["date_time"])

    response = client.post(f"/api/bookings/{booking_id}/cancel")

    _assert_error(response, 400, "EVENT_STARTED")
    booking = Booking.objects.get(id=booking_id)
    assert booking.status == "confirmed"
    event.refresh_from_db()
    assert event.seats_available == 3


@pytest.mark.django_db
def test_cancel_unknown_uuid_is_404_booking_not_found(api_client):
    client, _u, _t = _client_for(api_client, "owner@example.com")

    response = client.post(f"/api/bookings/{uuid.uuid4()}/cancel")

    _assert_error(response, 404, "BOOKING_NOT_FOUND")


@pytest.mark.django_db
def test_cancel_non_uuid_id_is_404_booking_not_found(api_client):
    """Plan §5.3: cancel on an id that does not exist is 404
    BOOKING_NOT_FOUND. A non-UUID id is such an id."""
    client, _u, _t = _client_for(api_client, "owner@example.com")

    response = client.post("/api/bookings/abc/cancel")

    _assert_error(response, 404, "BOOKING_NOT_FOUND")


@pytest.mark.django_db
def test_cancel_unauthenticated_is_401_invalid_token(api_client):
    client, _u, _t = _client_for(api_client, "owner@example.com")
    event = _make_event()
    booking_id = _book(client, event, tickets=1).data["id"]

    response = api_client.post(f"/api/bookings/{booking_id}/cancel")

    _assert_error(response, 401, "INVALID_TOKEN")


@pytest.mark.django_db
def test_cancelled_booking_can_be_rebooked_and_seats_math_holds(api_client):
    # §9 E15 (API half): cancel frees the seats; re-booking them works.
    client, _u, _t = _client_for(api_client, "owner@example.com")
    event = _make_event(seats_available=2, total_seats=2)
    booking_id = _book(client, event, tickets=2).data["id"]
    assert client.post(f"/api/bookings/{booking_id}/cancel").status_code == 200
    event.refresh_from_db()
    assert event.seats_available == 2

    response = _book(client, event, tickets=2)

    assert response.status_code == 201
    event.refresh_from_db()
    assert event.seats_available == 0


# ------------------------------ auth on every protected route


@pytest.mark.django_db
@pytest.mark.parametrize(
    "method,url",
    [
        ("get", EVENTS_URL),
        ("get", SEARCH_URL),
        ("get", BOOKINGS_ME_URL),
        ("post", EVENTS_URL),
    ],
)
def test_every_protected_route_rejects_no_token_with_401(api_client, method, url):
    response = getattr(api_client, method)(url, {}, format="json")

    _assert_error(response, 401, "INVALID_TOKEN")


@pytest.mark.django_db
@pytest.mark.parametrize(
    "method,url_template,body",
    [
        ("post", EVENTS_URL, None),
        ("put", EVENTS_URL + "/{id}", None),
        ("delete", EVENTS_URL + "/{id}", None),
        ("post", EVENTS_URL + "/{id}/add-seats", {"seats": 10}),
    ],
)
def test_every_admin_route_rejects_non_admin_with_403(api_client, method, url_template, body):
    client, _u, _t = _client_for(api_client, "user@example.com", "user")
    event = _make_event()
    url = url_template.format(id=event.id)
    kwargs = {"format": "json"}
    if method == "put":
        kwargs["data"] = _event_payload()
    elif body is not None:
        kwargs["data"] = body

    response = getattr(client, method)(url, **kwargs)

    _assert_error(response, 403, "FORBIDDEN")


# ---------------------------------------------------------------- §5.4 unknown routes / methods


@pytest.mark.django_db
@override_settings(DEBUG=False, ALLOWED_HOSTS=["testserver"])
def test_unknown_api_route_is_404_not_found_exact_envelope(api_client):
    response = api_client.get("/api/definitely-not-a-route")

    assert response.status_code == 404
    assert response.json() == {
        "error": {
            "code": "NOT_FOUND",
            "message": "The requested resource was not found.",
        }
    }


@pytest.mark.django_db
@override_settings(DEBUG=False, ALLOWED_HOSTS=["testserver"])
def test_unknown_non_api_route_is_404_not_found(api_client):
    response = api_client.get("/definitely-not-a-route")

    assert response.status_code == 404
    assert response.json() == {
        "error": {
            "code": "NOT_FOUND",
            "message": "The requested resource was not found.",
        }
    }


@pytest.mark.django_db
@override_settings(DEBUG=False, ALLOWED_HOSTS=["testserver"])
def test_trailing_slash_events_list_is_404_not_found(api_client):
    """Plan URLs have no trailing slash (§5, events router
    trailing_slash=False); /api/events/ is therefore an unknown route."""
    client, _u, _t = _client_for(api_client, "user@example.com")

    response = client.get("/api/events/")

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "NOT_FOUND"


@pytest.mark.django_db
def test_get_on_book_action_is_405(api_client):
    client, _u, _t = _client_for(api_client, "user@example.com")
    event = _make_event()

    response = client.get(f"/api/events/{event.id}/book")

    assert response.status_code == 405
    error = _assert_error(response, 405, "METHOD_NOT_ALLOWED")
    assert "GET" in error["message"]


@pytest.mark.django_db
def test_post_to_event_detail_is_405(api_client):
    client, _u, _t = _client_for(api_client, "admin@example.com", "admin")
    event = _make_event()

    response = client.post(f"{EVENTS_URL}/{event.id}", {}, format="json")

    assert response.status_code == 405
    error = _assert_error(response, 405, "METHOD_NOT_ALLOWED")
    assert "POST" in error["message"]


@pytest.mark.django_db
def test_delete_on_my_bookings_is_405(api_client):
    client, _u, _t = _client_for(api_client, "user@example.com")

    response = client.delete(BOOKINGS_ME_URL)

    assert response.status_code == 405
    _assert_error(response, 405, "METHOD_NOT_ALLOWED")


@pytest.mark.django_db
def test_get_on_register_is_405(api_client):
    response = api_client.get(REGISTER_URL)

    assert response.status_code == 405
    _assert_error(response, 405, "METHOD_NOT_ALLOWED")


@pytest.mark.django_db
def test_patch_on_event_detail_is_405(api_client):
    """No partial-update endpoint is in the plan (§5.2 lists PUT only);
    PATCH must not silently behave as PUT."""
    client, _u, _t = _client_for(api_client, "admin@example.com", "admin")
    event = _make_event()

    response = client.patch(f"{EVENTS_URL}/{event.id}", {"name": "Patched"}, format="json")

    assert response.status_code == 405
    _assert_error(response, 405, "METHOD_NOT_ALLOWED")


@pytest.mark.django_db
def test_malformed_json_body_is_400_envelope(api_client):
    # UNPINNED: §5.4 has no code for unparseable JSON. Observed
    # behaviour is documented: DRF's ParseError surfaces as
    # VALIDATION_ERROR in the same envelope (never a bare 500 / HTML).
    response = api_client.post(REGISTER_URL, b"{not json", content_type="application/json")

    assert response.status_code == 400
    error = _assert_error(response, 400, "VALIDATION_ERROR")
    assert error["message"]
