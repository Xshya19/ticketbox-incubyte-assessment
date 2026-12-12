"""Views for the events app.

Views never touch the ORM: they validate input with a serializer, call
a service, and render the response. Errors use the shared §5.4
envelope via the custom exception handler. Actions land one commit at
a time (plan #13–#21): create first, then list/retrieve, search,
update/delete.
"""

from rest_framework import mixins, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from bookings.serializers import BookingSerializer, BookTicketsSerializer
from bookings.services import book_tickets
from core.exceptions import DomainError
from core.permissions import IsAdminRole
from events.filters import EventSearchSerializer
from events.serializers import AddSeatsSerializer, EventSerializer
from events.services import (
    add_seats,
    create_event,
    delete_event,
    get_event_or_404,
    list_upcoming_events,
    search_events,
    update_event,
)


class EventViewSet(mixins.CreateModelMixin, viewsets.GenericViewSet):
    """Event endpoints. Admin-only writes; any authenticated role reads."""

    serializer_class = EventSerializer
    lookup_field = "id"
    # Let malformed ids reach the service so callers get EVENT_NOT_FOUND
    # instead of a generic route-level NOT_FOUND envelope.
    lookup_value_regex = "[^/]+"

    def get_permissions(self):
        if self.action in {"create", "update", "partial_update", "destroy", "add_seats"}:
            return [IsAuthenticated(), IsAdminRole()]
        return [IsAuthenticated()]

    def create(self, request, *args, **kwargs):
        serializer = EventSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        fields = serializer.validated_data
        fields.pop("expected_seats_available", None)
        event = create_event(admin=request.user, **fields)
        return Response(EventSerializer(event).data, status=201)

    def list(self, request, *args, **kwargs):
        page = self.paginate_queryset(list_upcoming_events())
        serializer = EventSerializer(page, many=True)
        return self.get_paginated_response(serializer.data)

    def retrieve(self, request, *args, **kwargs):
        event = get_event_or_404(self.kwargs["id"])
        return Response(EventSerializer(event).data)

    @action(detail=False, methods=["get"], url_path="search")
    def search(self, request, *args, **kwargs):
        serializer = EventSearchSerializer(data=request.query_params)
        serializer.is_valid(raise_exception=True)
        page = self.paginate_queryset(search_events(serializer.validated_data))
        return self.get_paginated_response(EventSerializer(page, many=True).data)

    def update(self, request, *args, **kwargs):
        event = get_event_or_404(self.kwargs["id"])
        serializer = EventSerializer(event, data=request.data)
        serializer.is_valid(raise_exception=True)
        event = update_event(event, **serializer.validated_data)
        return Response(EventSerializer(event).data)

    def destroy(self, request, *args, **kwargs):
        event = get_event_or_404(self.kwargs["id"])
        delete_event(event)
        return Response(status=204)

    @action(detail=True, methods=["post"], url_path="book")
    def book(self, request, *args, **kwargs):
        serializer = BookTicketsSerializer(data=request.data)
        if not serializer.is_valid():
            if "attendee_name" in serializer.errors and "tickets" not in serializer.errors:
                raise DomainError(
                    "INVALID_ATTENDEE_NAME",
                    "Enter an attendee name on one line with at most 150 characters.",
                    details={"attendee_name": serializer.errors["attendee_name"]},
                )
            raise DomainError(
                "INVALID_TICKET_COUNT",
                "tickets must be an integer of at least 1.",
                details={"tickets": serializer.errors.get("tickets", ["This field is required."])},
            )
        booking = book_tickets(
            user=request.user,
            event_id=self.kwargs["id"],
            **serializer.validated_data,
        )
        return Response(BookingSerializer(booking).data, status=201)

    @action(detail=True, methods=["post"], url_path="add-seats")
    def add_seats(self, request, *args, **kwargs):
        event = get_event_or_404(self.kwargs["id"])
        serializer = AddSeatsSerializer(data=request.data)
        if not serializer.is_valid():
            raise DomainError(
                "INVALID_SEAT_COUNT",
                "seats must be an integer of at least 1.",
                details={"seats": serializer.errors.get("seats", ["This field is required."])},
            )
        event = add_seats(event=event, seats=serializer.validated_data["seats"])
        return Response(EventSerializer(event).data)
