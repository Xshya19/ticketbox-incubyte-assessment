"""Services for the events app: transactions and rules.

Views never touch the ORM; serializers own validation and
representation. Everything here is a plain function over the model.
"""

from datetime import timedelta

from django.db import IntegrityError, transaction
from django.utils import timezone

from core.exceptions import DomainError
from events.models import Event

# Plan A7: a 1-minute grace for clock skew on the future-date rule.
PAST_DATE_GRACE = timedelta(minutes=1)

DUPLICATE_CODE_MESSAGE = "An event with code '{code}' already exists."
DUPLICATE_CODE_DETAIL = "An event with this code already exists."
PAST_DATE_MESSAGE = "Event date must be in the future."


def create_event(
    *,
    admin,
    code,
    name,
    venue,
    category,
    date_time,
    ticket_price,
    seats_available,
):
    """Create an event. ``total_seats`` is set = ``seats_available``.

    Raises ``DomainError``: ``INVALID_DATE`` when the date is in the
    past (A7), ``EVENT_CODE_EXISTS`` when the code is taken (BR-1).
    """
    code = code.upper()
    if date_time < timezone.now() - PAST_DATE_GRACE:
        raise DomainError(
            "INVALID_DATE",
            PAST_DATE_MESSAGE,
            details={"date_time": [PAST_DATE_MESSAGE]},
        )
    if Event.objects.filter(code=code).exists():
        raise DomainError(
            "EVENT_CODE_EXISTS",
            DUPLICATE_CODE_MESSAGE.format(code=code),
            details={"code": [DUPLICATE_CODE_DETAIL]},
        )
    try:
        with transaction.atomic():
            return Event.objects.create(
                code=code,
                name=name,
                venue=venue,
                category=category,
                date_time=date_time,
                ticket_price=ticket_price,
                seats_available=seats_available,
                total_seats=seats_available,
                created_by=admin,
            )
    except IntegrityError:
        # Race loser on the DB unique constraint: same contract error.
        raise DomainError(
            "EVENT_CODE_EXISTS",
            DUPLICATE_CODE_MESSAGE.format(code=code),
            details={"code": [DUPLICATE_CODE_DETAIL]},
        ) from None
