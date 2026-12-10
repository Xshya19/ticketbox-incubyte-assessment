"""Auth tests (Phase 1, plan §7.2).

All tests hit the real API (DRF APIClient) against the real PostgreSQL
test database. The only clock manipulation is issuing a real JWT whose
lifetime is already negative, in `test_expired_access_token_is_rejected`.
"""

from datetime import timedelta

import pytest
from django.conf import settings
from django.contrib.auth import get_user_model
from django.test import override_settings
from django.urls import path
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import AccessToken

REGISTER_URL = "/api/auth/register"
LOGIN_URL = "/api/auth/login"
REFRESH_URL = "/api/auth/refresh"

GENERIC_LOGIN_ERROR = "Email or password is incorrect."


class _ProtectedView(APIView):
    """Test-only protected endpoint: proves JWTAuthentication rejects
    missing, malformed and expired tokens. No production endpoint exists
    yet in Phase 1, so the view lives here, not in accounts/views.py."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response({"ok": True})


urlpatterns = [path("protected/", _ProtectedView.as_view(), name="protected")]


def _user(email="aayush@example.com"):
    return get_user_model().objects.create_user(
        email=email, full_name="Aayush Tiwari", password="Passw0rd!"
    )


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
    assert int(AccessToken(response.data["access"])["user_id"]) == user.id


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
    assert response.data["error"]["code"] == "VALIDATION_ERROR"
    assert "email" in response.data["error"]["details"]


@pytest.mark.django_db
def test_register_rejects_mismatched_passwords(api_client):
    response = register(api_client, password2="Different1!")

    assert response.status_code == 400
    assert response.data["error"]["code"] == "VALIDATION_ERROR"
    assert "password2" in response.data["error"]["details"]


@pytest.mark.django_db
def test_register_rejects_short_password(api_client):
    response = register(api_client, password="Pw1!", password2="Pw1!")

    assert response.status_code == 400
    assert response.data["error"]["code"] == "VALIDATION_ERROR"
    assert "password" in response.data["error"]["details"]


@pytest.mark.django_db
def test_register_rejects_password_without_digit(api_client):
    response = register(api_client, password="Password!", password2="Password!")

    assert response.status_code == 400
    assert response.data["error"]["code"] == "VALIDATION_ERROR"
    assert "password" in response.data["error"]["details"]


@pytest.mark.django_db
def test_register_rejects_invalid_email(api_client):
    response = register(api_client, email="not-an-email")

    assert response.status_code == 400
    assert response.data["error"]["code"] == "VALIDATION_ERROR"
    assert "email" in response.data["error"]["details"]


@pytest.mark.django_db
def test_register_password_is_hashed(api_client):
    assert register(api_client).status_code == 201

    user = get_user_model().objects.get(email="aayush@example.com")
    assert user.password != "Passw0rd!"
    assert user.check_password("Passw0rd!")


@pytest.mark.django_db
def test_login_returns_tokens_for_valid_credentials(api_client):
    assert register(api_client).status_code == 201

    response = api_client.post(
        LOGIN_URL, {"email": "aayush@example.com", "password": "Passw0rd!"}, format="json"
    )

    assert response.status_code == 200
    assert set(response.data) == {"access", "refresh", "user"}
    assert response.data["user"]["email"] == "aayush@example.com"
    assert response.data["user"]["role"] == "user"
    token = AccessToken(response.data["access"])
    assert token["email"] == "aayush@example.com"
    assert token["role"] == "user"


@pytest.mark.django_db
def test_login_rejects_wrong_password(api_client):
    assert register(api_client).status_code == 201

    response = api_client.post(
        LOGIN_URL, {"email": "aayush@example.com", "password": "Wr0ngPass!"}, format="json"
    )

    assert response.status_code == 400
    assert response.data["error"]["code"] == "INVALID_CREDENTIALS"
    assert response.data["error"]["message"] == GENERIC_LOGIN_ERROR


@pytest.mark.django_db
def test_login_rejects_unknown_email(api_client):
    response = api_client.post(
        LOGIN_URL, {"email": "nobody@example.com", "password": "Wr0ngPass!"}, format="json"
    )

    assert response.status_code == 400
    assert response.data["error"]["code"] == "INVALID_CREDENTIALS"
    assert response.data["error"]["message"] == GENERIC_LOGIN_ERROR


@pytest.mark.django_db
def test_login_error_message_is_generic(api_client):
    assert register(api_client).status_code == 201
    wrong_password = api_client.post(
        LOGIN_URL, {"email": "aayush@example.com", "password": "Wr0ngPass!"}, format="json"
    )
    unknown_email = api_client.post(
        LOGIN_URL, {"email": "nobody@example.com", "password": "Wr0ngPass!"}, format="json"
    )

    assert wrong_password.status_code == unknown_email.status_code == 400
    assert wrong_password.data["error"]["message"] == unknown_email.data["error"]["message"]
    assert wrong_password.data["error"]["code"] == unknown_email.data["error"]["code"]


@pytest.mark.django_db
def test_refresh_returns_new_access_token(api_client):
    refresh = register(api_client).data["refresh"]

    response = api_client.post(REFRESH_URL, {"refresh": refresh}, format="json")

    assert response.status_code == 200
    assert response.data["access"]
    assert response.data["access"] != refresh
    token = AccessToken(response.data["access"])
    assert token["email"] == "aayush@example.com"
    assert token["role"] == "user"


@pytest.mark.django_db
def test_refresh_rejects_invalid_token(api_client):
    response = api_client.post(REFRESH_URL, {"refresh": "not-a-token"}, format="json")

    assert response.status_code == 401
    assert response.data["error"]["code"] == "INVALID_TOKEN"


@pytest.mark.django_db
@override_settings(ROOT_URLCONF="tests.test_auth")
def test_protected_endpoint_rejects_missing_token(api_client):
    response = api_client.get("/protected/")

    assert response.status_code == 401


@pytest.mark.django_db
@override_settings(ROOT_URLCONF="tests.test_auth")
def test_protected_endpoint_rejects_malformed_token(api_client):
    api_client.credentials(HTTP_AUTHORIZATION="Bearer not-a-token")

    response = api_client.get("/protected/")

    assert response.status_code == 401


@pytest.mark.django_db
@override_settings(ROOT_URLCONF="tests.test_auth")
def test_expired_access_token_is_rejected(api_client):
    token = AccessToken.for_user(_user())
    token.set_exp(lifetime=timedelta(seconds=-1))
    api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

    response = api_client.get("/protected/")

    assert response.status_code == 401


def test_jwt_lifetimes_are_60_minutes_and_7_days():
    assert settings.SIMPLE_JWT["ACCESS_TOKEN_LIFETIME"] == timedelta(minutes=60)
    assert settings.SIMPLE_JWT["REFRESH_TOKEN_LIFETIME"] == timedelta(days=7)


@pytest.mark.django_db
def test_register_ignores_role_field(api_client):
    response = register(api_client, role="admin")

    assert response.status_code == 201
    assert response.data["user"]["role"] == "user"
    user = get_user_model().objects.get(email="aayush@example.com")
    assert user.role == "user"


@pytest.mark.django_db
def test_create_user_requires_email():
    with pytest.raises(ValueError, match="email address"):
        get_user_model().objects.create_user(email="", password="Passw0rd!")


@pytest.mark.django_db
def test_create_superuser_is_staff_superuser_and_admin():
    user = get_user_model().objects.create_superuser(
        email="admin@example.com", full_name="Admin", password="Passw0rd!"
    )

    assert user.is_staff and user.is_superuser
    assert user.role == "admin"


@pytest.mark.django_db
def test_create_superuser_rejects_non_staff():
    with pytest.raises(ValueError, match="is_staff=True"):
        get_user_model().objects.create_superuser(
            email="admin@example.com", password="Passw0rd!", is_staff=False
        )


@pytest.mark.django_db
def test_create_superuser_rejects_non_superuser():
    with pytest.raises(ValueError, match="is_superuser=True"):
        get_user_model().objects.create_superuser(
            email="admin@example.com", password="Passw0rd!", is_superuser=False
        )


@pytest.mark.django_db
def test_user_str_is_email():
    assert str(_user()) == "aayush@example.com"


@pytest.mark.django_db
def test_login_rejects_missing_password(api_client):
    response = api_client.post(LOGIN_URL, {"email": "aayush@example.com"}, format="json")

    assert response.status_code == 400
    assert response.data["error"]["code"] == "VALIDATION_ERROR"
    assert "password" in response.data["error"]["details"]


@pytest.mark.django_db
def test_refresh_rejects_missing_token_field(api_client):
    response = api_client.post(REFRESH_URL, {}, format="json")

    assert response.status_code == 400
    assert response.data["error"]["code"] == "VALIDATION_ERROR"
    assert "refresh" in response.data["error"]["details"]


# --- Final fix wave: email case-insensitivity (B1) + duplicate race (B2) ---


@pytest.mark.django_db
def test_create_user_lowercases_full_email():
    user = get_user_model().objects.create_user(
        email="User@Example.COM", full_name="Case User", password="Passw0rd!"
    )

    assert user.email == "user@example.com"


@pytest.mark.django_db
def test_register_then_login_with_different_email_case(api_client):
    response = register(api_client, email="User@Example.com")
    assert response.status_code == 201

    login = api_client.post(
        LOGIN_URL, {"email": "user@example.com", "password": "Passw0rd!"}, format="json"
    )

    assert login.status_code == 200
    assert login.data["user"]["email"] == "user@example.com"


@pytest.mark.django_db
def test_register_second_email_spelling_is_rejected(api_client):
    assert register(api_client, email="User@Example.com").status_code == 201

    response = register(api_client, email="user@example.com")

    assert response.status_code == 400
    assert response.data["error"]["code"] == "VALIDATION_ERROR"
    assert "email" in response.data["error"]["details"]


@pytest.mark.django_db
def test_register_user_duplicate_raises_validation_error_not_500():
    """Service-level B2 pin: the DB unique constraint is the backstop.

    The serializer's UniqueValidator is only a pre-check, so calling
    register_user directly bypasses it and genuinely exercises the
    IntegrityError catch in the service: the second call must raise
    DomainError VALIDATION_ERROR (400), never IntegrityError (500).
    """
    from accounts.services import register_user
    from core.exceptions import DomainError

    register_user(email="race@example.com", full_name="Race User", password="Passw0rd!")

    with pytest.raises(DomainError) as exc_info:
        register_user(
            email="race@example.com", full_name="Race User", password="Passw0rd!"
        )

    assert exc_info.value.code == "VALIDATION_ERROR"
    assert exc_info.value.status_code == 400
    assert "email" in (exc_info.value.details or {})


@pytest.mark.django_db(transaction=True)
def test_concurrent_duplicate_registration_loser_gets_400_not_500():
    """API-level B2 pin: two simultaneous registrations, same email.

    Both threads start behind one barrier; exactly one must win with
    201 and the loser must get 400 VALIDATION_ERROR — never a 500.
    """
    import threading
    from concurrent.futures import ThreadPoolExecutor

    from django.db import connection
    from rest_framework.test import APIClient

    barrier = threading.Barrier(2)
    payload = {
        "email": "parallel@example.com",
        "full_name": "Parallel User",
        "password": "Passw0rd!",
        "password2": "Passw0rd!",
    }

    def _register_one(_index):
        connection.close()
        try:
            client = APIClient()
            barrier.wait(timeout=30)
            return client.post(REGISTER_URL, payload, format="json")
        finally:
            connection.close()

    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(_register_one, [0, 1]))

    statuses = sorted(response.status_code for response in responses)
    assert statuses == [201, 400]
    loser = next(r for r in responses if r.status_code == 400)
    assert loser.data["error"]["code"] == "VALIDATION_ERROR"
    assert "email" in loser.data["error"]["details"]
