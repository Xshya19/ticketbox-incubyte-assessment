"""CORS header tests (plan deployment section: CORS_ALLOWED_ORIGINS).

The Vite frontend (http://localhost:5173) calls this API from a browser,
so API responses must carry ``Access-Control-Allow-Origin`` for the
allowed frontend origin and must not echo back a disallowed origin.
All tests hit the real API (DRF APIClient) against the real
PostgreSQL test database.
"""

import pytest
from django.contrib.auth import get_user_model

from accounts.services import issue_tokens

EVENTS_URL = "/api/events"

ALLOWED_ORIGIN = "http://localhost:5173"
DISALLOWED_ORIGIN = "http://evil.example.com"


def _user_client(api_client, email="cors-user@example.com"):
    user = get_user_model().objects.create_user(
        email=email, full_name="CORS User", password="Passw0rd!x"
    )
    tokens = issue_tokens(user)
    api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
    return api_client


@pytest.mark.django_db
def test_allowed_origin_gets_allow_origin_header(api_client):
    client = _user_client(api_client)
    response = client.get(EVENTS_URL, HTTP_ORIGIN=ALLOWED_ORIGIN)
    assert response.status_code == 200
    assert response["Access-Control-Allow-Origin"] == ALLOWED_ORIGIN


@pytest.mark.django_db
def test_disallowed_origin_gets_no_allow_origin_header(api_client):
    client = _user_client(api_client)
    response = client.get(EVENTS_URL, HTTP_ORIGIN=DISALLOWED_ORIGIN)
    assert response.status_code == 200
    assert "Access-Control-Allow-Origin" not in response
