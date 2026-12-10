"""Scaffold smoke tests (Phase 0).

These are not feature tests — the feature test files listed in the plan
(test_auth.py, test_booking.py, ...) land with their TDD pairs in
Phases 1-3. These five checks only prove the scaffold itself is wired
up correctly, so `pytest` exits 0 on the empty scaffold.
"""

import pytest
from django.conf import settings
from django.core.management import call_command
from django.db import connection

from config.pagination import StandardResultsSetPagination


def test_django_system_check_passes():
    call_command("check")


def test_wsgi_and_asgi_applications_importable():
    import config.asgi
    import config.wsgi

    assert config.asgi.application is not None
    assert config.wsgi.application is not None


def test_database_is_postgresql():
    assert settings.DATABASES["default"]["ENGINE"] == "django.db.backends.postgresql"


@pytest.mark.django_db
def test_live_database_query():
    """Permanent live-DB proof: a real query runs against the test database.

    pytest-django creates the test database (``ticketbox_test``, per the
    ``TEST`` name in settings) before this test and destroys it after the
    run, so this passing proves pytest talks to real PostgreSQL — not an
    in-memory stand-in — and that the ``ticketbox`` role can create the
    test database without ``--reuse-db``.
    """
    assert connection.settings_dict["NAME"] == "ticketbox_test"
    with connection.cursor() as cursor:
        cursor.execute("SELECT 1")
        assert cursor.fetchone()[0] == 1


def test_default_pagination_limits():
    pagination = StandardResultsSetPagination()
    assert pagination.page_size == 10
    assert pagination.max_page_size == 50
    assert pagination.page_size_query_param == "page_size"
