"""Search input validation and filter composition for events (plan A2).

``EventSearchSerializer`` owns field-level validation of the query
params (types, formats, category choices). ``apply_search_filters``
composes the queryset: every supplied filter combines with AND, ``q``
matches name OR venue case-insensitively. Cross-field rules
(``date_from > date_to``, ``min_price > max_price``) live in the
service layer, which owns rules.
"""

from decimal import Decimal

from django.db.models import Q, QuerySet
from rest_framework import serializers

from events.models import Event


class EventSearchSerializer(serializers.Serializer):
    """Query params for GET /api/events/search."""

    q = serializers.CharField(required=False, max_length=200)
    category = serializers.ChoiceField(choices=Event.Category.choices, required=False)
    venue = serializers.CharField(required=False, max_length=200)
    date_from = serializers.DateField(required=False)
    date_to = serializers.DateField(required=False)
    min_price = serializers.DecimalField(
        max_digits=10, decimal_places=2, required=False, min_value=Decimal("0")
    )
    max_price = serializers.DecimalField(
        max_digits=10, decimal_places=2, required=False, min_value=Decimal("0")
    )


def apply_search_filters(queryset: QuerySet, params: dict) -> QuerySet:
    """Apply every supplied search filter with AND; order date ascending."""
    if params.get("q"):
        query = params["q"]
        queryset = queryset.filter(Q(name__icontains=query) | Q(venue__icontains=query))
    if params.get("category"):
        queryset = queryset.filter(category=params["category"])
    if params.get("venue"):
        queryset = queryset.filter(venue__icontains=params["venue"])
    if params.get("date_from"):
        queryset = queryset.filter(date_time__date__gte=params["date_from"])
    if params.get("date_to"):
        queryset = queryset.filter(date_time__date__lte=params["date_to"])
    if params.get("min_price") is not None:
        queryset = queryset.filter(ticket_price__gte=params["min_price"])
    if params.get("max_price") is not None:
        queryset = queryset.filter(ticket_price__lte=params["max_price"])
    return queryset.order_by("date_time")
