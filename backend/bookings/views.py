"""Views for the bookings app.

The action services handle cancellation and barcode lookup.
"""

from collections.abc import Mapping

from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from bookings.models import Booking
from bookings.serializers import BookingSerializer
from bookings.services import cancel_booking, verify_booking
from core.permissions import IsAdminRole


class BookingViewSet(viewsets.GenericViewSet):
    """Owner booking management and admin barcode verification."""

    serializer_class = BookingSerializer
    lookup_field = "id"
    lookup_value_regex = "[^/]+"

    def get_permissions(self):
        if self.action == "verify":
            return [IsAuthenticated(), IsAdminRole()]
        return [IsAuthenticated()]

    @action(detail=False, methods=["get"], url_path="me")
    def me(self, request, *args, **kwargs):
        queryset = (
            Booking.objects.filter(user=request.user).select_related("event").order_by("-booked_at")
        )
        page = self.paginate_queryset(queryset)
        serializer = BookingSerializer(page, many=True)
        return self.get_paginated_response(serializer.data)

    @action(detail=False, methods=["post"], url_path="verify")
    def verify(self, request, *args, **kwargs):
        code = request.data.get("code") if isinstance(request.data, Mapping) else None
        booking = verify_booking(code)
        return Response(BookingSerializer(booking).data)

    @action(detail=True, methods=["post"], url_path="cancel")
    def cancel(self, request, *args, **kwargs):
        booking = cancel_booking(user=request.user, booking_id=self.kwargs["id"])
        return Response(BookingSerializer(booking).data)
