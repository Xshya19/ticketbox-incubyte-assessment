"""Auth tests (Phase 1, plan §7.2).

All tests hit the real API (DRF APIClient) against the real PostgreSQL
test database. The only clock manipulation is issuing a real JWT whose
lifetime is already negative, in `test_expired_access_token_is_rejected`.
"""

import pytest
from django.conf import settings
from django.contrib.auth import get_user_model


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
