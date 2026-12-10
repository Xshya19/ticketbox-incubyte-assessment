"""Serializers for the events app: validation and representation.

``code`` is uppercased before the format check, so ``rock25`` is
accepted and stored as ``ROCK25`` (plan A6/A11). Uniqueness is a
service rule (``EVENT_CODE_EXISTS``), not a serializer validator, so
no ``UniqueValidator`` here. ``total_seats`` is read-only: the service
sets it equal to ``seats_available`` at creation.
"""

from rest_framework import serializers

from core.validators import validate_event_code
from events.models import Event


class EventSerializer(serializers.ModelSerializer):
    """Event input and representation (§5.2)."""

    is_sold_out = serializers.ReadOnlyField()
    has_started = serializers.ReadOnlyField()
    is_bookable = serializers.ReadOnlyField()

    name = serializers.CharField(max_length=200, min_length=2)
    # Declared explicitly (not taken from the model) so DRF does not
    # attach its UniqueValidator: duplicates are a service rule
    # (EVENT_CODE_EXISTS), not a VALIDATION_ERROR.
    code = serializers.CharField(max_length=20)
    ticket_price = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=0)
    seats_available = serializers.IntegerField(min_value=0)

    class Meta:
        model = Event
        fields = (
            "id",
            "code",
            "name",
            "venue",
            "category",
            "date_time",
            "ticket_price",
            "seats_available",
            "total_seats",
            "is_sold_out",
            "has_started",
            "is_bookable",
            "created_at",
        )
        read_only_fields = (
            "id",
            "total_seats",
            "is_sold_out",
            "has_started",
            "is_bookable",
            "created_at",
        )

    def validate_code(self, value: str) -> str:
        code = value.upper()
        validate_event_code(code)
        return code


class StrictIntegerField(serializers.Field):
    """An integer field that rejects bool, str, float and None.

    ``type(data) is int`` (not ``isinstance``) excludes ``bool``, which
    is a subclass of ``int``. Same rule as the booking tickets field
    (``bookings/serializers.py``); kept local so events does not
    depend on bookings.
    """

    def to_internal_value(self, data):
        if type(data) is not int:
            raise serializers.ValidationError("Must be an integer.")
        return data

    def to_representation(self, value):
        return value


class AddSeatsSerializer(serializers.Serializer):
    """Input for ``POST /api/events/{id}/add-seats``: ``{"seats": 50}``."""

    seats = StrictIntegerField()
