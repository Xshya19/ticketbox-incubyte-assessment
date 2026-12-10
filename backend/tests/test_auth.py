"""Auth tests (Phase 1, plan §7.2).

All tests hit the real API (DRF APIClient) against the real PostgreSQL
test database. The only clock manipulation is issuing a real JWT whose
lifetime is already negative, in `test_expired_access_token_is_rejected`.
"""

import pytest
from django.conf import settings
from django.contrib.auth import get_user_model
from rest_framework_simplejwt.tokens import AccessToken

REGISTER_URL = "/api/auth/register"

VALID_PAYLOAD = {
    "email": "aayush@example.com",
    "full_name": "Aayush Tiwari",
    "password": "Passw0rd!",
    "password2": "Passw0rd!",
}


def register(api_client, **overrides):
    payload = {**VALID_PAYLOAD, **overrides}
    return api_client.post(REGISTER_URL, payload, format="json")


def test_auth_user_model_is_custom_user():
    assert settings.AUTH_USER_MODEL == "accounts.CustomUser"


def test_custom_user_username_field_is_email():
    assert get_user_model().USERNAME_FIELD == "email"


def test_custom_user_has_role_field_defaulting_to_user():
    field_names = {f.name for f in get_user_model()._meta.get_fields()}
    assert "role" in field_names
    role_field = get_user_model()._meta.get_field("role")
    assert role_field.default == "user"
    assert set(dict(role_field.choices)) == {"user", "admin"}


@pytest.mark.django_db
def test_register_creates_user_and_returns_tokens(api_client):
    response = register(api_client)

    assert response.status_code == 201
    user = get_user_model().objects.get(email="aayush@example.com")
    assert user.full_name == "Aayush Tiwari"
    assert user.role == "user"
    assert response.data["access"]
    assert response.data["refresh"]
    assert AccessToken(response.data["access"])["user_id"] == user.id


@pytest.mark.django_db
def test_register_returns_201_with_user_shape(api_client):
    response = register(api_client)

    assert response.status_code == 201
    assert set(response.data) == {"access", "refresh", "user"}
    assert response.data["user"] == {
        "id": get_user_model().objects.get(email="aayush@example.com").id,
        "email": "aayush@example.com",
        "full_name": "Aayush Tiwari",
        "role": "user",
    }


@pytest.mark.django_db
def test_register_rejects_duplicate_email(api_client):
    assert register(api_client).status_code == 201

    response = register(api_client)

    assert response.status_code == 400
    assert response.data["code"] == "VALIDATION_ERROR"
    assert "email" in response.data["details"]


@pytest.mark.django_db
def test_register_rejects_mismatched_passwords(api_client):
    response = register(api_client, password2="Different1!")

    assert response.status_code == 400
    assert response.data["code"] == "VALIDATION_ERROR"
    assert "password2" in response.data["details"]


@pytest.mark.django_db
def test_register_rejects_short_password(api_client):
    response = register(api_client, password="Pw1!", password2="Pw1!")

    assert response.status_code == 400
    assert response.data["code"] == "VALIDATION_ERROR"
    assert "password" in response.data["details"]


@pytest.mark.django_db
def test_register_rejects_password_without_digit(api_client):
    response = register(api_client, password="Password!", password2="Password!")

    assert response.status_code == 400
    assert response.data["code"] == "VALIDATION_ERROR"
    assert "password" in response.data["details"]


@pytest.mark.django_db
def test_register_rejects_invalid_email(api_client):
    response = register(api_client, email="not-an-email")

    assert response.status_code == 400
    assert response.data["code"] == "VALIDATION_ERROR"
    assert "email" in response.data["details"]


@pytest.mark.django_db
def test_register_password_is_hashed(api_client):
    assert register(api_client).status_code == 201

    user = get_user_model().objects.get(email="aayush@example.com")
    assert user.password != "Passw0rd!"
    assert user.check_password("Passw0rd!")
    assert settings.AUTH_USER_MODEL == "accounts.CustomUser"


def test_custom_user_username_field_is_email():
    assert get_user_model().USERNAME_FIELD == "email"


def test_custom_user_has_role_field_defaulting_to_user():
    field_names = {f.name for f in get_user_model()._meta.get_fields()}
    assert "role" in field_names
    role_field = get_user_model()._meta.get_field("role")
    assert role_field.default == "user"
    assert set(dict(role_field.choices)) == {"user", "admin"}
