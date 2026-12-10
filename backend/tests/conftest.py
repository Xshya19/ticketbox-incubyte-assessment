"""Shared pytest fixtures for TicketBox.

Phase 1 adds the DRF APIClient fixture used by the auth tests.
"""

import pytest
from rest_framework.test import APIClient


@pytest.fixture
def api_client():
    return APIClient()
