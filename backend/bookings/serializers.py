"""Serializers for the bookings app: representation and input validation.

``tickets`` must be a real JSON integer: a plain DRF ``IntegerField``
coerces ``"2"`` to 2 and rejects nothing the plan forbids, so a strict
field is used instead (BR-2).
"""

from unicodedata import category

from rest_framework import serializers

from bookings.models import Booking
from core.serializers import StrictIntegerField
from events.models import Event


class BookingEventSerializer(serializers.ModelSerializer):
    """Nested event object inside a booking (§5.3)."""

    class Meta:
        model = Event
        fields = ("id", "code", "name", "venue", "date_time")
        read_only_fields = fields


class BookingSerializer(serializers.ModelSerializer):
    """Booking representation (§5.3). All fields read-only."""

    event = BookingEventSerializer(read_only=True)
    total_price = serializers.DecimalField(max_digits=20, decimal_places=2, read_only=True)
    can_cancel = serializers.ReadOnlyField()

    class Meta:
        model = Booking
        fields = (
            "id",
            "event",
            "attendee_name",
            "tickets",
            "total_price",
            "status",
            "booked_at",
            "cancelled_at",
            "can_cancel",
        )
        read_only_fields = fields


class AttendeeNameField(serializers.CharField):
    """A strict Unicode string that fits on one line."""

    def to_internal_value(self, data):
        if not isinstance(data, str):
            raise serializers.ValidationError("Must be a string.")
        if any(category(character) in {"Cc", "Cs", "Zl", "Zp"} for character in data):
            raise serializers.ValidationError("Must be on one line without control characters.")
        return super().to_internal_value(data)


class BookTicketsSerializer(serializers.Serializer):
    """Input for booking tickets with an optional attendee name."""

    tickets = StrictIntegerField(min_value=1, max_value=2147483647)
    attendee_name = AttendeeNameField(max_length=150, required=False)
