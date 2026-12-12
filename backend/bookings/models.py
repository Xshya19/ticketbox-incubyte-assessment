"""Booking model for TicketBox (Phase 2, plan §4.2).

The model lands here because the event delete guard (``HAS_CONFIRMED_BOOKINGS``)
needs it; booking endpoints and services land in Phase 3. ``total_price``
is snapshotted at booking time (BR-4) by the booking service.
"""

import uuid

from django.conf import settings
from django.db import models


class Booking(models.Model):
    """A user's booking of tickets for an event."""

    class Status(models.TextChoices):
        CONFIRMED = "confirmed", "Confirmed"
        CANCELLED = "cancelled", "Cancelled"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="bookings",
    )
    event = models.ForeignKey(
        "events.Event",
        on_delete=models.CASCADE,
        related_name="bookings",
    )
    attendee_name = models.CharField(max_length=150, blank=True, default="")
    tickets = models.PositiveIntegerField()
    # Supports the largest event price (NUMERIC(10,2)) multiplied by
    # the largest supported event capacity (a signed 32-bit integer).
    total_price = models.DecimalField(max_digits=20, decimal_places=2)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.CONFIRMED)
    booked_at = models.DateTimeField(auto_now_add=True)
    cancelled_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        indexes = [
            models.Index(fields=["user", "-booked_at"]),
            models.Index(fields=["event", "status"]),
        ]
        constraints = [
            models.CheckConstraint(condition=models.Q(tickets__gt=0), name="booking_tickets_gt_0"),
            models.CheckConstraint(
                condition=models.Q(total_price__gte=0), name="booking_total_price_gte_0"
            ),
        ]

    @property
    def can_cancel(self) -> bool:
        return self.status == self.Status.CONFIRMED and not self.event.has_started

    def __str__(self) -> str:
        return f"{self.user} — {self.event.code} × {self.tickets}"
