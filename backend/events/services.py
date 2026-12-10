"""Services for the events app: transactions and rules.

Views never touch the ORM; serializers own validation and
representation. Everything here is a plain function over the model.
"""

from datetime import timedelta

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from django.utils import timezone

from core.exceptions import DomainError
from events.filters import apply_search_filters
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


def list_upcoming_events():
    """Queryset of upcoming events only, ``date_time`` ascending (BR-9).

    Sold-out events are included; the list shows them as sold out.
    """
    return Event.objects.filter(date_time__gte=timezone.now()).order_by("date_time")


def get_event_or_404(event_id):
    """Return the event, or raise ``DomainError`` EVENT_NOT_FOUND (404)."""
    try:
        return Event.objects.get(id=event_id)
    except (Event.DoesNotExist, ValueError, DjangoValidationError):
        raise DomainError(
            "EVENT_NOT_FOUND",
            f"Event with id '{event_id}' does not exist.",
            status=404,
        ) from None


def search_events(params):
    """Search queryset for validated params (plan A2/A3).

    No date params → upcoming events only. With a date range the
    upcoming-only filter is dropped, so past events in range are
    returned. Cross-field rules raise ``DomainError``: ``INVALID_DATE``
    when ``date_from > date_to`` (§5.4), ``VALIDATION_ERROR`` when
    ``min_price > max_price``.
    """
    date_from = params.get("date_from")
    date_to = params.get("date_to")
    if date_from and date_to and date_from > date_to:
        raise DomainError(
            "INVALID_DATE",
            "date_from must not be after date_to.",
            details={"date_from": ["date_from must not be after date_to."]},
        )
    min_price = params.get("min_price")
    max_price = params.get("max_price")
    if min_price is not None and max_price is not None and min_price > max_price:
        raise DomainError(
            "VALIDATION_ERROR",
            "Validation failed.",
            details={"min_price": ["min_price must not be above max_price."]},
        )
    base = Event.objects.all()
    if not date_from and not date_to:
        base = list_upcoming_events()
    return apply_search_filters(base, params)
