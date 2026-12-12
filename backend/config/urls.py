"""URL configuration for TicketBox.

Phase 0 scaffold: only the admin site is wired up. The API namespaces
(``/api/auth/``, ``/api/events/``, ``/api/bookings/``) are added by
Phases 1-3 as their apps land, so this file never imports modules
that do not exist yet.
"""

from django.conf import settings
from django.contrib import admin
from django.urls import include, path, re_path
from django.views.generic import TemplateView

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

if settings.VERCEL_DEPLOYMENT:
    # Vercel's CDN serves /static/*; Django returns the React shell for
    # client-side routes such as /login and /bookings.
    urlpatterns.append(
        re_path(
            r"^(?!api/|static/).*$",
            TemplateView.as_view(template_name="index.html"),
        )
    )
