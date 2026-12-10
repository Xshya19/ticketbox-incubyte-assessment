"""Shared validators for TicketBox.

Field-level validators live here so models and serializers share one
source of truth (plan §4.1).
"""

from django.core.validators import RegexValidator

EVENT_CODE_MESSAGE = (
    "Event code must be 3-20 characters: uppercase letters, digits and hyphens only."
)

validate_event_code = RegexValidator(
    regex=r"^[A-Z0-9-]{3,20}$",
    message=EVENT_CODE_MESSAGE,
    code="invalid",
)
