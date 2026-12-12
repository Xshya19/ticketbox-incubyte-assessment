"""Services for the events app: transactions and rules.

Views never touch the ORM; serializers own validation and
representation. Everything here is a plain function over the model.
"""

from datetime import timedelta

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, models, transaction
from django.utils import timezone

from bookings.models import Booking
from core.exceptions import DomainError
from events.filters import apply_search_filters
from events.models import Event

# Plan A7: a 1-minute grace for clock skew on the future-date rule.
PAST_DATE_GRACE = timedelta(minutes=1)

DUPLICATE_CODE_MESSAGE = "An event with code '{code}' already exists."
DUPLICATE_CODE_DETAIL = "An event with this code already exists."
PAST_DATE_MESSAGE = "Event date must be in the future."
MAX_DATABASE_INTEGER = 2_147_483_647


def _constraint_name(exc):
    cause = exc.__cause__
    return getattr(getattr(cause, "diag", None), "constraint_name", "") or ""


def _integrity_error_for_event(exc, code):
    if _constraint_name(exc) in {"event_code_ci_unique", "events_event_code_key"}:
        return DomainError(
            "EVENT_CODE_EXISTS",
            DUPLICATE_CODE_MESSAGE.format(code=code),
            details={"code": [DUPLICATE_CODE_DETAIL]},
        )
    return DomainError(
        "VALIDATION_ERROR",
        "Validation failed.",
        details={"seats_available": ["Seat count is outside the supported range."]},
    )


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
    except IntegrityError as exc:
        raise _integrity_error_for_event(exc, code) from None


def list_upcoming_events():
    """Queryset of upcoming events only, ``date_time`` ascending (BR-9).

    Sold-out events are included; the list shows them as sold out.
    """
    return Event.objects.filter(date_time__gte=timezone.now()).order_by("date_time", "id")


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


def update_event(event, *, expected_seats_available=None, **fields):
    """Full update of an event (PUT).

    Same rules as create: the date must stay in the future (A7,
    ``INVALID_DATE``) and the code must stay unique (A6/BR-1,
    ``EVENT_CODE_EXISTS`` — the event's own code is allowed). When
    ``seats_available`` changes, ``total_seats`` moves by the same
    delta so sold seats (``total - available``) are preserved.
    """
    try:
        with transaction.atomic():
            try:
                current = Event.objects.select_for_update().get(pk=event.pk)
            except Event.DoesNotExist:
                raise DomainError(
                    "EVENT_NOT_FOUND",
                    f"Event with id '{event.pk}' does not exist.",
                    status=404,
                ) from None
            code = fields.get("code", current.code).upper()
            date_time = fields.get("date_time", current.date_time)
            if date_time < timezone.now() - PAST_DATE_GRACE:
                raise DomainError(
                    "INVALID_DATE",
                    PAST_DATE_MESSAGE,
                    details={"date_time": [PAST_DATE_MESSAGE]},
                )
            if Event.objects.filter(code=code).exclude(id=current.id).exists():
                raise DomainError(
                    "EVENT_CODE_EXISTS",
                    DUPLICATE_CODE_MESSAGE.format(code=code),
                    details={"code": [DUPLICATE_CODE_DETAIL]},
                )
            new_seats = fields.get("seats_available", current.seats_available)
            old_seats = current.seats_available
            if expected_seats_available is not None:
                if new_seats == expected_seats_available:
                    # The editor did not change inventory. Preserve sales that
                    # landed after its GET instead of restoring the stale count.
                    new_seats = current.seats_available
                elif current.seats_available != expected_seats_available:
                    raise DomainError(
                        "INVENTORY_CHANGED",
                        "Event inventory changed while you were editing. "
                        "Reload the event and try again.",
                        status=409,
                    )
                fields["seats_available"] = new_seats
            new_total = current.total_seats + new_seats - old_seats
            if new_total < new_seats or new_total > MAX_DATABASE_INTEGER:
                raise DomainError(
                    "VALIDATION_ERROR",
                    "Validation failed.",
                    details={"seats_available": ["Seat count is outside the supported range."]},
                )
            for name, value in fields.items():
                setattr(current, name, value)
            current.code = code
            current.total_seats = new_total
            current.save()
            event.__dict__.update(current.__dict__)
    except IntegrityError as exc:
        raise _integrity_error_for_event(exc, fields.get("code", event.code).upper()) from None
    return event


def delete_event(event):
    """Delete an event, unless it has confirmed bookings (A8).

    Raises ``DomainError`` ``HAS_CONFIRMED_BOOKINGS`` when confirmed
    bookings exist; events with only cancelled bookings delete cleanly.
    """
    with transaction.atomic():
        try:
            current = Event.objects.select_for_update().get(pk=event.pk)
        except Event.DoesNotExist:
            raise DomainError(
                "EVENT_NOT_FOUND",
                f"Event with id '{event.pk}' does not exist.",
                status=404,
            ) from None
        if Booking.objects.filter(event=current, status=Booking.Status.CONFIRMED).exists():
            raise DomainError(
                "HAS_CONFIRMED_BOOKINGS",
                "This event has confirmed bookings and cannot be deleted.",
                status=400,
            )
        current.delete()


def add_seats(*, event, seats):
    """Add seats to an event (BR-7, A9).

    Both ``seats_available`` and ``total_seats`` increase by the same
    amount, preserving sold seats (``total - available``), consistent
    with the PUT delta rule. Raises ``DomainError``:
    ``INVALID_SEAT_COUNT`` (400) when ``seats`` is not a real int
    >= 1, ``EVENT_STARTED`` (400) for a past event.
    """
    if type(seats) is not int or seats < 1 or seats > MAX_DATABASE_INTEGER:
        raise DomainError("INVALID_SEAT_COUNT", "seats must be an integer of at least 1.")
    with transaction.atomic():
        try:
            current = Event.objects.select_for_update().get(pk=event.pk)
        except Event.DoesNotExist:
            raise DomainError(
                "EVENT_NOT_FOUND", f"Event with id '{event.pk}' does not exist.", status=404
            ) from None
        if current.has_started:
            raise DomainError("EVENT_STARTED", "This event has already started.")
        if (
            current.seats_available + seats > MAX_DATABASE_INTEGER
            or current.total_seats + seats > MAX_DATABASE_INTEGER
        ):
            raise DomainError(
                "INVALID_SEAT_COUNT", "Adding these seats exceeds the supported limit."
            )
        Event.objects.filter(pk=current.pk).update(
            seats_available=models.F("seats_available") + seats,
            total_seats=models.F("total_seats") + seats,
        )
        current.refresh_from_db()
        event.__dict__.update(current.__dict__)
    return event
