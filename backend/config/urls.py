"""URL configuration for TicketBox.

Phase 0 scaffold: only the admin site is wired up. The API namespaces
(``/api/auth/``, ``/api/events/``, ``/api/bookings/``) are added by
Phases 1-3 as their apps land, so this file never imports modules
that do not exist yet.
"""

from django.conf import settings
from django.contrib import admin
from django.urls import include, path

handler404 = "core.exceptions.page_not_found"
handler500 = "core.exceptions.server_error"

urlpatterns = [
    path("api/auth/", include("accounts.urls")),
    path("api/", include("events.urls")),
    path("api/", include("bookings.urls")),
]

# The Django admin site is a local-development surface only; it is not
# mounted in production (DEBUG=False).
if settings.DEBUG:
    urlpatterns.insert(0, path("admin/", admin.site.urls))
