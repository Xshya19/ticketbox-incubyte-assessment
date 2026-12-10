"""Serializers for the bookings app: representation and input validation.

``tickets`` must be a real JSON integer: a plain DRF ``IntegerField``
coerces ``"2"`` to 2 and rejects nothing the plan forbids, so a strict
field is used instead (BR-2).
"""

from rest_framework import serializers

from bookings.models import Booking
from events.models import Event


class StrictIntegerField(serializers.Field):
    """An integer field that rejects bool, str, float and None.

    ``type(data) is int`` (not ``isinstance``) excludes ``bool``, which
    is a subclass of ``int``.
    """

    def to_internal_value(self, data):
        if type(data) is not int:
            raise serializers.ValidationError("Must be an integer.")
        return data

    def to_representation(self, value):
        return value


class BookingEventSerializer(serializers.ModelSerializer):
    """Nested event object inside a booking (§5.3)."""

    class Meta:
        model = Event
        fields = ("id", "code", "name", "venue", "date_time")
        read_only_fields = fields


class BookingSerializer(serializers.ModelSerializer):
    """Booking representation (§5.3). All fields read-only."""

    event = BookingEventSerializer(read_only=True)
    total_price = serializers.DecimalField(max_digits=10, decimal_places=2, read_only=True)
    can_cancel = serializers.ReadOnlyField()

    class Meta:
        model = Booking
        fields = (
            "id",
            "event",
            "tickets",
            "total_price",
            "status",
            "booked_at",
            "cancelled_at",
            "can_cancel",
        )
        read_only_fields = fields


class BookTicketsSerializer(serializers.Serializer):
    """Input for ``POST /api/events/{id}/book``: ``{"tickets": 2}``."""

    tickets = StrictIntegerField()
