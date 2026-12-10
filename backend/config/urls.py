"""URL configuration for TicketBox.

Phase 0 scaffold: only the admin site is wired up. The API namespaces
(``/api/auth/``, ``/api/events/``, ``/api/bookings/``) are added by
Phases 1-3 as their apps land, so this file never imports modules
that do not exist yet.
"""

from django.contrib import admin
from django.urls import include, path

handler404 = "core.exceptions.page_not_found"
handler500 = "core.exceptions.server_error"

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/auth/", include("accounts.urls")),
    path("api/", include("events.urls")),
    path("api/", include("bookings.urls")),
]
