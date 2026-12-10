"""Error-envelope branch tests (Phase 2 fix round 1, review Important 2).

Covers the ``core/exceptions.py`` branches the Task 2 report admitted
were untested: ``handler404`` (``NOT_FOUND`` for unknown routes, which
only fires with ``DEBUG=False``), the generic-``APIException`` branch
(e.g. 405), and the ``ValidationError`` branches (DRF via the API, plus
Django ``ValidationError`` / ``Http404`` / 500-``APIException`` through
the handler directly, since no view raises those).

Phase 3 extends this file with the booking error-envelope tests.
"""

from datetime import timedelta

import pytest
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError as DjangoValidationError
from django.http import Http404
from django.test import override_settings
from django.urls import path
from django.utils import timezone
from rest_framework.exceptions import APIException
from rest_framework.views import APIView

from accounts.services import issue_tokens
from core.exceptions import ticketbox_exception_handler
from events.models import Event

EVENTS_URL = "/api/events"


def _make_user(email, role="user"):
    user = get_user_model().objects.create_user(
        email=email, full_name="Test User", password="TestPass1"
    )
    if role != "user":
        user.role = role
        user.save(update_fields=["role"])
    return user


def _authed_client(api_client, email, role):
    user = _make_user(email, role)
    tokens = issue_tokens(user)
    api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
    return api_client, user


def _make_event(code="ROCK25"):
    return Event.objects.create(
        code=code,
        name="Rock Night Live",
        venue="Town Hall, Bhuj",
        category="concert",
        date_time=timezone.now() + timedelta(days=30),
        ticket_price="1500.00",
        seats_available=200,
        total_seats=200,
    )


def _error(response):
    assert hasattr(response, "data"), "expected a JSON error envelope"
    return response.data["error"]


@pytest.mark.django_db
@override_settings(DEBUG=False, ALLOWED_HOSTS=["testserver"])
def test_unknown_route_returns_not_found_envelope(api_client):
    response = api_client.get("/api/definitely-not-a-route")

    assert response.status_code == 404
    assert response.json() == {
        "error": {
            "code": "NOT_FOUND",
            "message": "The requested resource was not found.",
        }
    }


@pytest.mark.django_db
def test_post_to_event_detail_is_405_envelope(api_client):
    client, _ = _authed_client(api_client, "admin@example.com", "admin")
    event = _make_event()

    response = client.post(f"{EVENTS_URL}/{event.id}", {}, format="json")

    assert response.status_code == 405
    error = _error(response)
    assert error["code"] == "METHOD_NOT_ALLOWED"
    assert "POST" in error["message"]


@pytest.mark.django_db
def test_drf_validation_error_uses_envelope(api_client):
    client, _ = _authed_client(api_client, "admin@example.com", "admin")

    response = client.post(
        EVENTS_URL,
        {
            "code": "ROCK25",
            "name": "Rock Night Live",
            "venue": "Town Hall, Bhuj",
            "category": "bogus",
            "date_time": (timezone.now() + timedelta(days=30)).isoformat(),
            "ticket_price": "1500.00",
            "seats_available": 200,
        },
        format="json",
    )

    assert response.status_code == 400
    error = _error(response)
    assert error["code"] == "VALIDATION_ERROR"
    assert "category" in error["details"]


@pytest.mark.django_db
def test_django_validation_error_uses_envelope():
    response = ticketbox_exception_handler(
        DjangoValidationError({"code": ["An event with this code already exists."]}),
        context={},
    )

    assert response.status_code == 400
    assert response.data["error"]["code"] == "VALIDATION_ERROR"
    assert response.data["error"]["details"] == {
        "code": ["An event with this code already exists."]
    }


@pytest.mark.django_db
def test_django_validation_error_without_field_dict_uses_envelope():
    response = ticketbox_exception_handler(
        DjangoValidationError("Something is wrong."),
        context={},
    )

    assert response.status_code == 400
    assert response.data["error"]["code"] == "VALIDATION_ERROR"
    assert response.data["error"]["details"] == {"non_field_errors": ["Something is wrong."]}


@pytest.mark.django_db
def test_http404_uses_envelope():
    response = ticketbox_exception_handler(Http404(), context={})

    assert response.status_code == 404
    assert response.data["error"]["code"] == "NOT_FOUND"
    assert response.data["error"]["message"] == "The requested resource was not found."


@pytest.mark.django_db
def test_server_api_exception_uses_internal_error_envelope():
    response = ticketbox_exception_handler(APIException("boom"), context={})

    assert response.status_code == 500
    assert response.data["error"]["code"] == "INTERNAL_ERROR"
    assert response.data["error"]["message"] == "An unexpected error occurred."


class BoomView(APIView):
    """Test view that always raises, to force a real 500."""

    def get(self, request):
        raise RuntimeError("boom")


urlpatterns = [path("boom", BoomView.as_view(), name="boom")]


@pytest.mark.django_db
@override_settings(
    ROOT_URLCONF="tests.test_error_envelope", DEBUG=False, ALLOWED_HOSTS=["testserver"]
)
def test_server_never_leaks_tracebacks(api_client):
    response = api_client.get("/boom")

    assert response.status_code == 500
    assert response.data["error"]["code"] == "INTERNAL_ERROR"
    assert response.data["error"]["message"] == "An unexpected error occurred."
    assert "Traceback" not in response.content.decode()
    assert "RuntimeError" not in response.content.decode()
