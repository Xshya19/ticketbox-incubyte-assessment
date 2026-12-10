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

    def get_page_number(self, request, paginator):
        # DRF's default coerces a present-but-empty ``?page=`` to page 1
        # (``query_params.get(...) or 1``), so ``super()`` never raises
        # for it and the ``paginate_queryset`` fallback below is never
        # reached. Read the raw value instead: only a *missing* param
        # defaults to page 1; an empty string flows into
        # ``paginator.page()``, which raises ``InvalidPage`` and becomes
        # DRF's 404, exactly like ``page=abc``.
        page_number = request.query_params.get(self.page_query_param)
        if page_number is None:
            return 1
        if page_number in self.last_page_strings:
            return paginator.num_pages
        return page_number

    def paginate_queryset(self, queryset, request, view=None):
        try:
            return super().paginate_queryset(queryset, request, view)
        except NotFound as exc:
            # Read the raw value without an ``or 1`` fallback: an empty
            # ``?page=`` is falsy and would otherwise be coerced to page
            # 1, returning 200 with empty results for a request DRF
            # would 404. A missing param cannot reach this branch (the
            # ``super()`` call above would not have raised), so a missing
            # or unparseable value re-raises.
            page_number = request.query_params.get(self.page_query_param)
            if page_number is None:
                raise exc
            try:
                page_number = int(page_number)
            except ValueError:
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
