"""Shared pytest fixtures for TicketBox.

Phase 1 adds the DRF APIClient fixture used by the auth tests.
"""

import os

# Settings fail closed (DEBUG=False requires a long SECRET_KEY and a
# DATABASE_URL). Give the in-process suite explicit dev values before
# anything imports Django settings; subprocess tests override these.
os.environ.setdefault("DEBUG", "True")
os.environ.setdefault(
    "SECRET_KEY", "pytest-only-secret-key-not-for-production-0123456789"
)

import pytest
from django.core.cache import cache
from rest_framework.test import APIClient


@pytest.fixture(autouse=True)
def clear_throttle_cache():
    """Rate-limit counters must not leak between tests in one process."""
    cache.clear()
    yield
    cache.clear()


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
