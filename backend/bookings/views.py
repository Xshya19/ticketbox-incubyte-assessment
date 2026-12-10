"""Views for the bookings app.

Views never touch the ORM except through the service (cancel) and
the read-only list queryset below, matching the events style.
"""

from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from bookings.models import Booking
from bookings.serializers import BookingSerializer
from bookings.services import cancel_booking


class BookingViewSet(viewsets.GenericViewSet):
    """Booking endpoints: my bookings, and cancel (owner only)."""

    serializer_class = BookingSerializer
    lookup_field = "id"
    lookup_value_regex = "[0-9a-f-]{36}"

    def get_permissions(self):
        return [IsAuthenticated()]

    @action(detail=False, methods=["get"], url_path="me")
    def me(self, request, *args, **kwargs):
        queryset = (
            Booking.objects.filter(user=request.user).select_related("event").order_by("-booked_at")
        )
        page = self.paginate_queryset(queryset)
        serializer = BookingSerializer(page, many=True)
        return self.get_paginated_response(serializer.data)

    @action(detail=True, methods=["post"], url_path="cancel")
    def cancel(self, request, *args, **kwargs):
        booking = cancel_booking(user=request.user, booking_id=self.kwargs["id"])
        return Response(BookingSerializer(booking).data)
