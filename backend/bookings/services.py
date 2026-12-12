"""Services for the bookings app: transactions and rules.

Concurrency (§4.4, three layers in ``book_tickets``):
1. Row lock (primary) — ``select_for_update()`` inside
   ``transaction.atomic()`` serialises concurrent bookings on the
   same event, so the seats check always sees the truth.
2. Atomic conditional decrement (belt) — a single
   ``UPDATE ... WHERE seats_available >= n``; 0 rows updated means a
   race loser, even if the lock were somehow bypassed.
3. DB CHECK constraint (braces) — ``seats_available >= 0`` on the
   model; even a bug in application code cannot persist a negative
   seat count.
"""

import re

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import models, transaction
from django.utils import timezone

from bookings.models import Booking
from core.exceptions import DomainError
from events.models import Event
from events.services import get_event_or_404

BOOKING_CODE = re.compile(r"TBX1:([0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12})")


def book_tickets(*, user, event_id, tickets, attendee_name=None):
    """Book ``tickets`` seats on an event for ``user`` (BR-2, BR-4, BR-6).

    Returns the created ``Booking`` with ``total_price`` snapshotted
    at booking time. Raises ``DomainError``: ``EVENT_NOT_FOUND`` (404),
    ``INVALID_TICKET_COUNT`` (400) when the count is not a real int
    >= 1 or could never have succeeded (sold out / too few seats),
    ``EVENT_STARTED`` (400), ``SEATS_UNAVAILABLE`` (400) for a
    genuine race loser. Any failure rolls the transaction back, so
    no seats move.
    """
    # Pre-lock read: distinguishes a request that was always too big
    # (INVALID_TICKET_COUNT) from a genuine race loser (below).
    event = get_event_or_404(event_id)
    seats_before = event.seats_available
    if type(tickets) is not int or tickets < 1:
        raise DomainError("INVALID_TICKET_COUNT", "tickets must be an integer of at least 1.")
    if tickets > seats_before:
        raise DomainError(
            "INVALID_TICKET_COUNT",
            "Event is sold out." if seats_before == 0 else f"Only {seats_before} seats available.",
        )
    with transaction.atomic():
        try:
            event = Event.objects.select_for_update().get(pk=event_id)
        except Event.DoesNotExist:
            # Deleted between the pre-lock read and the lock: 404, not 500.
            raise DomainError(
                "EVENT_NOT_FOUND",
                f"Event with id '{event_id}' does not exist.",
                status=404,
            ) from None
        if event.has_started:
            raise DomainError("EVENT_STARTED", "This event has already started.")
        updated = Event.objects.filter(pk=event.pk, seats_available__gte=tickets).update(
            seats_available=models.F("seats_available") - tickets
        )
        if updated == 0:
            raise DomainError("SEATS_UNAVAILABLE", "The requested seats are no longer available.")
        return Booking.objects.create(
            user=user,
            event=event,
            attendee_name=user.full_name if attendee_name is None else attendee_name,
            tickets=tickets,
            total_price=event.ticket_price * tickets,
            status=Booking.Status.CONFIRMED,
        )


def verify_booking(code):
    """Look up the booking identified by its group barcode."""
    match = BOOKING_CODE.fullmatch(code) if isinstance(code, str) else None
    if match is None:
        raise DomainError(
            "INVALID_BOOKING_CODE",
            "Enter a ticket code from a TicketBox pass.",
        )
    try:
        return Booking.objects.select_related("event").get(pk=match[1])
    except Booking.DoesNotExist:
        raise DomainError("BOOKING_NOT_FOUND", "Booking not found.", status=404) from None


def cancel_booking(*, user, booking_id):
    """Cancel a booking (BR-5): owner only, before the event starts.

    The booking row is locked with ``select_for_update()`` inside
    ``transaction.atomic()``, so two simultaneous cancels cannot both
    succeed: the second sees ``status == cancelled``. Ownership is
    checked before the state checks, so a non-owner probing a
    cancelled booking still gets 403, not information about its
    state. Cancelling refunds the tickets to ``seats_available``
    atomically. Raises ``DomainError``: ``BOOKING_NOT_FOUND`` (404),
    ``NOT_BOOKING_OWNER`` (403), ``BOOKING_ALREADY_CANCELLED`` (400),
    ``EVENT_STARTED`` (400).
    """
    # The try wraps ONLY the get: a ValueError from any future code
    # inside the block used to be misreported as BOOKING_NOT_FOUND.
    # The get stays inside atomic() so the row lock is still held for
    # the whole cancel (the double-cancel guard depends on it).
    with transaction.atomic():
        try:
            booking = Booking.objects.select_for_update().get(pk=booking_id)
        except (Booking.DoesNotExist, ValueError, DjangoValidationError):
            raise DomainError(
                "BOOKING_NOT_FOUND",
                f"Booking with id '{booking_id}' does not exist.",
                status=404,
            ) from None
        if booking.user_id != user.id:
            raise DomainError(
                "NOT_BOOKING_OWNER", "You can only cancel your own bookings.", status=403
            )
        if booking.status == Booking.Status.CANCELLED:
            raise DomainError(
                "BOOKING_ALREADY_CANCELLED", "This booking has already been cancelled."
            )
        if booking.event.has_started:
            raise DomainError("EVENT_STARTED", "This event has already started.")
        booking.status = Booking.Status.CANCELLED
        booking.cancelled_at = timezone.now()
        booking.save(update_fields=["status", "cancelled_at"])
        # Conditional refund: re-check the cutoff against the event row at
        # update time, so an event that started between the unlocked read
        # above and this write cannot be refunded into. 0 rows → roll the
        # whole cancel back via the DomainError.
        refunded = Event.objects.filter(pk=booking.event_id, date_time__gt=timezone.now()).update(
            seats_available=models.F("seats_available") + booking.tickets
        )
        if refunded == 0:
            raise DomainError("EVENT_STARTED", "This event has already started.")
        return booking
