"""Event model for TicketBox (Phase 2, plan §4.2).

Codes are normalised to uppercase on save, so uniqueness is
case-insensitive (plan A6 / BR-1). ``total_seats`` is set equal to
``seats_available`` at creation by the service layer; this model only
holds the fields and constraints.
"""

import uuid

from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models
from django.db.models.functions import Lower
from django.utils import timezone

from core.validators import validate_event_code


class Event(models.Model):
    """A ticketed event created by an admin."""

    class Category(models.TextChoices):
        CONCERT = "concert", "Concert"
        CONFERENCE = "conference", "Conference"
        SPORTS = "sports", "Sports"
        THEATRE = "theatre", "Theatre"
        OTHER = "other", "Other"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    code = models.CharField(max_length=20, unique=True, validators=[validate_event_code])
    name = models.CharField(max_length=200)
    venue = models.CharField(max_length=200)
    category = models.CharField(max_length=20, choices=Category.choices)
    date_time = models.DateTimeField()
    ticket_price = models.DecimalField(
        max_digits=10, decimal_places=2, validators=[MinValueValidator(0)]
    )
    seats_available = models.IntegerField(validators=[MinValueValidator(0)])
    total_seats = models.IntegerField(validators=[MinValueValidator(0)])
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="created_events",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        indexes = [models.Index(fields=["date_time"])]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(ticket_price__gte=0), name="event_ticket_price_gte_0"
            ),
            models.CheckConstraint(
                condition=models.Q(seats_available__gte=0), name="event_seats_available_gte_0"
            ),
            models.CheckConstraint(
                condition=models.Q(total_seats__gte=0), name="event_total_seats_gte_0"
            ),
            models.CheckConstraint(
                condition=models.Q(seats_available__lte=models.F("total_seats")),
                name="event_available_lte_total",
            ),
            models.UniqueConstraint(Lower("code"), name="event_code_ci_unique"),
        ]

    def save(self, *args, **kwargs):
        self.code = self.code.upper()
        super().save(*args, **kwargs)

    @property
    def is_sold_out(self) -> bool:
        return self.seats_available == 0

    @property
    def has_started(self) -> bool:
        return self.date_time <= timezone.now()

    @property
    def is_bookable(self) -> bool:
        return not self.has_started and self.seats_available > 0

    def __str__(self) -> str:
        return f"{self.code} — {self.name}"
