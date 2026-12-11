"""Shared pytest fixtures for TicketBox.

Phase 1 adds the DRF APIClient fixture used by the auth tests.
"""

import pytest
from rest_framework.test import APIClient


@pytest.fixture(autouse=True)
def use_fast_test_password_hasher(settings):
    """Keep auth-heavy tests quick; production still uses Django's default.

    Password verification is not the behavior under test in this suite.
    The dedicated password tests still prove values are hashed and never
    returned by the API.
    """
    settings.PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]


@pytest.fixture
def api_client():
    return APIClient()
