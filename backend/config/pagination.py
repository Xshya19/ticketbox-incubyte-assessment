"""Shared pagination for the TicketBox API."""

from rest_framework.pagination import PageNumberPagination


class StandardResultsSetPagination(PageNumberPagination):
    """Default paginator: 10 results per page, client may ask for up to 50."""

    page_size = 10
    page_size_query_param = "page_size"
    max_page_size = 50
