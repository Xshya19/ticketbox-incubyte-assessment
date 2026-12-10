"""Services for the bookings app: transactions and rules.

NOTE (deliberately naive, plan commit #23): ``book_tickets`` below
uses a plain read-then-write decrement with no row lock. That loses
the race when two users book the last seat at once; the concurrency
commit (#27) replaces it with ``select_for_update`` plus an atomic
conditional decrement (§4.4). The naive version is kept visible in
the history as the TDD baseline the concurrency test fails against.
"""

from django.db import transaction

from bookings.models import Booking
from core.exceptions import DomainError
from events.services import get_event_or_404


def book_tickets(*, user, event_id, tickets):
    """Book ``tickets`` seats on an event for ``user`` (BR-2, BR-4, BR-6).

    Returns the created ``Booking`` with ``total_price`` snapshotted
    at booking time. Raises ``DomainError``: ``EVENT_NOT_FOUND`` (404),
    ``INVALID_TICKET_COUNT`` (400) when the count is not a real int
    >= 1 or exceeds the seats available.
    """
    event = get_event_or_404(event_id)
    if event.seats_available == 0:
        raise DomainError("INVALID_TICKET_COUNT", "Event is sold out.")
    if event.has_started:
        raise DomainError("EVENT_STARTED", "This event has already started.")
    if type(tickets) is not int or tickets < 1:
        raise DomainError("INVALID_TICKET_COUNT", "tickets must be an integer of at least 1.")
    if tickets > event.seats_available:
        raise DomainError("INVALID_TICKET_COUNT", f"Only {event.seats_available} seats available.")
    with transaction.atomic():
        event.seats_available -= tickets
        event.save(update_fields=["seats_available"])
        return Booking.objects.create(
            user=user,
            event=event,
            tickets=tickets,
            total_price=event.ticket_price * tickets,
            status=Booking.Status.CONFIRMED,
        )
