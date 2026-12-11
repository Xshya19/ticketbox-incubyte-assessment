"""Shared serializer fields for TicketBox.

Field-level building blocks live here so apps share one source of
truth instead of each keeping a local copy.
"""

from rest_framework import serializers


class StrictIntegerField(serializers.Field):
    """An integer field that rejects bool, str, float and None.

    ``type(data) is int`` (not ``isinstance``) excludes ``bool``, which
    is a subclass of ``int``. Used for ``tickets`` (booking) and
    ``seats`` (add-seats): a plain DRF ``IntegerField`` coerces ``"2"``
    to 2 and rejects nothing the plan forbids (BR-2).
    """

    def __init__(self, *, min_value=None, max_value=None, **kwargs):
        self.min_value = min_value
        self.max_value = max_value
        super().__init__(**kwargs)

    def to_internal_value(self, data):
        if type(data) is not int:
            raise serializers.ValidationError("Must be an integer.")
        if self.min_value is not None and data < self.min_value:
            raise serializers.ValidationError(
                f"Ensure this value is greater than or equal to {self.min_value}."
            )
        if self.max_value is not None and data > self.max_value:
            raise serializers.ValidationError(
                f"Ensure this value is less than or equal to {self.max_value}."
            )
        return data

    def to_representation(self, value):
        return value
