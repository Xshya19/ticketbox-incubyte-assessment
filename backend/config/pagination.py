"""Shared pagination for the TicketBox API."""

from django.core.paginator import Page
from rest_framework.exceptions import NotFound
from rest_framework.pagination import PageNumberPagination
from rest_framework.utils.urls import remove_query_param, replace_query_param


class StandardResultsSetPagination(PageNumberPagination):
    """Default paginator: 10 results per page, client may ask for up to 50.

    An out-of-range *numeric* page returns an empty page with the true
    count (plan §9 E28) instead of DRF's 404. Non-numeric or non-positive
    page values keep DRF's 404.
    """

    page_size = 10
    page_size_query_param = "page_size"
    max_page_size = 50

    def paginate_queryset(self, queryset, request, view=None):
        try:
            return super().paginate_queryset(queryset, request, view)
        except NotFound as exc:
            page_number = request.query_params.get(self.page_query_param) or 1
            try:
                page_number = int(page_number)
            except (TypeError, ValueError):
                raise exc
            if page_number < 1:
                raise exc
            page_size = self.get_page_size(request)
            if not page_size:
                raise exc
            paginator = self.django_paginator_class(queryset, page_size)
            self.page = Page([], page_number, paginator)
            return []

    def get_previous_link(self):
        if not self.page.has_previous():
            return None
        url = self.request.build_absolute_uri()
        # DRF's default calls ``previous_page_number()``, which validates
        # the number against the paginator and raises EmptyPage when the
        # requested page is beyond the last page + 1. Clamp to the last
        # real page so an out-of-range page links back to it.
        page_number = min(self.page.number - 1, self.page.paginator.num_pages)
        if page_number == 1:
            return remove_query_param(url, self.page_query_param)
        return replace_query_param(url, self.page_query_param, page_number)
