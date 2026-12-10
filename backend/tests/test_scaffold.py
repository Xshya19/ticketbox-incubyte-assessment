"""Scaffold smoke tests (Phase 0).

These are not feature tests — the feature test files listed in the plan
(test_auth.py, test_booking.py, ...) land with their TDD pairs in
Phases 1-3. These three checks only prove the scaffold itself is wired
up correctly, so `pytest` exits 0 on the empty scaffold.
"""

from django.conf import settings
from django.core.management import call_command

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


def test_default_pagination_limits():
    pagination = StandardResultsSetPagination()
    assert pagination.page_size == 10
    assert pagination.max_page_size == 50
    assert pagination.page_size_query_param == "page_size"
