"""Tests for the `make_admin` management command (Phase 1, commit #12)."""

import pytest
from django.contrib.auth import get_user_model
from django.core.management import CommandError, call_command


def _user(email="aayush@example.com", **extra):
    return get_user_model().objects.create_user(
        email=email, full_name="Aayush Tiwari", password="Passw0rd!", **extra
    )


@pytest.mark.django_db
def test_make_admin_promotes_user_to_admin():
    _user()

    call_command("make_admin", "aayush@example.com")

    assert get_user_model().objects.get(email="aayush@example.com").role == "admin"


@pytest.mark.django_db
def test_make_admin_fails_for_unknown_email():
    with pytest.raises(CommandError, match="No user found"):
        call_command("make_admin", "nobody@example.com")


@pytest.mark.django_db
def test_make_admin_is_idempotent_for_existing_admin():
    _user(role="admin")

    call_command("make_admin", "aayush@example.com")

    assert get_user_model().objects.get(email="aayush@example.com").role == "admin"
