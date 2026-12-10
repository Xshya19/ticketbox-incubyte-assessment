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

    def to_internal_value(self, data):
        if type(data) is not int:
            raise serializers.ValidationError("Must be an integer.")
        return data

    def to_representation(self, value):
        return value
